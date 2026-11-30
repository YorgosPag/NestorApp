// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/text-engine/outline/em-text-ink.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:00f25d41a2e4bad4f02286f1a1fa915e66ea2edeb4e5a843f48357618f3e496d

/**
 * ADR-922 §3.14 — a single line of «UI-font» text (font size = em, the canvas `buildUIFont(px)` +
 * `fillText` convention) as REAL glyph outlines in world coordinates.
 *
 * The canvas paints dimension labels with `ctx.font = buildUIFont(heightPx, family)`: the height
 * is the FONT SIZE (em), not the CAD cap height that `textOutlinesOf` expects. To land the same
 * glyphs at the same size, the height handed to the outline kernel is `em × capHeightRatio(face)`
 * — the exact inverse of the kernel's own `emSizeForTextHeight` (`h / capHeightRatio`), so the
 * outlines come out at precisely `em`. Same face resolution (`resolveEntityFont`: «arial» →
 * Liberation Sans, metric-compatible with the browser's Arial), same layout, same affine.
 *
 * Portable (projected into Cloud Functions, ADR-874). Faces must be registered first, else `null`.
 *
 * @module text-engine/outline/em-text-ink
 */

import type { Point2D } from '../../rendering/types/point2d';
import type { DxfTextShape } from '../../canvas-v2/dxf-canvas/dxf-text-shape';
import type { TextVerticalAnchor } from '../types/text-ast.types';
import { resolveEntityFont } from '../fonts/font-resolver';
import { capHeightRatio } from '../fonts/text-height-scale';
import { measureText } from '../fonts/glyph-renderer';
import { textShapeInkOf, type SceneTextInk } from './scene-text-ink';

export interface EmTextSpec {
  readonly text: string;
  /** Anchor in world coordinates (y up). */
  readonly position: Point2D;
  /** Font size (em) in world units. */
  readonly em: number;
  /** World rotation, degrees CCW. */
  readonly rotationDeg: number;
  readonly fontFamily: string;
  readonly align: 'left' | 'center' | 'right';
  readonly baseline: TextVerticalAnchor;
}

/** The glyph outlines of one em-sized line, or `null` (no loaded face / non-positive size). */
export function emTextInkOf(spec: EmTextSpec): SceneTextInk | null {
  if (!(spec.em > 0) || !spec.text) return null;
  const resolved = resolveEntityFont(spec.fontFamily);
  if (!resolved) return null;
  const shape: DxfTextShape = {
    id: 'em-text',
    type: 'text',
    visible: true,
    position: spec.position,
    text: spec.text,
    height: spec.em * capHeightRatio(resolved),
    rotation: spec.rotationDeg,
    textStyle: { fontFamily: spec.fontFamily, textAlign: spec.align, textBaseline: spec.baseline },
  };
  return textShapeInkOf(shape);
}

/** Advance width (world) of one em-sized line in its resolved face — the `ctx.measureText` twin. `null` = no face. */
export function emTextWidthOf(text: string, em: number, fontFamily: string): number | null {
  const resolved = resolveEntityFont(fontFamily);
  if (!resolved || !(em > 0)) return null;
  return measureText(resolved.font, text, em).width;
}
