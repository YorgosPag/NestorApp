/**
 * @fileoverview 🏆 **ΑΓΚΥΡΑ** — η φάση της κλιμάκωσης πηγών (`showing` · `retrying` · `exhausted`).
 * @related components/shared/files/use-thumbnail-candidate.ts · ADR-866 §2.13 (βουβό πλαίσιο στην κάρτα φακέλου) · ADR-923 §5.10.4
 *
 * | Μετάλλαξη | Αποτέλεσμα |
 * |---|---|
 * | `retrying` αναφέρεται ως `exhausted` | «όσο περιμένει επανάληψη» ⇒ 🔴 (η κάρτα θα πετούσε εικόνα που έρχεται) |
 * | `exhausted` δεν αναφέρεται ποτέ | «μετά την τελευταία επανάληψη» / «κενή λίστα» ⇒ 🔴 (βουβό πλαίσιο για πάντα) |
 */

import { act, renderHook } from '@testing-library/react';

import type { ThumbnailCandidate } from '../file-thumbnail-sources';
import { THUMBNAIL_RETRY_DELAYS_MS, useThumbnailCandidate } from '../use-thumbnail-candidate';

const SERVER: ThumbnailCandidate = { src: '/api/storage/file/a.jpg?w=640', retryable: true };
const UPLOAD: ThumbnailCandidate = { src: '/api/storage/file/a_thumb.webp' };

describe('🏆 `useThumbnailCandidate` — φάση', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('κενή λίστα ⇒ `exhausted` αμέσως (δεν υπάρχει τίποτα να περιμένει)', () => {
    const { result } = renderHook(() => useThumbnailCandidate([]));

    expect(result.current).toMatchObject({ candidate: null, phase: 'exhausted' });
  });

  it('υπάρχει πηγή ⇒ `showing`· κάθε αστοχία προχωρά στην επόμενη', () => {
    const { result } = renderHook(() => useThumbnailCandidate([SERVER, UPLOAD]));
    expect(result.current).toMatchObject({ candidate: SERVER, phase: 'showing' });

    act(() => result.current.handleError());

    expect(result.current).toMatchObject({ candidate: UPLOAD, phase: 'showing' });
  });

  it('χωρίς πηγή που ξαναζητείται ⇒ `exhausted` μόλις τελειώσει η λίστα', () => {
    const { result } = renderHook(() => useThumbnailCandidate([UPLOAD]));

    act(() => result.current.handleError());

    expect(result.current).toMatchObject({ candidate: null, phase: 'exhausted' });
  });

  it('όσο περιμένει επανάληψη ⇒ `retrying`· μετά την ΤΕΛΕΥΤΑΙΑ επανάληψη ⇒ `exhausted`', () => {
    const { result } = renderHook(() => useThumbnailCandidate([SERVER]));

    for (const delay of THUMBNAIL_RETRY_DELAYS_MS) {
      act(() => result.current.handleError());
      expect(result.current).toMatchObject({ candidate: null, phase: 'retrying' });

      act(() => {
        jest.advanceTimersByTime(delay);
      });
      expect(result.current).toMatchObject({ candidate: SERVER, phase: 'showing' });
    }

    act(() => result.current.handleError());
    expect(result.current).toMatchObject({ candidate: null, phase: 'exhausted' });
  });
});
