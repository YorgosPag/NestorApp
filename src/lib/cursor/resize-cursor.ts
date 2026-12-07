/**
 * resize-cursor — ο κέρσορας αλλαγής μεγέθους μιας λαβής **που γυρίζει με το αντικείμενο** (ADR-957 §3.30 · ADR-549 Φ8).
 *
 * Οι εγγενείς κέρσορες είναι τέσσερις άξονες (`ns` · `nesw` · `ew` · `nwse`): σε στρώμα γυρισμένο κατά 30° η «πάνω» λαβή
 * σέρνεται υπό 30°, και κανένας από τους τέσσερις δεν το λέει. Όπως το tldraw, ζωγραφίζουμε διπλό βέλος στη ΣΥΝΕΧΗ
 * γωνία — ως PNG μέσω του ΕΝΟΣ ρασταροποιητή (`raster-cursor`: ο Chrome απορρίπτει SVG) — και κρατάμε πάντα στο τέλος
 * της τιμής τον πλησιέστερο εγγενή ως εφεδρεία, με κανονικοποίηση σε αρνητικές γωνίες (το Excalidraw,
 * `resizeTest.ts`, κάνει `(i + round(a/(π/4))) % 4` ⇒ −1 σε αρνητική γωνία· εδώ όχι).
 *
 * Γωνίες: μοίρες, δεξιόστροφα στην οθόνη (y προς τα κάτω), 0 = «πάνω». Ο άξονας ενός διπλού βέλους είναι περιοδικός ανά
 * 180°, άρα η cache κρατά ≤ 180 εικόνες ανά dpr.
 *
 * @module lib/cursor/resize-cursor
 */

import { radToDeg } from '@/lib/geometry/angle';
import type { Vec2 } from '@/lib/geometry/zoom-pan-math';
import { getDevicePixelRatio } from './device-pixels';
import { rasterizeCursorValue } from './raster-cursor';

/** Οι 8 λαβές πυξίδας. Οι `ResizeEdge` · `BoxHandle` · `FootprintHandle` είναι η ίδια ένωση. */
export type CompassHandle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

/** Η κατεύθυνση κάθε λαβής σε αγύριστο αντικείμενο (μοίρες, δεξιόστροφα από το «πάνω»). */
export const COMPASS_HANDLE_DEG: Readonly<Record<CompassHandle, number>> = {
  n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315,
};

/** Οι τέσσερις εγγενείς άξονες, ανά 45° από την κατακόρυφο. */
const NATIVE_RESIZE = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'] as const;
export type NativeResizeCursor = (typeof NATIVE_RESIZE)[number];

/** Ο πλησιέστερος εγγενής κέρσορας σε μια γωνία — κανονικοποιημένος για κάθε πρόσημο και μέτρο. */
export function nativeResizeCursorAt(deg: number): NativeResizeCursor {
  const octant = Math.round(deg / 45);
  return NATIVE_RESIZE[((octant % 4) + 4) % 4];
}

/** Ζητούμενη πλευρά του διπλού βέλους σε CSS px (το μέγεθος του εγγενούς κέρσορα των Windows). */
const RESIZE_CURSOR_CSS_PX = 24;
const MIN_RESIZE_CURSOR_CSS_PX = 12;
/** Πάχος φωτοστέφανου (CSS px): μαύρο σώμα, λευκό περίγραμμα ⇒ ορατό σε φωτεινό και σκοτεινό φόντο. */
const HALO_CSS_PX = 2;
const BODY_INK = '#000000';
const HALO_INK = '#ffffff';

/** Το διπλό βέλος σε κάθετο άξονα, γύρω από το κέντρο (0,0), σε μονάδες «μισή πλευρά = 1». */
function traceDoubleArrow(ctx: CanvasRenderingContext2D, half: number): void {
  const tip = half * 0.92;
  const head = half * 0.42;
  const headW = half * 0.36;
  const shaft = half * 0.09;
  ctx.beginPath();
  ctx.moveTo(0, -tip);
  ctx.lineTo(headW, -tip + head);
  ctx.lineTo(shaft, -tip + head);
  ctx.lineTo(shaft, tip - head);
  ctx.lineTo(headW, tip - head);
  ctx.lineTo(0, tip);
  ctx.lineTo(-headW, tip - head);
  ctx.lineTo(-shaft, tip - head);
  ctx.lineTo(-shaft, -tip + head);
  ctx.lineTo(-headW, -tip + head);
  ctx.closePath();
}

const cache = new Map<string, string>();

/** Ο άξονας ενός διπλού βέλους, κβαντισμένος σε ακέραιες μοίρες στο [0, 180). */
function axisDeg(deg: number): number {
  return ((Math.round(deg) % 180) + 180) % 180;
}

/**
 * Τιμή CSS `cursor`: διπλό βέλος PNG στη γωνία `deg`, σημείο ενέργειας στο κέντρο, + εγγενής εφεδρεία.
 * Κβαντισμένο σε 1° (αόρατη διαφορά σε 24 px) και αποθηκευμένο ανά (άξονας, dpr).
 */
export function resizeCursorAt(deg: number): string {
  const axis = axisDeg(deg);
  const key = `${axis}@${getDevicePixelRatio()}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const fallback = nativeResizeCursorAt(axis);
  const value = rasterizeCursorValue(
    { requestedCssPx: RESIZE_CURSOR_CSS_PX, minCssPx: MIN_RESIZE_CURSOR_CSS_PX, fallback },
    (ctx, cssSize, devicePx) => {
      ctx.scale(devicePx / cssSize, devicePx / cssSize);
      ctx.translate(cssSize / 2, cssSize / 2);
      ctx.rotate((axis * Math.PI) / 180);
      traceDoubleArrow(ctx, cssSize / 2 - HALO_CSS_PX);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = HALO_INK;
      ctx.lineWidth = HALO_CSS_PX * 2;
      ctx.stroke();
      ctx.fillStyle = BODY_INK;
      ctx.fill();
    },
  );
  // Χωρίς canvas (SSR / test) η τιμή είναι σκέτη η εφεδρεία: δεν αποθηκεύεται, ώστε να ζωγραφιστεί όταν γίνει δυνατό.
  if (value !== fallback) cache.set(key, value);
  return value;
}

/** Πώς είναι γυρισμένο το αντικείμενο που φέρει τη λαβή. */
export interface ResizeCursorOptions {
  /** Περιστροφή σε rad, δεξιόστροφα στην οθόνη· απούσα = 0. */
  readonly rotationRad?: number;
}

/**
 * Τιμή CSS `cursor` για μια λαβή πυξίδας — ο ΕΝΑΣ τόπος της ερώτησης «λαβή → κέρσορας» (ADR-957 §3.30 · ADR-723).
 *
 * Σε 0 rad: η εγγενής λέξη-κλειδί, από τον ΕΝΑ ορισμό «γωνία → εγγενής» (`nativeResizeCursorAt`) — όχι δεύτερος πίνακας
 * από τα γράμματα. Σε γυρισμένο αντικείμενο: διπλό βέλος PNG στη ΣΥΝΕΧΗ γωνία της λαβής, με τον πλησιέστερο εγγενή ως
 * εφεδρεία (`resizeCursorAt`).
 * ⚠️ Το δεύτερο όρισμα είναι αντικείμενο, ΟΧΙ αριθμός: ένα `handles.map(resizeCursorFor)` θα περνούσε τον δείκτη ως
 * γωνία — έτσι είναι σφάλμα τύπου, και στον χρόνο εκτέλεσης ένας αριθμός δίνει 0.
 */
export function resizeCursorFor(handle: CompassHandle, { rotationRad = 0 }: ResizeCursorOptions = {}): string {
  const handleDeg = COMPASS_HANDLE_DEG[handle];
  if (rotationRad !== 0) return resizeCursorAt(handleDeg + radToDeg(rotationRad));
  return nativeResizeCursorAt(handleDeg);
}

/**
 * Τιμή CSS `cursor` για λαβή που τραβά προς `direction` **στην οθόνη** (x δεξιά, y κάτω· όχι απαραίτητα μοναδιαίο) — για αντικείμενα που φτάνουν στην οθόνη μέσω
 * προβολής (κατοπτρισμός · στρέβλωση · προοπτική), όπου «λαβή + περιστροφή» δεν αρκεί (ADR-929 Φ5.3β).
 * ΕΝΑΣ κανόνας, η κβάντιση του ίδιου του `resizeCursorAt` (άξονας σε ακέραιες μοίρες, `axisDeg`): κβαντισμένος άξονας
 * σε πολλαπλάσιο των 45° ⇒ η εγγενής λέξη, όπως το `resizeCursorFor` σε 0 rad· αλλιώς διπλό βέλος PNG (`resizeCursorAt`).
 * Καμία δεύτερη ανοχή: μια προβολή (ομογραφία) δεν είναι ποτέ ΑΚΡΙΒΩΣ αξονική, και 0,0003° δεν πρέπει να δίνουν PNG.
 */
export function resizeCursorAlong(direction: Vec2): string {
  const deg = radToDeg(Math.atan2(direction.x, -direction.y));
  const axis = axisDeg(deg);
  return axis % 45 === 0 ? nativeResizeCursorAt(axis) : resizeCursorAt(deg);
}
