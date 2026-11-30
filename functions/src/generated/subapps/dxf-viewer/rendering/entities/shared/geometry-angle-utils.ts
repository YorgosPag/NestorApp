// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/rendering/entities/shared/geometry-angle-utils.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:9d6847c66981e381959c6d9ddc797d145fa419a9d09a95aa0566e3fc0019f9ca

/**
 * GEOMETRY ANGLE UTILITIES
 * ADR-065: Extracted from geometry-utils.ts — Angle conversion, normalization, constants, text rotation
 */

import type { Point2D } from '../../types/point2d';
// 🏢 ADR-065: Centralized Distance Calculation & Angle Calculation
// 🏢 ADR-070: Centralized Vector Magnitude
// 🏢 ADR-072: Centralized Dot Product
// 🏢 ADR-090: Centralized Point Vector Operations
import { calculateAngle, subtractPoints, dotProduct, vectorMagnitude } from './geometry-vector-utils';
// 🏢 ADR-077: Centralized TAU Constant
import { TAU } from '../../primitives/canvasPaths';
import { normalizeTextAngle } from '../../../../../lib/geometry/angle';

// ===== BISECTOR ANGLE =====
// 🏢 ADR-073: Centralized Midpoint/Bisector Calculations (2026-01-31)

/**
 * Calculate the bisector angle between two angles
 * ✅ CENTRALIZED: Single source of truth για angle bisector
 *
 * Used for: angle measurement labels, polyline corner arcs, preview arc text
 *
 * @param angle1 - First angle in radians
 * @param angle2 - Second angle in radians
 * @returns The bisector angle (average of the two angles)
 *
 * @example
 * const bisector = bisectorAngle(angle1, angle2);
 * const labelX = vertex.x + Math.cos(bisector) * distance;
 */
export function bisectorAngle(angle1: number, angle2: number): number {
  return (angle1 + angle2) / 2;
}

// ===== ANGLE CALCULATIONS =====

/**
 * Calculate angle between two vectors from a common point
 */
export function angleBetweenPoints(vertex: Point2D, point1: Point2D, point2: Point2D): number {
  // 🏢 ADR-090: Use centralized point subtraction
  const v1 = subtractPoints(point1, vertex);
  const v2 = subtractPoints(point2, vertex);

  // 🏢 ADR-072: Use centralized dot product
  const dot = dotProduct(v1, v2);
  // 🏢 ADR-070: Use centralized vector magnitude
  const mag1 = vectorMagnitude(v1);
  const mag2 = vectorMagnitude(v2);

  if (mag1 === 0 || mag2 === 0) return 0;

  const cosAngle = dot / (mag1 * mag2);
  const clampedCos = Math.max(-1, Math.min(1, cosAngle));

  return Math.acos(clampedCos);
}

/**
 * Calculate angle from horizontal (0 to 2π)
 */
export function angleFromHorizontal(start: Point2D, end: Point2D): number {
  // 🏢 ADR-065: Use centralized calculateAngle
  let angle = calculateAngle(start, end);
  if (angle < 0) angle += TAU;
  return angle;
}

// ===== ANGLE CONVERSION + NORMALIZATION =====
// 🏢 ADR-067 · ADR-068 · ADR-134 — η ΜΙΑ δήλωση ζει στο `@/lib/geometry/angle` (καθαρή, χωρίς
// εισαγωγές — ADR-884 §4.8: τη χρειάζεται ο δημόσιος θεατής περιήγησης χωρίς τον κόσμο της απόδοσης).
// Εδώ ΜΟΝΟ επανεξαγωγή, ώστε κανένας εισαγωγέας του subapp να μη χρειαστεί αλλαγή.
export {
  DEGREES_TO_RADIANS,
  RADIANS_TO_DEGREES,
  degToRad,
  radToDeg,
  normalizeAngleDiff,
  normalizeAngleRad,
  normalizeAngleDeg,
} from '../../../../../lib/geometry/angle';

// ===== ANGULAR CONSTANTS =====
// 🏢 ADR-103: Centralized Angular Constants (2026-01-31)
// `RIGHT_ANGLE` (π/2 — text rotation flip checks, vertical text rotation; used by text-labeling-utils,
// BaseEntityRenderer, RulerRenderer, LayerRenderer) ζει στο `@/lib/geometry/angle` μαζί με το
// `normalizeTextAngle` (ADR-920 Β4.8). Εδώ ΜΟΝΟ επανεξαγωγή.
export { RIGHT_ANGLE } from '../../../../../lib/geometry/angle';

/**
 * Arrow angle constant: 30° in radians (π/6)
 * Usage: Arrow head rendering angles
 * @see ghost-entity-renderer.ts
 */
export const ARROW_ANGLE = Math.PI / 6;  // ≈ 0.5236 rad (30°)

// ===== TEXT ROTATION UTILITIES =====
// 🏢 ADR-112: Centralized Text Rotation Pattern (2026-02-01)

// `normalizeTextAngle` (never upside-down, CAD standard) ζει στο `@/lib/geometry/angle` (ADR-920 Β4.8): οι ετικέτες
// ισοϋψών της αγγελίας κάνουν την ίδια ερώτηση έξω από το subapp (CHECK 3.62). Επανεξαγωγή + τοπική χρήση παρακάτω.
export { normalizeTextAngle } from '../../../../../lib/geometry/angle';

/**
 * 🏢 ENTERPRISE: Execute render function within rotated text context
 *
 * Handles the complete pattern: save → translate → normalize angle → rotate → render → restore
 * Eliminates duplicate code across text rendering functions.
 *
 * @param ctx - Canvas 2D rendering context
 * @param position - Text position with angle { x, y, angle }
 * @param renderFn - Function to execute (renders text at origin after transformation)
 *
 * @example
 * withTextRotation(ctx, { x: 100, y: 50, angle: Math.PI / 3 }, () => {
 *   ctx.fillText('Distance: 5.00', 0, 0);
 * });
 *
 * @see ADR-112: Text Rotation Pattern Centralization
 */
export function withTextRotation(
  ctx: CanvasRenderingContext2D,
  position: { x: number; y: number; angle: number },
  renderFn: () => void
): void {
  ctx.save();
  ctx.translate(position.x, position.y);
  ctx.rotate(normalizeTextAngle(position.angle));
  renderFn();
  ctx.restore();
}

/**
 * 🏢 ENTERPRISE: Execute render function with optional text rotation
 *
 * Useful when rotation is conditionally enabled (e.g., rotateWithLine option).
 * If angle is undefined, no rotation is applied.
 *
 * @param ctx - Canvas 2D rendering context
 * @param position - Text position { x, y }
 * @param angle - Optional angle in radians (if undefined, no rotation)
 * @param renderFn - Function to execute
 *
 * @example
 * // With rotation
 * withOptionalTextRotation(ctx, { x: 100, y: 50 }, Math.PI / 4, () => {
 *   ctx.fillText('Label', 0, 0);
 * });
 *
 * // Without rotation (angle undefined)
 * withOptionalTextRotation(ctx, { x: 100, y: 50 }, undefined, () => {
 *   ctx.fillText('Label', 0, 0);
 * });
 *
 * @see ADR-112: Text Rotation Pattern Centralization
 */
export function withOptionalTextRotation(
  ctx: CanvasRenderingContext2D,
  position: { x: number; y: number },
  angle: number | undefined,
  renderFn: () => void
): void {
  ctx.save();
  ctx.translate(position.x, position.y);
  if (angle !== undefined) {
    ctx.rotate(normalizeTextAngle(angle));
  }
  renderFn();
  ctx.restore();
}
