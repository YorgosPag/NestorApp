/**
 * @jest-environment node
 *
 * ⚓ ADR-801 §2.12 — ο ΕΝΑΣ κριτής του «θα με άφηνε το σύνορο;»
 *
 * Δύο ομάδες:
 * · **Σ** — το συμβόλαιο του `decideBoundaryCeiling` (σειρά ρόλος → MFA, ρητή ετυμηγορία, σκέτη τιμή = λίστα).
 * · **Ι** — **ισοδυναμία**: για κάθε κελί (ρόλος × MFA × πολιτική × ικανότητα), `affordanceOf(ctx, P)` λέει «ναι»
 *   **ακριβώς** όταν το `withAuth(h, P)` αφήνει τον handler να τρέξει. Η ικανότητα (Step 5) ελέγχεται με
 *   ελεγχόμενο PDP — **ίδιο** για τους δύο καταναλωτές, ώστε η άγκυρα να κρίνει την καλωδίωση και όχι τον PDP.
 */

jest.mock('../auth-context', () => ({
  buildRequestContext: jest.fn(),
}));

jest.mock('../permissions', () => ({
  ...jest.requireActual('../permissions'),
  checkPermission: jest.fn(),
}));

import type { NextRequest } from 'next/server';

import { buildRequestContext } from '../auth-context';
import { withAuth } from '../middleware';
import { checkPermission } from '../permissions';
import { ADMINISTRATIVE_ROLES, BYPASS_ROLES } from '../roles';
import { affordanceOf, decideBoundaryCeiling, listOf, type RoutePolicy } from '../route-policy';
import type { AuthContext, PermissionId } from '../types';
import { AI_PROCESSING_WRITE, WORKSPACE_IDENTITY_WRITE } from '../workspace-route-policies';

const handler = jest.fn(async () => new Response('ok') as never);
const request = { nextUrl: { pathname: '/api/x' }, method: 'GET' } as unknown as NextRequest;

const GRANTED_PERMISSION = 'settings:settings:manage' as PermissionId;
const DENIED_PERMISSION = 'users:users:manage' as PermissionId;

function contextOf(globalRole: string, mfaEnrolled: boolean): AuthContext {
  return {
    uid: 'u1', email: 'u1@a.test', companyId: 'comp_A',
    globalRole, mfaEnrolled, isAuthenticated: true,
  } as unknown as AuthContext;
}

beforeEach(() => {
  handler.mockClear();
  (checkPermission as jest.Mock).mockReset();
  (checkPermission as jest.Mock).mockImplementation(async (_ctx: AuthContext, permission: PermissionId) => (
    permission === GRANTED_PERMISSION ? { granted: true, reason: 'test' } : { granted: false, reason: 'test' }
  ));
});

describe('Σ — το συμβόλαιο του decideBoundaryCeiling', () => {
  it('Σ1 — χωρίς δήλωση ⇒ granted', () => {
    expect(decideBoundaryCeiling(contextOf('external_user', false), {})).toEqual({ verdict: 'granted' });
  });

  it('Σ2 — ρόλος εκτός ταβανιού ⇒ denied-role-ceiling με τη λίστα (αντίγραφο, όχι το παγωμένο ταβάνι)', () => {
    const decision = decideBoundaryCeiling(contextOf('internal_user', true), WORKSPACE_IDENTITY_WRITE);
    expect(decision).toEqual({ verdict: 'denied-role-ceiling', requiredRoles: [...ADMINISTRATIVE_ROLES] });
    if (decision.verdict !== 'denied-role-ceiling') throw new Error('αναμενόταν άρνηση ρόλου');
    expect(decision.requiredRoles).not.toBe(ADMINISTRATIVE_ROLES);
  });

  it('Σ3 — η σειρά είναι ΣΥΜΒΟΛΑΙΟ: ρόλος εκτός + χωρίς MFA ⇒ ρόλος, ποτέ MFA', () => {
    const policy: RoutePolicy = { requiredGlobalRoles: ADMINISTRATIVE_ROLES, requireMfa: true };
    expect(decideBoundaryCeiling(contextOf('internal_user', false), policy).verdict).toBe('denied-role-ceiling');
    expect(decideBoundaryCeiling(contextOf('company_admin', false), policy).verdict).toBe('denied-mfa');
    expect(decideBoundaryCeiling(contextOf('company_admin', true), policy).verdict).toBe('granted');
  });

  it('Σ4 — σκέτη τιμή = λίστα ενός· legacy «admin» και κενό ΔΕΝ περνούν κανένα ταβάνι', () => {
    expect(listOf('internal_user')).toEqual(['internal_user']);
    expect(listOf(undefined)).toBeUndefined();
    expect(decideBoundaryCeiling(contextOf('admin', true), { requiredGlobalRoles: BYPASS_ROLES }).verdict).toBe('denied-role-ceiling');
    expect(decideBoundaryCeiling(contextOf('', true), { requiredGlobalRoles: 'internal_user' }).verdict).toBe('denied-role-ceiling');
  });

  it('Σ5 — οι δηλώσεις του χώρου είναι ΤΑΒΑΝΙ (ADMINISTRATIVE_ROLES), όχι ικανότητα — ADR-801 §2.11', () => {
    expect(WORKSPACE_IDENTITY_WRITE).toEqual({ requiredGlobalRoles: ADMINISTRATIVE_ROLES });
    expect(AI_PROCESSING_WRITE).toEqual({ requiredGlobalRoles: ADMINISTRATIVE_ROLES });
  });
});

const ROLES: readonly string[] = ['super_admin', 'company_admin', 'internal_user', 'external_user', 'admin', ''];
const MFA_STATES: readonly boolean[] = [true, false];
const POLICIES: readonly (readonly [string, RoutePolicy])[] = [
  ['καμία', {}],
  ['WORKSPACE_IDENTITY_WRITE', WORKSPACE_IDENTITY_WRITE],
  ['AI_PROCESSING_WRITE', AI_PROCESSING_WRITE],
  ['BYPASS_ROLES', { requiredGlobalRoles: BYPASS_ROLES }],
  ['ένας ρόλος', { requiredGlobalRoles: 'internal_user' }],
  ['requireMfa', { requireMfa: true }],
  ['ταβάνι + MFA', { requiredGlobalRoles: ADMINISTRATIVE_ROLES, requireMfa: true }],
  ['ικανότητα που δίνεται', { permissions: GRANTED_PERMISSION }],
  ['ικανότητα που ΔΕΝ δίνεται', { permissions: DENIED_PERMISSION }],
  ['ταβάνι + δύο ικανότητες', { requiredGlobalRoles: ADMINISTRATIVE_ROLES, permissions: [GRANTED_PERMISSION, DENIED_PERMISSION] }],
];
const CELLS = ROLES.flatMap((role) => MFA_STATES.flatMap((mfa) => POLICIES.map(([name, policy]) => ({ role, mfa, name, policy }))));

/** Τι κάνει η πόρτα: τρέχει ο handler; */
async function doorOpens(role: string, mfa: boolean, policy: RoutePolicy): Promise<boolean> {
  (buildRequestContext as jest.Mock).mockResolvedValue(contextOf(role, mfa));
  handler.mockClear();
  await withAuth(handler, policy)(request);
  return handler.mock.calls.length === 1;
}

describe('Ι — ισοδυναμία affordanceOf ⇔ withAuth (ίδια δήλωση, ίδια απάντηση)', () => {
  it('Ι0 — ο πίνακας είναι πλήρης και ΠΕΡΙΕΧΕΙ και τις δύο απαντήσεις (παρονομαστής)', async () => {
    expect(CELLS).toHaveLength(ROLES.length * MFA_STATES.length * POLICIES.length);
    const answers = new Set<boolean>();
    for (const { role, mfa, policy } of CELLS) answers.add(await affordanceOf(contextOf(role, mfa), policy));
    expect([...answers].sort()).toEqual([false, true]);
  });

  it.each(CELLS.map((cell) => [`${cell.name} · «${cell.role}» · MFA ${cell.mfa}`, cell] as const))(
    'Ι1 — %s',
    async (_label, { role, mfa, policy }) => {
      expect(await affordanceOf(contextOf(role, mfa), policy)).toBe(await doorOpens(role, mfa, policy));
    },
  );
});
