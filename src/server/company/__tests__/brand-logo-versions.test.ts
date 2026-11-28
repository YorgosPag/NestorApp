/**
 * @jest-environment node
 *
 * ADR-951 §4.4 — **ιστορικό εκδόσεων λογοτύπου και «Επαναφορά»**, πάνω στο επαληθευμένο ψεύτικο Firestore.
 *
 * Τι κρίνεται: λίστα νεότερη πρώτη, άκυρα σχήματα έξω · επαναφορά = το ΙΔΙΟ asset (κανένα ανέβασμα) · ήδη τρέχον ⇒
 * καμία εγγραφή · άγνωστη έκδοση · bytes που χάθηκαν ή άλλαξαν γενιά ⇒ καμία επαναφορά · έκδοση με διαδρομή άλλου
 * χώρου ⇒ καμία επαναφορά (ο κριτής φύλαξης τρέχει ΑΛΗΘΙΝΟΣ).
 */

import type { Firestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { userPerformer } from '@/lib/audit/audit-performer';
import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import type { CompanyBrandLogo } from '@/types/company-brand';
import { brandLogoFixture, resetBrandLogoDoubles, stat, upload } from './brand-logo-doubles';
import { listBrandLogoVersions, restoreBrandLogoVersion } from '../brand-logo-versions.server';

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
const OLD = brandLogoFixture(COMPANY, 'file_old', 'a');
const NEW = brandLogoFixture(COMPANY, 'file_new', 'b');

const companyDoc = () => fake.getData(COLLECTIONS.COMPANIES, COMPANY) as Record<string, unknown> | undefined;
const versions = () => fake.pathBucket(`${COLLECTIONS.COMPANIES}/${COMPANY}/brand_logo_versions`);

function seedVersion(logo: CompanyBrandLogo, createdAt: string, source = 'upload'): void {
  versions().set(logo.fileId, { companyId: COMPANY, brandLogo: logo, source, createdAt, createdBy: 'u_admin', createdByName: 'Διαχειριστής' });
}

beforeEach(() => {
  fake.reset();
  jest.clearAllMocks();
  resetBrandLogoDoubles();
  fake.seed(COLLECTIONS.COMPANIES, COMPANY, { name: 'A', brandLogo: NEW });
  seedVersion(OLD, '2026-11-01T00:00:00.000Z', 'adopted');
  seedVersion(NEW, '2026-11-20T00:00:00.000Z');
  stat.mockResolvedValue({ kind: 'found', generation: OLD.generation, size: 3 });
});

describe('Λ — λίστα', () => {
  it('Λ1 νεότερη πρώτη, με το τρέχον', async () => {
    const read = await listBrandLogoVersions(COMPANY);
    expect(read).toMatchObject({ kind: 'present', currentFileId: 'file_new' });
    expect(read.kind === 'present' ? read.versions.map((v) => v.brandLogo.fileId) : []).toEqual(['file_new', 'file_old']);
  });

  it('Λ2 έγγραφο με άκυρο σχήμα παραλείπεται — ποτέ μισή έκδοση στην οθόνη', async () => {
    versions().set('file_bad', { companyId: COMPANY, brandLogo: { fileId: 'file_bad' }, source: 'upload', createdAt: '2026-11-25T00:00:00.000Z' });
    const read = await listBrandLogoVersions(COMPANY);
    expect(read.kind === 'present' ? read.versions.map((v) => v.brandLogo.fileId) : []).toEqual(['file_new', 'file_old']);
  });

  it('Λ3 ο χώρος δεν υπάρχει ⇒ absent', async () => {
    expect(await listBrandLogoVersions('comp_missing')).toEqual({ kind: 'absent' });
  });
});

describe('Ε — επαναφορά', () => {
  it('Ε1 το ΙΔΙΟ asset ξαναγίνεται τρέχον — κανένα ανέβασμα, καμία νέα έκδοση, Ιστορικό', async () => {
    const outcome = await restoreBrandLogoVersion(COMPANY, 'file_old', ADMIN);
    expect(outcome).toMatchObject({ kind: 'restored', brandLogo: { fileId: 'file_old', generation: OLD.generation, sha256: OLD.sha256 } });
    expect(companyDoc()?.brandLogo).toMatchObject({ fileId: 'file_old', storagePath: OLD.storagePath });
    expect(companyDoc()?.logoURL).toContain('file_old.png');
    expect(upload).not.toHaveBeenCalled();
    expect(versions().size).toBe(2);
    expect(recordChange).toHaveBeenCalledWith(expect.objectContaining({
      changes: [expect.objectContaining({ field: 'brandLogo', oldValue: 'file_new', newValue: 'file_old' })],
    }));
  });

  it('Ε2 ήδη τρέχον ⇒ unchanged, καμία εγγραφή', async () => {
    stat.mockResolvedValue({ kind: 'found', generation: NEW.generation, size: 3 });
    const writesBefore = fake.writes;
    expect(await restoreBrandLogoVersion(COMPANY, 'file_new', ADMIN)).toEqual({ kind: 'unchanged' });
    expect(fake.writes).toBe(writesBefore);
    expect(recordChange).not.toHaveBeenCalled();
  });

  it('Ε3 άγνωστη έκδοση ⇒ not-found', async () => {
    expect(await restoreBrandLogoVersion(COMPANY, 'file_nope', ADMIN)).toEqual({ kind: 'not-found' });
  });

  it.each([
    ['τα bytes χάθηκαν', { kind: 'absent' }],
    ['άλλη γενιά (αντικαταστάθηκαν)', { kind: 'found', generation: '999', size: 3 }],
  ])('Ε4 %s ⇒ unavailable, το τρέχον μένει', async (_label, statResult) => {
    stat.mockResolvedValue(statResult);
    expect(await restoreBrandLogoVersion(COMPANY, 'file_old', ADMIN)).toEqual({ kind: 'unavailable' });
    expect(companyDoc()?.brandLogo).toEqual(NEW);
  });

  it('Ε5 έκδοση που δείχνει σε bytes ΑΛΛΟΥ χώρου ⇒ unavailable (ποτέ ξένο λογότυπο)', async () => {
    seedVersion(brandLogoFixture('comp_b', 'file_foreign', 'c'), '2026-11-21T00:00:00.000Z');
    expect(await restoreBrandLogoVersion(COMPANY, 'file_foreign', ADMIN)).toEqual({ kind: 'unavailable' });
    expect(stat).not.toHaveBeenCalled();
  });
});
