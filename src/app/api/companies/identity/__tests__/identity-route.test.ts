/**
 * @jest-environment node
 *
 * ADR-951 §4.8 — `GET /api/companies/identity`: κάθε μέλος διαβάζει τον δεσμό και το λογότυπο του **ενεργού** χώρου
 * (`ctx.companyId`)· το `canEdit` από το ΙΔΙΟ ταβάνι ρόλων με τις εγγραφές του δεσμού.
 */

jest.mock('next/server', () =>
  jest.requireActual<typeof import('@/test-utils/next-response-json-mock')>('@/test-utils/next-response-json-mock')
    .nextServerJsonMock(),
);

jest.mock('@/lib/middleware/with-rate-limit', () => ({ withStandardRateLimit: <T>(h: T) => h }));

var authCtx = { uid: 'u_1', companyId: 'comp_a', email: 'a@example.com', globalRole: 'internal_user', isAuthenticated: true as const };

jest.mock('@/lib/auth', () => ({
  ADMINISTRATIVE_ROLES: jest.requireActual('@/lib/auth/roles').ADMINISTRATIVE_ROLES,
  withAuth: (callback: (...args: unknown[]) => Promise<unknown>) => async (request: unknown) => callback(request, authCtx, { cache: true }),
}));

var readIdentity = jest.fn();
jest.mock('@/server/company/workspace-identity-read.server', () => ({ readWorkspaceIdentity: (...a: unknown[]) => readIdentity(...a) }));

import type { NextRequest } from 'next/server';
import { ADMINISTRATIVE_ROLES } from '@/lib/auth/roles';
import { decideBoundaryCeiling } from '@/lib/auth/route-policy';
import type { GlobalRole } from '@/lib/auth/types';
import { WORKSPACE_IDENTITY_WRITE } from '@/lib/auth/workspace-route-policies';
import { GET } from '../route';

interface Envelope {
  readonly status: number;
  readonly json: () => Promise<Record<string, unknown>>;
}

const call = async (): Promise<Envelope> => (GET as unknown as (r: NextRequest) => Promise<Envelope>)({} as NextRequest);

const IDENTITY = { companyId: 'comp_a', displayName: 'Α ΑΕ', selfContact: { contactId: 'cont_a', linkedAt: 't', linkedBy: 'u_1' }, brandLogo: null };

beforeEach(() => {
  jest.clearAllMocks();
  authCtx.globalRole = 'internal_user';
  readIdentity.mockResolvedValue(IDENTITY);
});

describe('GET /api/companies/identity', () => {
  it('Τ1 μέλος χωρίς διοικητικό ρόλο ⇒ 200 με την ταυτότητα και canEdit:false', async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...IDENTITY, canEdit: false });
  });

  it('Τ2 διαχειριστής ⇒ canEdit:true', async () => {
    authCtx.globalRole = ADMINISTRATIVE_ROLES[0];
    expect((await (await call()).json()).canEdit).toBe(true);
  });

  it('Τ3 διαβάζει τον ΕΝΕΡΓΟ χώρο του αιτούντα — ποτέ χώρο από την είσοδο', async () => {
    await call();
    expect(readIdentity).toHaveBeenCalledWith('comp_a');
  });

  /** ADR-801 §2.12 — το `canEdit` ΔΙΑΦΗΜΙΖΕΙ πράξη άλλων διαδρομών: ρωτά τη ΔΗΛΩΣΗ τους, όχι αντίγραφο του ταβανιού. */
  it.each(['super_admin', 'company_admin', 'internal_user', 'external_user', 'admin', ''])(
    'Τ4 canEdit ≡ απόφαση της πόρτας WORKSPACE_IDENTITY_WRITE · ρόλος «%s»',
    async (role) => {
      authCtx.globalRole = role;
      const door = decideBoundaryCeiling({ globalRole: role as GlobalRole, mfaEnrolled: false }, WORKSPACE_IDENTITY_WRITE);
      expect((await (await call()).json()).canEdit).toBe(door.verdict === 'granted');
    },
  );
});
