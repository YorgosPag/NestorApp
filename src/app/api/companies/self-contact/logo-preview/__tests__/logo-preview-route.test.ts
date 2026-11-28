/**
 * @jest-environment node
 *
 * ADR-951 §4.4 — **το route της προεπισκόπησης λογοτύπου**: μόνο διαχειριστές · `contactId` υποχρεωτικό · οι ΙΔΙΕΣ
 * αρνήσεις με τη σύνδεση, με την ΙΔΙΑ αντιστοίχιση status (409 κατάσταση / 422 είσοδος) · απών χώρος 404.
 */

jest.mock('next/server', () =>
  jest.requireActual<typeof import('@/test-utils/next-response-json-mock')>('@/test-utils/next-response-json-mock')
    .nextServerJsonMock(),
);

jest.mock('@/lib/middleware/with-rate-limit', () => ({ withHeavyRateLimit: <T>(h: T) => h }));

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

var readPreview = jest.fn();
jest.mock('@/server/company/self-contact-logo-preview.server', () => ({
  readSelfContactLogoPreview: (...a: unknown[]) => readPreview(...a),
}));

import type { NextRequest } from 'next/server';
import { ADMINISTRATIVE_ROLES } from '@/lib/auth/roles';
import { GET } from '../route';

interface Envelope {
  readonly status: number;
  readonly json: () => Promise<Record<string, unknown>>;
}

const call = async (contactId: string | null): Promise<Envelope> => {
  const searchParams = new URLSearchParams(contactId === null ? '' : `contactId=${encodeURIComponent(contactId)}`);
  return (GET as unknown as (r: NextRequest) => Promise<Envelope>)({ nextUrl: { searchParams } } as unknown as NextRequest);
};

const PREVIEW = { contactImageUrl: 'https://x/img.png', currentLogo: null, sameAppearance: false };

beforeEach(() => {
  jest.clearAllMocks();
  authCtx.globalRole = ADMINISTRATIVE_ROLES[0];
  readPreview.mockResolvedValue({ kind: 'preview', preview: PREVIEW });
});

describe('Π — προεπισκόπηση', () => {
  it('Π1 διαχειριστής ⇒ 200 με την προεπισκόπηση, για τον ΔΙΚΟ του χώρο', async () => {
    const res = await call('cont_a');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(PREVIEW);
    expect(readPreview).toHaveBeenCalledWith('comp_a', 'cont_a');
  });

  it('Π2 μη διαχειριστής ⇒ 403', async () => {
    authCtx.globalRole = 'internal_user';
    expect((await call('cont_a')).status).toBe(403);
    expect(readPreview).not.toHaveBeenCalled();
  });

  it('Π3 χωρίς contactId ⇒ 400', async () => {
    expect((await call(null)).status).toBe(400);
    expect(readPreview).not.toHaveBeenCalled();
  });

  it.each([
    ['already-linked', 409],
    ['contact-inactive', 409],
    ['contact-not-found', 422],
    ['contact-image-unavailable', 422],
  ])('Π4 άρνηση %s ⇒ %s με κατονομασμένο refusal', async (refusal, status) => {
    readPreview.mockResolvedValue({ kind: 'refused', outcome: { kind: 'refused', refusal } });
    const res = await call('cont_a');
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error: 'REFUSED', refusal });
  });

  it('Π5 απών χώρος ⇒ 404', async () => {
    readPreview.mockResolvedValue({ kind: 'refused', outcome: { kind: 'absent' } });
    expect((await call('cont_a')).status).toBe(404);
  });
});
