/**
 * @fileoverview Η απόσταση από το κατώφλι φωτογραφιών συμφωνεί με τη βαθμολογία (ADR-842 §7.7.6).
 */

import {
  MEDIA_THRESHOLDS,
  computePhotoScore,
  photosShortOfOptimal,
} from '@/constants/media-completion-thresholds';

describe('photosShortOfOptimal', () => {
  it('μετρά ως το optimal του είδους', () => {
    expect(photosShortOfOptimal(3, 'apartment')).toBe(5);
    expect(photosShortOfOptimal(0, 'apartment')).toBe(8);
    expect(photosShortOfOptimal(1, 'storage')).toBe(1);
  });

  it('ποτέ αρνητικό, και ανθεκτικό σε άκυρη μέτρηση', () => {
    expect(photosShortOfOptimal(50, 'apartment')).toBe(0);
    expect(photosShortOfOptimal(-2, 'apartment')).toBe(8);
    expect(photosShortOfOptimal(Number.NaN, 'apartment')).toBe(8);
  });

  it('άγνωστο είδος ⇒ το ίδιο κατώφλι που χρησιμοποιεί και η βαθμολογία', () => {
    expect(photosShortOfOptimal(2, 'κάτι-άγνωστο')).toBe(MEDIA_THRESHOLDS.apartment.photos.optimal - 2);
  });

  it('🔴 «λείπουν 0» ⇔ πλήρης βαθμός — για ΚΑΘΕ είδος και κάθε πλήθος', () => {
    for (const type of Object.keys(MEDIA_THRESHOLDS)) {
      for (let count = 0; count <= 25; count += 1) {
        expect(photosShortOfOptimal(count, type) === 0).toBe(computePhotoScore(count, type) >= 1);
      }
    }
  });
});
