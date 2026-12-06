/**
 * @jest-environment node
 */
/**
 * ADR-801 §2.22 — **ΑΓΚΥΡΑ** του `POST`/`DELETE /api/navigation/company`: ο κατάλογος του χώρου ≠ ο κατάλογος της
 * πλατφόρμας, και κανένας μισθωτής δεν αγγίζει καρφίτσα άλλου.
 *
 * Τρέχει τον ΠΡΑΓΜΑΤΙΚΟ route, τον ΠΡΑΓΜΑΤΙΚΟ γραφέα και τον ΠΡΑΓΜΑΤΙΚΟ κριτή εμβέλειας πάνω στο ενιαίο ψεύτικο Firestore.
 * Μόνο το σύνορο (`withAuth`) αντικαθίσταται: περνά το context του test και καταγράφει ΠΟΙΑ δήλωση ρωτήθηκε.
 *
 *   Δ  (εύρημα δ) η διαγραφή σβήνει ΜΟΝΟ μέσα στην εμβέλεια — όχι την ίδια επαφή άλλου χώρου ή της πλατφόρμας.
 *   Ε  (εύρημα ε) ο έλεγχος διπλότυπου κρίνεται ΜΟΝΟ μέσα στην εμβέλεια — ο Β καρφιτσώνει ό,τι έχει ήδη ο Α.
 *   Σ  το νέο έγγραφο φέρει ρητό διακριτή: `platform` για super admin χωρίς εταιρεία, `tenant` + χώρος αλλιώς.
 *   Ι  ιδεμποτία στον ίδιο κατάλογο · ίχνος σε προσθήκη ΚΑΙ διαγραφή · το σύνορο ρωτά ΤΗ δήλωση.
 */

import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import { COLLECTIONS } from '@/config/firestore-collections';
import type { AuthContext, GlobalRole } from '@/lib/auth/types';
import type { RoutePolicy } from '@/lib/auth/route-policy';

const fake = new FakeFirestore();
const NAV = COLLECTIONS.NAVIGATION;

jest.mock('@/lib/firebaseAdmin', () => ({
  getAdminFirestore: () => fake,
}));

let mockCtx: AuthContext;
const mockAskedPolicies: unknown[] = [];
jest.mock('@/lib/auth', () => ({
  ...jest.requireActual<typeof import('@/lib/auth/roles')>('@/lib/auth/roles'),
  withAuth: (handler: (req: unknown, ctx: AuthContext, cache: unknown) => unknown, policy: unknown) => {
    mockAskedPolicies.push(policy);
    return (req: unknown) => handler(req, mockCtx, {});
  },
}));

const mockAudit: { action: string; targetId: string }[] = [];
jest.mock('@/lib/auth/audit', () => ({
  logAuditEvent: async (_ctx: AuthContext, action: string, targetId: string) => {
    mockAudit.push({ action, targetId });
  },
}));

jest.mock('@/lib/middleware/with-rate-limit', () => ({
  withStandardRateLimit: <T>(handler: T): T => handler,
}));

jest.mock('next/server', () => {
  class MockNextResponse {
    readonly status: number;
    private readonly body: unknown;
    constructor(body: unknown, init?: { status?: number }) {
      this.body = body;
      this.status = init?.status ?? 200;
    }
    async json(): Promise<unknown> { return this.body; }
    static json(body: unknown, init?: { status?: number }): MockNextResponse {
      return new MockNextResponse(body, init);
    }
  }
  return { NextResponse: MockNextResponse, NextRequest: class {} };
});

const route = require('../route') as typeof import('../route');

type Reply = { status: number; json: () => Promise<{ data?: Record<string, unknown> } & Record<string, unknown>> };
type Handler = (request: unknown) => Promise<Reply>;
const POST = route.POST as unknown as Handler;
const DELETE = route.DELETE as unknown as Handler;

const A = 'comp_alpha';
const B = 'comp_beta';
const CONTACT = 'cont_shared';

function ctxOf(globalRole: GlobalRole, companyId: string): AuthContext {
  return { uid: `u_${companyId}`, email: 'test@example.invalid', companyId, globalRole, mfaEnrolled: true, isAuthenticated: true };
}

const post = (contactId: string) => POST({ json: async () => ({ contactId }) });
const del = (contactId: string) =>
  DELETE({ nextUrl: new URL(`https://nestorconstruct.gr/api/navigation/company?contactId=${contactId}`) });

type NavDoc = { contactId: string; scope?: string; companyId?: string | null; source?: string };
const pins = () => Object.values(fake.getAllDocs(NAV)) as NavDoc[];

beforeEach(() => {
  fake.reset();
  mockAudit.length = 0;
  mockAskedPolicies.length = 0;
});

describe('Δ — η διαγραφή σβήνει ΜΟΝΟ μέσα στην εμβέλεια', () => {
  it('ο company_admin του Β ΔΕΝ σβήνει την καρφίτσα του Α ούτε της πλατφόρμας', async () => {
    fake.seed(NAV, 'nav_a', { contactId: CONTACT, scope: 'tenant', companyId: A });
    fake.seed(NAV, 'nav_p', { contactId: CONTACT, scope: 'platform', companyId: null });
    fake.seed(NAV, 'nav_b', { contactId: CONTACT, scope: 'tenant', companyId: B });
    mockCtx = ctxOf('company_admin', B);
    await del(CONTACT);
    expect(Object.keys(fake.getAllDocs(NAV)).sort()).toEqual(['nav_a', 'nav_p']);
  });

  it('παλιό έγγραφο χωρίς `scope` κρίνεται με τη συμβατότητα (companyId ⇒ χώρος): ο Β σβήνει το δικό του, όχι του Α', async () => {
    fake.seed(NAV, 'legacy_a', { contactId: CONTACT, companyId: A });
    fake.seed(NAV, 'legacy_b', { contactId: CONTACT, companyId: B });
    mockCtx = ctxOf('company_admin', B);
    await del(CONTACT);
    expect(Object.keys(fake.getAllDocs(NAV))).toEqual(['legacy_a']);
  });

  it('ο super admin χωρίς εταιρεία σβήνει ΜΟΝΟ την καρφίτσα της πλατφόρμας', async () => {
    fake.seed(NAV, 'nav_a', { contactId: CONTACT, scope: 'tenant', companyId: A });
    fake.seed(NAV, 'nav_p', { contactId: CONTACT, scope: 'platform', companyId: null });
    mockCtx = ctxOf('super_admin', 'comp_root');
    await del(CONTACT);
    expect(Object.keys(fake.getAllDocs(NAV))).toEqual(['nav_a']);
  });
});

describe('Ε — ο έλεγχος διπλότυπου κρίνεται ΜΟΝΟ μέσα στην εμβέλεια', () => {
  it('ο Β καρφιτσώνει επαφή που έχει ήδη καρφιτσώσει ο Α', async () => {
    fake.seed(NAV, 'nav_a', { contactId: CONTACT, scope: 'tenant', companyId: A });
    mockCtx = ctxOf('company_admin', B);
    const body = await (await post(CONTACT)).json();
    expect(body.data?.alreadyExists).toBeUndefined();
    expect(pins().filter((pin) => pin.companyId === B)).toHaveLength(1);
  });
});

describe('Σ — ρητός διακριτής σε κάθε νέο έγγραφο', () => {
  it('company_admin ⇒ `tenant` + ο χώρος του', async () => {
    mockCtx = ctxOf('company_admin', A);
    await post(CONTACT);
    expect(pins()).toEqual([expect.objectContaining({ contactId: CONTACT, scope: 'tenant', companyId: A, source: 'manual' })]);
  });

  it('super admin χωρίς εταιρεία ⇒ `platform`, χωρίς χώρο', async () => {
    mockCtx = ctxOf('super_admin', 'comp_root');
    await post(CONTACT);
    expect(pins()).toEqual([expect.objectContaining({ contactId: CONTACT, scope: 'platform', companyId: null })]);
  });

  it('super admin σε ονομασμένη εταιρεία ⇒ ο κατάλογος ΕΚΕΙΝΟΥ του χώρου', async () => {
    mockCtx = { ...ctxOf('super_admin', A), requestedWorkspace: { kind: 'org', companyId: A } } as AuthContext;
    await post(CONTACT);
    expect(pins()).toEqual([expect.objectContaining({ scope: 'tenant', companyId: A })]);
  });
});

describe('Ι — ιδεμποτία, ίχνος, δήλωση', () => {
  it('δεύτερη προσθήκη στον ίδιο κατάλογο ⇒ «υπάρχει», καμία εγγραφή', async () => {
    mockCtx = ctxOf('company_admin', A);
    await post(CONTACT);
    const body = await (await post(CONTACT)).json();
    expect(body.data?.alreadyExists).toBe(true);
    expect(pins()).toHaveLength(1);
  });

  it('ίχνος και στην προσθήκη και στη διαγραφή', async () => {
    mockCtx = ctxOf('company_admin', A);
    await post(CONTACT);
    await del(CONTACT);
    expect(mockAudit).toEqual([
      { action: 'data_created', targetId: CONTACT },
      { action: 'data_deleted', targetId: CONTACT },
    ]);
  });

  it('το σύνορο ρωτά ΤΗ δήλωση `NAVIGATION_COMPANY_WRITE` (ταυτότητα αναφοράς), με ταβάνι ADMINISTRATIVE_ROLES', async () => {
    const policies = jest.requireActual<Record<string, RoutePolicy | undefined>>('@/lib/auth/workspace-route-policies');
    const { ADMINISTRATIVE_ROLES } = jest.requireActual<typeof import('@/lib/auth/roles')>('@/lib/auth/roles');
    mockCtx = ctxOf('company_admin', A);
    await post(CONTACT);
    await del(CONTACT);
    expect(policies.NAVIGATION_COMPANY_WRITE?.requiredGlobalRoles).toBe(ADMINISTRATIVE_ROLES);
    expect(mockAskedPolicies).toEqual([policies.NAVIGATION_COMPANY_WRITE, policies.NAVIGATION_COMPANY_WRITE]);
    expect(mockAskedPolicies[0]).toBe(policies.NAVIGATION_COMPANY_WRITE);
  });
});
