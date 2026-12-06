/**
 * @jest-environment node
 */
/**
 * ADR-801 §2.16 — **ΑΓΚΥΡΑ** της ροής «κατάλογος όλης της πλατφόρμας ή μόνο ο χώρος» (CHECK 3.68 Κ1 5 → 3).
 *
 * Α. **Χαρακτηρισμός**: πίνακας **αναμενόμενων τιμών**, αντιγραμμένος από την παλιά
 *    `ctx.globalRole === 'super_admin' || ctx.globalRole === 'company_admin'`. ΟΧΙ σύγκριση με τον κριτή (μάθημα §2.12).
 *    Ελέγχεται η **ροή που παρατηρείται**: κλειδί cache στο `GET /api/companies`, πρώτη συλλογή στο `fetchCompanies`.
 * Β. **Ταυτότητα αναφοράς** (`toBe`): και οι δύο τοποθεσίες ρωτούν τον κριτή με ΤΗΝ ΙΔΙΑ σταθερά, και η σταθερά δείχνει
 *    στο `ADMINISTRATIVE_ROLES`. Ένα αντίγραφο ίδιας τιμής θα συμφωνούσε σήμερα και θα απέκλινε σιωπηλά αύριο.
 */

import type { NextRequest } from 'next/server';
import { ADMINISTRATIVE_ROLES } from '@/lib/auth/roles';
import { GLOBAL_ROLES, type AuthContext, type GlobalRole } from '@/lib/auth/types';
import { PLATFORM_COMPANY_DIRECTORY_READ } from '@/lib/auth/workspace-route-policies';
import type { RoutePolicy } from '@/lib/auth/route-policy-ceiling';

// ─── Κατάσκοπος του κριτή: περνά την κλήση στον πραγματικό, κρατά ΠΟΙΑ δήλωση ρωτήθηκε ───────────────────────────
const mockAskedPolicies: RoutePolicy[] = [];
jest.mock('@/lib/auth/route-policy-ceiling', () => {
  const actual = jest.requireActual<typeof import('@/lib/auth/route-policy-ceiling')>('@/lib/auth/route-policy-ceiling');
  return {
    ...actual,
    decideBoundaryCeiling: (...args: Parameters<typeof actual.decideBoundaryCeiling>) => {
      mockAskedPolicies.push(args[1]);
      return actual.decideBoundaryCeiling(...args);
    },
  };
});

// ─── GET /api/companies: το withAuth περνά το context του test, το cache καταγράφει το κλειδί ───────────────────
let mockCtx: AuthContext;
const mockCacheKeys: string[] = [];
jest.mock('@/lib/auth', () => ({
  withAuth: (handler: (req: unknown, ctx: AuthContext, cache: unknown) => unknown) =>
    (req: unknown) => handler(req, mockCtx, {}),
  resolveSuperAdminProjectScope: () => ({ filterCompanyId: null, cacheSlot: 'all', mode: 'not-scoped' }),
}));
jest.mock('@/lib/middleware/with-rate-limit', () => ({ withHighRateLimit: <T>(handler: T): T => handler }));
jest.mock('@/lib/cache/enterprise-api-cache', () => ({
  CacheHelpers: {
    // Μη κενό ⇒ το route επιστρέφει αμέσως από το cache: αρκεί το κλειδί για να φανεί η ροή.
    getCachedCompanies: (key: string) => {
      mockCacheKeys.push(key);
      return [];
    },
    setCachedCompanies: jest.fn(),
  },
}));
jest.mock('@/lib/firebaseAdmin', () => ({ getAdminFirestore: jest.fn() }));
jest.mock('@/app/api/companies/mapper', () => ({ mapFirestoreToCompanyContact: jest.fn() }));
jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }),
}));
jest.mock('@/services/company/company-name-resolver', () => ({ resolveCompanyDisplayName: jest.fn() }));
jest.mock('@/app/api/projects/bootstrap/bootstrap-helpers', () => ({ mapProjectDocument: jest.fn() }));

import { GET as getCompanies } from '@/app/api/companies/route';
import { fetchCompanies } from '@/app/api/projects/bootstrap/bootstrap-queries';
import { COLLECTIONS } from '@/config/firestore-collections';

/** Η παλιά συμπεριφορά: ποιος βλέπει τον κατάλογο ΟΛΗΣ της πλατφόρμας. ΔΕΝ πρέπει να αλλάξει. */
const EXPECTED_ADMIN: Readonly<Record<GlobalRole, boolean>> = {
  super_admin: true,
  company_admin: true,
  internal_user: false,
  external_user: false,
};

const COMPANY_ID = 'comp_test';

function ctxFor(globalRole: GlobalRole, mfaEnrolled: boolean): AuthContext {
  return { uid: 'u_test', email: 'test@example.invalid', companyId: COMPANY_ID, globalRole, mfaEnrolled, isAuthenticated: true };
}

/** Ψεύτικο Firestore: καταγράφει τη σειρά των συλλογών· κάθε ανάγνωση είναι κενή. */
function recordingDb(): { db: FirebaseFirestore.Firestore; collections: string[] } {
  const collections: string[] = [];
  const empty = { empty: true, exists: false, docs: [] };
  const queryable = {
    get: async () => empty,
    doc: () => ({ get: async () => empty }),
    where: () => queryable,
  };
  const db = { collection: (name: string) => (collections.push(name), queryable) };
  return { db: db as unknown as FirebaseFirestore.Firestore, collections };
}

const ROLE_CASES = GLOBAL_ROLES.flatMap((role) => [true, false].map((mfa) => [role, mfa, EXPECTED_ADMIN[role]] as const));

beforeEach(() => {
  mockAskedPolicies.length = 0;
  mockCacheKeys.length = 0;
});

describe('Α — ίδια ροή ανά GLOBAL_ROLE (πίνακας αναμενόμενων τιμών)', () => {
  it('ο πίνακας καλύπτει ΚΑΘΕ GLOBAL_ROLE', () => {
    expect(Object.keys(EXPECTED_ADMIN).sort()).toEqual([...GLOBAL_ROLES].sort());
  });

  it.each(ROLE_CASES)('GET /api/companies — %s (mfa=%s) → admin=%s', async (role, mfa, admin) => {
    mockCtx = ctxFor(role, mfa);
    const req = { nextUrl: new URL('http://localhost/api/companies') } as unknown as NextRequest;
    await getCompanies(req);
    expect(mockCacheKeys).toEqual([admin ? 'companies:admin' : `companies:tenant:${COMPANY_ID}`]);
  });

  it.each(ROLE_CASES)('fetchCompanies — %s (mfa=%s) → admin=%s', async (role, mfa, admin) => {
    const { db, collections } = recordingDb();
    await fetchCompanies(db, ctxFor(role, mfa));
    expect(collections[0]).toBe(admin ? COLLECTIONS.NAVIGATION : COLLECTIONS.COMPANIES);
  });
});

describe('Β — μία δήλωση, ταυτότητα αναφοράς', () => {
  it('η δήλωση δείχνει στο ADMINISTRATIVE_ROLES (όχι αντίγραφο)', () => {
    expect(PLATFORM_COMPANY_DIRECTORY_READ.requiredGlobalRoles).toBe(ADMINISTRATIVE_ROLES);
    expect([...ADMINISTRATIVE_ROLES].sort()).toEqual(['company_admin', 'super_admin']);
  });

  it('GET /api/companies ρωτά τον κριτή με ΤΗ δήλωση', async () => {
    mockCtx = ctxFor('internal_user', true);
    await getCompanies({ nextUrl: new URL('http://localhost/api/companies') } as unknown as NextRequest);
    expect(mockAskedPolicies).toHaveLength(1);
    expect(mockAskedPolicies[0]).toBe(PLATFORM_COMPANY_DIRECTORY_READ);
  });

  it('fetchCompanies ρωτά τον κριτή με ΤΗ δήλωση', async () => {
    await fetchCompanies(recordingDb().db, ctxFor('internal_user', true));
    expect(mockAskedPolicies).toHaveLength(1);
    expect(mockAskedPolicies[0]).toBe(PLATFORM_COMPANY_DIRECTORY_READ);
  });
});
