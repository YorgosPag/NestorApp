/**
 * @jest-environment node
 *
 * ADR-ACC-018 §17 · ADR-951 §4.4 — **ο ΕΝΑΣ γραφέας του λογοτύπου**, πάνω στο επαληθευμένο ψεύτικο Firestore.
 *
 * Τι κρίνεται: ιδεμποτία στα ίδια bytes · ανέβασμα γεννά έκδοση `upload` · **αυτοΐαση**: το προηγούμενο χωρίς έκδοση
 * μπαίνει ως `adopted` (και στην αφαίρεση) · ήδη υπάρχουσα έκδοση δεν ξαναγράφεται · αφαίρεση καθαρίζει δείκτη και
 * παράγωγο `logoURL` — τα bytes και η έκδοση μένουν. Μόνο sharp/GCS είναι διπλά (`brand-logo-doubles`).
 */

import type { Firestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { userPerformer } from '@/lib/audit/audit-performer';
import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import { brandLogoFixture, normalize, normalizesTo, resetBrandLogoDoubles, shaOf, stat, upload } from './brand-logo-doubles';
import { clearCompanyBrandLogo, setCompanyBrandLogo } from '../brand-logo-store.server';

const fake = new FakeFirestore();
jest.mock('@/lib/firebaseAdmin', () => ({
  getAdminFirestore: (): Firestore => fake as unknown as Firestore,
  FieldValue: jest.requireActual('firebase-admin/firestore').FieldValue,
}));

const recordChange = jest.fn(async () => 'audit_1');
jest.mock('@/services/entity-audit.service', () => ({
  EntityAuditService: { recordChange: (...a: unknown[]) => recordChange(...(a as [])) },
  resolveUserDisplayName: async () => 'Διαχειριστής',
}));

jest.mock('../brand-logo-normalize.server', () => jest.requireActual('./brand-logo-doubles').normalizeModule);
jest.mock('@/services/storage-admin/public-upload.service', () => jest.requireActual('./brand-logo-doubles').uploadModule);
jest.mock('@/lib/storage/storage-object-stream', () => jest.requireActual('./brand-logo-doubles').statModule);
jest.mock('@/server/files/file-record-bucket', () => jest.requireActual('./brand-logo-doubles').bucketModule);
jest.mock('@/services/enterprise-id.service', () => jest.requireActual('./brand-logo-doubles').idModule);
jest.mock('@/services/upload/utils/storage-path', () => jest.requireActual('./brand-logo-doubles').storagePathModule);
jest.mock('@/lib/telemetry', () => ({ createModuleLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }) }));

const COMPANY = 'comp_a';
const ADMIN = userPerformer('u_admin', 'admin@example.com');
const BYTES = Buffer.from([1, 2, 3]);
const OLD_LOGO = brandLogoFixture(COMPANY, 'file_old', 'a');

const companyDoc = () => fake.getData(COLLECTIONS.COMPANIES, COMPANY) as Record<string, unknown> | undefined;
const versions = () => fake.pathBucket(`${COLLECTIONS.COMPANIES}/${COMPANY}/brand_logo_versions`);

beforeEach(() => {
  fake.reset();
  jest.clearAllMocks();
  resetBrandLogoDoubles();
  fake.seed(COLLECTIONS.COMPANIES, COMPANY, { name: 'A', brandLogo: OLD_LOGO, logoURL: '/old' });
});

describe('Σ — ορισμός από ανέβασμα', () => {
  it('Σ1 νέο asset γίνεται τρέχον, με έκδοση `upload`, adopted το προηγούμενο, και Ιστορικό', async () => {
    normalizesTo(shaOf('b'));
    const outcome = await setCompanyBrandLogo(COMPANY, BYTES, ADMIN);
    expect(outcome).toMatchObject({ kind: 'set', brandLogo: { fileId: 'file_1', sha256: shaOf('b') } });
    expect(companyDoc()?.brandLogo).toMatchObject({ fileId: 'file_1' });
    expect(companyDoc()?.logoURL).toContain('file_1.png');
    expect(companyDoc()?._lastModifiedBy).toBe('u_admin');
    expect(versions().get('file_1')).toMatchObject({ source: 'upload', createdBy: 'u_admin', createdByName: 'Διαχειριστής' });
    expect(versions().get('file_old')).toMatchObject({ source: 'adopted', createdBy: null, brandLogo: OLD_LOGO });
    expect(recordChange).toHaveBeenCalledWith(expect.objectContaining({
      changes: [expect.objectContaining({ field: 'brandLogo', oldValue: 'file_old', newValue: 'file_1' })],
    }));
  });

  it('Σ2 ιδεμποτία: ίδια bytes ⇒ το τρέχον, κανένα ανέβασμα, καμία εγγραφή', async () => {
    normalizesTo(OLD_LOGO.sha256);
    const writesBefore = fake.writes;
    const outcome = await setCompanyBrandLogo(COMPANY, BYTES, ADMIN);
    expect(outcome).toEqual({ kind: 'set', brandLogo: OLD_LOGO });
    expect(upload).not.toHaveBeenCalled();
    expect(fake.writes).toBe(writesBefore);
    expect(recordChange).not.toHaveBeenCalled();
  });

  it('Σ3 το προηγούμενο έχει ήδη έκδοση ⇒ δεν ξαναγράφεται (ο φορέας και η πηγή του μένουν)', async () => {
    const existing = { companyId: COMPANY, brandLogo: OLD_LOGO, source: 'upload', createdAt: OLD_LOGO.updatedAt, createdBy: 'u_first', createdByName: 'Πρώτος' };
    versions().set('file_old', existing);
    normalizesTo(shaOf('b'));
    await setCompanyBrandLogo(COMPANY, BYTES, ADMIN);
    expect(versions().get('file_old')).toEqual(existing);
  });

  it('Σ4 χώρος χωρίς λογότυπο ⇒ μόνο η νέα έκδοση, καμία adopted', async () => {
    fake.seed(COLLECTIONS.COMPANIES, COMPANY, { name: 'A' });
    normalizesTo(shaOf('b'));
    await setCompanyBrandLogo(COMPANY, BYTES, ADMIN);
    expect([...versions().keys()]).toEqual(['file_1']);
  });

  it('Σ5 άρνηση κανονικοποίησης ⇒ καμία εγγραφή', async () => {
    normalize.mockResolvedValue({ kind: 'refused', refusal: 'too-small' });
    const outcome = await setCompanyBrandLogo(COMPANY, BYTES, ADMIN);
    expect(outcome).toEqual({ kind: 'refused', refusal: 'too-small' });
    expect(upload).not.toHaveBeenCalled();
    expect(companyDoc()?.brandLogo).toEqual(OLD_LOGO);
  });

  it('Σ6 ο χώρος δεν υπάρχει ⇒ absent, κανένα ανέβασμα', async () => {
    normalizesTo(shaOf('b'));
    expect(await setCompanyBrandLogo('comp_missing', BYTES, ADMIN)).toEqual({ kind: 'absent' });
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('Κ — ίδια bytes με έκδοση του ιστορικού: το ΙΔΙΟ asset, ποτέ διπλότυπο (ADR-951 §4.6)', () => {
  const KNOWN = brandLogoFixture(COMPANY, 'file_known', 'c');
  const knownVersion = { companyId: COMPANY, brandLogo: KNOWN, source: 'upload', createdAt: KNOWN.updatedAt, createdBy: 'u_first', createdByName: 'Πρώτος' };

  beforeEach(() => {
    versions().set('file_known', knownVersion);
    normalizesTo(KNOWN.sha256);
  });

  it('Κ1 τα bytes υπάρχουν ⇒ γίνεται τρέχον το file_known: κανένα ανέβασμα, καμία νέα έκδοση, adopted το προηγούμενο, Ιστορικό', async () => {
    stat.mockResolvedValue({ kind: 'found', generation: KNOWN.generation, size: 3 });
    const outcome = await setCompanyBrandLogo(COMPANY, BYTES, ADMIN);
    expect(outcome).toMatchObject({ kind: 'set', brandLogo: { fileId: 'file_known', generation: KNOWN.generation } });
    expect(upload).not.toHaveBeenCalled();
    expect(companyDoc()?.brandLogo).toMatchObject({ fileId: 'file_known', sha256: KNOWN.sha256 });
    expect(companyDoc()?.logoURL).toContain('file_known.png');
    expect([...versions().keys()].sort()).toEqual(['file_known', 'file_old']);
    expect(versions().get('file_known')).toEqual(knownVersion);
    expect(versions().get('file_old')).toMatchObject({ source: 'adopted' });
    expect(recordChange).toHaveBeenCalledWith(expect.objectContaining({
      changes: [expect.objectContaining({ field: 'brandLogo', oldValue: 'file_old', newValue: 'file_known' })],
    }));
  });

  it.each([
    ['άλλη γενιά (τα bytes αντικαταστάθηκαν)', { kind: 'found', generation: '999', size: 3 }],
    ['το αντικείμενο λείπει', { kind: 'not-found' }],
  ])('Κ2 %s ⇒ νέο asset, όπως πριν (ποτέ δείκτης σε κάτι που δεν ζωγραφίζεται)', async (_label, statResult) => {
    stat.mockResolvedValueOnce(statResult);
    const outcome = await setCompanyBrandLogo(COMPANY, BYTES, ADMIN);
    expect(outcome).toMatchObject({ kind: 'set', brandLogo: { fileId: 'file_1' } });
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('Κ3 έκδοση με άκυρο σχήμα ή ξένο id παραλείπεται ⇒ νέο asset', async () => {
    versions().set('file_known', { ...knownVersion, brandLogo: { ...KNOWN, fileId: 'file_other' } });
    stat.mockResolvedValue({ kind: 'found', generation: KNOWN.generation, size: 3 });
    await setCompanyBrandLogo(COMPANY, BYTES, ADMIN);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(companyDoc()?.brandLogo).toMatchObject({ fileId: 'file_1' });
  });

  it('Κ4 έκδοση άλλου χώρου (path εκτός χώρου) δεν επαναφέρεται ⇒ νέο asset', async () => {
    const foreign = { ...KNOWN, storagePath: 'companies/comp_other/entities/company/comp_other/photos/file_known.png' };
    versions().set('file_known', { ...knownVersion, brandLogo: foreign });
    stat.mockResolvedValue({ kind: 'found', generation: KNOWN.generation, size: 3 });
    await setCompanyBrandLogo(COMPANY, BYTES, ADMIN);
    expect(upload).toHaveBeenCalledTimes(1);
  });
});

describe('Α — αφαίρεση', () => {
  it('Α1 καθαρίζει δείκτη και παράγωγο logoURL· το προηγούμενο μένει στο ιστορικό (επαναφέρεται)', async () => {
    const outcome = await clearCompanyBrandLogo(COMPANY, ADMIN);
    expect(outcome).toEqual({ kind: 'cleared' });
    expect(companyDoc()?.brandLogo).toBeNull();
    expect(companyDoc()).not.toHaveProperty('logoURL');
    expect(versions().get('file_old')).toMatchObject({ source: 'adopted', brandLogo: OLD_LOGO });
    expect(recordChange).toHaveBeenCalledWith(expect.objectContaining({
      changes: [expect.objectContaining({ field: 'brandLogo', oldValue: 'file_old', newValue: null })],
    }));
  });

  it('Α2 ο χώρος δεν υπάρχει ⇒ absent', async () => {
    expect(await clearCompanyBrandLogo('comp_missing', ADMIN)).toEqual({ kind: 'absent' });
  });
});
