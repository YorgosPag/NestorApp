/**
 * @fileoverview **Προφόρτωση γειτόνων: η ΙΔΙΑ βαθμίδα που θα δειχτεί** (ADR-866 §2.14).
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Π1: ο γείτονας προφορτώνεται με άλλο `sizes` από αυτό που θα πάρει όταν γίνει τρέχων (άλλη βαθμίδα = σπατάλη).
 * - Π2: προφόρτωση πριν μετρηθεί το κουτί (μαντεμένο `sizes`).
 * - Π3: το `sizes` μπαίνει ΜΕΤΑ το `srcset` (η επιλογή βαθμίδας γίνεται με λάθος `sizes`).
 */

import React, { useRef } from 'react';
import { render } from '@testing-library/react';

import type { ProxyImagePreview } from '@/lib/storage/storage-object-url';

import { usePreloadAtZoomOne, zoomOneSourceOf } from '../use-zoom-resolution';

let mockBox = { width: 0, height: 0 };
jest.mock('@/hooks/media/useElementSize', () => ({
  ...jest.requireActual('@/hooks/media/useElementSize'),
  useElementSize: () => mockBox,
}));

const PORTRAIT: ProxyImagePreview = {
  src: '/p?w=640', srcSet: '/p?w=640 640w, /p?w=1280 1280w', ladder: [], dimensions: { width: 3000, height: 4000 },
} as ProxyImagePreview;

/** Καταγράφει τη σειρά των αναθέσεων σε κάθε `new Image()`. */
const assignments: string[][] = [];
class RecordingImage {
  private readonly log: string[] = [];
  decoding = '';
  constructor() { assignments.push(this.log); }
  set sizes(value: string) { this.log.push(`sizes=${value}`); }
  set srcset(value: string) { this.log.push(`srcset=${value}`); }
  set src(value: string) { this.log.push(`src=${value}`); }
}

function Probe({ neighbors }: { readonly neighbors: readonly ProxyImagePreview[] }) {
  const ref = useRef<HTMLElement>(null);
  usePreloadAtZoomOne(neighbors, ref);
  return <section ref={ref} />;
}

beforeEach(() => {
  assignments.length = 0;
  (global as unknown as { Image: unknown }).Image = RecordingImage;
});

describe('usePreloadAtZoomOne', () => {
  it('🔴 Π1+Π3 ίδιο `sizes` με την τρέχουσα στο ίδιο κουτί, και `sizes` ΠΡΙΝ το `srcset`', () => {
    mockBox = { width: 2352, height: 928 };
    render(<Probe neighbors={[PORTRAIT]} />);

    // Η κάθετη ζωγραφίζεται φραγμένη από το ύψος: (928 + ½ σκαλοπατιού) × 3/4 = 702 css px — ΟΧΙ το πλάτος του κουτιού.
    expect(zoomOneSourceOf(PORTRAIT, 702).sizes).toBe('702px');
    expect(assignments).toEqual([['sizes=702px', `srcset=${PORTRAIT.srcSet}`]]);
  });

  it('🔴 Π2 τίποτα πριν μετρηθεί το κουτί', () => {
    mockBox = { width: 0, height: 0 };
    render(<Probe neighbors={[PORTRAIT]} />);
    expect(assignments).toEqual([]);
  });
});
