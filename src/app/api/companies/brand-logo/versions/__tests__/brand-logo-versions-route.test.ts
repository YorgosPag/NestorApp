/**
 * @jest-environment node
 *
 * ADR-951 §4.4 — **το route του ιστορικού λογοτύπου**: ανάγνωση από κάθε μέλος με `canEdit` από το ΙΔΙΟ ταβάνι ·
 * επαναφορά ΜΟΝΟ από `ADMINISTRATIVE_ROLES` · σώμα `.strict()` · κάθε έκβαση του γραφέα στο σωστό status · η επαναφορά
 * απαντά με την όψη του `GET`.
 */

jest.mock('next/server', () =>
  jest.requireActual<typeof import('@/test-utils/next-response-json-mock')>('@/test-utils/next-response-json-mock')
    .nextServerJsonMock(),
);

jest.mock('@/lib/middleware/with-rate-limit', () => ({
  withStandardRateLimit: <T>(h: T) => h,
  withSensitiveRateLimit: <T>(h: T) => h,
}));

var authCtx = { uid: 'u_admin', companyId: 'comp_a', email: 'admin@example.com', globalRole: 'admin', isAuthenticated: true as const };

jest.mock('@/lib/auth', () => ({
  ADMINISTRATIVE_ROLES: jest.requireActual('@/lib/auth/roles').ADMINISTRATIVE_ROLES,
  withAuth: (callback: (...args: unknown[]) => Promise<unknown>, options?: { requiredGlobalRoles?: readonly string[] }) =>
    async (request: unknown) => {
      if (options?.requiredGlobalRoles && !options.requiredGlobalRoles.includes(authCtx.globalRole)) {
        return { status: 403, json: async () => ({ success: false, error: 'Forbidden' }) };
      }
      return callback(request, authCtx, { cache: true });
    },
}));

var versions = { list: jest.fn(), restore: jest.fn() };
jest.mock('@/server/company/brand-logo-versions.server', () => ({
  listBrandLogoVersions: (...a: unknown[]) => versions.list(...a),
  restoreBrandLogoVersion: (...a: unknown[]) => versions.restore(...a),
}));

import type { NextRequest } from 'next/server';
import { ADMINISTRATIVE_ROLES } from '@/lib/auth/roles';
import { GET, POST } from '../route';

interface Envelope {
  readonly status: number;
  readonly json: () => Promise<Record<string, unknown>>;
}

const req = (body?: unknown): NextRequest =>
  ({ json: async () => (body === undefined ? Promise.reject(new Error('no body')) : body) }) as unknown as NextRequest;

const call = async (handler: unknown, body?: unknown): Promise<Envelope> =>
  (handler as (r: NextRequest) => Promise<Envelope>)(req(body));

const READ = { kind: 'present', currentFileId: 'file_new', versions: [] };

beforeEach(() => {
  jest.clearAllMocks();
  authCtx.globalRole = ADMINISTRATIVE_ROLES[0];
  versions.list.mockResolvedValue(READ);
});

describe('Ι — ιστορικό', () => {
  it('Ι1 GET: μέλος χωρίς διοικητικό ρόλο διαβάζει, με canEdit:false', async () => {
    authCtx.globalRole = 'internal_user';
    const res = await call(GET);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ currentFileId: 'file_new', versions: [], canEdit: false });
  });

  it('Ι2 GET: απών χώρος ⇒ 404', async () => {
    versions.list.mockResolvedValue({ kind: 'absent' });
    expect((await call(GET)).status).toBe(404);
  });

  it('Ι3 POST: μη διαχειριστής ⇒ 403, ο γραφέας δεν καλείται', async () => {
    authCtx.globalRole = 'internal_user';
    expect((await call(POST, { fileId: 'file_old' })).status).toBe(403);
    expect(versions.restore).not.toHaveBeenCalled();
  });

  it.each([
    ['χωρίς σώμα', undefined],
    ['χωρίς fileId', {}],
    ['άγνωστο πεδίο', { fileId: 'file_old', extra: 1 }],
  ])('Ι4 POST %s ⇒ 400', async (_label, body) => {
    expect((await call(POST, body)).status).toBe(400);
    expect(versions.restore).not.toHaveBeenCalled();
  });

  it.each([
    ['restored', { kind: 'restored', brandLogo: {} }, 200],
    ['unchanged', { kind: 'unchanged' }, 200],
    ['not-found', { kind: 'not-found' }, 404],
    ['absent', { kind: 'absent' }, 404],
    ['unavailable', { kind: 'unavailable' }, 409],
  ])('Ι5 POST ⇒ %s ⇒ %s', async (_label, outcome, status) => {
    versions.restore.mockResolvedValue(outcome);
    const res = await call(POST, { fileId: 'file_old' });
    expect(res.status).toBe(status);
    if (status === 200) expect(await res.json()).toEqual({ currentFileId: 'file_new', versions: [], canEdit: true });
  });

  /** ADR-801 §2.12 — η οθόνη δεν δείχνει κουμπί που η πόρτα θα αρνηθεί, ούτε κρύβει κουμπί που θα άφηνε. */
  it.each(['super_admin', 'company_admin', 'internal_user', 'external_user', 'admin', ''])(
    'Ι7 canEdit του GET ≡ απόφαση της πόρτας του POST · ρόλος «%s»',
    async (role) => {
      authCtx.globalRole = role;
      versions.restore.mockResolvedValue({ kind: 'unchanged' });
      const canEdit = (await (await call(GET)).json()).canEdit;
      const doorOpens = (await call(POST, { fileId: 'file_old' })).status !== 403;
      expect(canEdit).toBe(doorOpens);
    },
  );

  it('Ι6 POST περνά χώρο, fileId και φορέα στον γραφέα', async () => {
    versions.restore.mockResolvedValue({ kind: 'unchanged' });
    await call(POST, { fileId: ' file_old ' });
    expect(versions.restore).toHaveBeenCalledWith('comp_a', 'file_old', expect.objectContaining({ uid: 'u_admin' }));
  });
});
