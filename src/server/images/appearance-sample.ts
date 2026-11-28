import 'server-only';

/**
 * @fileoverview **Δείγμα όψης μιας εικόνας** για το `compareAppearance` (ADR-951 §4.4).
 * @module server/images/appearance-sample
 * @related lib/images/appearance-compare (η κρίση) · server/images/raster-encoder (`decodeOriented`, η ΜΙΑ αποκωδικοποίηση)
 *
 * Στραμμένη (`decodeOriented`) → sRGB → **πάνω σε λευκό** (το χαρτί του PDF· διάφανο και λευκό φαίνονται ίδια εκεί) →
 * `edge × edge` με `fill` (η αναλογία κρατιέται χωριστά) → ωμά RGB. Αποτυχία αποκωδικοποίησης ⇒ `null`.
 */

import { APPEARANCE_SAMPLE_EDGE, type AppearanceSample } from '@/lib/images/appearance-compare';
import { imageDimensionsIn } from '@/lib/images/stored-image-dimensions';
import { readImageMetadata } from './image-metadata';
import { decodeOriented } from './raster-encoder';

const PAPER_WHITE = { r: 255, g: 255, b: 255 } as const;

export async function sampleAppearance(bytes: Buffer, edge: number = APPEARANCE_SAMPLE_EDGE): Promise<AppearanceSample | null> {
  try {
    const dimensions = await imageDimensionsIn(bytes, readImageMetadata);
    if (dimensions === null) return null;
    const rgb = await decodeOriented(bytes)
      .toColourspace('srgb')
      .flatten({ background: PAPER_WHITE })
      .resize(edge, edge, { fit: 'fill', kernel: 'lanczos3' })
      .removeAlpha()
      .raw()
      .toBuffer();
    return { rgb: new Uint8Array(rgb.buffer, rgb.byteOffset, rgb.byteLength), edge, aspect: dimensions.width / dimensions.height };
  } catch {
    return null;
  }
}
