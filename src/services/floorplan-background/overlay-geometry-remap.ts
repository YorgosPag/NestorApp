/**
 * =============================================================================
 * Η ΜΕΤΑΦΟΡΑ ΤΗΣ ΓΕΩΜΕΤΡΙΑΣ ΤΩΝ OVERLAYS όταν αλλάζει η τοποθέτηση του υποβάθρου (ADR-340 Q10 · ADR-929 Φ5.2γ)
 * =============================================================================
 *
 *   vertex_new = inverse(T_new) ∘ T_old(vertex_old)
 *
 * Εξήχθη από το `calibration-remap.service` (N.7.1) ώστε να τη μοιράζονται **δύο** γραφείς με την ΙΔΙΑ μαθηματική:
 * η βαθμονόμηση του viewer και ο ενορχηστρωτής κλίμακας σχεδίου (`server/files/drawing-scale.server`, ADR-340 §3.13 Β).
 * Καθαρή γεωμετρία + ουρά εγγραφών — καμία ανάγνωση βάσης.
 *
 * @module services/floorplan-background/overlay-geometry-remap
 */

import 'server-only';

import type { Firestore } from '@/lib/firebaseAdmin';
import type { BackgroundTransform, Point2D } from '@/subapps/dxf-viewer/floorplan-background/providers/types';
import type { OverlayGeometry } from '@/types/floorplan-overlays';
import { applyAffine, invertAffine } from '@/lib/geometry/affine-2x3';
import { backgroundPlacementAffine } from '@/subapps/dxf-viewer/floorplan-background/geometry/raster-scene-mapping';

// ============================================================================
// AFFINE MATH (T·R·S, Y-UP CAD) — SSoT: floorplan-background/geometry/raster-scene-mapping
// ============================================================================

/** Firestore: 500 πράξεις ανά batch/συναλλαγή· μία κρατιέται για το έγγραφο του υποβάθρου. */
export const ATOMIC_LIMIT = 499;

/** Τοπικές συντεταγμένες υποβάθρου → κόσμος: το `T·R·S` του SSoT. */
export function applyTransform(p: Point2D, t: BackgroundTransform): Point2D {
  return applyAffine(backgroundPlacementAffine(t), p);
}

/**
 * Κόσμος → τοπικές συντεταγμένες υποβάθρου. Εκφυλισμένος στόχος (κλίμακα 0) ⇒ **σφάλμα**, όχι σιωπηλό μηδέν: ο
 * παλιός χειρόγραφος αντίστροφος έστελνε κάθε κορυφή στο 0, δηλαδή θα έγραφε σκουπίδια σε κάθε επικάλυψη του
 * ορόφου μέσα στην ίδια συναλλαγή με τη βαθμονόμηση.
 */
export function applyInverseTransform(p: Point2D, t: BackgroundTransform): Point2D {
  const inverse = invertAffine(backgroundPlacementAffine(t));
  if (!inverse) throw new Error('Calibration remap: degenerate background transform (zero scale)');
  return applyAffine(inverse, p);
}

export function remapVertex(
  v: Point2D,
  oldT: BackgroundTransform,
  newT: BackgroundTransform,
): Point2D {
  const world = applyTransform(v, oldT);
  return applyInverseTransform(world, newT);
}

export function remapPolygon(
  polygon: ReadonlyArray<Point2D>,
  oldT: BackgroundTransform,
  newT: BackgroundTransform,
): Point2D[] {
  return polygon.map((v) => remapVertex(v, oldT, newT));
}

/**
 * Remap geometry coordinates across an affine transform change (ADR-340 Phase 9).
 *
 * Handles the discriminated union by remapping each shape's coordinate-bearing
 * fields (x,y points) via `remapVertex`. Scalar fields (radius, fontSize,
 * rotation) preserved as-is — uniform-scale calibrations keep them visually
 * consistent; non-uniform calibrations on circle/arc/text are a known v1
 * limitation (auxiliary kinds; ADR §"Out of scope").
 *
 * Returns null if the geometry is malformed; caller skips the doc.
 */
export function remapGeometry(
  raw: unknown,
  oldT: BackgroundTransform,
  newT: BackgroundTransform,
): OverlayGeometry | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as { type?: string } & Record<string, unknown>;
  switch (g.type) {
    case 'polygon': {
      const verts = readPolygon((g as { vertices?: unknown }).vertices);
      if (verts.length === 0) return null;
      const remapped = verts.map((v) => remapVertex(v, oldT, newT));
      const out: OverlayGeometry = { type: 'polygon', vertices: remapped };
      if (typeof (g as { closed?: unknown }).closed === 'boolean') {
        (out as { closed?: boolean }).closed = (g as { closed?: boolean }).closed;
      }
      return out;
    }
    case 'line': {
      const start = (g as { start?: unknown }).start;
      const end = (g as { end?: unknown }).end;
      if (!isPoint(start) || !isPoint(end)) return null;
      return {
        type: 'line',
        start: remapVertex(start, oldT, newT),
        end: remapVertex(end, oldT, newT),
      };
    }
    case 'circle': {
      const center = (g as { center?: unknown }).center;
      const radius = (g as { radius?: unknown }).radius;
      if (!isPoint(center) || typeof radius !== 'number') return null;
      return {
        type: 'circle',
        center: remapVertex(center, oldT, newT),
        radius,
      };
    }
    case 'arc': {
      const center = (g as { center?: unknown }).center;
      const radius = (g as { radius?: unknown }).radius;
      const startAngle = (g as { startAngle?: unknown }).startAngle;
      const endAngle = (g as { endAngle?: unknown }).endAngle;
      if (
        !isPoint(center) ||
        typeof radius !== 'number' ||
        typeof startAngle !== 'number' ||
        typeof endAngle !== 'number'
      ) {
        return null;
      }
      const out: OverlayGeometry = {
        type: 'arc',
        center: remapVertex(center, oldT, newT),
        radius,
        startAngle,
        endAngle,
      };
      const ccw = (g as { counterclockwise?: unknown }).counterclockwise;
      if (typeof ccw === 'boolean') {
        (out as { counterclockwise?: boolean }).counterclockwise = ccw;
      }
      return out;
    }
    case 'dimension': {
      const from = (g as { from?: unknown }).from;
      const to = (g as { to?: unknown }).to;
      if (!isPoint(from) || !isPoint(to)) return null;
      const out: OverlayGeometry = {
        type: 'dimension',
        from: remapVertex(from, oldT, newT),
        to: remapVertex(to, oldT, newT),
      };
      const offset = (g as { offset?: unknown }).offset;
      const value = (g as { value?: unknown }).value;
      const unit = (g as { unit?: unknown }).unit;
      if (typeof offset === 'number') (out as { offset?: number }).offset = offset;
      if (typeof value === 'string') (out as { value?: string }).value = value;
      if (unit === 'm' || unit === 'cm' || unit === 'mm') {
        (out as { unit?: 'm' | 'cm' | 'mm' }).unit = unit;
      }
      return out;
    }
    case 'measurement': {
      const points = readPolygon((g as { points?: unknown }).points);
      const mode = (g as { mode?: unknown }).mode;
      const value = (g as { value?: unknown }).value;
      const unit = (g as { unit?: unknown }).unit;
      if (
        points.length === 0 ||
        (mode !== 'distance' && mode !== 'area' && mode !== 'angle') ||
        typeof value !== 'number' ||
        typeof unit !== 'string'
      ) {
        return null;
      }
      return {
        type: 'measurement',
        points: points.map((p) => remapVertex(p, oldT, newT)),
        mode,
        value,
        unit,
      };
    }
    case 'text': {
      const position = (g as { position?: unknown }).position;
      const text = (g as { text?: unknown }).text;
      if (!isPoint(position) || typeof text !== 'string') return null;
      const out: OverlayGeometry = {
        type: 'text',
        position: remapVertex(position, oldT, newT),
        text,
      };
      const fontSize = (g as { fontSize?: unknown }).fontSize;
      const rotation = (g as { rotation?: unknown }).rotation;
      if (typeof fontSize === 'number') (out as { fontSize?: number }).fontSize = fontSize;
      if (typeof rotation === 'number') (out as { rotation?: number }).rotation = rotation;
      return out;
    }
    default:
      return null;
  }
}

function isPoint(p: unknown): p is Point2D {
  return (
    typeof p === 'object' &&
    p !== null &&
    typeof (p as Point2D).x === 'number' &&
    typeof (p as Point2D).y === 'number'
  );
}

function readPolygon(raw: unknown): Point2D[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isPoint) as Point2D[];
}

/** Το doc του Admin SDK, παράγωγο από τον ΗΔΗ εισαγόμενο `Firestore`. */
export type OverlayDoc = Awaited<ReturnType<ReturnType<Firestore['collection']>['get']>>['docs'][number];

/**
 * ADR-929 Φ5.2γ — ό,τι κοινό έχουν batch και συναλλαγή του Admin SDK για εμάς: `update`. Ο ατομικός κλάδος
 * γράφει πλέον μέσα σε **συναλλαγή** (ανάγνωση + έλεγχος σύγκρουσης + εγγραφή), ο τμηματικός σε batches.
 */
export interface GeometryWriter {
  update(ref: OverlayDoc['ref'], data: Record<string, unknown>): unknown;
}

/**
 * Βάζει στην ουρά ενός batch τις ενημερώσεις γεωμετρίας για ένα σύνολο overlay docs.
 *
 * N.18 — ο ίδιος βρόχος ζούσε δύο φορές: μία στον ατομικό κλάδο (≤500 overlays, ένα
 * batch μαζί με το background doc) και μία στον τμηματικό. Οι δύο κλάδοι διαφέρουν
 * **μόνο** στο πώς δεσμεύονται τα batches — όχι στο τι γράφεται σε κάθε overlay.
 *
 * @returns πόσα ΟΝΤΩΣ μπήκαν στην ουρά· τα malformed προσπερνιούνται και είναι η
 *          διαφορά που γίνεται `overlaysSkipped` (ΔΕΝ μετακινήθηκαν στον κόσμο).
 */
export function queueGeometryRemap(
  writer: GeometryWriter, docs: readonly OverlayDoc[], oldTransform: BackgroundTransform, newTransform: BackgroundTransform, now: number,
): number {
  let queued = 0;
  for (const doc of docs) {
    const remappedGeometry = remapGeometry(
      doc.data().geometry, oldTransform, newTransform,
    );
    if (!remappedGeometry) continue;
    writer.update(doc.ref, { geometry: remappedGeometry, updatedAt: now });
    queued += 1;
  }
  return queued;
}
