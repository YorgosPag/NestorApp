/**
 * ⚓ ADR-957 §3.16 — ο κύκλος ζωής των object URLs, ΕΝΑΣ για τον επιλογέα εξωφύλλου και τις κάρτες προτύπων:
 * ό,τι δόθηκε ανακαλείται ΜΙΑ φορά (ρητά ή στο unmount), και ξένο URL δεν αγγίζεται ποτέ.
 */

import { renderHook } from '@testing-library/react';

import { COVER_THUMB_EDGE, useObjectUrls } from '../use-object-urls';

describe('useObjectUrls', () => {
  let counter = 0;
  const revoked: string[] = [];
  const realCreate = URL.createObjectURL;
  const realRevoke = URL.revokeObjectURL;

  beforeEach(() => {
    counter = 0;
    revoked.length = 0;
    URL.createObjectURL = () => `blob:test/${++counter}`;
    URL.revokeObjectURL = (url: string) => { revoked.push(url); };
  });
  afterEach(() => {
    URL.createObjectURL = realCreate;
    URL.revokeObjectURL = realRevoke;
  });

  it('ρητή ανάκληση μία φορά· ξένο ή undefined URL αγνοείται· τα υπόλοιπα ανακαλούνται στο unmount', () => {
    const { result, unmount } = renderHook(() => useObjectUrls());
    const first = result.current.create(new Blob());
    const second = result.current.create(new Blob());
    result.current.revoke(first);
    result.current.revoke(first);
    result.current.revoke('blob:foreign');
    result.current.revoke(undefined);
    expect(revoked).toEqual([first]);
    unmount();
    expect(revoked).toEqual([first, second]);
  });

  it('σταθερή ταυτότητα ανάμεσα στις αποδόσεις (τα effects που εξαρτώνται από αυτό δεν ξανατρέχουν)', () => {
    const { result, rerender } = renderHook(() => useObjectUrls());
    const before = result.current;
    rerender();
    expect(result.current).toBe(before);
  });

  it('η μικρογραφία εξωφύλλου έχει μακριά πλευρά 320 px', () => {
    expect(COVER_THUMB_EDGE).toBe(320);
  });
});
