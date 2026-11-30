/**
 * @jest-environment node
 *
 * ⚓ ADR-951 §4.11.2 · ADR-742 §7terdecies — ο φύλακας μισθωτή της δημόσιας βιτρίνας ακινήτου
 * (`app/api/showcase/[token]/route.ts`, hook `buildPayload`).
 *
 * Ανύπαρκτο ≡ ξένο ≡ κενός μισθωτής ⇒ το ΙΔΙΟ `ShowcaseEntityNotFoundError`, που το factory μεταφράζει στην
 * απάντηση του νεκρού link. Πριν: `'Tenant mismatch'` ⇒ 403 με χειρόγραφο `(… as string | undefined) !== companyId`.
 *
 * Το hook ασκείται **απευθείας**: η πύλη του share απορρίπτει ήδη share με κενό μισθωτή, άρα από το HTTP το
 * ζεύγος κενό/κενό δεν φτάνει ποτέ εδώ — και μια μετάλλαξη του SSoT θα επιζούσε. Εδώ δεν επιζεί.
 */

/* global describe, it, expect, beforeEach, jest */

import { resolveShowcaseCompanyBranding } from '@/services/company/company-branding-resolver';
import { createPublicShowcasePayloadRoute } from '@/services/showcase-core';
import { ShowcaseEntityNotFoundError } from '@/services/showcase-core/snapshot-builder-factory';

interface CapturedConfig {
  buildPayload: (params: Record<string, unknown>) => Promise<unknown>;
}

jest.mock('server-only', () => ({}));
jest.mock('@/services/showcase-core', () => ({
  ShowcaseEntityNotFoundError: jest.requireActual('@/services/showcase-core/snapshot-builder-factory')
    .ShowcaseEntityNotFoundError,
  createPublicShowcasePayloadRoute: jest.fn(() => ({ handle: jest.fn() })),
}));
jest.mock('@/services/company/company-branding-resolver', () => ({
  resolveShowcaseCompanyBranding: jest.fn(async () => ({})),
}));
jest.mock('@/services/property-showcase/snapshot-builder', () => ({
  buildPropertyShowcaseSnapshot: jest.fn(),
  loadShowcaseRelations: jest.fn(),
}));
jest.mock('@/app/api/showcase/[token]/helpers', () => ({
  loadFilesByCategory: jest.fn(async () => []),
  loadLinkedSpaceFloorplans: jest.fn(async () => ({ parking: [], storage: [] })),
  loadPropertyFloorFloorplans: jest.fn(async () => null),
}));

import '@/app/api/showcase/[token]/route';

// Κρατιέται ΜΙΑ φορά, στη φόρτωση του route: το jest config καθαρίζει τα mocks πριν από κάθε test.
const REGISTERED: CapturedConfig | undefined =
  (createPublicShowcasePayloadRoute as unknown as jest.Mock<unknown, [CapturedConfig]>).mock.calls[0]?.[0];

type PropertyDoc = Record<string, unknown> | undefined;

function fakeDb(doc: PropertyDoc) {
  return {
    collection: () => ({
      doc: () => ({ get: async () => ({ exists: doc !== undefined, data: () => doc }) }),
    }),
  };
}

function buildPayload(doc: PropertyDoc, companyId: string): Promise<unknown> {
  const config = REGISTERED;
  if (!config) throw new Error('the route did not register its buildPayload hook');
  return config.buildPayload({
    entityId: 'prop_1',
    companyId,
    locale: 'el',
    expiresAt: '2099-01-01T00:00:00.000Z',
    pdfStoragePath: undefined,
    pdfUrl: undefined,
    extra: undefined,
    adminDb: fakeDb(doc),
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
    token: 'tok',
  });
}

beforeEach(() => {
  (resolveShowcaseCompanyBranding as jest.Mock).mockClear();
});

describe('δημόσια βιτρίνα ακινήτου — ανύπαρκτο ≡ ξένο ≡ κενό', () => {
  it.each<[string, PropertyDoc, string]>([
    ['ανύπαρκτο', undefined, 'comp_a'],
    ['ξένο', { companyId: 'comp_b' }, 'comp_a'],
    ['χωρίς πεδίο μισθωτή', {}, 'comp_a'],
    // Το ζεύγος κενό/κενό: «το κενό δεν είναι μισθωτής, είναι η απουσία του» (ADR-742 §4).
    ['ζεύγος κενό/κενό', { companyId: '' }, ''],
  ])('%s ⇒ ShowcaseEntityNotFoundError, κανένα branding δεν διαβάζεται', async (_label, doc, companyId) => {
    await expect(buildPayload(doc, companyId)).rejects.toBeInstanceOf(ShowcaseEntityNotFoundError);
    expect(resolveShowcaseCompanyBranding).not.toHaveBeenCalled();
  });

  it('✅ μάρτυρας: δικό του ακίνητο ⇒ περνά τον φύλακα (το branding διαβάζεται)', async () => {
    await buildPayload({ companyId: 'comp_a' }, 'comp_a').catch(() => undefined);
    expect(resolveShowcaseCompanyBranding).toHaveBeenCalledTimes(1);
  });
});
