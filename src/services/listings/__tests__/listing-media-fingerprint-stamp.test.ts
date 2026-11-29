/**
 * @jest-environment node
 *
 * @fileoverview 🧬 **ΤΟ ΑΠΟΤΥΠΩΜΑ ΓΡΑΦΕΤΑΙ ΜΑΖΙ ΜΕ ΤΗΝ ΑΓΓΕΛΙΑ** — ADR-845 §7.17 Α5 (κλάση Ο-35).
 * @related services/listings/publish-public-listing-shelf.ts (`writeWithShelf`)
 *
 * 🔴 **ΤΙ ΦΥΛΑΕΙ**: (1) το αποτύπωμα είναι αυτό που θα ξαναϋπολογίσει η συμφιλίωση από τα **ίδια**
 * μέσα — αλλιώς κάθε αγγελία «διαφέρει» κάθε βράδυ· (2) αγγελία της οποίας ράφι **απέτυχε** δεν
 * παίρνει αποτύπωμα — αλλιώς η συμφιλίωση που θα τη διόρθωνε τη βρίσκει «σύμφωνη».
 *
 * ⚠️ Mock μόνο τα τρία κεφάλια του ραφιού *(ίδιος λόγος με το `listing-shelf-withdrawal.test`)*.
 */

import { publicShelfDouble } from '@/test-utils/public-shelf-double';
import type { DocumentReference } from 'firebase-admin/firestore';

import type { ListingMaterial } from '@/lib/listings/listing-material';
import { mediaAgreement, recipeAgreement } from '@/lib/listings/listing-media-fingerprint';
import type { PublicShelfSource } from '@/services/upload/utils/storage-path-public-shelf';
import type { PublicListing } from '@/types/public-listing';

jest.mock('server-only', () => ({}));

type ShelfReport = { outcome: 'reconciled' | 'failed'; published: never[]; removed: number; rejected: number };
const settled = (): ShelfReport => ({ outcome: 'reconciled', published: [], removed: 0, rejected: 0 });

const reconcilePublicShelf = publicShelfDouble.image;
const reconcilePublicModelShelf = publicShelfDouble.model;
const reconcilePublicVideoShelf = publicShelfDouble.video;
const reconcilePublicTerrainShelf = publicShelfDouble.terrain;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { writeWithShelf } = require('../publish-public-listing-shelf') as
  typeof import('../publish-public-listing-shelf');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { mediaFingerprintOf } = require('../listing-media-fingerprint-stamp') as
  typeof import('../listing-media-fingerprint-stamp');

const LISTING_ID = 'prop_95';
const LISTING = {
  id: LISTING_ID, authorship: 'agency', gallery: [], floorplans: [], models: [], videos: [], floorPlates: [],
} as unknown as PublicListing;

const SOURCES = [
  { privateStoragePath: 'companies/c/a.jpg', material: { kind: 'photo' }, sourceFileId: 'file_a', focalPoint: null },
] as unknown as readonly PublicShelfSource<ListingMaterial>[];

async function written(): Promise<Record<string, unknown>> {
  const set = jest.fn(async (_doc: Record<string, unknown>): Promise<void> => undefined);
  await writeWithShelf({ set } as unknown as DocumentReference, LISTING_ID, LISTING, SOURCES);
  return set.mock.calls[0][0];
}

beforeEach(() => jest.clearAllMocks());

describe('ADR-845 §7.17 Α5 — το αποτύπωμα δίπλα στο `schemaVersion`', () => {
  it('🏆 Στ1 — γράφεται στο ΙΔΙΟ `set`, και είναι αυτό που δίνουν τα ΙΔΙΑ μέσα', async () => {
    const doc = await written();

    expect(doc.mediaFingerprint).toBe(mediaFingerprintOf(SOURCES));
    expect(doc.mediaFingerprint).toMatch(/^v3:[0-9a-f]{64}:[0-9a-f]{64}$/);
    expect(typeof doc.schemaVersion).toBe('number');
  });

  it('🔒 Στ2 — ΚΑΝΕΝΑ ιδιωτικό μονοπάτι ή αναγνωριστικό αρχείου στο δημόσιο έγγραφο', async () => {
    const serialised = JSON.stringify(await written());

    expect(serialised).not.toContain('companies/c/a.jpg');
    expect(serialised).not.toContain('file_a');
  });

  it.each([
    ['εικόνων', reconcilePublicShelf],
    ['μοντέλων', reconcilePublicModelShelf],
    ['βίντεο', reconcilePublicVideoShelf],
  ])('🔴 Στ3 — το ράφι %s ΑΠΕΤΥΧΕ ⇒ ΚΑΝΕΝΑ αποτύπωμα («δεν ξέρω», όχι «συμφωνεί»)', async (_name, shelf) => {
    shelf.mockResolvedValueOnce({ ...settled(), outcome: 'failed' });

    const doc = await written();

    expect('mediaFingerprint' in doc).toBe(false);
    expect(typeof doc.schemaVersion).toBe('number');
  });
});

describe('ADR-922 §3.8 — νέο PNG δημοσίευσης DXF (ίδια διαδρομή) ⇒ συνταγή `outdated`, ΠΟΤΕ «πόρτα που ξέφυγε»', () => {
  const dxf = (bakeInputs?: readonly string[]) => [{
    privateStoragePath: 'people/u/files/file_d.dxf.publish.png',
    material: { kind: 'floorplan', at: '2026-11-29T00:00:00.000Z', provenance: 'declared', drawing: 'plot-plan' },
    sourceFileId: 'file_d',
    ...(bakeInputs === undefined ? {} : { bakeInputs }),
  }] as unknown as readonly PublicShelfSource<ListingMaterial>[];

  it('🏆 Στ4 — άλλη ταυτότητα παραγώγου ⇒ υλικό `current` · συνταγή `outdated`', () => {
    const before = mediaFingerprintOf(dxf(['dxf-publish-raster:m1@2026-11-01T00:00:00.000Z']));
    const after = mediaFingerprintOf(dxf([`dxf-publish-raster:sha256:${'d'.repeat(64)}`]));
    expect(mediaAgreement(before, after)).toBe('current');
    expect(recipeAgreement(before, after)).toBe('outdated');
  });

  it('🔑 Στ5 — αγγελία γραμμένη ΠΡΙΝ το §3.8 (χωρίς ταυτότητα) ⇒ ίδιο υλικό, συνταγή `outdated` (ξαναψήνεται με ρυθμό)', () => {
    const stored = mediaFingerprintOf(dxf());
    const now = mediaFingerprintOf(dxf([`dxf-publish-raster:sha256:${'d'.repeat(64)}`]));
    expect(mediaAgreement(stored, now)).toBe('current');
    expect(recipeAgreement(stored, now)).toBe('outdated');
  });

  it('Στ6 — ίδια ταυτότητα ⇒ συνταγή `current` (ιδεμποτία: καμία άσκοπη επαναπροβολή)', () => {
    const one = mediaFingerprintOf(dxf([`dxf-publish-raster:sha256:${'d'.repeat(64)}`]));
    expect(recipeAgreement(one, mediaFingerprintOf(dxf([`dxf-publish-raster:sha256:${'d'.repeat(64)}`])))).toBe('current');
  });
});
