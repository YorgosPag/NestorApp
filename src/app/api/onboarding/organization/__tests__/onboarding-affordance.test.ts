/**
 * @jest-environment node
 */
/**
 * ADR-801 §2.17 — **ΑΓΚΥΡΑ** του onboarding οργάνωσης (CHECK 3.68 Κ1 3 → 2).
 *
 * Α. **Χαρακτηρισμός** του GET: πίνακας **αναμενόμενων τιμών**, αντιγραμμένος από την παλιά
 *    `ctx.globalRole === 'company_admin' || ctx.globalRole === 'super_admin'`. ΟΧΙ σύγκριση με τον κριτή (μάθημα §2.12).
 * Β. **Ταυτότητα αναφοράς** (`toBe`): το POST δηλώνει στο `withAuth` ΤΗ σταθερά, το GET ρωτά το `affordanceOf` με ΤΗ
 *    σταθερά, και η σταθερά δείχνει στο `ADMINISTRATIVE_ROLES`. Πόρτα και banner αλλάζουν μαζί ή καθόλου.
 */

import type { NextRequest } from 'next/server';
import { ADMINISTRATIVE_ROLES } from '@/lib/auth/roles';
import { GLOBAL_ROLES, type AuthContext, type GlobalRole } from '@/lib/auth/types';
import { ORGANIZATION_ONBOARDING_WRITE } from '@/lib/auth/workspace-route-policies';
import type { RoutePolicy } from '@/lib/auth/route-policy-ceiling';

const DECLARED = Symbol.for('declaredPolicy');

jest.mock('server-only', () => ({}));

// ─── Κατάσκοπος του affordanceOf: περνά στον πραγματικό, κρατά ΠΟΙΑ δήλωση ρωτήθηκε ─────────────────────────────
const mockAskedPolicies: RoutePolicy[] = [];
jest.mock('@/lib/auth/route-policy', () => {
  const actual = jest.requireActual<typeof import('@/lib/auth/route-policy')>('@/lib/auth/route-policy');
  return {
    ...actual,
    affordanceOf: (...args: Parameters<typeof actual.affordanceOf>) => {
      mockAskedPolicies.push(args[1]);
      return actual.affordanceOf(...args);
    },
  };
});
// Η δήλωση δεν έχει `permissions` ⇒ το Step 5 δεν πρέπει να ρωτηθεί ποτέ.
jest.mock('@/lib/auth/permissions', () => ({
  ...jest.requireActual('@/lib/auth/permissions'),
  checkPermission: () => {
    throw new Error('checkPermission δεν πρέπει να κληθεί: η δήλωση δεν έχει permissions');
  },
}));

// ─── withAuth: περνά το context του test και κρατά τη δήλωση της πόρτας ──────────────────────────────────────────
let mockCtx: AuthContext;
jest.mock('@/lib/auth', () => ({
  withAuth: (handler: (req: unknown, ctx: AuthContext, cache: unknown) => unknown, options?: unknown) =>
    Object.assign((req: unknown) => handler(req, mockCtx, new Map()), { [Symbol.for('declaredPolicy')]: options }),
}));
jest.mock('@/lib/middleware/with-rate-limit', () => ({ withStandardRateLimit: <T>(handler: T): T => handler }));

const STATE = { status: 'pending' };
jest.mock('@/services/onboarding/onboarding-state-service', () => ({
  getOnboardingState: async () => ({ status: 'pending' }),
  markSkipped: jest.fn(),
  markCompleted: jest.fn(),
}));
jest.mock('@/services/org-structure/org-structure-repository', () => ({ saveOrgStructure: jest.fn() }));
jest.mock('@/services/enterprise-id.service', () => ({ generateOrgDepartmentId: jest.fn() }));

/** Η παλιά συμπεριφορά: σε ποιον δίνει το GET την κατάσταση (και άρα το banner). ΔΕΝ πρέπει να αλλάξει. */
const EXPECTED_STATE: Readonly<Record<GlobalRole, boolean>> = {
  super_admin: true,
  company_admin: true,
  internal_user: false,
  external_user: false,
};

function ctxFor(globalRole: GlobalRole, mfaEnrolled: boolean): AuthContext {
  return { uid: 'u_test', email: 'test@example.invalid', companyId: 'comp_test', globalRole, mfaEnrolled, isAuthenticated: true };
}

type Route = typeof import('@/app/api/onboarding/organization/route');
const route = (): Route => jest.requireActual<Route>('@/app/api/onboarding/organization/route');
const request = {} as NextRequest;

beforeEach(() => {
  mockAskedPolicies.length = 0;
});

describe('Α — GET: ίδια απάντηση ανά GLOBAL_ROLE (πίνακας αναμενόμενων τιμών)', () => {
  it('ο πίνακας καλύπτει ΚΑΘΕ GLOBAL_ROLE', () => {
    expect(Object.keys(EXPECTED_STATE).sort()).toEqual([...GLOBAL_ROLES].sort());
  });

  const cases = GLOBAL_ROLES.flatMap((role) => [true, false].map((mfa) => [role, mfa, EXPECTED_STATE[role]] as const));

  it.each(cases)('%s (mfa=%s) → παίρνει κατάσταση: %s', async (role, mfa, getsState) => {
    mockCtx = ctxFor(role, mfa);
    const res = await route().GET(request);
    expect(await res.json()).toEqual({ state: getsState ? STATE : null });
  });
});

describe('Β — μία δήλωση, ταυτότητα αναφοράς', () => {
  it('η δήλωση δείχνει στο ADMINISTRATIVE_ROLES (όχι αντίγραφο)', () => {
    expect(ORGANIZATION_ONBOARDING_WRITE.requiredGlobalRoles).toBe(ADMINISTRATIVE_ROLES);
  });

  it('POST δηλώνει στο withAuth ΤΗ σταθερά', async () => {
    // Η πόρτα χτίζεται μέσα στο αίτημα: κάνουμε κατάσκοπο το withAuth μόνο για αυτή την κλήση.
    const auth = jest.requireMock<{ withAuth: (...a: unknown[]) => unknown }>('@/lib/auth');
    const original = auth.withAuth;
    const declared: unknown[] = [];
    auth.withAuth = (...a: unknown[]) => {
      const door = original(...a) as Record<symbol, unknown>;
      declared.push(door[DECLARED]);
      return door;
    };
    try {
      mockCtx = ctxFor('company_admin', true);
      await route().POST({ json: async () => ({ action: 'skip' }) } as unknown as NextRequest);
    } finally {
      auth.withAuth = original;
    }
    expect(declared).toHaveLength(1);
    expect(declared[0]).toBe(ORGANIZATION_ONBOARDING_WRITE);
  });

  it('GET ρωτά το affordanceOf με ΤΗ σταθερά', async () => {
    mockCtx = ctxFor('internal_user', true);
    await route().GET(request);
    expect(mockAskedPolicies).toHaveLength(1);
    expect(mockAskedPolicies[0]).toBe(ORGANIZATION_ONBOARDING_WRITE);
  });
});
