/**
 * ΧΡΥΣΗ ΙΣΟΔΥΝΑΜΙΑ — `backgroundPlacementAffine` · `rasterToSceneAffine` (Π3 του rotation-matrix-ssot_plan, Σ0).
 *
 * Το `raster-scene-mapping.golden.json` καταγράφεται **ΠΡΙΝ** ο χειρόγραφος `T·R·S` γίνει
 * `composeAffine(translation, composeAffine(rotationAffine(degToRad(θ)), scale))`, το τοπικό `DEG_TO_RAD`
 * σβηστεί, και ο ταυτοτικός πίνακας του `screen-y-down` γίνει `IDENTITY_AFFINE`. Μετά την αλλαγή πρέπει
 * να βγαίνουν **ίδια bits** (με το `−0` ως `+0`, απόφαση ed (δ)). Ο διακομιστής (`overlay-geometry-remap`)
 * καταναλώνει τον ίδιο πίνακα, άρα αυτό το golden καλύπτει και εκείνον.
 *
 * Καταγραφή (μία φορά, στον ΣΗΜΕΡΙΝΟ κώδικα): `GOLDEN_RECORD=1 npx jest <αυτό το αρχείο>`.
 * ⛔ ΜΗΝ ξαναγράψεις το JSON για να περάσει.
 */

import { join } from 'node:path';

import { goldenFixture, numberFieldBits } from '@/test-utils/golden-bits';
import type { BackgroundTransform } from '../../providers/types';
import { backgroundPlacementAffine, rasterToSceneAffine, type RasterAxisConvention } from '../raster-scene-mapping';

const ANGLES = [0, 90, 180, -90, 7, 45, 33.3, -179.9, 1e-9] as const;
const SCALES = [1, 0.5, -1, 1e-3, 2.37] as const;
const TRANSLATIONS = [[0, 0], [12.5, -7.25]] as const;
const CONVENTIONS: readonly RasterAxisConvention[] = ['cad-y-up', 'screen-y-down'];
const BOUNDS = { width: 640, height: 480 } as const;

interface Case {
  readonly key: string;
  readonly placement: Record<string, string>;
  readonly toScene: Readonly<Record<RasterAxisConvention, Record<string, string>>>;
}

function transforms(): Array<{ key: string; transform: BackgroundTransform }> {
  return ANGLES.flatMap((rotation) =>
    SCALES.flatMap((scaleX) =>
      SCALES.flatMap((scaleY) =>
        TRANSLATIONS.map(([translateX, translateY]) => ({
          key: `r${rotation} s${scaleX},${scaleY} t${translateX},${translateY}`,
          transform: { rotation, scaleX, scaleY, translateX, translateY },
        })),
      ),
    ),
  );
}

function measure(): readonly Case[] {
  return transforms().map(({ key, transform }) => {
    const placement = { transform, naturalBounds: BOUNDS };
    const toScene = Object.fromEntries(
      CONVENTIONS.map((convention) => [convention, numberFieldBits(rasterToSceneAffine(placement, convention))]),
    ) as Record<RasterAxisConvention, Record<string, string>>;
    return { key, placement: numberFieldBits(backgroundPlacementAffine(transform)), toScene };
  });
}

const golden = goldenFixture(join(__dirname, 'raster-scene-mapping.golden.json'), measure);
const now = measure();

describe('raster-scene-mapping — golden (rotation-matrix-ssot Σ0)', () => {
  it('covers every case of the grid (no silent shrink of the golden)', () => {
    expect(golden.map((c) => c.key)).toEqual(now.map((c) => c.key));
  });

  it.each(now.map((c, i) => [c.key, i] as const))('%s: same placement and raster→scene bits', (_key, i) => {
    expect(now[i]).toEqual(golden[i]);
  });
});
