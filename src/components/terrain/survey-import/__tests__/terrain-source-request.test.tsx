/**
 * @fileoverview 🏔️ ADR-866 §2.15 Φ3 — το κανάλι «αρχείο φακέλου → θέση Ανάγλυφο».
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | ο παραλήπτης δεν μετριέται (boolean) — StrictMode/δύο θέσεις τον σβήνουν νωρίς | «μέτρηση παραληπτών» |
 * | η παραλαβή σβήνει νεότερο αίτημα | «νεότερο πάτημα δεν χάνεται» |
 * | αίτημα διαρρέει σε άλλον φάκελο | «κλειδί = φάκελος» |
 */

import { act, renderHook } from '@testing-library/react';

import {
  requestTerrainFromDossierFile,
  resetTerrainSourceChannel,
  takeTerrainSourceRequest,
  useHasTerrainReceiver,
  useTerrainSourceReceiver,
  useTerrainSourceRequest,
} from '../terrain-source-request';

const SOURCE = { fileId: 'file_a', fileName: 'topo.dxf', url: '/api/storage/file/a.dxf' };

beforeEach(() => resetTerrainSourceChannel());

describe('terrain-source-request', () => {
  it('μέτρηση παραληπτών — ο φάκελος έχει παραλήπτη όσο είναι προσαρτημένη έστω μία θέση', () => {
    const has = renderHook(() => useHasTerrainReceiver('pdos_1'));
    expect(has.result.current).toBe(false);
    const first = renderHook(() => useTerrainSourceReceiver('pdos_1'));
    const second = renderHook(() => useTerrainSourceReceiver('pdos_1'));
    expect(has.result.current).toBe(true);
    first.unmount();
    expect(has.result.current).toBe(true);
    second.unmount();
    expect(has.result.current).toBe(false);
  });

  it('κλειδί = φάκελος — αίτημα για άλλον φάκελο δεν φαίνεται', () => {
    const other = renderHook(() => useTerrainSourceRequest('pdos_2'));
    const mine = renderHook(() => useTerrainSourceRequest('pdos_1'));
    act(() => requestTerrainFromDossierFile('pdos_1', SOURCE));
    expect(mine.result.current).toEqual(expect.objectContaining(SOURCE));
    expect(other.result.current).toBeNull();
  });

  it('νεότερο πάτημα δεν χάνεται — η παραλαβή σβήνει μόνο το ΙΔΙΟ αίτημα', () => {
    const mine = renderHook(() => useTerrainSourceRequest('pdos_1'));
    act(() => requestTerrainFromDossierFile('pdos_1', SOURCE));
    const firstSeq = mine.result.current?.seq ?? -1;
    act(() => requestTerrainFromDossierFile('pdos_1', { ...SOURCE, fileId: 'file_b' }));
    act(() => takeTerrainSourceRequest('pdos_1', firstSeq));
    expect(mine.result.current?.fileId).toBe('file_b');
    act(() => takeTerrainSourceRequest('pdos_1', mine.result.current?.seq ?? -1));
    expect(mine.result.current).toBeNull();
  });

  it('το ίδιο αρχείο δεύτερη φορά είναι ΝΕΟ αίτημα (νέο seq)', () => {
    const mine = renderHook(() => useTerrainSourceRequest('pdos_1'));
    act(() => requestTerrainFromDossierFile('pdos_1', SOURCE));
    const first = mine.result.current?.seq;
    act(() => requestTerrainFromDossierFile('pdos_1', SOURCE));
    expect(mine.result.current?.seq).not.toBe(first);
  });
});
