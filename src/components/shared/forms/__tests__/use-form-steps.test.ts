/**
 * @fileoverview 🧭 **Τα βήματα μιας μεγάλης φόρμας** — μη γραμμική πλοήγηση, «επισκέφθηκε» = «το άφησε» (ADR-959).
 * @related components/shared/forms/useFormSteps.ts
 */

import { act, renderHook } from '@testing-library/react';

import { useFormSteps } from '../useFormSteps';

const IDS = ['a', 'b', 'c'] as const;

function setup() {
  return renderHook(() => useFormSteps(IDS, 'a'));
}

describe('ADR-959 — useFormSteps', () => {
  it('Β1 — ανοίγει στο πρώτο βήμα, χωρίς κανένα «επισκέφθηκε»', () => {
    const { result } = setup();
    expect(result.current.current).toBe('a');
    expect(result.current.index).toBe(0);
    expect(result.current.isFirst).toBe(true);
    expect(result.current.isLast).toBe(false);
    expect(IDS.some((id) => result.current.hasVisited(id))).toBe(false);
  });

  it('🔴 Β2 — «επισκέφθηκε» ΜΟΝΟ αφού ο άνθρωπος το ΑΦΗΣΕ (όχι ενώ ακόμη γράφει — GOV.UK)', () => {
    const { result } = setup();
    act(() => result.current.next());
    expect(result.current.current).toBe('b');
    expect(result.current.hasVisited('a')).toBe(true);
    expect(result.current.hasVisited('b')).toBe(false);
  });

  it('Β3 — μη γραμμικό: πηδά σε οποιοδήποτε βήμα, και πίσω', () => {
    const { result } = setup();
    act(() => result.current.goTo('c'));
    expect(result.current.isLast).toBe(true);
    act(() => result.current.prev());
    expect(result.current.current).toBe('b');
    expect(result.current.hasVisited('c')).toBe(true);
  });

  it('Β4 — στα άκρα, «Επόμενο»/«Προηγούμενο» δεν κάνουν τίποτα· το ίδιο βήμα δεν σημαδεύεται «επισκέφθηκε»', () => {
    const { result } = setup();
    act(() => result.current.prev());
    act(() => result.current.goTo('a'));
    expect(result.current.current).toBe('a');
    expect(result.current.hasVisited('a')).toBe(false);
    act(() => result.current.goTo('c'));
    act(() => result.current.next());
    expect(result.current.current).toBe('c');
  });

  it('Β5 — το `goTo` είναι σταθερό ανάμεσα στις αποδόσεις (ασφαλές ως εξάρτηση)', () => {
    const { result } = setup();
    const first = result.current.goTo;
    act(() => result.current.next());
    expect(result.current.goTo).toBe(first);
  });
});
