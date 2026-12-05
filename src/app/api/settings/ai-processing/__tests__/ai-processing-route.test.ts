/**
 * @jest-environment node
 *
 * ADR-929 Δ15 #1 · ADR-801 §2.12 — `GET` / `PUT /api/settings/ai-processing`: κάθε μέλος διαβάζει την κατάσταση των
 * σκοπών· αλλάζει ΜΟΝΟ η δήλωση `AI_PROCESSING_WRITE` (403 αλλιώς) · το `canEdit` του `GET` ρωτά την ΙΔΙΑ δήλωση με
 * την πόρτα του `PUT`, ώστε η οθόνη να μη δείχνει διακόπτη που ο server θα αρνηθεί.
 * ⚠️ Το 401 (ανώνυμος) και το MFA τα κρίνει ο ίδιος ο `withAuth`, με δική του σουίτα — εδώ ο φρουρός σέβεται τον
 *    ΔΗΛΩΜΕΝΟ ρόλο.
 */

jest.mock('next/server', () =>
  jest.requireActual<typeof import('@/test-utils/next-response-json-mock')>('@/test-utils/next-response-json-mock')
    .nextServerJsonMock(),
);

jest.mock('@/lib/middleware/with-rate-limit', () => ({ withStandardRateLimit: <T>(h: T) => h }));

jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() }),
}));

var authCtx = { uid: 'u_admin', companyId: 'comp_a', email: 'admin@example.com', globalRole: 'company_admin', isAuthenticated: true as const };

/** Ο φρουρός τιμά τον ΔΗΛΩΜΕΝΟ ρόλο της διαδρομής — ό,τι δεν δηλώνεται, δεν φυλάσσεται. */
jest.mock('@/lib/auth', () => ({
  withAuth: (callback: (...args: unknown[]) => Promise<unknown>, options?: { requiredGlobalRoles?: readonly string[] }) =>
    async (request: unknown) => {
      if (options?.requiredGlobalRoles && !options.requiredGlobalRoles.includes(authCtx.globalRole)) {
        return { status: 403, json: async () => ({ success: false, error: 'Forbidden' }) };
      }
      return callback(request, authCtx, { cache: true });
    },
}));

var store = { read: jest.fn(), set: jest.fn() };
jest.mock('@/server/company/company-ai-processing.server', () => ({
  readAiPurposeStatuses: (...a: unknown[]) => store.read(...a),
  setCompanyAiPurpose: (...a: unknown[]) => store.set(...a),
}));

import type { NextRequest } from 'next/server';
import { GET, PUT } from '../route';

interface Envelope {
  readonly status: number;
  readonly json: () => Promise<Record<string, unknown>>;
}

const req = (body?: unknown): NextRequest =>
  ({ json: async () => (body === undefined ? Promise.reject(new Error('no body')) : body) }) as unknown as NextRequest;

const call = async (handler: unknown, body?: unknown): Promise<Envelope> =>
  (handler as (r: NextRequest) => Promise<Envelope>)(req(body));

const PURPOSES = [{ purpose: 'plan-reading', state: 'disabled' }];
const VALID = { purpose: 'plan-reading', state: 'enabled' };

beforeEach(() => {
  jest.clearAllMocks();
  authCtx.globalRole = 'company_admin';
  store.read.mockResolvedValue(PURPOSES);
  store.set.mockResolvedValue(undefined);
});

describe('Α — ποιος μπορεί', () => {
  it('Α1 GET: μέλος χωρίς διοικητικό ρόλο διαβάζει, με canEdit:false', async () => {
    authCtx.globalRole = 'internal_user';
    const res = await call(GET);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ purposes: PURPOSES, canEdit: false });
  });

  it('Α2 GET: company_admin ⇒ canEdit:true', async () => {
    expect(await (await call(GET)).json()).toEqual({ purposes: PURPOSES, canEdit: true });
  });

  it('Α3 PUT: μη διαχειριστής ⇒ 403 και ο γραφέας ΔΕΝ καλείται', async () => {
    authCtx.globalRole = 'internal_user';
    expect((await call(PUT, VALID)).status).toBe(403);
    expect(store.set).not.toHaveBeenCalled();
  });

  it('Α4 PUT: company_admin ⇒ 200 με την ΙΔΙΑ όψη με το GET, στον χώρο του αιτούντα', async () => {
    const res = await call(PUT, VALID);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ purposes: PURPOSES, canEdit: true });
    expect(store.set).toHaveBeenCalledWith('comp_a', 'plan-reading', 'enabled', { uid: 'u_admin', displayName: null });
  });

  /** ADR-801 §2.12 — η οθόνη δεν δείχνει διακόπτη που η πόρτα θα αρνηθεί, ούτε κρύβει διακόπτη που θα άφηνε. */
  it.each(['super_admin', 'company_admin', 'internal_user', 'external_user', 'admin', ''])(
    'Α5 canEdit του GET ≡ απόφαση της πόρτας του PUT · ρόλος «%s»',
    async (role) => {
      authCtx.globalRole = role;
      const canEdit = (await (await call(GET)).json()).canEdit;
      const doorOpens = (await call(PUT, VALID)).status !== 403;
      expect(canEdit).toBe(doorOpens);
    },
  );
});

describe('Β — τι δέχεται το PUT', () => {
  it.each([
    ['χωρίς σώμα', undefined, 'invalid-json'],
    ['άγνωστος σκοπός', { purpose: 'mind-reading', state: 'enabled' }, 'invalid-purpose-or-state'],
    ['άγνωστη κατάσταση', { purpose: 'plan-reading', state: 'maybe' }, 'invalid-purpose-or-state'],
  ])('Β1 %s ⇒ 400, ο γραφέας δεν καλείται', async (_label, body, error) => {
    const res = await call(PUT, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(store.set).not.toHaveBeenCalled();
  });

  it('Β2 βλάβη ανάγνωσης ⇒ 503 στο GET · βλάβη εγγραφής ⇒ 500 στο PUT', async () => {
    store.read.mockRejectedValueOnce(new Error('down'));
    expect((await call(GET)).status).toBe(503);
    store.set.mockRejectedValueOnce(new Error('down'));
    expect((await call(PUT, VALID)).status).toBe(500);
  });
});
