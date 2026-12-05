/**
 * @jest-environment node
 *
 * ADR-801 §2.13.2 · ADR-244 — `GET /api/admin/role-management/project-members`: το `capabilities.canWrite` λέει στην
 * οθόνη αν να δείξει «ανάθεση / αλλαγή / αφαίρεση», με τη ΔΗΛΩΣΗ της πόρτας `POST` (`PROJECT_MEMBERS_WRITE`).
 * Και στους δύο κλάδους της απάντησης (κενή λίστα · λίστα με μέλη): ο πρώτος επέστρεφε νωρίς.
 *
 * ΜΕΤΑΛΛΑΞΕΙΣ ΠΟΥ ΠΡΕΠΕΙ ΝΑ ΡΙΞΟΥΝ ΑΥΤΟ ΤΟ ΑΡΧΕΙΟ
 * 1. `canWrite` από `ROLE_MANAGEMENT_READ` αντί `PROJECT_MEMBERS_WRITE` → Π1 (company_admin).
 * 2. `capabilities` μόνο στον κλάδο με μέλη → Π1 «κενή».
 */

jest.mock('next/server', () =>
  jest.requireActual<typeof import('@/test-utils/next-response-json-mock')>('@/test-utils/next-response-json-mock')
    .nextServerJsonMock(),
);

jest.mock('@/lib/middleware/with-rate-limit', () => ({ withSensitiveRateLimit: <T>(h: T) => h }));

var authCtx = { uid: 'u_1', companyId: 'comp_a', email: 'a@example.com', globalRole: 'company_admin', mfaEnrolled: false, isAuthenticated: true as const };

jest.mock('@/lib/auth', () => ({
  withAuth: (callback: (...args: unknown[]) => Promise<unknown>) => async (request: unknown) => callback(request, authCtx, {}),
}));

jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }),
}));

jest.mock('../project-member-mutations', () => ({ assignMember: jest.fn(), updateMember: jest.fn(), removeMember: jest.fn() }));

var memberDocs: { id: string; data: () => Record<string, unknown> }[] = [];

jest.mock('@/lib/auth/project-member-ref', () => ({
  projectMembersCollection: () => ({ get: async () => ({ empty: memberDocs.length === 0, docs: memberDocs }) }),
}));

jest.mock('@/lib/firebaseAdmin', () => {
  const projectDoc = { get: async () => ({ exists: true }) };
  const usersQuery = { where: () => usersQuery, select: () => usersQuery, get: async () => ({ docs: [] }) };
  return {
    getAdminFirestore: () => ({
      collection: (name: string) => (name === 'users'
        ? usersQuery
        : { doc: () => ({ collection: () => ({ doc: () => projectDoc }) }) }),
    }),
  };
});

import type { NextRequest } from 'next/server';
import { PROJECT_MEMBERS_WRITE } from '@/lib/auth/role-management-route-policies';
import { decideBoundaryCeiling } from '@/lib/auth/route-policy';
import type { GlobalRole } from '@/lib/auth/types';
import { GET } from '../route';

interface Envelope {
  readonly status: number;
  readonly json: () => Promise<{ data: { capabilities: { canWrite: boolean } } }>;
}

const call = async (): Promise<Envelope> =>
  (GET as unknown as (r: NextRequest) => Promise<Envelope>)({ url: 'https://x.test/api?projectId=proj_1' } as NextRequest);

const ROLES = ['super_admin', 'company_admin', 'internal_user', 'external_user', 'admin', ''];
const BRANCHES = [
  ['κενή', []],
  ['με μέλη', [{ id: 'mem_1', data: () => ({ uid: 'user_1', roleId: 'viewer' }) }]],
] as const;

describe('GET /api/admin/role-management/project-members — capabilities', () => {
  describe.each(BRANCHES)('λίστα %s', (_label, docs) => {
    beforeEach(() => { memberDocs = [...docs]; });

    it.each(ROLES)('Π1 canWrite ≡ απόφαση της πόρτας PROJECT_MEMBERS_WRITE · ρόλος «%s»', async (role) => {
      authCtx.globalRole = role;
      const door = decideBoundaryCeiling({ globalRole: role as GlobalRole, mfaEnrolled: false }, PROJECT_MEMBERS_WRITE);
      const res = await call();
      expect(res.status).toBe(200);
      expect((await res.json()).data.capabilities.canWrite).toBe(door.verdict === 'granted');
    });
  });
});
