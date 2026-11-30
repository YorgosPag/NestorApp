// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/publish-ink-bounds.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:2978c380ca5530df75c900ca443d4658785baee0961bf3c27ea3deefbf8af1d7

/**
 * =============================================================================
 * ΤΟ ΠΛΑΙΣΙΟ ΤΗΣ ΕΙΚΟΝΑΣ ΔΗΜΟΣΙΕΥΣΗΣ = ΤΟ ΜΕΛΑΝΙ, ΟΧΙ ΤΟ ΣΧΕΔΙΟ (ADR-922 §3.6)
 * =============================================================================
 *
 * Η εικόνα δημοσίευσης ρωτούσε τα όρια του **viewer** (`scene.bounds`): κάθε οντότητα του σχεδίου, ζωγραφίζεται ή όχι.
 * Μετρημένο στα πραγματικά σχέδια της δοκιμής (2026-11-29):
 *
 * | σχέδιο | τι τράβηξε το πλαίσιο | αποτέλεσμα |
 * |---|---|---|
 * | τοπογραφικό | **13 γραμμές μηδενικού μήκους στο (0,0)** — δεν ζωγραφίζουν τίποτα | σχέδιο = σημάδι στη γωνία λευκού καμβά |
 * | κάτοψη | 11 ισοϋψείς σε layer **OFF + FROZEN** — κρυμμένες από τον σχεδιαστή | κενό ~32 m αριστερά |
 *
 * Το AutoCAD πάσχει το ίδιο (Zoom Extents → «κενό σχέδιο»· η Autodesk λέει «βρες και σβήσε το απομακρυσμένο
 * αντικείμενο»). Οι βιβλιοθήκες απόδοσης (`ezdxf` bbox · `dxf` toSVG) μετρούν **μόνο ό,τι μπορεί να ζωγραφιστεί**.
 * Εδώ: (1) πλαίσιο = μελάνι — ορατό layer (`isLayerRenderable`: ON **και** όχι FROZEN), είδος που ο σειριοποιητής
 * **βάφει**, μη μηδενικό μέγεθος· (2) **ένα βήμα πέρα**: ορατό αλλά **απομονωμένο** ελάχιστο μελάνι, πολύ μακριά από
 * τον κύριο όγκο, μένει έξω από το πλαίσιο — **ποτέ σιωπηλά**: το πλήθος του επιστρέφεται και καταγράφεται.
 *
 * 🔑 **Το (2) είναι συντηρητικό εκ κατασκευής**: εξαιρεί μόνο όταν **και τα δύο** ισχύουν — μερίδιο ≤ {@link STRAY_MAX_SHARE}
 * **και** απόσταση > {@link STRAY_MIN_DISTANCE_DIAGONALS} διαγώνιοι του πυρήνα. Πινακίδα ή βέλος βορρά δίπλα στο σχέδιο
 * μένουν· ένας μεγάλος δεύτερος όγκος (π.χ. δεύτερο φύλλο στο ίδιο αρχείο) μένει, γιατί δεν είναι «ελάχιστος».
 *
 * ✅ **Τα κείμενα είναι μελάνι** (ADR-922 §5.1): το πλαίσιό τους βγαίνει από τις **ίδιες** καμπύλες που ζωγραφίζει ο
 * σειριοποιητής (`sceneEntityTextInk` — σημεία ελέγχου μαζί, το κυρτό περίβλημα περιέχει την καμπύλη), όχι από ένα
 * σημείο θέσης. Αν οι όψεις δεν είναι φορτωμένες, το κείμενο δεν βάφεται — άρα ούτε ορίζει πλαίσιο (ίδια απάντηση).
 *
 * Καθαρή συνάρτηση — ίδια σκηνή ⇒ ίδιο πλαίσιο.
 *
 * @module services/dxf-raster/publish-ink-bounds
 */

import { computeEntityBounds, type BoundsEntityLike } from '../../lib/dxf-scene/scene-bounds';
import type { SceneBounds } from '../../lib/dxf-scene/scene-fit-transform';
import { isLayerRenderable, type LayerVisibilityFlags } from '../../subapps/dxf-viewer/config/layer-visibility';
import { sceneLayerOf } from './svg-from-dxf-scene';
import { forEachInkPoint, sceneEntityTextInk } from './svg-text-ink';

/**
 * Τα είδη που ο σειριοποιητής **βάφει** με γραμμή (`svg-from-dxf-scene` → `<line>` · `<polyline>` · `<circle>` · `<path>`).
 * Κάθε άλλο είδος μετριέται «παραλειπόμενο» από τον σειριοποιητή — άρα ούτε εδώ ορίζει πλαίσιο.
 */
const INKED_TYPES: ReadonlySet<string> = new Set(['line', 'polyline', 'circle', 'arc']);
/** Τα είδη που βάφει ως **γέμισμα γλύφων** (ADR-922 §5.1) — το πλαίσιο από τα ίδια περιγράμματα. */
const TEXT_INKED_TYPES: ReadonlySet<string> = new Set(['text', 'mtext']);

/** Μέγιστο μερίδιο του μελανιού που επιτρέπεται να μείνει έξω ως «αδέσποτο». */
export const STRAY_MAX_SHARE = 0.01;
/** Ελάχιστη απόσταση από τον πυρήνα, σε διαγωνίους του πυρήνα, για να θεωρηθεί κάτι αδέσποτο. */
export const STRAY_MIN_DISTANCE_DIAGONALS = 3;
/** Ο πυρήνας = τα κέντρα ανάμεσα σε αυτό το ποσοστημόριο και το συμπληρωματικό του (ανθεκτικό σε ακραία). */
const CORE_QUANTILE = 0.02;

export interface InkEntityLike extends BoundsEntityLike {
  readonly layer?: string;
  readonly [key: string]: unknown;
}

/** Το πλαίσιο του μελανιού ενός κειμένου, ή `null` όταν δεν βάφεται (ίδια κρίση με τον σειριοποιητή). */
function textInkBoxOf(entity: InkEntityLike, index: number): SceneBounds | null {
  const ink = sceneEntityTextInk(entity, index);
  if (!ink) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  forEachInkPoint(ink, (p) => {
    minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
  });
  return Number.isFinite(minX) ? { min: { x: minX, y: minY }, max: { x: maxX, y: maxY } } : null;
}

export interface PublishFraming {
  /** Το πλαίσιο του μελανιού· `null` όταν **τίποτα** δεν βάφεται (η εικόνα θα ήταν λευκή). */
  readonly bounds: SceneBounds | null;
  /** Πόσες οντότητες βάφουν. */
  readonly inkedEntities: number;
  /** Πόσες ορατές οντότητες έμειναν έξω ως απομονωμένες — καταγράφεται και λέγεται στον κάτοχο. */
  readonly excludedOutliers: number;
}

/** Τα πλαίσια κάθε οντότητας που **πράγματι** αφήνει μελάνι. */
function inkBoxesOf(
  entities: ReadonlyArray<InkEntityLike>,
  layers: Readonly<Record<string, LayerVisibilityFlags>> | undefined,
): SceneBounds[] {
  const boxes: SceneBounds[] = [];
  for (const [index, entity] of entities.entries()) {
    const isText = TEXT_INKED_TYPES.has(entity.type);
    if (!isText && !INKED_TYPES.has(entity.type)) continue;
    if (!isLayerRenderable(sceneLayerOf(layers, entity))) continue;
    const box = isText ? textInkBoxOf(entity, index) : computeEntityBounds(entity);
    if (box === null) continue;
    // Μηδενικό μέγεθος ΚΑΙ στους δύο άξονες = σημείο: δεν αφήνει γραμμή στο χαρτί. Κάθετη/οριζόντια γραμμή μένει.
    if (box.max.x - box.min.x === 0 && box.max.y - box.min.y === 0) continue;
    boxes.push(box);
  }
  return boxes;
}

function quantileOf(sorted: readonly number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))))];
}

/** Ο ανθεκτικός πυρήνας: το ορθογώνιο των κέντρων ανάμεσα στα ποσοστημόρια {@link CORE_QUANTILE}. */
function coreOf(boxes: readonly SceneBounds[]): SceneBounds {
  const cx = boxes.map((b) => (b.min.x + b.max.x) / 2).sort((a, b) => a - b);
  const cy = boxes.map((b) => (b.min.y + b.max.y) / 2).sort((a, b) => a - b);
  return {
    min: { x: quantileOf(cx, CORE_QUANTILE), y: quantileOf(cy, CORE_QUANTILE) },
    max: { x: quantileOf(cx, 1 - CORE_QUANTILE), y: quantileOf(cy, 1 - CORE_QUANTILE) },
  };
}

/** Απόσταση πλαισίου από ορθογώνιο (0 όταν τέμνονται). */
function distanceToRect(box: SceneBounds, rect: SceneBounds): number {
  const dx = Math.max(rect.min.x - box.max.x, box.min.x - rect.max.x, 0);
  const dy = Math.max(rect.min.y - box.max.y, box.min.y - rect.max.y, 0);
  return Math.hypot(dx, dy);
}

/** Τα αδέσποτα — ή κανένα, όταν δεν ισχύουν ΚΑΙ οι δύο όροι (μακριά ΚΑΙ ελάχιστα). */
function strayIndicesOf(boxes: readonly SceneBounds[]): ReadonlySet<number> {
  const core = coreOf(boxes);
  const diagonal = Math.hypot(core.max.x - core.min.x, core.max.y - core.min.y);
  if (diagonal === 0) return new Set();
  const reach = STRAY_MIN_DISTANCE_DIAGONALS * diagonal;
  const strays = new Set<number>();
  boxes.forEach((box, index) => {
    if (distanceToRect(box, core) > reach) strays.add(index);
  });
  return strays.size <= STRAY_MAX_SHARE * boxes.length ? strays : new Set();
}

function unionOf(boxes: readonly SceneBounds[]): SceneBounds {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const box of boxes) {
    minX = Math.min(minX, box.min.x);
    minY = Math.min(minY, box.min.y);
    maxX = Math.max(maxX, box.max.x);
    maxY = Math.max(maxY, box.max.y);
  }
  return { min: { x: minX, y: minY }, max: { x: maxX, y: maxY } };
}

/** **Το πλαίσιο της εικόνας δημοσίευσης** — μόνο το μελάνι, χωρίς τα απομονωμένα ελάχιστα. */
export function publishFramingOf(
  entities: ReadonlyArray<InkEntityLike>,
  layers: Readonly<Record<string, LayerVisibilityFlags>> | undefined,
): PublishFraming {
  const boxes = inkBoxesOf(entities, layers);
  if (boxes.length === 0) return { bounds: null, inkedEntities: 0, excludedOutliers: 0 };
  const strays = strayIndicesOf(boxes);
  const kept = strays.size === 0 ? boxes : boxes.filter((_, index) => !strays.has(index));
  return { bounds: unionOf(kept), inkedEntities: boxes.length, excludedOutliers: strays.size };
}
