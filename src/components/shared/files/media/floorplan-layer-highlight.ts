/**
 * @fileoverview **Ο τονισμός ενός επιπέδου σχεδίου στον καμβά του gallery** — όταν ο δείκτης περνά πάνω από μια γραμμή του
 *   πίνακα «Επίπεδα», το περιεχόμενό της ανάβει στο σχέδιο (μοτίβο Figma: hover στο layer ⇒ περίγραμμα στον καμβά).
 * @related ./floorplan-pdf-snap-geometry (`pdfLayerOutline` — η γεωμετρία ανά OCG που ΗΔΗ διαβάστηκε για τις έλξεις) ·
 *   ./floorplan-scene-render (`renderFloorplanLayerHighlight` — το DXF μέσω της ΙΔΙΑΣ μηχανής του editor) ·
 *   ./overlay-renderer (`OVERLAY_LAYER_HIGHLIGHT` · ο ΕΝΑΣ μετασχηματισμός κόσμος → οθόνη)
 * @module components/shared/files/media/floorplan-layer-highlight
 *
 * 🔑 **Καμία νέα ανάγνωση, καμία νέα απόδοση pdf.js ανά hover.** PDF ⇒ οι διαδρομές και τα πλαίσια κειμένων που διάβασε ήδη
 *   η γεωμετρία έλξεων (μία ανάγνωση ανά σελίδα) · DXF ⇒ η σκηνή απομονωμένη στο επίπεδο, με τον ίδιο κριτή ορατότητας.
 * 🔑 **Ο τονισμός δείχνει το επίπεδο όπως είναι, ορατό ή κρυφό** — «τι έχει μέσα αυτό;» πριν το ανάψεις (Revit «Highlight
 *   in view»)· δεν αλλάζει ποτέ την ορατότητα.
 * 🔑 Ο ΕΝΑΣ μετασχηματισμός (`computeFitTransform` → `worldToScreen`) με τον καμβά και τα πολύγωνα — μηδέν απόκλιση pixel.
 */

import type { PanOffset } from '@/hooks/useZoomPan';

import {
  OVERLAY_LAYER_HIGHLIGHT, computeFitTransform, worldToScreen, type SceneBounds,
} from './overlay-renderer';

export interface LayerOutlinePath {
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly closed: boolean;
}

/**
 * Ό,τι τονίζεται: PDF ⇒ έτοιμο περίγραμμα σε κόσμο επικάλυψης (Y πάνω) · DXF ⇒ τα κλειδιά των layers, που η σκηνή
 * αποδίδει μόνη της (κάθε τύπος οντότητας, χωρίς δεύτερο renderer).
 */
export type FloorplanLayerHighlight =
  | { readonly kind: 'outline'; readonly paths: readonly LayerOutlinePath[] }
  | { readonly kind: 'scene'; readonly keys: ReadonlySet<string> };

/** Πάχος γραμμής τονισμού σε pixel οθόνης — σταθερό σε κάθε ζουμ (όπως το hover του editor). */
const HIGHLIGHT_LINE_WIDTH_PX = 2.5;
/** Η απαλή «λάμψη» κάτω από τη γραμμή, ώστε να ξεχωρίζει και πάνω σε πυκνό σχέδιο. */
const HIGHLIGHT_GLOW_WIDTH_PX = 7;
const HIGHLIGHT_GLOW_ALPHA = 0.25;

function tracePath(
  ctx: CanvasRenderingContext2D, path: LayerOutlinePath, bounds: SceneBounds, fit: ReturnType<typeof computeFitTransform>,
): void {
  path.points.forEach((point, i) => {
    const { x, y } = worldToScreen(point.x, point.y, bounds, fit);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  if (path.closed) ctx.closePath();
}

/** Το περίγραμμα ενός επιπέδου πάνω στον ήδη ζωγραφισμένο καμβά, στον κόσμο των `bounds`. */
export function drawLayerOutline(
  canvas: HTMLCanvasElement, bounds: SceneBounds, zoom: number, panOffset: PanOffset, paths: readonly LayerOutlinePath[],
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || paths.length === 0) return;
  const fit = computeFitTransform(canvas.width, canvas.height, bounds, zoom, panOffset);
  ctx.save();
  ctx.beginPath();
  paths.forEach((path) => tracePath(ctx, path, bounds, fit));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = OVERLAY_LAYER_HIGHLIGHT;
  ctx.globalAlpha = HIGHLIGHT_GLOW_ALPHA;
  ctx.lineWidth = HIGHLIGHT_GLOW_WIDTH_PX;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = HIGHLIGHT_LINE_WIDTH_PX;
  ctx.stroke();
  ctx.restore();
}
