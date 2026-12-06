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
 *    στο `BYPASS_ROLES` (§2.21· πριν `ADMINISTRATIVE_ROLES`). Ένα αντίγραφο ίδιας τιμής θα συμφωνούσε σήμερα και θα
 *    απέκλινε σιωπηλά αύριο.
 * Γ. **Θυρίδα cache του bootstrap** (§2.21): πάντα η `scope.cacheSlot` του κριτή εμβέλειας, και κανένας ρόλος δεν
 *    μοιράζεται θυρίδα με άλλον χώρο.
 */

import type { NextRequest } from 'next/server';
import { BYPASS_ROLES } from '@/lib/auth/roles';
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
  // Ο ΠΡΑΓΜΑΤΙΚΟΣ κριτής εμβέλειας: η ομάδα Γ μετρά τη θυρίδα που ΑΥΤΟΣ αποφασίζει.
  resolveSuperAdminProjectScope: (ctx: AuthContext) =>
    jest.requireActual<typeof import('@/lib/auth/super-admin-scope')>('@/lib/auth/super-admin-scope')
      .resolveSuperAdminProjectScope(ctx),
}));
jest.mock('@/lib/middleware/with-rate-limit', () => ({
  withHighRateLimit: <T>(handler: T): T => handler,
  withSensitiveRateLimit: <T>(handler: T): T => handler,
}));
// Θυρίδα bootstrap: το cache απαντά «hit» ⇒ το route επιστρέφει αμέσως, και αρκεί το κλειδί που ζητήθηκε.
const mockBootstrapKeys: string[] = [];
const mockDeletedKeys: string[] = [];
jest.mock('@/lib/cache/enterprise-api-cache', () => ({
  EnterpriseAPICache: {
    getInstance: () => ({
      get: (key: string) => (mockBootstrapKeys.push(key), { companies: [], projects: [] }),
      delete: (key: string) => mockDeletedKeys.push(key),
      set: jest.fn(),
    }),
  },
  CacheHelpers: {
    // Μη κενό ⇒ το route επιστρέφει αμέσως από το cache: αρκεί το κλειδί για να φανεί η ροή.
    getCachedCompanies: (key: string) => {
      mockCacheKeys.push(key);
      return [];
    },
    setCachedCompanies: jest.fn(),
  },
}));
jest.mock('@/lib/firebaseAdmin', () => ({ getAdminFirestore: jest.fn(), getAdminDiagnostics: jest.fn() }));
jest.mock('@/app/api/companies/mapper', () => ({ mapFirestoreToCompanyContact: jest.fn() }));
jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }),
}));
jest.mock('@/services/company/company-name-resolver', () => ({ resolveCompanyDisplayName: jest.fn() }));
jest.mock('@/app/api/projects/bootstrap/bootstrap-helpers', () => ({ mapProjectDocument: jest.fn() }));

import { GET as getCompanies } from '@/app/api/companies/route';
import { GET as getBootstrap } from '@/app/api/projects/bootstrap/route';
import { invalidateProjectCaches } from '@/app/api/projects/_shared/project-cache';
import { fetchCompanies } from '@/app/api/projects/bootstrap/bootstrap-queries';
import { COLLECTIONS } from '@/config/firestore-collections';

/**
 * Ποιος βλέπει τον κατάλογο ΟΛΗΣ της πλατφόρμας. ADR-801 §2.21: **μόνο** ο ρόλος παράκαμψης. Ο company_admin
 * διοικεί ΕΝΑΝ χώρο· ο κατάλογος της πλατφόρμας δεν είναι δικός του (πριν: `true`, κληρονομιά του inline κριτή).
 */
const EXPECTED_ADMIN: Readonly<Record<GlobalRole, boolean>> = {
  super_admin: true,
  company_admin: false,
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
  mockBootstrapKeys.length = 0;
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
  it('η δήλωση δείχνει στο BYPASS_ROLES (όχι αντίγραφο)', () => {
    expect(PLATFORM_COMPANY_DIRECTORY_READ.requiredGlobalRoles).toBe(BYPASS_ROLES);
    expect([...BYPASS_ROLES]).toEqual(['super_admin']);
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

/**
 * Γ — θυρίδα cache του `GET /api/projects/bootstrap` = ΠΑΝΤΑ η `scope.cacheSlot` του κριτή εμβέλειας (ADR-801 §2.21).
 * Πριν: ο company_admin έπαιρνε την κοινή `:admin`, άρα δύο company_admin ΔΙΑΦΟΡΕΤΙΚΩΝ χώρων μοιράζονταν την ίδια
 * απάντηση στο cache: ο δεύτερος διάβαζε τα δεδομένα του πρώτου επί 3 λεπτά (TTL).
 */
const BOOTSTRAP = 'api:projects:bootstrap';

async function bootstrapKeyFor(ctx: AuthContext): Promise<string[]> {
  mockCtx = ctx;
  mockBootstrapKeys.length = 0;
  await getBootstrap({ nextUrl: new URL('http://localhost/api/projects/bootstrap') } as unknown as NextRequest);
  return [...mockBootstrapKeys];
}

describe('Γ — θυρίδα bootstrap ανά ρόλο, από τον κριτή εμβέλειας', () => {
  const EXPECTED_SLOT: Readonly<Record<GlobalRole, string>> = {
    super_admin: `${BOOTSTRAP}:all`,
    company_admin: `${BOOTSTRAP}:tenant:${COMPANY_ID}`,
    internal_user: `${BOOTSTRAP}:tenant:${COMPANY_ID}`,
    external_user: `${BOOTSTRAP}:tenant:${COMPANY_ID}`,
  };

  it.each(GLOBAL_ROLES)('%s → η θυρίδα του κριτή', async (role) => {
    expect(await bootstrapKeyFor(ctxFor(role, true))).toEqual([EXPECTED_SLOT[role]]);
  });

  it('super_admin σε ονομασμένη εταιρεία → :super:<id>', async () => {
    const ctx: AuthContext = { ...ctxFor('super_admin', true), superAdminOverride: true };
    expect(await bootstrapKeyFor(ctx)).toEqual([`${BOOTSTRAP}:super:${COMPANY_ID}`]);
  });

  it('δύο company_admin ΔΙΑΦΟΡΕΤΙΚΩΝ χώρων ΔΕΝ μοιράζονται θυρίδα', async () => {
    const [a] = await bootstrapKeyFor({ ...ctxFor('company_admin', true), companyId: 'comp_a' });
    const [b] = await bootstrapKeyFor({ ...ctxFor('company_admin', true), companyId: 'comp_b' });
    expect(a).toBeDefined();
    expect(a).not.toBe(b);
  });
});

/**
 * Δ — ό,τι γράφει το bootstrap και μπορεί να περιέχει έργα του χώρου X, το σβήνει το `invalidateProjectCaches(X)`.
 * Η θυρίδα ΜΕΤΡΙΕΤΑΙ από τη διαδρομή (όχι αντιγράφεται εδώ): αν αλλάξει ο κριτής εμβέλειας, το test ακολουθεί.
 * Πριν (§2.21): σβηνόταν το `:admin`, που ήταν του company_admin. Η καθολική `:all` του super_admin και η `:super:X`
 * δεν σβήνονταν ποτέ ⇒ έργο που έσβησε «επέστρεφε» μέχρι το TTL.
 */
describe('Δ — η ακύρωση μετά από γραφή σβήνει ΚΑΘΕ θυρίδα bootstrap που βλέπει τον χώρο', () => {
  const VIEWERS_OF_X: ReadonlyArray<readonly [string, AuthContext]> = [
    ['tenant του X', ctxFor('company_admin', true)],
    ['super_admin καθολικός', ctxFor('super_admin', true)],
    ['super_admin μέσα στο X', { ...ctxFor('super_admin', true), superAdminOverride: true }],
  ];

  it.each(VIEWERS_OF_X)('%s', async (_label, ctx) => {
    const [slot] = await bootstrapKeyFor(ctx);
    mockDeletedKeys.length = 0;
    invalidateProjectCaches(COMPANY_ID);
    expect(slot).toBeDefined();
    expect(mockDeletedKeys).toContain(slot);
  });
});
