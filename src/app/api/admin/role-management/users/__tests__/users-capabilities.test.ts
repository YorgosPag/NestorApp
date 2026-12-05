/**
 * @jest-environment node
 *
 * ADR-801 §2.13.2 · ADR-244 — `GET /api/admin/role-management/users`: τα `capabilities` της απάντησης λένε στην οθόνη
 * **τι να δείξει**, με τον ΙΔΙΟ κριτή που κρίνει την πόρτα. Η οθόνη δεν διαβάζει ποτέ `globalRole` για να αποφασίσει.
 *
 * ΜΕΤΑΛΛΑΞΕΙΣ ΠΟΥ ΠΡΕΠΕΙ ΝΑ ΡΙΞΟΥΝ ΑΥΤΟ ΤΟ ΑΡΧΕΙΟ
 * 1. `canEditPlatform` από `ROLE_MANAGEMENT_READ` αντί `PLATFORM_ACCOUNT_WRITE` → Υ1 (company_admin).
 * 2. `grantableRoles` → `GLOBAL_ROLES` → Υ2 (company_admin: super_admin δεν δίνεται).
 * 3. `grantableRoles` με granter χωρίς `companyId` του αιτούντα → Υ2.
 */

jest.mock('next/server', () =>
  jest.requireActual<typeof import('@/test-utils/next-response-json-mock')>('@/test-utils/next-response-json-mock')
    .nextServerJsonMock(),
);

jest.mock('@/lib/middleware/with-rate-limit', () => ({ withSensitiveRateLimit: <T>(h: T) => h }));

var authCtx = { uid: 'u_1', companyId: 'comp_a', email: 'a@example.com', globalRole: 'company_admin', mfaEnrolled: false, isAuthenticated: true as const };

jest.mock('@/lib/auth', () => ({
  withAuth: (callback: (...args: unknown[]) => Promise<unknown>) => async (request: unknown) => callback(request, authCtx, {}),
  logAuditEvent: jest.fn().mockResolvedValue(undefined),
  isValidGlobalRole: jest.requireActual('@/lib/auth/types').isValidGlobalRole,
}));

jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }),
}));

jest.mock('@/server/auth/workspace-access-request', () => ({ listPendingAccessRequests: jest.fn().mockResolvedValue([]) }));
jest.mock('@/server/auth/workspace-invitation', () => ({ listPendingWorkspaceInvitations: jest.fn().mockResolvedValue([]) }));

jest.mock('@/lib/firebaseAdmin', () => ({
  getAdminFirestore: () => ({ collection: () => ({ get: async () => ({ empty: true, docs: [] }) }) }),
  getAdminAuth: () => ({ getUsers: async () => ({ users: [] }) }),
}));

import type { NextRequest } from 'next/server';
import { decideRoleGrant, grantableRoles, roleGranterOf } from '@/lib/auth/role-grant';
import { PLATFORM_ACCOUNT_WRITE } from '@/lib/auth/role-management-route-policies';
import { decideBoundaryCeiling } from '@/lib/auth/route-policy';
import { GLOBAL_ROLES, type GlobalRole } from '@/lib/auth/types';
import { GET } from '../route';

interface Envelope {
  readonly status: number;
  readonly json: () => Promise<{ data: { capabilities: { canEditPlatform: boolean; grantableRoles: GlobalRole[] } } }>;
}

const call = async (): Promise<Envelope> => (GET as unknown as (r: NextRequest) => Promise<Envelope>)({} as NextRequest);
const capabilitiesFor = async (role: string) => {
  authCtx.globalRole = role;
  return (await (await call()).json()).data.capabilities;
};

/** Οι ρόλοι του καταλόγου που ζητά το σχέδιο, και δύο που δεν υπάρχουν (fail-closed). */
const ROLES = ['super_admin', 'company_admin', 'internal_user', 'external_user', 'admin', ''];

describe('GET /api/admin/role-management/users — capabilities', () => {
  it.each(ROLES)('Υ1 canEditPlatform ≡ απόφαση της πόρτας PLATFORM_ACCOUNT_WRITE · ρόλος «%s»', async (role) => {
    const door = decideBoundaryCeiling({ globalRole: role as GlobalRole, mfaEnrolled: false }, PLATFORM_ACCOUNT_WRITE);
    expect((await capabilitiesFor(role)).canEditPlatform).toBe(door.verdict === 'granted');
  });

  it.each(ROLES)('Υ2 grantableRoles ≡ ετυμηγορία του decideRoleGrant για ΚΑΘΕ ρόλο · ρόλος «%s»', async (role) => {
    const offered = new Set((await capabilitiesFor(role)).grantableRoles);
    const granter = roleGranterOf({ globalRole: role as GlobalRole, companyId: authCtx.companyId });
    for (const candidate of GLOBAL_ROLES) {
      const verdict = decideRoleGrant(granter, { role: candidate, companyId: authCtx.companyId });
      expect([candidate, offered.has(candidate)]).toEqual([candidate, verdict.kind === 'granted']);
    }
  });

  it('Υ3 μάρτυρας: ο company_admin ΔΕΝ βλέπει super_admin ούτε company_admin στις επιλογές', async () => {
    const offered = (await capabilitiesFor('company_admin')).grantableRoles;
    expect(offered).not.toContain('super_admin');
    expect(offered).not.toContain('company_admin');
    expect(offered).toEqual(grantableRoles(roleGranterOf({ globalRole: 'company_admin', companyId: 'comp_a' })));
  });
});
