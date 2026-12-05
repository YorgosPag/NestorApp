/**
 * @jest-environment node
 *
 * ⚓ ADR-801 §2.12 — ΧΑΡΑΚΤΗΡΙΣΜΟΣ του συνόρου `withAuth` (Step 4 ταβάνι ρόλου · Step 4b MFA)
 *
 * Γράφτηκε και πέρασε **ΠΡΙΝ** μετακινηθεί η κρίση σε καθαρό κριτή (όρος συντονιστή): είναι η
 * φωτογραφία της **ζωντανής** συμπεριφοράς, και καμία αναμενόμενη τιμή του δεν αλλάζει μετά.
 * Ό,τι κοκκινίσει εδώ μετά την εξαγωγή είναι αλλαγή συμπεριφοράς του συνόρου ΟΛΗΣ της εφαρμογής.
 *
 * Ο πίνακας είναι **πλήρης** (ρόλοι × MFA × πολιτικές) και η λογιστική του κλείνει (`Χ0`), ώστε
 * ένας βρόχος που άδειασε να μη δώσει «πράσινο» χωρίς να κοίταξε τίποτα.
 */

jest.mock('../auth-context', () => ({
  buildRequestContext: jest.fn(),
}));

import type { NextRequest } from 'next/server';

import { buildRequestContext } from '../auth-context';
import { withAuth, type WithAuthOptions } from '../middleware';
import { ADMINISTRATIVE_ROLES, BYPASS_ROLES } from '../roles';
import type { GlobalRole } from '../types';

const handler = jest.fn(async () => new Response('ok') as never);
const request = { nextUrl: { pathname: '/api/x' }, method: 'GET' } as unknown as NextRequest;

/** Οι ρόλοι που ΦΤΑΝΟΥΝ στην παραγωγή — μαζί με το legacy `'admin'` (ADR-801 §2.3) και την απουσία. */
const ROLES: readonly string[] = ['super_admin', 'company_admin', 'internal_user', 'external_user', 'admin', ''];
const MFA_STATES: readonly boolean[] = [true, false];

interface BoundaryCase {
  readonly name: string;
  readonly options: WithAuthOptions;
}

const POLICIES: readonly BoundaryCase[] = [
  { name: 'καμία δήλωση', options: {} },
  { name: 'ADMINISTRATIVE_ROLES', options: { requiredGlobalRoles: [...ADMINISTRATIVE_ROLES] } },
  { name: 'BYPASS_ROLES', options: { requiredGlobalRoles: [...BYPASS_ROLES] } },
  { name: 'ένας ρόλος (σκέτη τιμή)', options: { requiredGlobalRoles: 'internal_user' } },
  { name: 'requireMfa', options: { requireMfa: true } },
  { name: 'ADMINISTRATIVE_ROLES + requireMfa', options: { requiredGlobalRoles: [...ADMINISTRATIVE_ROLES], requireMfa: true } },
];

type Outcome =
  | { readonly kind: 'passed' }
  | { readonly kind: 'role-required'; readonly requiredRoles: readonly GlobalRole[] }
  | { readonly kind: 'mfa-required' };

/** Το συμβόλαιο, γραμμένο ως ΠΡΟΔΙΑΓΡΑΦΗ: πρώτα το ταβάνι ρόλου, μετά ο δεύτερος παράγοντας. */
function expectedOutcome(role: string, mfa: boolean, options: WithAuthOptions): Outcome {
  if (options.requiredGlobalRoles !== undefined) {
    const required = Array.isArray(options.requiredGlobalRoles) ? options.requiredGlobalRoles : [options.requiredGlobalRoles];
    if (!(required as readonly string[]).includes(role)) return { kind: 'role-required', requiredRoles: required };
  }
  if (options.requireMfa === true && !mfa) return { kind: 'mfa-required' };
  return { kind: 'passed' };
}

function signIn(role: string, mfa: boolean): void {
  (buildRequestContext as jest.Mock).mockResolvedValue({
    uid: 'u1', email: 'u1@a.test', companyId: 'comp_A',
    globalRole: role, mfaEnrolled: mfa, isAuthenticated: true,
  });
}

async function observedOutcome(options: WithAuthOptions): Promise<Outcome> {
  handler.mockClear();
  const response = await withAuth(handler, options)(request);
  if (response.status === 200) {
    expect(handler).toHaveBeenCalledTimes(1);
    return { kind: 'passed' };
  }
  expect(handler).not.toHaveBeenCalled();
  expect(response.status).toBe(403);
  const body = await response.json();
  if (body.code === 'ROLE_REQUIRED') return { kind: 'role-required', requiredRoles: body.details.requiredRoles };
  if (body.code === 'MFA_REQUIRED') return { kind: 'mfa-required' };
  throw new Error(`απρόσμενη απάντηση συνόρου: ${response.status} ${JSON.stringify(body)}`);
}

const CELLS = ROLES.flatMap((role) => MFA_STATES.flatMap((mfa) => POLICIES.map((policy) => ({ role, mfa, policy }))));

describe('ADR-801 §2.12 — χαρακτηρισμός του συνόρου withAuth (Step 4 · 4b)', () => {
  it('Χ0 — ο πίνακας είναι πλήρης: 6 ρόλοι × 2 MFA × 6 πολιτικές = 72 κελιά', () => {
    expect(CELLS).toHaveLength(ROLES.length * MFA_STATES.length * POLICIES.length);
    expect(CELLS).toHaveLength(72);
  });

  it('Χ1 — παρονομαστής: ο πίνακας ΠΕΡΙΕΧΕΙ και τις τρεις εκβάσεις (αλλιώς δεν κοιτά τίποτα)', () => {
    const kinds = new Set(CELLS.map(({ role, mfa, policy }) => expectedOutcome(role, mfa, policy.options).kind));
    expect([...kinds].sort()).toEqual(['mfa-required', 'passed', 'role-required']);
  });

  it('Χ2 — το ADMINISTRATIVE_ROLES είναι ακριβώς οι δύο διοικητικοί ρόλοι (ADR-801 §2.11)', () => {
    expect([...ADMINISTRATIVE_ROLES].sort()).toEqual(['company_admin', 'super_admin']);
  });

  it.each(CELLS.map((cell) => [`${cell.policy.name} · ρόλος «${cell.role}» · MFA ${cell.mfa}`, cell] as const))(
    'Χ3 — %s',
    async (_label, { role, mfa, policy }) => {
      signIn(role, mfa);
      expect(await observedOutcome(policy.options)).toEqual(expectedOutcome(role, mfa, policy.options));
    },
  );

  it('Χ4 — το ταβάνι κρίνεται ΠΡΙΝ το MFA: ρόλος εκτός + χωρίς MFA ⇒ ROLE_REQUIRED (η πόρτα δεν λέει τι θα χρειαζόταν)', async () => {
    signIn('internal_user', false);
    expect(await observedOutcome({ requiredGlobalRoles: [...ADMINISTRATIVE_ROLES], requireMfa: true }))
      .toEqual({ kind: 'role-required', requiredRoles: [...ADMINISTRATIVE_ROLES] });
  });
});
