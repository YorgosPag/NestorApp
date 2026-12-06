/**
 * ΑΓΚΥΡΑ ΟΡΘΟΤΗΤΑΣ (ADR-702) — ο super_admin ΜΕΣΑ σε `/o/<εταιρεία>` βλέπει ΜΟΝΟ αυτή την εταιρεία.
 *
 * Γεννήθηκε ως **χαρακτηρισμός** (ADR-801 Κ1′ διαλογή Β): μέτρησε ότι τέσσερις λίστες χωρίς γονέα (dxf-levels ·
 * dxf-dimension-styles · storages · common-spaces) έδιναν στον super_admin **καθολική όψη** ακόμη και μέσα σε χώρο
 * πελάτη, επειδή αποφάσιζαν με χειρόγραφο `if (super_admin)` αντί να ρωτήσουν το SSoT εμβέλειας. Μετά τη θεραπεία
 * (ADR-702 §10) ρωτούν το `resolveTenantListScopeFromUrl` και εφαρμόζουν με το `tenantScopedCollection`, οπότε:
 *
 * | καλών | φίλτρο `companyId` |
 * |---|---|
 * | super_admin μέσα σε `/o/comp_A` | `comp_A` (ο χώρος της διεύθυνσης) |
 * | super_admin χωρίς χώρο | κανένα: η νόμιμη, ρητή καθολική όψη |
 * | super_admin με `?companyId=comp_B` | `comp_B`: το όρισμα της πράξης προηγείται του χώρου |
 * | company_admin | `comp_A`: πάντα ο δικός του χώρος |
 *
 * Οι δύο διαδρομές παιδιών **ενός** έργου (customers · structure) ακολουθούν το **άλλο** δόγμα
 * (`resolveSuperAdminProjectScope`, ADR-356, ADR-702 §6.1): ο χώρος μετρά, το `?companyId=` όχι. Χωρίς χώρο ο
 * super_admin δεν φιλτράρει εταιρεία, αλλά η εμβέλεια μένει το έργο της διεύθυνσης (`where(projectId)`).
 *
 * Ψεύτικο Firestore που **καταγράφει** κάθε ερώτημα (συλλογή + `where`). Τίποτα δεν γράφεται.
 */

import type { NextRequest } from 'next/server';
import type { AuthContext } from '@/lib/auth/types';

// ─── Καταγραφή ερωτημάτων ──────────────────────────────────────────────────────────────────────────────────────────────
interface RecordedQuery {
  readonly collection: string;
  readonly wheres: Array<readonly [string, string, unknown]>;
}
const mockQueries: RecordedQuery[] = [];
/** Έγγραφα που επιστρέφει κάθε συλλογή (ανά όνομα συλλογής). */
const mockFixtures: Record<string, Array<{ id: string; data: Record<string, unknown> }>> = {};

function mockSnapshot(collection: string) {
  const docs = (mockFixtures[collection] ?? []).map((d) => ({ id: d.id, exists: true, data: () => d.data }));
  return { docs, empty: docs.length === 0, size: docs.length, forEach: (fn: (d: unknown) => void) => docs.forEach(fn) };
}

function mockQuery(collection: string): Record<string, unknown> {
  const record: RecordedQuery = { collection, wheres: [] };
  mockQueries.push(record);
  const query: Record<string, unknown> = {
    where: (field: string, op: string, value: unknown) => (record.wheres.push([String(field), op, value]), query),
    orderBy: () => query,
    limit: () => query,
    select: () => query,
    get: async () => mockSnapshot(collection),
    doc: (id: string) => ({
      id,
      get: async () => {
        const found = (mockFixtures[collection] ?? []).find((d) => d.id === id);
        return found
          ? { id, exists: true, data: () => found.data }
          : { id, exists: false, data: () => undefined };
      },
    }),
  };
  return query;
}

jest.mock('@/lib/firebaseAdmin', () => ({
  getAdminFirestore: () => ({ collection: (name: string) => mockQuery(name) }),
  FieldValue: { serverTimestamp: () => 'ts', delete: () => 'del' },
}));

let mockCtx: AuthContext;
jest.mock('@/lib/auth', () => {
  class TenantIsolationError extends Error {
    readonly status = 404;
  }
  return {
    withAuth: (handler: (req: unknown, ctx: AuthContext, cache: unknown) => unknown) =>
      (req: unknown) => handler(req, mockCtx, {}),
    requireProjectInTenant: async () => undefined,
    TenantIsolationError,
    logAuditEvent: async () => undefined,
  };
});
jest.mock('@/lib/middleware/with-rate-limit', () => ({
  withStandardRateLimit: <T>(handler: T): T => handler,
}));
jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ info: () => undefined, warn: () => undefined, error: () => undefined, debug: () => undefined }),
}));

import { COLLECTIONS } from '@/config/firestore-collections';
import { resolveSuperAdminProjectScope } from '@/lib/auth/super-admin-scope';
import { resolveTenantListScope } from '@/lib/auth/tenant-scope';
import { handleListDxfLevels } from '@/app/api/dxf-levels/dxf-levels.handlers';
import { handleListDxfDimStyles } from '@/app/api/dxf-dimension-styles/dxf-dimension-styles.handlers';
import { GET as getStorages } from '@/app/api/storages/route';
import { GET as getCommonSpaces } from '@/app/api/common-spaces/route';
import { GET as getCustomers } from '@/app/api/projects/[projectId]/customers/route';
import { GET as getStructure } from '@/app/api/projects/structure/[projectId]/route';

// ─── Τα τρία πρόσωπα ───────────────────────────────────────────────────────────────────────────────────────────────────
const COMPANY_A = 'comp_A';
const PROJECT_A = 'proj_A';

const base = { uid: 'u_sa', email: 'sa@example.invalid', isAuthenticated: true, mfaEnrolled: true } as const;
/** super_admin που εργάζεται ΜΕΣΑ στο `/o/comp_A` — το ερώτημα της έρευνας. */
const SUPER_IN_ORG = {
  ...base, companyId: COMPANY_A, globalRole: 'super_admin', requestedWorkspace: { kind: 'org', companyId: COMPANY_A },
} as unknown as AuthContext;
/** super_admin χωρίς δηλωμένο χώρο — η νόμιμη καθολική όψη. */
const SUPER_GLOBAL = { ...base, companyId: COMPANY_A, globalRole: 'super_admin' } as unknown as AuthContext;
/** company_admin της comp_A — σύγκριση. */
const COMPANY_ADMIN = { ...base, companyId: COMPANY_A, globalRole: 'company_admin' } as unknown as AuthContext;

function request(url: string): NextRequest {
  return { url, headers: new Headers(), nextUrl: new URL(url) } as unknown as NextRequest;
}

function companyFilterOn(collection: string): unknown[] {
  return mockQueries
    .filter((q) => q.collection === collection)
    .map((q) => q.wheres.find(([field]) => field === 'companyId')?.[2] ?? null);
}

beforeEach(() => {
  mockQueries.length = 0;
  for (const key of Object.keys(mockFixtures)) delete mockFixtures[key];
});

// ─── Η αναφορά: τι λένε τα SSoT για τον ίδιο άνθρωπο ──────────────────────────────────────────────────────────────────
describe('Αναφορά — τα SSoT εμβέλειας για super_admin μέσα σε /o/comp_A', () => {
  it('resolveSuperAdminProjectScope ⇒ φίλτρο comp_A (super-admin-scoped)', () => {
    expect(resolveSuperAdminProjectScope(SUPER_IN_ORG)).toMatchObject({ filterCompanyId: COMPANY_A, mode: 'super-admin-scoped' });
  });
  it('resolveTenantListScope ⇒ company comp_A', () => {
    expect(resolveTenantListScope(SUPER_IN_ORG, null)).toMatchObject({ kind: 'company', companyId: COMPANY_A });
  });
  it('και χωρίς δηλωμένο χώρο ⇒ καθολική όψη (νόμιμη)', () => {
    expect(resolveSuperAdminProjectScope(SUPER_GLOBAL).filterCompanyId).toBeNull();
  });
});

// ─── Οι τέσσερις λίστες χωρίς γονέα ────────────────────────────────────────────────────────────────────────────────────
const COMPANY_B = 'comp_B';

/** [ετικέτα, αναμενόμενο φίλτρο, καλών, query string]. Ίδιος πίνακας για τις τέσσερις λίστες: ένα δόγμα, μία αλήθεια. */
const LIST_CASES = [
  ['super_admin μέσα σε /o/comp_A', COMPANY_A, SUPER_IN_ORG, ''],
  ['super_admin χωρίς χώρο', null, SUPER_GLOBAL, ''],
  ['super_admin με ?companyId=comp_B', COMPANY_B, SUPER_GLOBAL, `?companyId=${COMPANY_B}`],
  ['company_admin', COMPANY_A, COMPANY_ADMIN, ''],
] as const;

describe('ΑΓΚΥΡΑ ADR-702 — λίστες χωρίς γονέα: ο super_admin μέσα σε /o/comp_A βλέπει ΜΟΝΟ comp_A', () => {
  it.each(LIST_CASES)('GET dxf-levels — %s ⇒ φίλτρο companyId = %s', async (_label, expected, ctx, qs) => {
    await handleListDxfLevels(request(`http://x/api/dxf-levels${qs}`), ctx);
    expect(companyFilterOn(COLLECTIONS.DXF_VIEWER_LEVELS)).toEqual([expected]);
  });

  it.each(LIST_CASES)('GET dxf-dimension-styles — %s ⇒ φίλτρο companyId = %s', async (_label, expected, ctx, qs) => {
    await handleListDxfDimStyles(request(`http://x/api/dxf-dimension-styles${qs}`), ctx);
    expect(companyFilterOn(COLLECTIONS.DXF_DIMENSION_STYLES)).toEqual([expected]);
  });

  it.each(LIST_CASES)('GET storages (χωρίς projectId/buildingId) — %s ⇒ φίλτρο companyId = %s', async (_label, expected, ctx, qs) => {
    mockCtx = ctx;
    await (getStorages as unknown as (r: NextRequest) => Promise<unknown>)(request(`http://x/api/storages${qs}`));
    expect(companyFilterOn(COLLECTIONS.STORAGE)).toEqual([expected]);
  });

  it.each(LIST_CASES)('GET common-spaces (χωρίς buildingId) — %s ⇒ φίλτρο companyId = %s', async (_label, expected, ctx, qs) => {
    mockCtx = ctx;
    await (getCommonSpaces as unknown as (r: NextRequest) => Promise<unknown>)(request(`http://x/api/common-spaces${qs}`));
    expect(companyFilterOn(COLLECTIONS.COMMON_SPACES)).toEqual([expected]);
  });
});

// ─── Παιδιά ΕΝΟΣ έργου: δόγμα ADR-356 (`resolveSuperAdminProjectScope`), όχι λίστα περιήγησης ─────────────────────────
/** [ετικέτα, αναμενόμενο φίλτρο, καλών]. Χωρίς `?companyId=`: τα δεδομένα έργου ακολουθούν τον χώρο (ADR-702 §6.1). */
const PROJECT_CASES = [
  ['super_admin μέσα σε /o/comp_A', COMPANY_A, SUPER_IN_ORG],
  ['super_admin χωρίς χώρο', null, SUPER_GLOBAL],
  ['company_admin', COMPANY_A, COMPANY_ADMIN],
] as const;

describe('ΑΓΚΥΡΑ ADR-702 — παιδιά ΕΝΟΣ έργου: ο super_admin μέσα σε /o/comp_A φιλτράρει comp_A (ADR-356)', () => {
  function seedProjectWithOneBuilding(): void {
    mockFixtures[COLLECTIONS.PROJECTS] = [{ id: PROJECT_A, data: { companyId: COMPANY_A, name: 'P' } }];
    mockFixtures[COLLECTIONS.BUILDINGS] = [{ id: 'bld_A', data: { companyId: COMPANY_A, projectId: PROJECT_A } }];
  }
  const segment = { params: Promise.resolve({ projectId: PROJECT_A }) };

  it.each(PROJECT_CASES)('GET projects/[id]/customers — %s ⇒ κτίρια/ακίνητα με φίλτρο companyId = %s', async (_label, expected, ctx) => {
    mockCtx = ctx;
    seedProjectWithOneBuilding();
    await (getCustomers as unknown as (r: NextRequest, s: unknown) => Promise<unknown>)(
      request(`http://x/api/projects/${PROJECT_A}/customers`), { params: Promise.resolve({ projectId: PROJECT_A }) },
    );
    expect(companyFilterOn(COLLECTIONS.BUILDINGS)).toEqual([expected]);
    expect(companyFilterOn(COLLECTIONS.PROPERTIES)).toEqual([expected]);
    // Η εμβέλεια ΔΕΝ είναι ποτέ καθολική: το ερώτημα κτιρίων φιλτράρει πάντα με το έργο της διεύθυνσης.
    const buildings = mockQueries.find((q) => q.collection === COLLECTIONS.BUILDINGS);
    expect(buildings?.wheres.some(([field]) => field === 'projectId')).toBe(true);
  });

  it.each([
    ['super_admin μέσα σε /o/comp_A', ['ct_A'], SUPER_IN_ORG],
    ['super_admin χωρίς χώρο', ['ct_A', 'ct_B'], SUPER_GLOBAL],
    ['company_admin', ['ct_A'], COMPANY_ADMIN],
  ] as const)('GET projects/[id]/customers — %s ⇒ αγοραστές %j (φίλτρο επαφών στη μνήμη)', async (_label, expected, ctx) => {
    mockCtx = ctx;
    seedProjectWithOneBuilding();
    // Δύο πωλημένα ακίνητα· ο αγοραστής του δεύτερου είναι επαφή ΑΛΛΗΣ εταιρείας (ασυνεπές έγγραφο).
    mockFixtures[COLLECTIONS.PROPERTIES] = [
      { id: 'prop_1', data: { companyId: COMPANY_A, buildingId: 'bld_A', status: 'sold', soldTo: 'ct_A' } },
      { id: 'prop_2', data: { companyId: COMPANY_A, buildingId: 'bld_A', status: 'sold', soldTo: 'ct_B' } },
    ];
    mockFixtures[COLLECTIONS.CONTACTS] = [
      { id: 'ct_A', data: { companyId: COMPANY_A, firstName: 'A' } },
      { id: 'ct_B', data: { companyId: COMPANY_B, firstName: 'B' } },
    ];
    const response = (await (getCustomers as unknown as (r: NextRequest, s: unknown) => Promise<Response>)(
      request(`http://x/api/projects/${PROJECT_A}/customers`), { params: Promise.resolve({ projectId: PROJECT_A }) },
    ));
    const body = (await response.json()) as { customers: Array<{ contactId: string }> };
    expect(body.customers.map((c) => c.contactId)).toEqual(expected);
  });

  it.each(PROJECT_CASES)('GET projects/structure/[id] — %s ⇒ κτίρια/μονάδες με φίλτρο companyId = %s', async (_label, expected, ctx) => {
    mockCtx = ctx;
    seedProjectWithOneBuilding();
    await (getStructure as unknown as (r: NextRequest, s: unknown) => Promise<unknown>)(
      request(`http://x/api/projects/structure/${PROJECT_A}`), segment,
    );
    expect(companyFilterOn(COLLECTIONS.BUILDINGS)).toEqual([expected]);
    expect(companyFilterOn(COLLECTIONS.PROPERTIES)).toEqual([expected]);
    const buildings = mockQueries.find((q) => q.collection === COLLECTIONS.BUILDINGS);
    expect(buildings?.wheres.some(([field]) => field === 'projectId')).toBe(true);
  });
});
