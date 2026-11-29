/**
 * @fileoverview 🔐 **`guarded-path`: η εικόνα έρχεται από τον φρουρούμενο proxy, ποτέ από μόνιμη άδεια** (ADR-897 §Φ3.1).
 *
 * Η κάτοψη DXF/PDF του φακέλου δείχνεται από το PNG δημοσίευσης της (ADR-922 §3.13). Το URL είναι το
 * `/api/storage/file/…` (κριτής `isOwnStorageCustody`) — ούτε λήψη των ακατέργαστων bytes του αρχείου, ούτε
 * `getDownloadURL`. Άγνωστη θέση Storage ⇒ `failed`, ποτέ ατέρμονο «φορτώνει».
 */

import { renderHook, waitFor } from '@testing-library/react';

import { usePhotoSource } from '../use-photo-source';

const mockDownload = jest.fn();
jest.mock('@/services/filesystem/file-mutation-gateway', () => ({
  downloadFileByIdWithPolicy: (...args: unknown[]) => mockDownload(...args),
}));

const mockStorageUrl = jest.fn();
jest.mock('@/hooks/owner-property/useOwnerPropertyMedia', () => ({
  ownerPropertyMediaUrl: (...args: unknown[]) => mockStorageUrl(...args),
}));

const PNG = 'people/u1/property-dossiers/d1/floorplan/plan.pdf.publish.png';

beforeEach(() => {
  mockDownload.mockReset();
  mockStorageUrl.mockReset();
});

describe('usePhotoSource — guarded-path', () => {
  it('🔴 ready με URL του φρουρούμενου proxy· καμία λήψη bytes, κανένα getDownloadURL', async () => {
    const { result } = renderHook(() => usePhotoSource(true, { kind: 'guarded-path', storagePath: PNG }));
    await waitFor(() => expect(result.current.kind).toBe('ready'));
    const src = result.current.kind === 'ready' ? result.current.src : '';
    expect(src.startsWith('/api/storage/file/')).toBe(true);
    expect(src).toContain('plan.pdf.publish.png');
    expect(mockDownload).not.toHaveBeenCalled();
    expect(mockStorageUrl).not.toHaveBeenCalled();
  });

  it('άγνωστη θέση Storage ⇒ failed, ποτέ ατέρμονο «φορτώνει»', async () => {
    const { result } = renderHook(() =>
      usePhotoSource(true, { kind: 'guarded-path', storagePath: PNG, storagePlacement: 'no-such-placement' }));
    await waitFor(() => expect(result.current.kind).toBe('failed'));
  });

  it('κλειστός ⇒ τίποτα δεν ζητείται (οκνηρά, όπως οι άλλες προελεύσεις)', () => {
    const { result } = renderHook(() => usePhotoSource(false, { kind: 'guarded-path', storagePath: PNG }));
    expect(result.current.kind).toBe('loading');
  });
});
