/**
 * crop-handle-geometry — οι 8 λαβές του crop region πάνω στην οθόνη (ADR-366 §C.6.Q6 · ADR-957 §3.30).
 *
 * Καθαρή γεωμετρία, χωρίς DOM. Η θέση κάθε λαβής ΔΕΝ είναι χειρόγραφος χάρτης: είναι το κέντρο του ορθογωνίου
 * ± πρόσημο·μισή διάσταση, με το πρόσημο από τη ΜΙΑ πυξίδα (`compassHandleSign`).
 *
 * @module bim-3d/render/crop-region/crop-handle-geometry
 */

import { compassHandleSign } from '@/lib/geometry/compass-handle';
import type { CropRegionRect } from '../../stores/ViewMode3DStore';
import type { CropHandle } from './CropRegionStore';

/** Σειρά απόδοσης των λαβών (απόφαση της επιφάνειας): πάνω σειρά · μέση · κάτω. */
export const CROP_HANDLES: readonly CropHandle[] = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'];

/** Το σημείο (pixels του δοχείου) όπου κάθεται η λαβή, για ορθογώνιο σε κανονικοποιημένες συντεταγμένες 0-1. */
export function cropHandlePoint(
  handle: CropHandle,
  rect: CropRegionRect,
  cw: number,
  ch: number,
): { left: number; top: number } {
  const { x: sx, y: sy } = compassHandleSign(handle);
  const halfW = (rect.w * cw) / 2;
  const halfH = (rect.h * ch) / 2;
  return {
    left: rect.x * cw + halfW + sx * halfW,
    top: rect.y * ch + halfH + sy * halfH,
  };
}
