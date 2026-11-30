/**
 * ADR-941 Φ1 — το **διανυσματικό περιεχόμενο** μιας σελίδας PDF (γραμμές, πολυγραμμές, κείμενα), όπως είναι στο αρχείο, σε
 * **φυσικά px του υποβάθρου** (viewport του pdf.js στην κλίμακα απόδοσης του provider: αρχή πάνω-αριστερά, Y κάτω).
 *
 * 🔑 Ένας αναγνώστης εντολών: `walkPaintedPaths` (`services/pdf/pdf-path-walker`), ο ίδιος με τη δομή σελίδας του ADR-923.
 * 🔑 Τα px είναι το ΙΔΙΟ σύστημα με την εικόνα του υποβάθρου, άρα η σκηνή τα παίρνει **μόνο** από το `rasterPixelToScene`
 *   (ADR-929 Δ3) — η εισαγωγή κάθεται ακριβώς πάνω στην εικόνα, με κάθε βαθμονόμηση.
 * 🔑 Κείμενο = τρία σημεία (αρχή γραμμής βάσης · ένα «ύψος γραμματοσειράς» κατά μήκος της · ένα κάθετα πάνω), όχι γωνία και
 *   ύψος: ο καταναλωτής τα περνά από τον ίδιο πίνακα, οπότε αναστροφή Y και περιστροφή υποβάθρου μπαίνουν χωρίς πρόσημα.
 * ⚠️ Φ1: μόνο διαδρομές με **πινελιά** γίνονται οντότητες· τα γεμίσματα μετριούνται (`skippedFills`) και περιμένουν τη Φ1.1
 *   (ADR-941 Δ6). Φ2β (Δ21): τα γεμίσματα διαβάζονται **και** ως κλειστά πολύγωνα (`fills`) — **μόνο** ως τεκμήριο (π.χ. γεμάτο
 *   βέλος διάστασης), ποτέ ως οντότητα.
 *
 * @module subapps/dxf-viewer/pdf-background/services/pdf-vector-content
 */

import {
  MarkedContentStack, markedContentEvents, walkPaintedPaths,
  type PdfMarkedContentEvent, type PdfOptionalContentTag, type PdfPathOperators, type PdfPoint, type PdfSubpath,
} from '@/services/pdf/pdf-path-walker';

export type PxPoint = readonly [number, number];

export interface PdfVectorPolyline {
  readonly points: readonly PxPoint[];
  readonly closed: boolean;
  /**
   * ADR-941 Φ1.1 — τα `/OC` που την περικλείουν (έξω → μέσα)· κενό **ή απόν** = πάντα ορατή (δόγμα ADR-721: ό,τι δεν
   * δήλωσε επίπεδο είναι ορατό). Ο αναγνώστης το συμπληρώνει ΠΑΝΤΑ· απόν μόνο σε χειροποίητα δεδομένα. Βλ. `PdfPaintedPath.oc`.
   */
  readonly oc?: readonly PdfOptionalContentTag[];
}

export interface PdfVectorText {
  readonly text: string;
  /** Αρχή της γραμμής βάσης. */
  readonly origin: PxPoint;
  /** `origin` + ένα ύψος γραμματοσειράς **κατά μήκος** της γραμμής βάσης (κατεύθυνση ανάγνωσης). */
  readonly along: PxPoint;
  /** `origin` + ένα ύψος γραμματοσειράς **κάθετα πάνω** (ύψος χαρακτήρα). */
  readonly up: PxPoint;
  /**
   * ADR-941 Φ2α — το **τέλος** της γραμμής βάσης (`origin` + το πλάτος προώθησης του κειμένου κατά μήκος της). Χωρίς πλάτος
   * από το pdf.js ⇒ ίσο με το `origin` (μηδενικό μήκος, ποτέ μαντεψιά).
   */
  readonly end: PxPoint;
  /**
   * ADR-941 Φ1.1 — τα `/OC` που περικλείουν το κείμενο (έξω → μέσα)· κενό ή απόν = πάντα ορατό (όπως στο `PdfVectorPolyline`).
   * **`null` = άγνωστο**: η ακολουθία marked content του κειμένου δεν ταυτίστηκε με του operator list, άρα το επίπεδο δεν
   * αποδίδεται (ποτέ σιωπηλή ανάθεση) — ο καταναλωτής το δείχνει ως «χωρίς επίπεδο», δεν το κρύβει.
   */
  readonly oc?: readonly PdfOptionalContentTag[] | null;
}

export interface PdfVectorContent {
  readonly polylines: readonly PdfVectorPolyline[];
  readonly texts: readonly PdfVectorText[];
  /** Διαδρομές μόνο με γέμισμα — δεν εισάγονται στη Φ1, μετριούνται ώστε να λέγονται. */
  readonly skippedFills: number;
  /** ADR-941 Δ21 — τα υπο-μονοπάτια των διαδρομών μόνο με γέμισμα, ως κλειστά πολύγωνα σε px: τεκμήριο, όχι οντότητες. */
  readonly fills: readonly PdfVectorPolyline[];
}

/** Ό,τι χρειάζεται από μια σελίδα του pdf.js. */
export interface VectorSourcePage {
  getOperatorList(): Promise<{ readonly fnArray: readonly number[]; readonly argsArray: readonly (readonly unknown[] | null)[] }>;
  getTextContent(params?: { readonly includeMarkedContent?: boolean }): Promise<{ readonly items: readonly unknown[] }>;
  getViewport(options: { scale: number }): { convertToViewportPoint(x: number, y: number): number[] };
}

/** Ανοχή χορδής της ισοπέδωσης Bézier (pt σελίδας). */
const CURVE_TOLERANCE_PT = 0.25;
const MAX_CURVE_STEPS = 64;

const lerp = (a: PdfPoint, b: PdfPoint, t: number): PdfPoint => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const distance = (a: PdfPoint, b: PdfPoint): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Η Bézier `from → to` ως σημεία (χωρίς το `from`), με βήματα ανάλογα του μήκους του πολυγώνου ελέγχου. */
export function flattenCubic(from: PdfPoint, c1: PdfPoint, c2: PdfPoint, to: PdfPoint): PdfPoint[] {
  const hull = distance(from, c1) + distance(c1, c2) + distance(c2, to);
  const steps = Math.min(MAX_CURVE_STEPS, Math.max(1, Math.ceil(Math.sqrt(hull / CURVE_TOLERANCE_PT))));
  const points: PdfPoint[] = [];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const a = lerp(lerp(from, c1, t), lerp(c1, c2, t), t);
    const b = lerp(lerp(c1, c2, t), lerp(c2, to, t), t);
    points.push(lerp(a, b, t));
  }
  points.push(to); // το τέλος ΑΚΡΙΒΩΣ (όχι μέσω αριθμητικής), ώστε η επόμενη ευθεία να συνεχίζει χωρίς κενό
  return points;
}

function subpathPoints(subpath: PdfSubpath): { points: PdfPoint[]; closed: boolean } {
  if (subpath.kind === 'rect') return { points: [...subpath.corners], closed: true };
  const points: PdfPoint[] = [subpath.start];
  for (const segment of subpath.segments) {
    const from = points[points.length - 1];
    if (segment.kind === 'line') points.push(segment.to);
    else points.push(...flattenCubic(from, segment.c1, segment.c2, segment.to));
  }
  return { points, closed: subpath.closed };
}

/**
 * Οι πολυγραμμές των διαδρομών με πινελιά, σε px (`toPx`), πόσες διαδρομές είχαν μόνο γέμισμα, και τα πολύγωνά τους (Δ21:
 * ένα γέμισμα είναι πάντα κλειστό — ο κανόνας γεμίσματος του PDF κλείνει σιωπηλά κάθε υπο-μονοπάτι).
 */
export function strokedPolylines(
  ops: PdfPathOperators, fnArray: readonly number[], argsArray: readonly (readonly unknown[] | null)[], toPx: (p: PdfPoint) => PxPoint,
): { polylines: PdfVectorPolyline[]; skippedFills: number; fills: PdfVectorPolyline[] } {
  const polylines: PdfVectorPolyline[] = [];
  const fills: PdfVectorPolyline[] = [];
  let skippedFills = 0;
  for (const path of walkPaintedPaths(ops, fnArray, argsArray)) {
    if (!path.stroke) skippedFills += 1;
    for (const subpath of path.subpaths) {
      const { points, closed } = subpathPoints(subpath);
      if (!path.stroke) {
        if (points.length >= 3) fills.push({ points: points.map(toPx), closed: true, oc: path.oc });
      } else if (points.length >= 2) {
        polylines.push({ points: points.map(toPx), closed: closed || path.closedByPaint, oc: path.oc });
      }
    }
  }
  return { polylines, skippedFills, fills };
}

interface PdfjsTextItem {
  readonly str: string;
  readonly transform: readonly number[];
  /** Πλάτος προώθησης κατά μήκος της γραμμής βάσης, σε μονάδες σελίδας (pdf.js `TextItem.width`). */
  readonly width?: unknown;
}

/** Το τέλος της γραμμής βάσης σε μονάδες σελίδας: η αρχή + `width` στη διεύθυνση `(a, b)` του πίνακα του κειμένου. */
function baselineEnd(item: PdfjsTextItem): PdfPoint {
  const [a, b, , , e, f] = item.transform;
  const width = typeof item.width === 'number' && Number.isFinite(item.width) && item.width > 0 ? item.width : 0;
  const norm = Math.hypot(a, b);
  return norm > 0 ? [e + (a / norm) * width, f + (b / norm) * width] : [e, f];
}

const isTextItem = (item: unknown): item is PdfjsTextItem =>
  typeof item === 'object' && item !== null && typeof (item as { str?: unknown }).str === 'string'
  && Array.isArray((item as { transform?: unknown }).transform) && (item as { transform: unknown[] }).transform.length === 6;

type MarkedItemKind = 'begin' | 'end';

/** Ένα στοιχείο marked content του `getTextContent({ includeMarkedContent: true })` — ή `null` για στοιχείο κειμένου. */
function markedKindOf(item: unknown): MarkedItemKind | null {
  const type = typeof item === 'object' && item !== null ? (item as { type?: unknown }).type : undefined;
  if (type === 'beginMarkedContentProps' || type === 'beginMarkedContent') return 'begin';
  return type === 'endMarkedContent' ? 'end' : null;
}

/**
 * Ταυτίζεται η ακολουθία ανοιγμάτων/κλεισιμάτων του κειμένου με του operator list; Τότε το ν-οστό άνοιγμα του κειμένου
 * **είναι** το ν-οστό του operator list (ίδιο content stream) και παίρνει το `/OC` του. Αλλιώς ⇒ κανένα κείμενο δεν αποδίδεται.
 */
function alignedMarkedTags(
  items: readonly unknown[], events: readonly PdfMarkedContentEvent[],
): readonly (PdfOptionalContentTag | null)[] | null {
  const kinds = items.flatMap((item) => markedKindOf(item) ?? []);
  if (kinds.length !== events.length || kinds.some((kind, i) => kind !== events[i].kind)) return null;
  return events.flatMap((event) => (event.kind === 'begin' ? [event.tag] : []));
}

/**
 * Τα κείμενα της σελίδας (κενά/λευκά έξω), με τα σημεία τους σε px και το επίπεδό τους (`oc`). Το `items` είναι το
 * `getTextContent({ includeMarkedContent: true })` και το `events` τα γεγονότα marked content του ΙΔΙΟΥ operator list.
 */
export function pageTexts(
  items: readonly unknown[], toPx: (p: PdfPoint) => PxPoint, events: readonly PdfMarkedContentEvent[],
): PdfVectorText[] {
  const tags = alignedMarkedTags(items, events);
  const marked = new MarkedContentStack();
  let opened = 0;
  const texts: PdfVectorText[] = [];
  for (const item of items) {
    const kind = markedKindOf(item);
    if (kind === 'begin') marked.push(tags?.[opened++] ?? null);
    else if (kind === 'end') marked.pop();
    else if (isTextItem(item) && item.str.trim().length > 0) {
      const [a, b, c, d, e, f] = item.transform;
      texts.push({
        text: item.str.trim(), origin: toPx([e, f]), along: toPx([e + a, f + b]), up: toPx([e + c, f + d]),
        end: toPx(baselineEnd(item)), oc: tags ? marked.current() : null,
      });
    }
  }
  return texts;
}

/** Το περιεχόμενο μιας ανοιγμένης σελίδας, σε px της απόδοσης `scale` (η κλίμακα του provider). */
export async function readVectorContent(page: VectorSourcePage, ops: PdfPathOperators, scale: number): Promise<PdfVectorContent> {
  const viewport = page.getViewport({ scale });
  const toPx = ([x, y]: PdfPoint): PxPoint => {
    const [px, py] = viewport.convertToViewportPoint(x, y);
    return [px, py];
  };
  const { fnArray, argsArray } = await page.getOperatorList();
  const { polylines, skippedFills, fills } = strokedPolylines(ops, fnArray, argsArray, toPx);
  const { items } = await page.getTextContent({ includeMarkedContent: true });
  return { polylines, texts: pageTexts(items, toPx, markedContentEvents(ops, fnArray, argsArray)), skippedFills, fills };
}
