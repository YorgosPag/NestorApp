/**
 * @jest-environment node
 *
 * ADR-951 §4.11 — **εύρεση έκδοσης λογοτύπου για ανώνυμο αναγνώστη**, πάνω στο επαληθευμένο ψεύτικο Firestore.
 *
 * | # | Άγκυρα | Μετάλλαξη που τη ρίχνει |
 * |---|---|---|
 * | Ε1 | ακριβώς μία έκδοση ⇒ η έκδοση + ο χώρος-γονέας | λάθος γονέας / λάθος πεδίο εύρεσης |
 * | Ε2 | καμία ⇒ `null` | — |
 * | Ε3 | ίδιο `fileId` σε ΔΥΟ χώρους ⇒ `null`, ποτέ «η πρώτη» | `limit(1)` / `docs[0]` χωρίς έλεγχο πλήθους |
 * | Ε4 | id εγγράφου ≠ `fileId` ⇒ `null` | αφαίρεση του `doc.id !== fileId` |
 * | Ε5 | έκδοση έξω από `companies/*` ⇒ `null` | αφαίρεση του ελέγχου γονέα |
 * | Ε6 | άκυρο σχήμα ⇒ `null` | αναγνώστης σχήματος χωρίς `brandLogoVersionOf` |
 * | Ε7 | η βάση δεν απαντά ⇒ `null`, ποτέ throw | αφαίρεση του `try` |
 * | Ε8 | τα bytes διαβάζονται με τον ΕΝΑ αναγνώστη, με τον χώρο-γονέα ως κάτοχο | άλλος αναγνώστης / λάθος χώρος |
 */

import type { Firestore } from 'firebase-admin/firestore';

import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import type { CompanyBrandLogo } from '@/types/company-brand';
import { brandLogoFixture } from './brand-logo-doubles';
import { findPublicBrandLogoVersion, readPublicBrandLogoImage } from '../brand-logo-public-read.server';

const fake = new FakeFirestore();
jest.mock('@/lib/firebaseAdmin', () => ({ getAdminFirestore: (): Firestore => fake as unknown as Firestore }));
jest.mock('@/lib/telemetry', () => ({ createModuleLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }) }));

const readPdfBrandImage = jest.fn();
jest.mock('../brand-logo-image.server', () => ({
  readPdfBrandImage: (...args: unknown[]) => readPdfBrandImage(...args),
}));

const FILE_ID = 'file_f5cb444f-1111-4111-8111-111111111111';
const COMPANY = 'comp_a';
const LOGO = brandLogoFixture(COMPANY, FILE_ID);

function seedVersion(parentPath: string, docId: string, brandLogo: CompanyBrandLogo | Record<string, unknown>): void {
  fake.pathBucket(`${parentPath}/brand_logo_versions`).set(docId, {
    brandLogo, source: 'upload', createdAt: '2026-11-20T00:00:00.000Z', createdBy: 'u_admin', createdByName: 'Διαχειριστής',
  });
}

beforeEach(() => {
  fake.reset();
  fake.failReads = false;
  readPdfBrandImage.mockReset();
});

describe('εύρεση', () => {
  it('Ε1 ακριβώς μία ⇒ η έκδοση + ο χώρος-γονέας', async () => {
    seedVersion(`companies/${COMPANY}`, FILE_ID, LOGO);
    await expect(findPublicBrandLogoVersion(FILE_ID)).resolves.toEqual({ companyId: COMPANY, brandLogo: LOGO });
  });

  it('Ε2 καμία ⇒ null', async () => {
    await expect(findPublicBrandLogoVersion(FILE_ID)).resolves.toBeNull();
  });

  it('Ε3 ίδιο fileId σε δύο χώρους ⇒ null', async () => {
    seedVersion(`companies/${COMPANY}`, FILE_ID, LOGO);
    seedVersion('companies/comp_b', FILE_ID, brandLogoFixture('comp_b', FILE_ID, 'b'));
    await expect(findPublicBrandLogoVersion(FILE_ID)).resolves.toBeNull();
  });

  it('Ε4 id εγγράφου ≠ fileId ⇒ null', async () => {
    seedVersion(`companies/${COMPANY}`, 'file_other', LOGO);
    await expect(findPublicBrandLogoVersion(FILE_ID)).resolves.toBeNull();
  });

  it('Ε5 έκδοση έξω από companies/* ⇒ null', async () => {
    seedVersion(`users/${COMPANY}`, FILE_ID, LOGO);
    await expect(findPublicBrandLogoVersion(FILE_ID)).resolves.toBeNull();
  });

  it('Ε6 άκυρο σχήμα ⇒ null', async () => {
    seedVersion(`companies/${COMPANY}`, FILE_ID, { fileId: FILE_ID, sha256: 'nope' });
    await expect(findPublicBrandLogoVersion(FILE_ID)).resolves.toBeNull();
  });

  it('Ε7 η βάση δεν απαντά ⇒ null, ποτέ throw', async () => {
    seedVersion(`companies/${COMPANY}`, FILE_ID, LOGO);
    fake.failReads = true;
    await expect(findPublicBrandLogoVersion(FILE_ID)).resolves.toBeNull();
  });
});

describe('bytes', () => {
  it('Ε8 ο ΕΝΑΣ αναγνώστης, με τον χώρο-γονέα ως κάτοχο', async () => {
    const image = { bytes: new Uint8Array([1, 2, 3]), format: 'PNG', width: 1, height: 1, sha256: LOGO.sha256 };
    readPdfBrandImage.mockResolvedValue(image);
    await expect(readPublicBrandLogoImage({ companyId: COMPANY, brandLogo: LOGO })).resolves.toBe(image);
    expect(readPdfBrandImage).toHaveBeenCalledWith(LOGO, COMPANY);
  });
});
