/**
 * @fileoverview **Η γεωμετρία, ο χρόνος και η παλέτα των Reels οντοτήτων** (εταιρεία · αγγελία) — όλοι οι αριθμοί σε ΕΝΑ σημείο
 *   (ADR-956 Δ5 · Δ36 · ADR-957 Μ9.2).
 * @module features/video-studio/reel-kit/reel-frame
 *
 * 🔑 **Ζώνη κειμένου = ΥΠΟΛΟΓΙΣΜΕΝΗ, όχι διαλεγμένη με το μάτι.** Τα πρότυπα των μεγάλων (Adobe Express, Kapwing)
 *    ζωγραφίζουν τη ζώνη ασφαλείας και αφήνουν τον άνθρωπο να κοιτάξει. Εδώ η περιοχή του κειμένου βγαίνει από την
 *    **τομή** των ζωνών ΟΛΩΝ των πλατφορμών που ισχύουν για την αναλογία (`VIDEO_PLATFORM_SPECS`, μέσω του ΕΝΟΣ
 *    `safeZoneCoveredBoxes`) **και** του περιθωρίου τίτλων EBU R 95 (5% ανά πλευρά, για 16:9/1:1 όπου καμία
 *    πλατφόρμα δεν δηλώνει ζώνη). Αλλάζει μια πλατφόρμα τη ζώνη της ⇒ αλλάζει μόνο ο πίνακας, και το βίντεο ακολουθεί.
 *    Ο έλεγχος `safeZoneIssues` της μηχανής μένει ο κριτής — εδώ απλώς σχεδιάζουμε ώστε να μην έχει τι να πει.
 * 🔑 **Μέγεθος γραμμάτων σε μονάδες της ΜΙΚΡΗΣ πλευράς**: ίδιο φυσικό μέγεθος σε 9:16, 1:1 και 16:9 (το χρονολόγιο
 *    μετρά σε κλάσματα του ύψους — η μετατροπή γίνεται εδώ, μία φορά).
 * 🔑 **Ταχύτητα ανάγνωσης = Netflix Greek Timed Text Style Guide**: 17 χαρακτήρες/δευτ. (ενήλικες), 5/6″ ελάχιστο και
 *    7″ μέγιστο ανά εμφάνιση κειμένου (General Requirements). Το ίδιο όριο ισχύει και για τα αγγλικά (ο Netflix δίνει
 *    20 για τα αγγλικά — κρατάμε το αυστηρότερο, ώστε οι δύο εκδοχές να έχουν τον ίδιο ρυθμό).
 * ⚠️ **Κρίση πράκτορα, όχι μέτρηση**: η παραμονή ανά φωτογραφία (3″), η εισαγωγή (3″) και το κλείσιμο (4″) — σύνηθες
 *    εύρος slideshow reels· ρυθμίζονται μόνο εδώ.
 * ⚠️ **Παλέτα ουδέτερη** μέχρι να υπάρξουν εταιρικά χρώματα στην ταυτότητα του χώρου (Δ16): το λογότυπο και οι
 *    φωτογραφίες κουβαλούν την ταυτότητα.
 */

import { VIDEO_OUTPUT_PROFILES } from '@/config/media-constants';
import { VIDEO_PLATFORM_IDS, VIDEO_PLATFORM_SPECS, type PlatformBox } from '@/config/video-platform-specs';
import {
  boxesOverlap,
  OVERLAP_EPSILON,
  safeZoneApplies,
  safeZoneCoveredBoxes,
  TIMELINE_SCHEMA_VERSION,
  type TimelineBox,
  type VideoOutputProfileId,
} from '@/lib/media/video-composer';

/** Χρόνοι του βίντεο εταιρείας, σε δευτερόλεπτα. */
export const REEL_TIMING = {
  /** Εναρκτήριο πλάνο (εξώφυλλο + λογότυπο + όνομα) χωρίς «γάντζο». */
  introSec: 3,
  /** Φωτογραφία χωρίς κείμενο. */
  photoDwellSec: 3,
  /** Κάρτα κλεισίματος (Δ15). */
  closingSec: 4,
  /** Εμφάνιση / απόσυρση κειμένου. (Ο ρυθμός ανάγνωσης ζει στο `VIDEO_CAPTION_RULES`, ADR-957 §3.18.) */
  textEnterSec: 0.4,
  textExitSec: 0.3,
} as const;

/** Χρώματα — δεδομένα καμβά, όχι CSS. */
export const REEL_PALETTE = {
  text: '#ffffff',
  secondaryText: 'rgba(255, 255, 255, 0.82)',
  /** Σκίαση πάνω στη φωτογραφία, μόνο όταν υπάρχει κείμενο — αναγνωσιμότητα χωρίς σκίαση γραμμάτων. */
  scrim: 'rgba(0, 0, 0, 0.42)',
  card: '#0f172a',
  /** Χαρτί σχεδίου (κάτοψη): πάντα λευκό, όπως τυπώνεται (ADR-961 Φ2). */
  paper: '#ffffff',
} as const;

export const REEL_FONT_FAMILY = 'system-ui, sans-serif';

/** EBU R 95 — περιοχή γραφικών/τίτλων: 5% ανά πλευρά. */
const TITLE_SAFE_MARGIN = 0.05;
/** Ζώνη χαμηλότερη από αυτό (κλάσμα του ύψους) δεν χωρά λογότυπο + όνομα + μία πρόταση. */
const MIN_REGION_HEIGHT = 0.25;
/** Ανοχή ΑΡΙΘΜΗΤΙΚΗΣ στη διάσπαση της περιοχής σε ζώνες — όχι ανοχή επικάλυψης (εκείνη = `OVERLAP_EPSILON` της μηχανής). */
const SPLIT_EPSILON = 1e-9;

function titleSafeBands(): PlatformBox[] {
  const m = TITLE_SAFE_MARGIN;
  return [
    { x: 0, y: 0, w: 1, h: m },
    { x: 0, y: 1 - m, w: 1, h: m },
    { x: 0, y: 0, w: m, h: 1 },
    { x: 1 - m, y: 0, w: m, h: 1 },
  ];
}

/** Τι κρατά η διάταξη για άλλους πέρα από τις πλατφόρμες. Απόν ⇒ τίποτα ⇒ η διάταξη πριν τον παρουσιαστή, ίδια. */
export interface ReelLayoutOptions {
  /** ADR-956 Δ42α — η γωνία του παρουσιαστή ({@link reelPresenterAnchor}) δεν δέχεται κείμενο. */
  readonly presenter?: boolean;
}

/** Η ασφαλής περιοχή του προφίλ, ως εμπόδια: περιθώριο τίτλων + ζώνες των πλατφορμών της αναλογίας. */
function safeAreaBounds(profile: VideoOutputProfileId): PlatformBox[] {
  const probe = { schemaVersion: TIMELINE_SCHEMA_VERSION, profile, fontFamily: REEL_FONT_FAMILY, chapters: [] };
  const platformAreas = VIDEO_PLATFORM_IDS
    .map((id) => VIDEO_PLATFORM_SPECS[id].safeZone)
    .filter((zone) => safeZoneApplies(zone, probe))
    .flatMap((zone) => safeZoneCoveredBoxes(zone));
  return [...titleSafeBands(), ...platformAreas];
}

/** Κάθε περιοχή που ΔΕΝ δέχεται κείμενο στο προφίλ — με ενεργό παρουσιαστή, και η γωνία του. */
export function coveredAreasFor(profile: VideoOutputProfileId, options: ReelLayoutOptions = {}): readonly PlatformBox[] {
  const safe = safeAreaBounds(profile);
  const anchor = options.presenter ? reelPresenterAnchor(profile) : null;
  return anchor !== null ? [...safe, anchor] : safe;
}


function isFree(box: TimelineBox, obstacles: readonly PlatformBox[]): boolean {
  const e = OVERLAP_EPSILON;
  const inFrame = box.x >= -e && box.y >= -e && box.x + box.w <= 1 + e && box.y + box.h <= 1 + e;
  return inFrame && obstacles.every((o) => !boxesOverlap(box, o));
}

/**
 * Η **κατώτερη, και μετά δεξιότερη** θέση όπου ένα κουτί `w × h` δεν τέμνει κανένα εμπόδιο· καμία ⇒ `null`.
 * Η βέλτιστη θέση ακουμπά με την κάτω ακμή της την κορυφή κάποιου εμποδίου (ή το κάτω άκρο του καρέ) και με τη δεξιά
 * της την αριστερή ακμή κάποιου εμποδίου (ή το δεξί άκρο) — αλλιώς θα κατέβαινε/θα πήγαινε δεξιότερα. Άρα αρκεί να
 * δοκιμαστούν αυτοί οι συνδυασμοί.
 */
export function bottomRightFreeBox(size: { w: number; h: number }, obstacles: readonly PlatformBox[]): TimelineBox | null {
  const rights = [1, ...obstacles.map((o) => o.x)];
  const bottoms = [1, ...obstacles.map((o) => o.y)];
  let best: TimelineBox | null = null;
  for (const bottom of bottoms) {
    for (const right of rights) {
      const box = { x: right - size.w, y: bottom - size.h, w: size.w, h: size.h };
      if (!isFree(box, obstacles)) continue;
      const lower = best === null || box.y > best.y + OVERLAP_EPSILON;
      const sameRowRighter = best !== null && Math.abs(box.y - best.y) <= OVERLAP_EPSILON && box.x > best.x;
      if (lower || sameRowRighter) best = box;
    }
  }
  return best;
}

/** Πλευρά του τετραγώνου του παρουσιαστή, ως κλάσμα της ΜΙΚΡΗΣ πλευράς. ⚠️ Κρίση πράκτορα, όχι μέτρηση. */
export const REEL_PRESENTER_SHORT_SIDE = 0.22;

/**
 * ADR-956 Δ42α — **η ΣΤΑΘΕΡΗ γωνία του παρουσιαστή** στο προφίλ (το «bug» του broadcast · το watermark του YouTube):
 * τετράγωνο {@link REEL_PRESENTER_SHORT_SIDE} της μικρής πλευράς, κάτω-δεξιά μέσα στην ασφαλή περιοχή, **ακουμπώντας
 * την ακμή της** χωρίς επιπλέον κενό (title-safe 5% στα 16:9/1:1 · ακμή ζώνης πλατφόρμας στο 9:16). `null` ⇒ δεν χωρά.
 */
export function reelPresenterAnchor(profile: VideoOutputProfileId): TimelineBox | null {
  const { width, height } = VIDEO_OUTPUT_PROFILES[profile];
  const side = REEL_PRESENTER_SHORT_SIDE * Math.min(width, height);
  return bottomRightFreeBox({ w: side / width, h: side / height }, safeAreaBounds(profile));
}

/** Το φαρδύτερο ελεύθερο οριζόντιο διάστημα της λωρίδας [y0, y1]. */
function widestFreeSpan(covered: readonly PlatformBox[], y0: number, y1: number): { x: number; w: number } {
  const blocked = covered
    .filter((c) => c.y < y1 - SPLIT_EPSILON && c.y + c.h > y0 + SPLIT_EPSILON)
    .map((c) => [c.x, c.x + c.w] as const)
    .sort((a, b) => a[0] - b[0]);
  let best = { x: 0, w: 0 };
  let cursor = 0;
  for (const [from, to] of [...blocked, [1, 1] as const]) {
    if (from - cursor > best.w) best = { x: cursor, w: from - cursor };
    cursor = Math.max(cursor, to);
  }
  return best;
}

function candidateRegions(covered: readonly PlatformBox[]): TimelineBox[] {
  const edges = [...new Set([0, 1, ...covered.flatMap((c) => [c.y, c.y + c.h])])]
    .filter((y) => y >= 0 && y <= 1)
    .sort((a, b) => a - b);
  const out: TimelineBox[] = [];
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const span = widestFreeSpan(covered, edges[i], edges[j]);
      if (span.w > SPLIT_EPSILON) out.push({ x: span.x, y: edges[i], w: span.w, h: edges[j] - edges[i] });
    }
  }
  return out;
}

/**
 * **Η περιοχή του κειμένου** του προφίλ: το φαρδύτερο ελεύθερο ορθογώνιο με ύψος ≥ {@link MIN_REGION_HEIGHT}
 * (ισοπαλία ⇒ το ψηλότερο). Το πλάτος προηγείται: μια στενή στήλη σπάει κάθε πρόταση σε λέξεις.
 * Με `presenter` η γωνία του παρουσιαστή αφαιρείται — η διάταξη ΚΡΑΤΑ θέση γι' αυτόν (ADR-956 Δ42α).
 */
export function reelTextRegion(profile: VideoOutputProfileId, options: ReelLayoutOptions = {}): TimelineBox {
  const candidates = candidateRegions(coveredAreasFor(profile, options));
  const tallEnough = candidates.filter((c) => c.h >= MIN_REGION_HEIGHT - SPLIT_EPSILON);
  const pool = tallEnough.length > 0 ? tallEnough : candidates;
  const best = pool.reduce<TimelineBox | null>((acc, c) => {
    if (acc === null || c.w > acc.w + SPLIT_EPSILON) return c;
    return Math.abs(c.w - acc.w) <= SPLIT_EPSILON && c.h > acc.h ? c : acc;
  }, null);
  return best ?? { x: TITLE_SAFE_MARGIN, y: TITLE_SAFE_MARGIN, w: 1 - 2 * TITLE_SAFE_MARGIN, h: 1 - 2 * TITLE_SAFE_MARGIN };
}

/** Τμήμα της περιοχής, σε κλάσματα της περιοχής (`top`, `height` ∈ 0…1). */
export function regionSlice(region: TimelineBox, top: number, height: number): TimelineBox {
  return { x: region.x, y: region.y + region.h * top, w: region.w, h: region.h * height };
}

/** Μέγεθος γραμμάτων: κλάσμα της ΜΙΚΡΗΣ πλευράς → κλάσμα του ύψους (η μονάδα του χρονολογίου). */
export function fontSizeFor(profile: VideoOutputProfileId, shortSideFraction: number): number {
  const { width, height } = VIDEO_OUTPUT_PROFILES[profile];
  return (shortSideFraction * Math.min(width, height)) / height;
}

/** Ρόλοι κειμένου — μέγεθος σε κλάσμα της μικρής πλευράς. */
export const REEL_TYPE_SCALE = {
  name: { shortSide: 0.07, weight: 800 },
  body: { shortSide: 0.05, weight: 700 },
  caption: { shortSide: 0.038, weight: 500 },
  contact: { shortSide: 0.045, weight: 600 },
} as const;

export type ReelTextRole = keyof typeof REEL_TYPE_SCALE;

export const REEL_LINE_HEIGHT = 1.25;
