/**
 * @jest-environment node
 */
/**
 * ADR-801 §2.13 — ΤΟ ΤΑΒΑΝΙ ΤΗΣ ΑΝΑΘΕΣΗΣ ΡΟΛΟΥ στην πόρτα `POST /api/admin/set-user-claims`.
 *
 * Η πόρτα δηλώνει `permissions: 'users:users:manage'`, που τη δίνει ο κατάλογος και στον
 * `company_admin`. Μέχρι τώρα ο ΜΟΝΟΣ έλεγχος για εκείνον ήταν «ίδιο `companyId` στο σώμα».
 * Άρα μπορούσε να αναθέσει `super_admin`, ρητά permissions που ο ίδιος δεν έχει, και να
 * «τραβήξει» χρήστη άλλου χώρου. Πρότυπο: Google Workspace (μόνο ο super admin αναθέτει
 * δικαιώματα διαχειριστή), Atlassian/Figma (ο διαχειριστής οργανισμού εγκρίνει μόνο στον
 * δικό του χώρο). Αντι-παράδειγμα: Odoo «Access Rights → Settings».
 *
 * Ο handler καλείται απευθείας: η πόρτα (`withAuth`) έχει ήδη αφήσει τον `company_admin`
 * να περάσει, και αυτό ακριβώς είναι το ζητούμενο — τι κάνει ο handler ΜΕΤΑ.
 */

import { NextRequest } from 'next/server';

import type { AuthContext, GlobalRole, PermissionId } from '@/lib/auth/types';

// ── mocks ───────────────────────────────────────────────────────────────────

const mockSetClaims = jest.fn(async () => undefined);
const mockPreviousClaims = new Map<string, Record<string, unknown>>();

jest.mock('@/lib/auth', () => {
  const types = jest.requireActual('@/lib/auth/types');
  return {
    withAuth: jest.fn(),
    isValidGlobalRole: types.isValidGlobalRole,
    isValidPermission: types.isValidPermission,
    GLOBAL_ROLES: types.GLOBAL_ROLES,
    logClaimsUpdated: jest.fn(async () => undefined),
    extractRequestMetadata: jest.fn(() => ({})),
  };
});

jest.mock('@/lib/firebaseAdmin', () => {
  const docRef = {
    get: async () => ({ exists: true, data: () => ({}) }),
    set: async () => undefined,
    update: async () => undefined,
  };
  return {
    getAdminAuth: () => ({
      getUser: async (uid: string) => ({
        email: `${uid}@example.test`,
        customClaims: mockPreviousClaims.get(uid) ?? {},
      }),
    }),
    getAdminFirestore: () => ({ collection: () => ({ doc: () => docRef }) }),
  };
});

jest.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'ts' },
}));
jest.mock('@/lib/auth/set-claims-with-mirror', () => ({
  setClaimsWithMirror: (...args: unknown[]) => mockSetClaims(...(args as [])),
}));
jest.mock('@/lib/workspace/grant-membership', () => ({
  grantWorkspaceMembership: jest.fn(async () => true),
  recordMembershipGrantAudit: jest.fn(async () => undefined),
}));
jest.mock('@/server/auth/workspace-access-request', () => ({
  decideAccessRequest: jest.fn(async () => ({ kind: 'none' })),
}));
jest.mock('@/server/auth/workspace-access-decision-notice', () => ({
  notifyAccessDecision: jest.fn(async () => undefined),
}));

// eslint-disable-next-line import/first
import { handleSetUserClaims } from '../claims-handler';
// eslint-disable-next-line import/first
import { getRolePermissions } from '@/lib/auth/roles';
// eslint-disable-next-line import/first
import { PERMISSIONS } from '@/lib/auth/types';
// eslint-disable-next-line import/first
import { decideRoleGrant } from '@/lib/auth/role-grant';

// ── βοηθοί ──────────────────────────────────────────────────────────────────

const OWN = 'comp_own';
const OTHER = 'comp_other';

function callerCtx(globalRole: GlobalRole): AuthContext {
  return {
    uid: `caller_${globalRole}`,
    email: `${globalRole}@example.test`,
    companyId: OWN,
    globalRole,
    mfaEnrolled: true,
    isAuthenticated: true,
  } as unknown as AuthContext;
}

function requestFor(body: Record<string, unknown>): NextRequest {
  return new NextRequest('http://localhost/api/admin/set-user-claims', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

async function attempt(caller: GlobalRole, body: Record<string, unknown>): Promise<number> {
  const res = await handleSetUserClaims(requestFor(body), callerCtx(caller));
  return res.status;
}

/** Ένα έγκυρο permission που ο `company_admin` ΔΕΝ έχει — από τον κατάλογο, ποτέ καρφωμένο. */
function permissionBeyond(role: GlobalRole): PermissionId {
  const held = new Set(getRolePermissions(role));
  const beyond = (Object.keys(PERMISSIONS) as PermissionId[]).find((p) => !held.has(p));
  if (beyond === undefined) throw new Error(`ο ${role} έχει ΚΑΘΕ permission — η άγκυρα θα ήταν ψεύτικη`);
  return beyond;
}

const pending = (uid: string) => ({ uid, email: `${uid}@example.test`, companyId: OWN });

beforeEach(() => {
  mockSetClaims.mockClear();
  mockPreviousClaims.clear();
});

// ── Ε — η κλιμάκωση κλείνει ────────────────────────────────────────────────

describe('ADR-801 §2.13 — ο company_admin ΔΕΝ αναθέτει πάνω από το ταβάνι του', () => {
  it('Ε1 — company_admin → `super_admin` ⇒ 403, και ΚΑΝΕΝΑ claim δεν γράφεται', async () => {
    expect(await attempt('company_admin', { ...pending('u1'), globalRole: 'super_admin' })).toBe(403);
    expect(mockSetClaims).not.toHaveBeenCalled();
  });

  it('Ε1β — …ούτε ΙΣΟ ρόλο (`company_admin`): μόνο αυστηρά κάτω από τον εγκρίνοντα', async () => {
    expect(await attempt('company_admin', { ...pending('u1b'), globalRole: 'company_admin' })).toBe(403);
    expect(mockSetClaims).not.toHaveBeenCalled();
  });

  it('Ε2 — ρητό permission που ο ίδιος ΔΕΝ έχει ⇒ 403', async () => {
    const beyond = permissionBeyond('company_admin');
    const status = await attempt('company_admin', {
      ...pending('u2'), globalRole: 'internal_user', permissions: [beyond],
    });
    expect(status).toBe(403);
    expect(mockSetClaims).not.toHaveBeenCalled();
  });

  it('Ε3 — στόχος που ανήκει ΗΔΗ σε άλλο χώρο ⇒ 403 (δεν «τραβιέται»)', async () => {
    mockPreviousClaims.set('u3', { companyId: OTHER, globalRole: 'internal_user' });
    expect(await attempt('company_admin', { ...pending('u3'), globalRole: 'internal_user' })).toBe(403);
    expect(mockSetClaims).not.toHaveBeenCalled();
  });

  it('Ε4 — σώμα που ζητά ΞΕΝΟ χώρο ⇒ 403 (ο παλιός έλεγχος, τώρα από τον κριτή + SSoT ιδιοκτησίας)', async () => {
    const status = await attempt('company_admin', { ...pending('u4'), companyId: OTHER, globalRole: 'internal_user' });
    expect(status).toBe(403);
    expect(mockSetClaims).not.toHaveBeenCalled();
  });

  it('Ε5 — ΚΕΝΟ ΖΕΥΓΟΣ (ADR-742): εγκρίνων χωρίς χώρο + σώμα χωρίς χώρο ⇒ ΑΠΟΡΡΙΨΗ, ποτέ «ταιριάζουν»', () => {
    // Άγκυρα κάλυψης `lib/auth/role-grant.ts`: μια χειρόγραφη `===` θα έλεγε '' === '' ⇒ granted.
    const verdict = decideRoleGrant(
      { globalRole: 'company_admin', companyId: '' },
      { role: 'internal_user', companyId: '' },
    );
    expect(verdict.kind).toBe('denied-foreign-workspace');
  });
});

// ── Ν — ο παρονομαστής: η νόμιμη δουλειά ΔΕΝ σπάει ─────────────────────────

describe('ADR-801 §2.13 — παρονομαστής', () => {
  it('Ν1 — company_admin εγκρίνει ΕΚΚΡΕΜΗ χρήστη ως `internal_user` ⇒ 200', async () => {
    expect(await attempt('company_admin', { ...pending('n1'), globalRole: 'internal_user' })).toBe(200);
    expect(mockSetClaims).toHaveBeenCalledTimes(1);
  });

  it('Ν2 — …και μέλος του ΙΔΙΟΥ χώρου, με permission που ΕΧΕΙ ο ίδιος ⇒ 200', async () => {
    mockPreviousClaims.set('n2', { companyId: OWN, globalRole: 'external_user' });
    const held = getRolePermissions('company_admin')[0];
    const status = await attempt('company_admin', {
      ...pending('n2'), globalRole: 'internal_user', permissions: [held],
    });
    expect(status).toBe(200);
  });

  it('Ν3 — ο super_admin (πλατφόρμα) αναθέτει και `super_admin` ⇒ 200', async () => {
    expect(await attempt('super_admin', { ...pending('n3'), globalRole: 'super_admin' })).toBe(200);
  });
});
