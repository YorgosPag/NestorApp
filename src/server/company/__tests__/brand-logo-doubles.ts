/**
 * Τα σύνορα του ΕΝΟΣ γραφέα λογοτύπου που **δεν** τρέχουν σε unit test — κανονικοποίηση (sharp), ανέβασμα και stat
 * (GCS). Ό,τι γράφεται στο Firestore (δείκτης · εκδόσεις · δεσμός) τρέχει **αληθινό** πάνω στο ψεύτικο Firestore:
 * εκεί κρίνεται το «όλα ή τίποτα».
 *
 * Χρήση (οι factories του `jest.mock` ανυψώνονται, άρα φορτώνουν το module μόνες τους):
 *   jest.mock('@/services/storage-admin/public-upload.service', () => jest.requireActual('./brand-logo-doubles').uploadModule);
 */

import type { CompanyBrandLogo } from '@/types/company-brand';

export const normalize = jest.fn();
export const upload = jest.fn();
export const stat = jest.fn();

let nextFile = 0;

export const normalizeModule = { normalizeBrandLogo: (...a: unknown[]) => normalize(...a) };

export const uploadModule = {
  uploadPublicFile: (...a: unknown[]) => upload(...a),
  buildProxyUrl: (storagePath: string) => `/api/storage/proxy/${storagePath}`,
};

export const statModule = { statStorageObject: (...a: unknown[]) => stat(...a) };

export const bucketModule = {
  fileStoragePlacementOfBucket: () => 'legacy-default',
  fileStorageBucket: () => ({ name: 'test-bucket' }),
};

export const idModule = { generateFileId: () => `file_${(nextFile += 1)}` };

export const storagePathModule = {
  buildStoragePath: ({ companyId, fileId, ext }: { companyId: string; fileId: string; ext: string }) =>
    ({ path: `companies/${companyId}/entities/company/${companyId}/photos/${fileId}.${ext}` }),
};

/** Κανονικοποίηση που «δίνει» τα bytes με αυτό το sha256. */
export function normalizesTo(sha256: string): void {
  normalize.mockResolvedValue({
    kind: 'normalized',
    logo: { bytes: Buffer.from([7, 7, 7]), contentType: 'image/png', width: 1024, height: 1024, sha256 },
  });
}

/** Τα κοινά αποτελέσματα ανεβάσματος/stat — καλείται σε κάθε `beforeEach`. */
export function resetBrandLogoDoubles(): void {
  nextFile = 0;
  normalize.mockReset();
  upload.mockReset().mockResolvedValue({ bucket: 'test-bucket' });
  stat.mockReset().mockResolvedValue({ kind: 'found', generation: '1700000000000001', size: 3 });
}

const SHA = (seed: string) => seed.repeat(64).slice(0, 64);

/** Ένα έγκυρο λογότυπο, όπως θα το έγραφε ο γραφέας. */
export function brandLogoFixture(companyId: string, fileId: string, shaSeed = 'a'): CompanyBrandLogo {
  return {
    fileId,
    storagePath: `companies/${companyId}/entities/company/${companyId}/photos/${fileId}.png`,
    generation: '1600000000000001',
    sha256: SHA(shaSeed),
    contentType: 'image/png',
    width: 1024,
    height: 1024,
    sizeBytes: 3,
    updatedAt: '2026-11-01T00:00:00.000Z',
  };
}

export const shaOf = SHA;
