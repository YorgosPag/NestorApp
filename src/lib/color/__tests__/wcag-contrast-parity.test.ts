/**
 * @jest-environment node
 *
 * ⚓ ADR-957 §3.18 · ADR-770 — **ΖΕΥΓΟΣ node ↔ runtime της αριθμητικής WCAG.**
 *
 * Η αριθμητική αντίθεσης ζει σε ΔΥΟ αρχεία, επίτηδες: `scripts/lib/contrast/wcag-contrast.js` (CJS — οι πύλες
 * 3.38/3.40/3.45 τρέχουν με σκέτο node και δεν εισάγουν TS) και `src/lib/color/wcag-contrast.ts` (ο κώδικας
 * παραγωγής δεν εισάγει από `scripts/`). Ένα δηλωμένο ζεύγος χωρίς εκτελεστική άγκυρα είναι σχόλιο: εδώ οι ΔΥΟ
 * υλοποιήσεις ρωτώνται τα ίδια σε πλέγμα και πρέπει να απαντούν το ίδιο — και τα όρια του `grade()` του script
 * ΕΙΝΑΙ το `WCAG_CONTRAST` του src.
 */

import type { Rgb } from '../hex-parse';
import {
  compositeOver,
  contrastRatio,
  contrastVerdict,
  luminanceContrast,
  relativeLuminance,
  WCAG_CONTRAST,
  worstPercentile,
} from '../wcag-contrast';

type Triplet = readonly [number, number, number];

// eslint-disable-next-line @typescript-eslint/no-require-imports
const script = require('../../../../scripts/lib/contrast/wcag-contrast') as {
  relativeLuminance: (rgb: Triplet) => number;
  contrastRatio: (a: Triplet, b: Triplet) => number;
  compositeOver: (fg: Triplet, bg: Triplet, alpha: number) => number[];
  grade: (ratio: number) => 'AAA' | 'AA' | 'AA-large' | 'FAIL';
};

const STEPS = [0, 1, 10, 11, 37, 64, 128, 191, 200, 254, 255];
const GRID: Rgb[] = STEPS.flatMap((r) => [0, 128, 255].flatMap((g) => [0, 77, 255].map((b) => ({ r, g, b }))));
const triplet = (c: Rgb): Triplet => [c.r, c.g, c.b];

describe('ζεύγος node ↔ runtime', () => {
  it('relativeLuminance: ίδια τιμή σε όλο το πλέγμα', () => {
    for (const c of GRID) expect(relativeLuminance(c)).toBeCloseTo(script.relativeLuminance(triplet(c)), 12);
  });

  it('contrastRatio: ίδια τιμή για κάθε ζεύγος του πλέγματος', () => {
    for (const a of GRID.slice(0, 40)) {
      for (const b of GRID.slice(-40)) expect(contrastRatio(a, b)).toBeCloseTo(script.contrastRatio(triplet(a), triplet(b)), 12);
    }
  });

  it('compositeOver: ίδια στρογγυλεμένα κανάλια (ό,τι ζωγραφίζει ο browser)', () => {
    for (const alpha of [0, 0.25, 0.42, 0.82, 1]) {
      for (const fg of GRID.slice(0, 20)) {
        for (const bg of GRID.slice(-20)) expect(triplet(compositeOver(fg, bg, alpha))).toEqual(script.compositeOver(triplet(fg), triplet(bg), alpha));
      }
    }
  });

  it('τα όρια του grade() του script ΕΙΝΑΙ το WCAG_CONTRAST', () => {
    const below = (x: number) => x - 1e-9;
    expect(script.grade(WCAG_CONTRAST.normal)).toBe('AA');
    expect(script.grade(below(WCAG_CONTRAST.normal))).toBe('AA-large');
    expect(script.grade(WCAG_CONTRAST.large)).toBe('AA-large');
    expect(script.grade(below(WCAG_CONTRAST.large))).toBe('FAIL');
    expect(contrastVerdict(WCAG_CONTRAST.normal)).toBe('pass');
    expect(contrastVerdict(below(WCAG_CONTRAST.normal))).toBe('large-only');
    expect(contrastVerdict(WCAG_CONTRAST.large)).toBe('large-only');
    expect(contrastVerdict(below(WCAG_CONTRAST.large))).toBe('fail');
  });
});

describe('πυρήνας', () => {
  it('λευκό σε μαύρο = 21:1 · ίδιο χρώμα = 1:1 · συμμετρικό', () => {
    const white = relativeLuminance({ r: 255, g: 255, b: 255 });
    const black = relativeLuminance({ r: 0, g: 0, b: 0 });
    expect(luminanceContrast(white, black)).toBeCloseTo(21, 10);
    expect(luminanceContrast(black, white)).toBeCloseTo(21, 10);
    expect(luminanceContrast(white, white)).toBe(1);
  });

  it('worstPercentile: το χειρότερο 5%, όχι ο μέσος — και κενό ⇒ +∞', () => {
    // 90 καλά (10:1) + 10 κακά (1,5:1): ο μέσος ≈ 9,15 θα «περνούσε»· το χειρότερο 5% πέφτει στα κακά.
    const ratios = [...Array(90).fill(10), ...Array(10).fill(1.5)];
    expect(worstPercentile(ratios)).toBe(1.5);
    // 2 κακά στα 100 (<5%) ⇒ δεν κρίνουν μόνα τους.
    expect(worstPercentile([...Array(98).fill(10), 1.5, 1.5])).toBe(10);
    expect(worstPercentile([])).toBe(Number.POSITIVE_INFINITY);
  });
});
