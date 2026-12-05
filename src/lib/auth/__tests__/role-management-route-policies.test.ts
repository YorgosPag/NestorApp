/**
 * @jest-environment node
 *
 * ⚓ **ADR-801 §2.13 · C-β — η πόρτα δηλώνει ΑΚΡΙΒΩΣ τη σταθερά της κονσόλας ρόλων.**
 *
 * Το affordance (`affordanceOf(ctx, X)`, C-γ) λέει «η πόρτα θα σε αφήσει» **μόνο** αν η πόρτα κρίνει με το **ίδιο** X.
 * Αντίγραφο ίδιας τιμής (`{ requiredGlobalRoles: BYPASS_ROLES }`) σήμερα συμφωνεί, αύριο αποκλίνει σιωπηλά ⇒
 * η άγκυρα ελέγχει **ταυτότητα αναφοράς** (`toBe`), όχι ισότητα τιμής.
 *
 * Πώς: το `withAuth` είναι mock που **κρατά** τα options πάνω στον handler που επιστρέφει· τα περιτυλίγματα ρυθμού
 * είναι ταυτοτικά. Κάθε route φορτώνεται **αληθινό** — οι εξαρτήσεις του handler είναι άδεια mocks, αφού κανείς
 * handler δεν εκτελείται.
 */

import { ADMINISTRATIVE_ROLES, BYPASS_ROLES } from '../roles';
import { MEMBER_MANAGEMENT_PERMISSION } from '@/lib/workspace/member-exit-policy';
import {
  AUDIT_LOG_EXPORT,
  MEMBER_APPROVAL,
  PLATFORM_ACCOUNT_WRITE,
  PROJECT_MEMBERS_WRITE,
  ROLE_MANAGEMENT_READ,
} from '../role-management-route-policies';

const DECLARED = Symbol.for('declaredPolicy');

jest.mock('server-only', () => ({}));
jest.mock('next/server', () => ({ NextResponse: { json: jest.fn() }, NextRequest: class {} }));
jest.mock('@/lib/middleware/with-rate-limit', () => {
  const same = <T>(handler: T): T => handler;
  return { withSensitiveRateLimit: same, withHeavyRateLimit: same, withStandardRateLimit: same };
});
jest.mock('@/lib/auth', () => ({
  withAuth: (_handler: unknown, options: unknown) =>
    Object.assign(async () => undefined, { [Symbol.for('declaredPolicy')]: options }),
}));
jest.mock('@/lib/telemetry', () => ({ createModuleLogger: () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }) }));

// Εξαρτήσεις που χρησιμοποιούν ΜΟΝΟ οι handlers — καμία δεν εκτελείται εδώ.
jest.mock('@/lib/firebaseAdmin', () => ({}));
jest.mock('@/lib/api/route-helpers', () => ({}));
jest.mock('@/lib/api/role-management-helpers', () => ({}));
jest.mock('@/lib/api/query-params', () => ({}));
jest.mock('@/lib/api/json-body', () => ({}));
jest.mock('@/lib/admin-keyset-page', () => ({}));
jest.mock('@/services/entity-audit.service', () => ({}));
jest.mock('@/services/network-messaging/act-team-departure', () => ({}));
jest.mock('@/server/auth/workspace-access-request', () => ({}));
jest.mock('@/server/auth/workspace-invitation', () => ({}));
jest.mock('@/server/auth/workspace-access-decision-notice', () => ({}));
jest.mock('@/lib/auth/set-claims-with-mirror', () => ({}));
jest.mock('@/lib/auth/project-member-ref', () => ({}));
jest.mock('@/lib/auth/workspace-membership', () => ({}));
jest.mock('@/app/api/projects/_shared/project-ownership', () => ({}));
jest.mock('@/app/api/admin/set-user-claims/claims-handler', () => ({}));
jest.mock('@/app/api/admin/role-management/project-members/project-member-mutations', () => ({}));

type Door = Record<string, unknown>;
const declaredBy = (door: Door, verb: string): unknown =>
  (door[verb] as Record<symbol, unknown> | undefined)?.[DECLARED];

const RM = '@/app/api/admin/role-management';

/** [πόρτα, ρήμα, σταθερά]. Νέα πόρτα της κονσόλας ⇒ νέα γραμμή εδώ. */
const DOORS: ReadonlyArray<readonly [string, string, () => Door, object]> = [
  ['users', 'GET', () => require(`${RM}/users/route`), ROLE_MANAGEMENT_READ],
  ['audit-log', 'GET', () => require(`${RM}/audit-log/route`), ROLE_MANAGEMENT_READ],
  ['audit-log/export', 'GET', () => require(`${RM}/audit-log/export/route`), AUDIT_LOG_EXPORT],
  ['project-members', 'GET', () => require(`${RM}/project-members/route`), ROLE_MANAGEMENT_READ],
  ['project-members', 'POST', () => require(`${RM}/project-members/route`), PROJECT_MEMBERS_WRITE],
  ['users/[uid]/role', 'PATCH', () => require(`${RM}/users/[uid]/role/route`), PLATFORM_ACCOUNT_WRITE],
  ['users/[uid]/status', 'PATCH', () => require(`${RM}/users/[uid]/status/route`), PLATFORM_ACCOUNT_WRITE],
  ['users/[uid]/permission-sets', 'PATCH', () => require(`${RM}/users/[uid]/permission-sets/route`), PLATFORM_ACCOUNT_WRITE],
  ['set-user-claims', 'POST', () => require('@/app/api/admin/set-user-claims/route'), MEMBER_APPROVAL],
  ['workspace-access-requests/deny', 'POST', () => require('@/app/api/admin/workspace-access-requests/deny/route'), MEMBER_APPROVAL],
];

describe('⚓ ADR-801 §2.13 — η πόρτα δηλώνει ΑΚΡΙΒΩΣ τη σταθερά (ταυτότητα αναφοράς)', () => {
  it.each(DOORS)('%s %s', (_name, verb, load, policy) => {
    expect(declaredBy(load(), verb)).toBe(policy);
  });
});

describe('οι σταθερές = ό,τι δήλωναν οι πόρτες πριν (καμία αλλαγή συμπεριφοράς)', () => {
  it('ROLE_MANAGEMENT_READ = ακριβώς super_admin + company_admin (ήταν literal)', () => {
    expect(ROLE_MANAGEMENT_READ.requiredGlobalRoles).toBe(ADMINISTRATIVE_ROLES);
    expect([...ADMINISTRATIVE_ROLES].sort()).toEqual(['company_admin', 'super_admin']);
  });

  it.each([
    ['PLATFORM_ACCOUNT_WRITE', PLATFORM_ACCOUNT_WRITE],
    ['AUDIT_LOG_EXPORT', AUDIT_LOG_EXPORT],
    ['PROJECT_MEMBERS_WRITE', PROJECT_MEMBERS_WRITE],
  ])('%s = BYPASS_ROLES', (_name, policy) => {
    expect(policy).toEqual({ requiredGlobalRoles: BYPASS_ROLES });
    expect(policy.requiredGlobalRoles).toBe(BYPASS_ROLES);
  });

  it('MEMBER_APPROVAL = η ικανότητα του SSoT διαχείρισης μελών (users:users:manage), χωρίς ταβάνι ρόλου', () => {
    expect(MEMBER_APPROVAL).toEqual({ permissions: MEMBER_MANAGEMENT_PERMISSION });
    expect(MEMBER_MANAGEMENT_PERMISSION).toBe('users:users:manage');
  });
});
