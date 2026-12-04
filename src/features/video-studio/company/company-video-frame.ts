/**
 * @fileoverview **Η γεωμετρία, ο χρόνος και η παλέτα του βίντεο εταιρείας** — όλοι οι αριθμοί σε ΕΝΑ σημείο
 *   (ADR-956 Δ5 · Δ36 · ADR-957 Μ9.2).
 * @module features/video-studio/company/company-video-frame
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
  safeZoneApplies,
  safeZoneCoveredBoxes,
  TIMELINE_SCHEMA_VERSION,
  type TimelineBox,
  type VideoOutputProfileId,
} from '@/lib/media/video-composer';

/** Χρόνοι του βίντεο εταιρείας, σε δευτερόλεπτα. */
export const COMPANY_VIDEO_TIMING = {
  /** Εναρκτήριο πλάνο (εξώφυλλο + λογότυπο + όνομα) χωρίς «γάντζο». */
  introSec: 3,
  /** Φωτογραφία χωρίς κείμενο. */
  photoDwellSec: 3,
  /** Κάρτα κλεισίματος (Δ15). */
  closingSec: 4,
  /** Netflix Greek Timed Text Style Guide — ενήλικες. */
  readingCharsPerSec: 17,
  /** Netflix General Requirements — ελάχιστο / μέγιστο ανά εμφάνιση. */
  minEventSec: 5 / 6,
  maxEventSec: 7,
  /** Εμφάνιση / απόσυρση κειμένου. */
  textEnterSec: 0.4,
  textExitSec: 0.3,
} as const;

/** Χρώματα — δεδομένα καμβά, όχι CSS. */
export const COMPANY_VIDEO_PALETTE = {
  text: '#ffffff',
  secondaryText: 'rgba(255, 255, 255, 0.82)',
  /** Σκίαση πάνω στη φωτογραφία, μόνο όταν υπάρχει κείμενο — αναγνωσιμότητα χωρίς σκίαση γραμμάτων. */
  scrim: 'rgba(0, 0, 0, 0.42)',
  card: '#0f172a',
} as const;

export const COMPANY_VIDEO_FONT_FAMILY = 'system-ui, sans-serif';

/** EBU R 95 — περιοχή γραφικών/τίτλων: 5% ανά πλευρά. */
const TITLE_SAFE_MARGIN = 0.05;
/** Ζώνη χαμηλότερη από αυτό (κλάσμα του ύψους) δεν χωρά λογότυπο + όνομα + μία πρόταση. */
const MIN_REGION_HEIGHT = 0.25;
const EPSILON = 1e-9;

function titleSafeBands(): PlatformBox[] {
  const m = TITLE_SAFE_MARGIN;
  return [
    { x: 0, y: 0, w: 1, h: m },
    { x: 0, y: 1 - m, w: 1, h: m },
    { x: 0, y: 0, w: m, h: 1 },
    { x: 1 - m, y: 0, w: m, h: 1 },
  ];
}

/** Κάθε περιοχή που ΔΕΝ δέχεται κείμενο στο προφίλ: περιθώριο τίτλων + ζώνες των πλατφορμών της αναλογίας. */
export function coveredAreasFor(profile: VideoOutputProfileId): readonly PlatformBox[] {
  const probe = { schemaVersion: TIMELINE_SCHEMA_VERSION, profile, fontFamily: COMPANY_VIDEO_FONT_FAMILY, chapters: [] };
  const platformAreas = VIDEO_PLATFORM_IDS
    .map((id) => VIDEO_PLATFORM_SPECS[id].safeZone)
    .filter((zone) => safeZoneApplies(zone, probe))
    .flatMap((zone) => safeZoneCoveredBoxes(zone));
  return [...titleSafeBands(), ...platformAreas];
}

/** Το φαρδύτερο ελεύθερο οριζόντιο διάστημα της λωρίδας [y0, y1]. */
function widestFreeSpan(covered: readonly PlatformBox[], y0: number, y1: number): { x: number; w: number } {
  const blocked = covered
    .filter((c) => c.y < y1 - EPSILON && c.y + c.h > y0 + EPSILON)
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
      if (span.w > EPSILON) out.push({ x: span.x, y: edges[i], w: span.w, h: edges[j] - edges[i] });
    }
  }
  return out;
}

/**
 * **Η περιοχή του κειμένου** του προφίλ: το φαρδύτερο ελεύθερο ορθογώνιο με ύψος ≥ {@link MIN_REGION_HEIGHT}
 * (ισοπαλία ⇒ το ψηλότερο). Το πλάτος προηγείται: μια στενή στήλη σπάει κάθε πρόταση σε λέξεις.
 */
export function companyVideoTextRegion(profile: VideoOutputProfileId): TimelineBox {
  const candidates = candidateRegions(coveredAreasFor(profile));
  const tallEnough = candidates.filter((c) => c.h >= MIN_REGION_HEIGHT - EPSILON);
  const pool = tallEnough.length > 0 ? tallEnough : candidates;
  const best = pool.reduce<TimelineBox | null>((acc, c) => {
    if (acc === null || c.w > acc.w + EPSILON) return c;
    return Math.abs(c.w - acc.w) <= EPSILON && c.h > acc.h ? c : acc;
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
export const COMPANY_VIDEO_TYPE_SCALE = {
  name: { shortSide: 0.07, weight: 800 },
  body: { shortSide: 0.05, weight: 700 },
  caption: { shortSide: 0.038, weight: 500 },
  contact: { shortSide: 0.045, weight: 600 },
} as const;

export type CompanyVideoTextRole = keyof typeof COMPANY_VIDEO_TYPE_SCALE;

export const COMPANY_VIDEO_LINE_HEIGHT = 1.25;
