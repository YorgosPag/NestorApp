/**
 * ΧΡΥΣΗ ΙΣΟΔΥΝΑΜΙΑ — `straighteningRotation` (Π2 του rotation-matrix-ssot_plan, Σ0).
 *
 * Το `straightening-rotation.golden.json` καταγράφεται **ΠΡΙΝ** ο χειρόγραφος πίνακας γίνει
 * `composeAffine(translation, rotationAffine, translation)`. Μετά την αλλαγή πρέπει να βγαίνουν
 * **ίδια bits** (με το `−0` ως `+0`, απόφαση ed (δ)) και **ίδια pixels** στο `warpMask`.
 * Αν η γωνία περάσει στο `degToRad`, τα pixels είναι ο κριτής (απόφαση ed (γ)).
 *
 * Καταγραφή (μία φορά, στον ΣΗΜΕΡΙΝΟ κώδικα): `GOLDEN_RECORD=1 npx jest <αυτό το αρχείο>`.
 * ⛔ ΜΗΝ ξαναγράψεις το JSON για να περάσει.
 */

import { join } from 'node:path';

import { bytesBase64, goldenFixture, numberFieldBits } from '@/test-utils/golden-bits';
import { straighteningRotation, warpMask } from '../raster-warp';

const ANGLES = [0, 90, 180, -90, 7, 45, 33.3, -179.9, 1e-9] as const;
const SIZES = [[400, 300], [1, 1], [17, 5]] as const;

/** Μάσκα `cols × rows` με λοξές λωρίδες: κάθε περιστροφή μετακινεί ορατά άκρα. */
function stripeMask(cols: number, rows: number): Uint8Array {
  const mask = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) mask[y * cols + x] = (x + 2 * y) % 5 < 2 ? 1 : 0;
  return mask;
}

const MASKS = [[40, 30], [17, 5]] as const;

interface MatrixCase {
  readonly key: string;
  readonly size: readonly [number, number];
  readonly outputToInput: Record<string, string>;
}

interface MaskCase {
  readonly key: string;
  readonly size: readonly [number, number];
  readonly pixels: string;
}

interface Golden {
  readonly matrices: readonly MatrixCase[];
  readonly masks: readonly MaskCase[];
}

function measure(): Golden {
  const matrices = SIZES.flatMap(([w, h]) =>
    ANGLES.map((angle) => {
      const r = straighteningRotation(w, h, angle);
      return { key: `${w}x${h}@${angle}`, size: [r.width, r.height] as const, outputToInput: numberFieldBits(r.outputToInput) };
    }),
  );
  const masks = MASKS.flatMap(([cols, rows]) =>
    ANGLES.map((angle) => {
      const r = straighteningRotation(cols, rows, angle);
      const pixels = warpMask(stripeMask(cols, rows), cols, rows, r.outputToInput, r.width, r.height);
      return { key: `${cols}x${rows}@${angle}`, size: [r.width, r.height] as const, pixels: bytesBase64(pixels) };
    }),
  );
  return { matrices, masks };
}

const golden = goldenFixture(join(__dirname, 'straightening-rotation.golden.json'), measure);
const now = measure();

describe('straighteningRotation — golden (rotation-matrix-ssot Σ0)', () => {
  it('covers every case of the grid (no silent shrink of the golden)', () => {
    expect(golden.matrices.map((c) => c.key)).toEqual(now.matrices.map((c) => c.key));
    expect(golden.masks.map((c) => c.key)).toEqual(now.masks.map((c) => c.key));
  });

  it.each(now.matrices.map((c, i) => [c.key, i] as const))('matrix %s: same output size and same bits', (_key, i) => {
    expect(now.matrices[i]).toEqual(golden.matrices[i]);
  });

  it.each(now.masks.map((c, i) => [c.key, i] as const))('warpMask %s: same pixels', (_key, i) => {
    expect(now.masks[i]).toEqual(golden.masks[i]);
  });
});
