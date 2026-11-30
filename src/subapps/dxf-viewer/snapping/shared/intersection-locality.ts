/**
 * @fileoverview **Τα κομμάτια της γεωμετρίας που μπορούν να τμηθούν μέσα στο άνοιγμα του κέρσορα** — για την έλξη ΤΟΜΗΣ
 *   τη στιγμή της κίνησης (AutoCAD-style), όχι για προϋπολογισμό όλων των ζευγών της σκηνής.
 * @related ../engines/IntersectionSnapEngine (ο ΜΟΝΟΣ καταναλωτής) · ../orchestrator/snap-broad-phase (ADR-728: ποιες οντότητες
 *   φτάνουν εδώ — όσες το AABB τους αγγίζει το άνοιγμα)
 * @module subapps/dxf-viewer/snapping/shared/intersection-locality
 *
 * 🔑 Μια τομή μέσα στο άνοιγμα ανήκει σε δύο **τμήματα** που περνούν από το άνοιγμα. Άρα μια μεγάλη πολυγραμμή (πλαίσιο σχεδίου,
 *   ισοϋψής, περίγραμμα PDF) κόβεται στα τμήματα που αγγίζουν το κουτί του ανοίγματος — αλλιώς ένα ζεύγος δύο πολυγραμμών των
 *   χιλιάδων κορυφών κοστίζει εκατομμύρια ελέγχους ανά κίνηση ποντικιού.
 * 🔑 Κάθε κομμάτι κρατά το `id` της οντότητας-γονέα: το `excludeEntityId` και ο υποψήφιος δείχνουν την ΠΡΑΓΜΑΤΙΚΗ οντότητα.
 * ⚠️ Πολυγραμμή με τόξα (`bulges`) δεν κόβεται: μένει ολόκληρη, ώστε ο υπολογιστής τομών να βλέπει τα τόξα της.
 */

import type { Point2D } from '../../rendering/types/Types';
import type { Entity } from '../extended-types';
import { isEntityVisibleForSnap } from './snap-visibility';

/** Πολυγραμμές με λιγότερες κορυφές μένουν ολόκληρες — το κόψιμο δεν θα κέρδιζε τίποτα. */
const LOCALIZE_MIN_VERTICES = 8;

interface ApertureBox {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

const segmentTouches = (a: Point2D, b: Point2D, box: ApertureBox): boolean =>
  Math.max(a.x, b.x) >= box.minX && Math.min(a.x, b.x) <= box.maxX
  && Math.max(a.y, b.y) >= box.minY && Math.min(a.y, b.y) <= box.maxY;

const hasArcs = (bulges: readonly number[] | undefined): boolean => !!bulges?.some((b) => b !== 0);

/** Τα τμήματα μιας ευθύγραμμης πολυγραμμής που αγγίζουν το `box`, ως γραμμές με το `id` της πολυγραμμής. */
function polylinePieces(entity: Entity, vertices: readonly Point2D[], closed: boolean, box: ApertureBox): Entity[] {
  const pieces: Entity[] = [];
  const count = closed ? vertices.length : vertices.length - 1;
  for (let i = 0; i < count; i++) {
    const start = vertices[i];
    const end = vertices[(i + 1) % vertices.length];
    if (segmentTouches(start, end, box)) {
      pieces.push({ id: entity.id, type: 'line', layerId: entity.layerId, start, end });
    }
  }
  return pieces;
}

function localize(entity: Entity, box: ApertureBox): Entity[] {
  if (entity.type !== 'polyline' && entity.type !== 'lwpolyline') return [entity];
  const { vertices, closed, bulges } = entity;
  if (!vertices || vertices.length < LOCALIZE_MIN_VERTICES || hasArcs(bulges)) return [entity];
  return polylinePieces(entity, vertices, !!closed, box);
}

/**
 * Τα ορατά κομμάτια των `entities` (εκτός της `excludeEntityId`) που αγγίζουν το τετράγωνο ακτίνας `radius` γύρω από το
 * `cursor`. Η σειρά ακολουθεί τη σειρά της σκηνής (ADR-728: άλλη σειρά ⇒ άλλος νικητής στο φράγμα υποψηφίων).
 */
export function intersectionPiecesNear(
  entities: readonly Entity[], cursor: Point2D, radius: number, excludeEntityId?: string,
): Entity[] {
  const box: ApertureBox = {
    minX: cursor.x - radius, minY: cursor.y - radius, maxX: cursor.x + radius, maxY: cursor.y + radius,
  };
  return entities
    .filter((entity) => entity.id !== excludeEntityId && isEntityVisibleForSnap(entity))
    .flatMap((entity) => localize(entity, box));
}
