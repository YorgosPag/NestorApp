/**
 * @fileoverview **Ο προϋπολογισμός pixel μιας απόδοσης σελίδας PDF** — καθαρά μαθηματικά, χωρίς DOM.
 * @related subapps/dxf-viewer/pdf-background/services/pdf-recognition-raster (απόδοση αναγνώρισης) ·
 *   components/shared/files/media/floorplan-pdf-page-source (βάση + λεπτομέρεια της κάτοψης του gallery)
 * @module lib/pdf/pdf-pixel-budget
 *
 * 🔑 **Το όριο του pdf.js viewer** (`maxCanvasPixels`): μια σελίδα δεν αποδίδεται ποτέ σε καμβά πάνω από όριο pixel.
 *   Μετρημένο 2026-11-30: τοπογραφικό A0-πλάτους σε ×2 = 9128×3458 = 31,6 MP ⇒ `toDataURL` 3,1 s στο main thread.
 * 🔑 **Στρώση λεπτομέρειας** (pdf.js PR #19128, «detail view»): στο βαθύ ζουμ αποδίδεται **μόνο** η ορατή περιοχή, με λίγο
 *   περιθώριο, ώστε το κείμενο να μένει καθαρό χωρίς να μεγαλώνει ποτέ ο καμβάς πέρα από το μέγεθος της οθόνης.
 */

/** Η μεγαλύτερη κλίμακα ≤ `scale` με απόδοση εντός `maxPixels` (σελίδα `w × h` pt σε κλίμακα 1). */
export function scaleWithinPixels(scale: number, pageWidthPt: number, pageHeightPt: number, maxPixels: number): number {
  const area = pageWidthPt * pageHeightPt;
  return area > 0 ? Math.min(scale, Math.sqrt(maxPixels / area)) : scale;
}

/** Ορθογώνιο σε px κόσμου της εικόνας (αρχή πάνω-αριστερά, Y προς τα κάτω). */
export interface WorldRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Ο μετασχηματισμός κόσμος → οθόνη: `οθόνη = offset + κόσμος × scale` (ίδιος με το `computeFitTransform`). */
export interface ScreenFit {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

export interface DetailRegionRequest {
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly fit: ScreenFit;
  /** Το μέγεθος της σελίδας σε px κόσμου. */
  readonly world: { readonly width: number; readonly height: number };
  /** Pixel οθόνης ανά px κόσμου που ήδη δίνει η βάση: λεπτομέρεια μόνο όταν η οθόνη ζητά περισσότερα. */
  readonly baseResolution: number;
  /** Περιθώριο γύρω από το ορατό, ως κλάσμα του ορατού ανά πλευρά. */
  readonly margin: number;
  readonly maxPixels: number;
}

export interface DetailRegion {
  readonly rect: WorldRect;
  /** Pixel της απόδοσης ανά px κόσμου. */
  readonly resolution: number;
}

/** Όσο η βάση φτάνει (έως αυτόν τον λόγο τεντώματος), η λεπτομέρεια δεν αξίζει το κόστος της. */
const DETAIL_GAIN_THRESHOLD = 1.15;

function clampSpan(start: number, end: number, max: number): readonly [number, number] {
  return [Math.max(0, start), Math.min(max, end)];
}

/** Το ορατό κομμάτι της σελίδας σε px κόσμου, με περιθώριο `margin`· `null` όταν η σελίδα είναι εκτός οθόνης. */
function visibleWorldRect(request: DetailRegionRequest, margin: number): WorldRect | null {
  const { canvasWidth, canvasHeight, fit, world } = request;
  const left = -fit.offsetX / fit.scale;
  const top = -fit.offsetY / fit.scale;
  const spanX = canvasWidth / fit.scale;
  const spanY = canvasHeight / fit.scale;
  const [x0, x1] = clampSpan(left - spanX * margin, left + spanX * (1 + margin), world.width);
  const [y0, y1] = clampSpan(top - spanY * margin, top + spanY * (1 + margin), world.height);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * **Η περιοχή λεπτομέρειας** που χρειάζεται τώρα η οθόνη — ή `null` όταν η βάση αρκεί, η σελίδα δεν φαίνεται ή τα
 * δεδομένα είναι εκφυλισμένα. Με περιθώριο αν χωρά στο `maxPixels`· αλλιώς μόνο το ορατό, και ως έσχατη λύση χαμηλότερη
 * ανάλυση (ποτέ καμβάς πάνω από το όριο).
 */
export function detailRegionOf(request: DetailRegionRequest): DetailRegion | null {
  const { fit, baseResolution, maxPixels } = request;
  if (!(fit.scale > 0) || !(request.canvasWidth > 0) || !(request.canvasHeight > 0)) return null;
  if (fit.scale <= baseResolution * DETAIL_GAIN_THRESHOLD) return null;
  for (const margin of [request.margin, 0]) {
    const rect = visibleWorldRect(request, margin);
    if (!rect) return null;
    const pixels = rect.width * rect.height * fit.scale * fit.scale;
    if (pixels <= maxPixels) return { rect, resolution: fit.scale };
    if (margin === 0) {
      const resolution = Math.sqrt(maxPixels / (rect.width * rect.height));
      return resolution > baseResolution * DETAIL_GAIN_THRESHOLD ? { rect, resolution } : null;
    }
  }
  return null;
}
