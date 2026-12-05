/**
 * @fileoverview 🎯 `useDetectedFocalPoints` (ADR-957 §3.25 Β4) — τα αυτόματα σημεία των αρχείων μιας γκαλερί.
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Δ1: απάντηση για ΑΛΛΗ ομάδα αρχείων επιστρέφεται (το σφάλμα κλειδιού του `useTimelineAssets`, ADR-957 Μ4).
 * - Δ2: αρχείο που δεν διαβάζεται ρίχνει τον χάρτη ολόκληρο (ή το βίντεο).
 * - Δ3: «κανένα σήμα» / «δεν ρωτήθηκε» / άκυρη τιμή μπαίνει στον χάρτη ως σημείο.
 * - Δ4: ίδια ομάδα σε άλλη σειρά ξαναδιαβάζεται.
 */

import { renderHook, waitFor } from '@testing-library/react';

const mockGet = jest.fn();
jest.mock('@/services/file-record.service', () => ({
  FileRecordService: { getFileRecord: (fileId: string) => mockGet(fileId) },
}));

import { useDetectedFocalPoints } from '../useDetectedFocalPoints';

const RECORDS: Record<string, unknown> = {
  file_a: { imageFocalPoint: { x: 0.2, y: 0.7 } },
  file_none: { imageFocalPoint: null },
  file_unasked: {},
  file_junk: { imageFocalPoint: { x: 4, y: 0 } },
};

beforeEach(() => {
  mockGet.mockReset();
  mockGet.mockImplementation(async (fileId: string) => {
    if (fileId === 'file_denied') throw new Error('permission-denied');
    return RECORDS[fileId] ?? null;
  });
});

describe('useDetectedFocalPoints', () => {
  it('🔴 Δ2 Δ3 μόνο όσα έχουν σήμα — αρχείο που δεν διαβάζεται / χωρίς σήμα / άκυρο απλώς λείπει', async () => {
    const ids = ['file_a', 'file_none', 'file_unasked', 'file_junk', 'file_denied', 'file_missing'];
    const { result } = renderHook(() => useDetectedFocalPoints(ids));
    await waitFor(() => expect(result.current.size).toBe(1));
    expect([...result.current]).toEqual([['file_a', { x: 0.2, y: 0.7 }]]);
  });

  it('🔴 Δ1 νέα ομάδα ⇒ ΚΕΝΟΣ χάρτης στο ΙΔΙΟ render, ποτέ τα σημεία της παλιάς', async () => {
    const { result, rerender } = renderHook(({ ids }) => useDetectedFocalPoints(ids), { initialProps: { ids: ['file_a'] } });
    await waitFor(() => expect(result.current.size).toBe(1));
    rerender({ ids: ['file_none'] });
    expect(result.current.size).toBe(0);
  });

  it('🔒 Δ4 ίδια ομάδα σε άλλη σειρά ⇒ καμία νέα ανάγνωση · κενή ομάδα ⇒ καμία ανάγνωση', async () => {
    const { result, rerender } = renderHook(({ ids }) => useDetectedFocalPoints(ids), { initialProps: { ids: ['file_a', 'file_none'] } });
    await waitFor(() => expect(result.current.size).toBe(1));
    expect(mockGet).toHaveBeenCalledTimes(2);
    rerender({ ids: ['file_none', 'file_a'] });
    expect(result.current.size).toBe(1);
    expect(mockGet).toHaveBeenCalledTimes(2);

    mockGet.mockClear();
    renderHook(() => useDetectedFocalPoints([]));
    expect(mockGet).not.toHaveBeenCalled();
  });
});
