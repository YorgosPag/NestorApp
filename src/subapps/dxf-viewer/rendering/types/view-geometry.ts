/**
 * ADR-922 §3.14 — the basic view / extent shapes (`ViewTransform` · `Viewport` · `BoundingBox`) in a
 * LEAF with one type-only import, the sibling of `point2d.ts` (§5.1).
 *
 * They lived in `Types.ts`, whose type closure (grips · settings schemas · the entity union) the
 * geometry SSoTs projected into Cloud Functions (ADR-874, CHECK 3.93) cannot carry. `Types.ts`
 * re-exports them, so every existing consumer is untouched — one declaration, not two.
 *
 * @see docs/CENTRALIZED_SYSTEMS.md - Zoom & Pan Systems
 * @module rendering/types/view-geometry
 */

import type { Point2D } from './point2d';

/**
 * Viewport transformation interface
 *
 * @example
 * // Χρησιμοποίησε ZoomManager αντί για manual transform manipulation
 * zoomManager.setTransform(newTransform);
 */
export interface ViewTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface Viewport {
  x?: number;     // Optional x offset (defaults to 0)
  y?: number;     // Optional y offset (defaults to 0)
  width: number;
  height: number;
}

export interface BoundingBox {
  min: Point2D;
  max: Point2D;
}
