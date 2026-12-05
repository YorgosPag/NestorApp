/**
 * ADR-956 Φ2 · ADR-054 — «άνοιξε την επεξεργασία κρατώντας το αρχείο».
 * Ένα αρχείο από την προβολή ⇒ `onStartEdit` ΜΙΑ φορά · το αρχείο παραδίδεται ΜΙΑ φορά · καμία δεύτερη κλήση στο re-render.
 */
import { act, renderHook } from '@testing-library/react';

import { useStartEditWithFile } from '../useStartEditWithFile';

const file = (name = 'a.png') => new File(['x'], name, { type: 'image/png' });

describe('useStartEditWithFile (ADR-956 Φ2)', () => {
  it('χωρίς onStartEdit ⇒ καμία επιλογή', () => {
    const { result } = renderHook(() => useStartEditWithFile(undefined));
    expect(result.current.pick).toBeUndefined();
  });

  it('επιλογή ⇒ onStartEdit ×1, και δεύτερη επιλογή πριν την παράδοση αγνοείται', () => {
    const onStartEdit = jest.fn();
    const { result, rerender } = renderHook(() => useStartEditWithFile(onStartEdit));
    act(() => result.current.pick?.(file()));
    rerender();
    act(() => result.current.pick?.(file('b.png')));
    rerender();
    expect(onStartEdit).toHaveBeenCalledTimes(1);
  });

  it('το αρχείο παραδίδεται ΜΙΑ φορά', () => {
    const onStartEdit = jest.fn();
    const picked = file();
    const { result, rerender } = renderHook(() => useStartEditWithFile(onStartEdit));
    act(() => result.current.pick?.(picked));
    rerender();
    expect(result.current.take()).toBe(picked);
    rerender();
    expect(result.current.take()).toBeNull();
  });

  it('μετά την παράδοση, νέα επιλογή ξανανοίγει (νέος κύκλος)', () => {
    const onStartEdit = jest.fn();
    const { result } = renderHook(() => useStartEditWithFile(onStartEdit));
    act(() => result.current.pick?.(file()));
    act(() => { result.current.take(); });
    act(() => result.current.pick?.(file('c.png')));
    expect(onStartEdit).toHaveBeenCalledTimes(2);
  });
});
