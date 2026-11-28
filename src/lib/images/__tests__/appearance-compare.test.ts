/**
 * ADR-951 §4.3/§4.4 — **«φαίνονται ίδιες;»**: η κρίση πάνω σε δείγματα RGB.
 *
 * Οι περιπτώσεις αντιστοιχούν στη μέτρηση της παραγωγής: ίδια όψη με θόρυβο επανακωδικοποίησης ⇒ ίδιο · καθρέφτης ⇒
 * άλλο · **μόνο χρώμα** (που ένα perceptual hash γκρι θα έβγαζε «ίδιο») ⇒ άλλο · άλλη αναλογία ⇒ άλλο · άκυρα δείγματα
 * ⇒ ποτέ «ίδιο».
 */

import {
  APPEARANCE_SAMPLE_EDGE,
  compareAppearance,
  type AppearanceSample,
} from '../appearance-compare';

const EDGE = APPEARANCE_SAMPLE_EDGE;

/** Ένα «λογότυπο»: λευκό χαρτί με χρωματιστή μπάρα στο αριστερό μισό. */
function logo(colour: readonly [number, number, number], transform: (x: number, y: number) => [number, number] = (x, y) => [x, y]): Uint8Array {
  const rgb = new Uint8Array(EDGE * EDGE * 3).fill(255);
  for (let y = 0; y < EDGE; y += 1) {
    for (let x = 0; x < EDGE; x += 1) {
      const [sx] = transform(x, y);
      if (sx < EDGE / 2 && y > EDGE / 4 && y < (3 * EDGE) / 4) rgb.set(colour, (y * EDGE + x) * 3);
    }
  }
  return rgb;
}

const sample = (rgb: Uint8Array, aspect = 1): AppearanceSample => ({ rgb, edge: EDGE, aspect });
const BLUE = [20, 60, 200] as const;

describe('compareAppearance', () => {
  it('ίδια όψη με θόρυβο επανακωδικοποίησης (±1) ⇒ ίδια', () => {
    const base = logo(BLUE);
    const noisy = base.map((value, i) => (i % 7 === 0 ? Math.max(0, value - 1) : value));
    expect(compareAppearance(sample(base), sample(noisy))).toMatchObject({ same: true, aspectMatches: true });
  });

  it('καθρέφτης ⇒ άλλη', () => {
    const mirrored = logo(BLUE, (x, y) => [EDGE - 1 - x, y]);
    const result = compareAppearance(sample(logo(BLUE)), sample(mirrored));
    expect(result.same).toBe(false);
    expect(result.outlierShare).toBeGreaterThan(0.1);
  });

  it('🔴 ΜΟΝΟ άλλο χρώμα, ίδιο σχήμα ⇒ άλλη (εδώ σπάει ένα perceptual hash σε γκρι)', () => {
    expect(compareAppearance(sample(logo(BLUE)), sample(logo([200, 60, 20]))).same).toBe(false);
  });

  it('άλλη αναλογία πλευρών ⇒ άλλη, ακόμη κι αν το δείγμα είναι ίδιο', () => {
    const result = compareAppearance(sample(logo(BLUE), 1), sample(logo(BLUE), 2));
    expect(result).toMatchObject({ same: false, aspectMatches: false, meanDiff: 0 });
  });

  it.each([
    ['άλλο μέγεθος δείγματος', { rgb: new Uint8Array(3), edge: 1, aspect: 1 }],
    ['κομμένο δείγμα', { rgb: new Uint8Array(10), edge: EDGE, aspect: 1 }],
    ['μηδενική αναλογία', { rgb: logo(BLUE), edge: EDGE, aspect: 0 }],
  ])('%s ⇒ ποτέ «ίδια»', (_label, broken) => {
    expect(compareAppearance(sample(logo(BLUE)), broken).same).toBe(false);
  });
});
