/**
 * Hatch predefined pattern catalog (ADR-507 Φ2) — τα «στυλ γραμμοσκίασης».
 *
 * Κατάλογος 30+ έτοιμων μοτίβων βιβλιοθήκης (όπως AutoCAD `acad.pat` / Revit fill
 * patterns): `ANSI31-38`, `AR-*`, `BRICK`, `EARTH`, `STEEL`, `CORK`… Κάθε μοτίβο =
 * μία ή περισσότερες **pattern lines** σε μορφή PAT (ADR-507 §2.2):
 *
 *   angle, x-origin, y-origin, delta-x, delta-y [, dash1, dash2, …]
 *
 *   - `angle`  — γωνία οικογένειας παράλληλων γραμμών (μοίρες, CCW από +X).
 *   - `origin` — σημείο αναφοράς (phase) μιας γραμμής της οικογένειας.
 *   - `delta`  — `[delta-x, delta-y]`: `delta-x` = μετατόπιση ΚΑΤΑ ΜΗΚΟΣ της γραμμής
 *                ανά διαδοχική παράλληλη (stagger — π.χ. brick courses)· `delta-y` =
 *                ΚΑΘΕΤΗ απόσταση μεταξύ παράλληλων γραμμών («πόσο πυκνά»).
 *   - `dashes` — μοτίβο dash κατά μήκος: `>0` γραμμή, `<0` κενό, `0` κουκκίδα.
 *                Κενός πίνακας = συνεχής γραμμή.
 *
 * **Μονάδες: mm** (world coords). Οι τιμές προέρχονται από `acad.pat` × 25.4
 * (inch→mm) ώστε να είναι ΚΑΙ AutoCAD-meaningful ΚΑΙ ορατές σε αρχιτεκτονικό mm
 * σχέδιο — π.χ. `ANSI31` delta-y = 0.125″ × 25.4 = **3.175 mm** (ταιριάζει με το
 * παράδειγμα του ADR-507 §2.2). Ο χρήστης κλιμακώνει live μέσω `patternScale`.
 *
 * ⚠️ ΔΕΝ είναι το ίδιο με τα `bim/{beams,columns,…}/*-hatch-patterns.ts` — εκείνα
 * είναι BIM material poché (άλλο σύστημα). Αυτός είναι ο PAT catalog.
 *
 * 💡 Πιστότητα: η οικογένεια ANSI + τα γεωμετρικά μοτίβα (BRICK/CROSS/NET/BOX/INSUL)
 * είναι ακριβή PAT conversions. Τα «τυχαία» υλικά (AR-CONC, GRAVEL, AR-SAND, MUDST)
 * χρησιμοποιούν λογική stipple/dotted προσέγγιση — το `acad.pat` τα ορίζει με δεκάδες
 * ψευδο-τυχαίες γραμμές· εδώ δίνουμε καθαρή, refinable απόδοση (HONESTY).
 *
 * @see docs/centralized-systems/reference/adrs/ADR-507-hatch-creation-system.md §2.2, §5
 * @see bim/geometry/shared/hatch-pattern-geometry.ts (buildPredefinedHatchLines — consumer)
 */

import type { Point2D } from '../rendering/types/point2d';
import { degToRad } from '../rendering/entities/shared/geometry-angle-utils';

/** Μία γραμμή ορισμού μοτίβου (PAT pattern definition line). Όλα σε mm / μοίρες. */
export interface PatternLine {
  /** Γωνία οικογένειας γραμμών (μοίρες, CCW από +X). */
  readonly angle: number;
  /** Σημείο αναφοράς (phase) `[x, y]` (mm). */
  readonly origin: readonly [number, number];
  /** `[delta-x (stagger κατά μήκος), delta-y (κάθετη απόσταση)]` (mm). */
  readonly delta: readonly [number, number];
  /** Μοτίβο dash κατά μήκος (mm): `>0` γραμμή, `<0` κενό, `0` κουκκίδα. Κενό = συνεχής. */
  readonly dashes: readonly number[];
}

/** Κατηγορία μοτίβου (για ομαδοποίηση στο UI). */
export type HatchPatternCategory =
  | 'general'      // ANSI / γενικής χρήσης
  | 'construction' // δομικά υλικά (σκυρόδεμα, τούβλο, ξύλο)
  | 'ground'       // έδαφος (χώμα, χαλίκι, γρασίδι)
  | 'metal'        // μέταλλα
  | 'insulation'   // μόνωση
  | 'special';     // ειδικά (γυαλί, κουκκίδες, κουτιά)

/** Ένα predefined μοτίβο: όνομα (AutoCAD), i18n label key, κατηγορία, γραμμές. */
export interface HatchPattern {
  /** Κανονικό όνομα (AutoCAD/DXF group 2) — π.χ. `'ANSI31'`. */
  readonly name: string;
  /** i18n key (N.11) — `ribbon.commands.hatchEditor.patterns.<key>` στο `dxf-viewer-shell`. */
  readonly labelKey: string;
  /** Κατηγορία (UI grouping). */
  readonly category: HatchPatternCategory;
  /** Μία ή περισσότερες γραμμές ορισμού. */
  readonly lines: readonly PatternLine[];
}

// ─── Helpers σύνταξης (αναγνωσιμότητα) ──────────────────────────────────────────

/** Σύντομος constructor μιας PatternLine. */
function line(
  angle: number, origin: readonly [number, number],
  delta: readonly [number, number], dashes: readonly number[] = [],
): PatternLine {
  return { angle, origin, delta, dashes };
}

// PAT inch→mm. Οι ANSI τιμές παρακάτω είναι ήδη σε mm (acad.pat × 25.4).
const INCH = 25.4;

// ─── Ο κατάλογος ────────────────────────────────────────────────────────────────

/**
 * SSoT κατάλογος predefined μοτίβων. Κλειδί = κανονικό AutoCAD όνομα (ίδιο με DXF
 * group 2 + `HatchEntity.patternName`).
 */
export const HATCH_PATTERN_CATALOG: Readonly<Record<string, HatchPattern>> = {
  // ── ANSI (γενικά) — ακριβή acad.pat conversions ───────────────────────────────
  ANSI31: {
    name: 'ANSI31', labelKey: 'ribbon.commands.hatchEditor.patterns.ansi31', category: 'general',
    lines: [line(45, [0, 0], [0, 3.175])],
  },
  ANSI32: {
    name: 'ANSI32', labelKey: 'ribbon.commands.hatchEditor.patterns.ansi32', category: 'general',
    lines: [
      line(45, [0, 0], [0, 9.525]),
      line(45, [4.49, 0], [0, 9.525]),
    ],
  },
  ANSI33: {
    name: 'ANSI33', labelKey: 'ribbon.commands.hatchEditor.patterns.ansi33', category: 'general',
    lines: [
      line(45, [0, 0], [0, 6.35]),
      line(45, [4.49, 0], [0, 6.35], [3.175, -1.5875]),
    ],
  },
  ANSI34: {
    name: 'ANSI34', labelKey: 'ribbon.commands.hatchEditor.patterns.ansi34', category: 'general',
    lines: [
      line(45, [0, 0], [0, 12.7]),
      line(45, [4.49, 0], [0, 12.7]),
      line(45, [8.98, 0], [0, 12.7]),
      line(45, [13.47, 0], [0, 12.7]),
    ],
  },
  ANSI35: {
    name: 'ANSI35', labelKey: 'ribbon.commands.hatchEditor.patterns.ansi35', category: 'general',
    lines: [
      line(45, [0, 0], [0, 6.35]),
      line(45, [4.49, 0], [0, 6.35], [7.9375, -1.5875, 0, -1.5875]),
    ],
  },
  ANSI36: {
    name: 'ANSI36', labelKey: 'ribbon.commands.hatchEditor.patterns.ansi36', category: 'general',
    lines: [line(45, [0, 0], [5.5563, 3.175], [7.9375, -1.5875, 0, -1.5875])],
  },
  ANSI37: {
    name: 'ANSI37', labelKey: 'ribbon.commands.hatchEditor.patterns.ansi37', category: 'general',
    lines: [
      line(45, [0, 0], [0, 3.175]),
      line(135, [0, 0], [0, 3.175]),
    ],
  },
  ANSI38: {
    name: 'ANSI38', labelKey: 'ribbon.commands.hatchEditor.patterns.ansi38', category: 'general',
    lines: [
      line(45, [0, 0], [0, 3.175]),
      line(135, [0, 0], [6.35, 3.175], [7.9375, -4.7625]),
    ],
  },

  // ── Construction (δομικά) ─────────────────────────────────────────────────────
  'AR-CONC': {
    // Σκυρόδεμα: αραιές διαγώνιες + στικτό «αδρανές» (stipple approximation).
    name: 'AR-CONC', labelKey: 'ribbon.commands.hatchEditor.patterns.arConc', category: 'construction',
    lines: [
      line(45, [0, 0], [0, 25.4]),
      line(0, [0, 0], [38.1, 38.1], [0, -38.1]),
      line(0, [12.7, 19.05], [38.1, 38.1], [0, -38.1]),
    ],
  },
  'AR-BRSTD': {
    // Πρότυπο τούβλο (running bond): οριζόντιες σειρές + κάθετοι σταυρωτοί αρμοί.
    name: 'AR-BRSTD', labelKey: 'ribbon.commands.hatchEditor.patterns.arBrstd', category: 'construction',
    lines: [
      line(0, [0, 0], [0, 76.2]),
      line(90, [0, 0], [76.2, 228.6], [76.2, -76.2]),
    ],
  },
  'AR-B816': {
    name: 'AR-B816', labelKey: 'ribbon.commands.hatchEditor.patterns.arB816', category: 'construction',
    lines: [
      line(0, [0, 0], [0, 8 * INCH]),
      line(90, [0, 0], [8 * INCH, 16 * INCH], [8 * INCH, -8 * INCH]),
    ],
  },
  'AR-B88': {
    name: 'AR-B88', labelKey: 'ribbon.commands.hatchEditor.patterns.arB88', category: 'construction',
    lines: [
      line(0, [0, 0], [0, 8 * INCH]),
      line(90, [0, 0], [8 * INCH, 8 * INCH], [8 * INCH, -8 * INCH]),
    ],
  },
  'AR-HBONE': {
    // Ψαροκόκαλο (herringbone): δύο κάθετες οικογένειες με stagger + dash.
    name: 'AR-HBONE', labelKey: 'ribbon.commands.hatchEditor.patterns.arHbone', category: 'construction',
    lines: [
      line(45, [0, 0], [101.6, 25.4], [101.6, -101.6]),
      line(135, [0, 0], [101.6, 25.4], [101.6, -101.6]),
    ],
  },
  'AR-SAND': {
    // Άμμος (stipple): πυκνές κουκκίδες σε δύο μετατοπισμένες οικογένειες.
    name: 'AR-SAND', labelKey: 'ribbon.commands.hatchEditor.patterns.arSand', category: 'construction',
    lines: [
      line(0, [0, 0], [19.05, 19.05], [0, -19.05]),
      line(0, [9.525, 9.525], [19.05, 19.05], [0, -19.05]),
    ],
  },
  BRICK: {
    name: 'BRICK', labelKey: 'ribbon.commands.hatchEditor.patterns.brick', category: 'construction',
    lines: [
      line(0, [0, 0], [0, 76.2]),
      line(90, [0, 0], [76.2, 228.6], [76.2, -152.4]),
    ],
  },
  BRSTONE: {
    name: 'BRSTONE', labelKey: 'ribbon.commands.hatchEditor.patterns.brstone', category: 'construction',
    lines: [
      line(0, [0, 0], [0, 76.2]),
      line(90, [0, 0], [76.2, 152.4], [76.2, -76.2]),
      line(45, [0, 0], [0, 152.4], [25.4, -127]),
    ],
  },
  WOOD: {
    // Ξύλο: παράλληλες ίνες + αραιά «νερά».
    name: 'WOOD', labelKey: 'ribbon.commands.hatchEditor.patterns.wood', category: 'construction',
    lines: [
      line(0, [0, 0], [0, 12.7]),
      line(0, [0, 6.35], [0, 50.8], [38.1, -12.7, 12.7, -12.7]),
    ],
  },

  // ── Ground (έδαφος) ───────────────────────────────────────────────────────────
  EARTH: {
    name: 'EARTH', labelKey: 'ribbon.commands.hatchEditor.patterns.earth', category: 'ground',
    lines: [
      line(45, [0, 0], [6.35, 6.35], [6.35, -6.35]),
      line(135, [0, 0], [6.35, 6.35], [6.35, -6.35]),
    ],
  },
  GRAVEL: {
    name: 'GRAVEL', labelKey: 'ribbon.commands.hatchEditor.patterns.gravel', category: 'ground',
    lines: [
      line(0, [0, 0], [25.4, 25.4], [0, -25.4]),
      line(0, [12.7, 12.7], [25.4, 25.4], [0, -25.4]),
      line(0, [6.35, 19.05], [25.4, 25.4], [0, -25.4]),
    ],
  },
  GRASS: {
    // Ακριβές acad.pat conversion (× INCH): οι τρεις οικογένειες 90/45/135 (ΟΧΙ 60/120)
    // σχηματίζουν το συμμετρικό «βελάκι» της AutoCAD. Τιμές inches → mm:
    //   90:  delta .707106781,1  dashes .1875,-1.8125  → [17.9605, 25.4] / [4.7625,-46.0375]
    //   45/135: delta 0,2         dashes .1875,-1.8125  → [0, 50.8]      / [4.7625,-46.0375]
    // Πριν: 60/120 + [50.8,50.8]/[25.4,-76.2] = προσεγγιστικό → άναρχες γραμμές (ADR-635 Φ C.10).
    name: 'GRASS', labelKey: 'ribbon.commands.hatchEditor.patterns.grass', category: 'ground',
    lines: [
      line(90, [0, 0], [0.707106781 * INCH, 1 * INCH], [0.1875 * INCH, -1.8125 * INCH]),
      line(45, [0, 0], [0, 2 * INCH], [0.1875 * INCH, -1.8125 * INCH]),
      line(135, [0, 0], [0, 2 * INCH], [0.1875 * INCH, -1.8125 * INCH]),
    ],
  },
  MUDST: {
    name: 'MUDST', labelKey: 'ribbon.commands.hatchEditor.patterns.mudst', category: 'ground',
    lines: [
      line(0, [0, 0], [0, 19.05], [38.1, -19.05]),
      line(0, [0, 9.525], [0, 19.05], [19.05, -38.1]),
    ],
  },

  // ── Metal (μέταλλα) ───────────────────────────────────────────────────────────
  STEEL: {
    name: 'STEEL', labelKey: 'ribbon.commands.hatchEditor.patterns.steel', category: 'metal',
    lines: [
      line(45, [0, 0], [0, 9.525]),
      line(45, [4.49, 0], [0, 9.525]),
    ],
  },
  CROSS: {
    name: 'CROSS', labelKey: 'ribbon.commands.hatchEditor.patterns.cross', category: 'metal',
    lines: [
      line(0, [0, 0], [0, 6.35]),
      line(90, [0, 0], [0, 6.35]),
    ],
  },

  // ── Insulation (μόνωση) ───────────────────────────────────────────────────────
  CORK: {
    name: 'CORK', labelKey: 'ribbon.commands.hatchEditor.patterns.cork', category: 'insulation',
    lines: [
      line(0, [0, 0], [0, 9.525]),
      line(45, [0, 0], [0, 12.7], [6.35, -6.35]),
      line(135, [0, 0], [0, 12.7], [6.35, -6.35]),
    ],
  },
  INSUL: {
    name: 'INSUL', labelKey: 'ribbon.commands.hatchEditor.patterns.insul', category: 'insulation',
    lines: [
      line(0, [0, 0], [0, 9.525]),
      line(0, [0, 4.7625], [9.525, 4.7625], [4.7625, -4.7625]),
    ],
  },

  // ── Special (ειδικά) ──────────────────────────────────────────────────────────
  DOTS: {
    name: 'DOTS', labelKey: 'ribbon.commands.hatchEditor.patterns.dots', category: 'special',
    lines: [line(0, [0, 0], [12.7, 12.7], [0, -12.7])],
  },
  PLAST: {
    name: 'PLAST', labelKey: 'ribbon.commands.hatchEditor.patterns.plast', category: 'special',
    lines: [line(0, [0, 0], [0, 6.35])],
  },
  PLASTI: {
    name: 'PLASTI', labelKey: 'ribbon.commands.hatchEditor.patterns.plasti', category: 'special',
    lines: [
      line(0, [0, 0], [0, 6.35]),
      line(0, [0, 3.175], [0, 6.35], [3.175, -3.175]),
    ],
  },
  BOX: {
    name: 'BOX', labelKey: 'ribbon.commands.hatchEditor.patterns.box', category: 'special',
    lines: [
      line(0, [0, 0], [0, 25.4]),
      line(90, [0, 0], [0, 25.4]),
      line(0, [0, 6.35], [0, 25.4]),
      line(90, [6.35, 0], [0, 25.4]),
    ],
  },
  NET: {
    name: 'NET', labelKey: 'ribbon.commands.hatchEditor.patterns.net', category: 'special',
    lines: [
      line(0, [0, 0], [0, 3.175]),
      line(90, [0, 0], [0, 3.175]),
    ],
  },
  // ADR-635 Φ C.10 — SQUARE/HEX έλειπαν εντελώς από τον catalog → imported hatch με αυτά
  // τα ονόματα έπεφτε σε catalog MISS → `buildHatchEntitySegments` = [] → ΚΑΝΕΝΑ pattern
  // (μόνο outline). Ακριβή acad.pat conversions (× INCH), ώστε canvas + DXF-export να τα
  // αποδίδουν 1:1 με την AutoCAD.
  SQUARE: {
    // ADR-644 (#7c) — ΑΚΡΙΒΕΣ acad.pat: `*SQUARE, 90, 0,0, 0,.25, .125,-.125` + `0, 0,.125, 0,.25,
    // .125,-.125`. Το ΠΑΛΙΟ (λάθος) `.25,-.25` (dash = πλήρες spacing, ΧΩΡΙΣ phase) παρήγαγε
    // checkerboard → κουκκίδες στο AutoCAD. Το σωστό dash = ΜΙΣΟ spacing (.125) + phase .125 στην
    // οριζόντια γραμμή κλείνει τα τετράγωνα (συνεχή περιγράμματα, όχι checkerboard).
    name: 'SQUARE', labelKey: 'ribbon.commands.hatchEditor.patterns.square', category: 'special',
    lines: [
      line(90, [0, 0], [0, 0.25 * INCH], [0.125 * INCH, -0.125 * INCH]),
      line(0, [0, 0.125 * INCH], [0, 0.25 * INCH], [0.125 * INCH, -0.125 * INCH]),
    ],
  },
  HEX: {
    // acad.pat εξάγωνα: οικογένειες 0/120/60· κάθετη απόσταση .25·sin60 = .216506351·
    // dashes .125 (ακμή) / -.125 (κενό). Το 60° set έχει origin-shift .125 + αντίστροφη
    // φάση dash ώστε οι ακμές να κλείνουν το εξάγωνο. ⚠️ visual-verify (σύνθετο μοτίβο).
    name: 'HEX', labelKey: 'ribbon.commands.hatchEditor.patterns.hex', category: 'special',
    lines: [
      line(0, [0, 0], [0, 0.216506351 * INCH], [0.125 * INCH, -0.125 * INCH, 0.125 * INCH, -0.125 * INCH]),
      line(120, [0, 0], [0, 0.216506351 * INCH], [0.125 * INCH, -0.125 * INCH, 0.125 * INCH, -0.125 * INCH]),
      line(60, [0.125 * INCH, 0], [0, 0.216506351 * INCH], [-0.125 * INCH, 0.125 * INCH, -0.125 * INCH, 0.125 * INCH]),
    ],
  },
  GRATE: {
    // ADR-647 Φ2 — σχάρα/πλέγμα (acad.pat `*GRATE`): δύο κάθετες συμπαγείς οικογένειες,
    // πυκνή οριζόντια (0° @ .0625″ = 1.5875 mm) + αραιή κάθετη (90° @ .25″ = 6.35 mm). Έλειπε
    // από τον catalog → οι 7 GRATE hatches του κύριου αρχείου έβγαιναν αόρατες σε catalog-MISS
    // (belt-and-suspenders: το import προτιμά ήδη το preserve-native inlinePattern της Φ1). × INCH.
    name: 'GRATE', labelKey: 'ribbon.commands.hatchEditor.patterns.grate', category: 'special',
    lines: [
      line(0, [0, 0], [0, 0.0625 * INCH]),
      line(90, [0, 0], [0, 0.25 * INCH]),
    ],
  },
  HONEY: {
    // Κηρήθρα (honeycomb approximation): τρεις οικογένειες 60°.
    name: 'HONEY', labelKey: 'ribbon.commands.hatchEditor.patterns.honey', category: 'special',
    lines: [
      line(0, [0, 0], [0, 22], [6.35, -6.35]),
      line(60, [0, 0], [0, 22], [6.35, -6.35]),
      line(120, [0, 0], [0, 22], [6.35, -6.35]),
    ],
  },
  GOST_GLASS: {
    name: 'GOST_GLASS', labelKey: 'ribbon.commands.hatchEditor.patterns.gostGlass', category: 'special',
    lines: [
      line(45, [0, 0], [0, 25.4], [12.7, -12.7]),
      line(45, [0, 6.35], [0, 25.4], [12.7, -12.7]),
    ],
  },
};

// ─── Public API (SSoT accessors) ────────────────────────────────────────────────

/**
 * Προτεινόμενη κλίμακα ανά μοτίβο (default density normalization). Τα PAT values
 * έχουν εγγενώς διαφορετική πυκνότητα — τα ANSI είναι λεπτά (acad.pat ~3 mm), τα
 * AR-x / brick σε πραγματικές διαστάσεις (~200 mm). Ο πολλαπλασιαστής φέρνει ΟΛΑ σε
 * ορατή πυκνότητα ~60-100 mm όταν ο χρήστης αφήνει `patternScale = 1`. Είναι το
 * αντίστοιχο του «default hatch scale ανά pattern» της AutoCAD/Revit. SSoT εδώ —
 * η `resolveEffectiveHatchScale` το συνδυάζει με τον user multiplier.
 */
const SUGGESTED_SCALES: Readonly<Record<string, number>> = {
  ANSI31: 20, ANSI32: 7, ANSI33: 10, ANSI34: 5, ANSI35: 10, ANSI36: 20, ANSI37: 20, ANSI38: 20,
  'AR-CONC': 2, 'AR-BRSTD': 1, 'AR-B816': 1, 'AR-B88': 1, 'AR-HBONE': 2, 'AR-SAND': 3,
  BRICK: 1, BRSTONE: 1, WOOD: 5,
  EARTH: 10, GRAVEL: 2, GRASS: 1, MUDST: 3,
  STEEL: 7, CROSS: 10,
  CORK: 7, INSUL: 7,
  DOTS: 5, PLAST: 10, PLASTI: 10, BOX: 2, NET: 20, HONEY: 3, GOST_GLASS: 2,
  // ADR-635 Φ C.10 — density normalization ώστε default draw (patternScale=1) να δίνει
  // ορατή πυκνότητα ≥30 mm (invariant του catalog test): SQUARE 6.35×5≈32· HEX 5.5×6≈33.
  // Η import fidelity ΔΕΝ εξαρτάται από αυτό: το idempotency αποθηκεύει fileScale/suggested,
  // οπότε effective = fileScale στο re-import (γι' αυτό ο χρήστης κάνει ΦΡΕΣΚΙΑ εισαγωγή).
  SQUARE: 5, HEX: 6,
  // ADR-647 Φ2 — GRATE max delta-y = .25″ = 6.35 → × 5 = 31.75 mm (≥30 invariant του catalog test).
  GRATE: 5,
};

/** Επιστρέφει το μοτίβο με το δοθέν όνομα (case-insensitive), ή `undefined`. */
export function getHatchPattern(name: string | undefined): HatchPattern | undefined {
  if (!name) return undefined;
  return HATCH_PATTERN_CATALOG[name] ?? HATCH_PATTERN_CATALOG[name.toUpperCase()];
}

/** Προτεινόμενη κλίμακα του μοτίβου (default density· 1 αν άγνωστο). */
export function getSuggestedScale(name: string | undefined): number {
  if (!name) return 1;
  return SUGGESTED_SCALES[name] ?? SUGGESTED_SCALES[name.toUpperCase()] ?? 1;
}

/** DXF `$MEASUREMENT` = 0 ⇒ English (`acad.pat`)· 1 ⇒ Metric (`acadiso.pat`). */
const MEASUREMENT_ENGLISH = 0;

/**
 * Διαιρέτης που μεταφράζει την κλίμακα (DXF group 41) του **αρχείου** σε κλίμακα πάνω στον
 * **δικό μας** κατάλογο. SSoT — ο κατάλογος είναι που ξέρει σε τι μονάδες είναι γραμμένος.
 *
 * Το `$MEASUREMENT` επιλέγει **ποιο αρχείο ορισμών** κλιμακώνει το σχέδιο:
 *   • `0` (English) → `acad.pat`, τιμές σε **ίντσες** (`ANSI31` delta-y = 0,125″)
 *   • `1` (Metric)  → `acadiso.pat`, τιμές σε **χιλιοστά** (`ANSI31` delta-y = 3,175 mm)
 *
 * Ο κατάλογός μας είναι `acad.pat × 25.4` (βλ. κεφαλίδα αρχείου) ⇒ **ταυτίζεται με το acadiso**.
 * Άρα ένα metric σχέδιο πολλαπλασιάζει ακριβώς τους αριθμούς που ήδη έχουμε (διαιρέτης 1), ενώ
 * ένα imperial πολλαπλασιάζει αριθμούς **25,4× μικρότερους** — για να δώσει το ίδιο **φυσικό**
 * βήμα με τον δικό μας κατάλογο, η κλίμακά του πρέπει να διαιρεθεί με 25,4.
 *
 * ⚠️ **ΔΕΝ είναι τεκμήριο μονάδας σχεδίου.** Το ADR-716 §4 απέκλεισε ρητά το `$MEASUREMENT` από
 * τη σκάλα τεκμηρίων του `$INSUNITS` (στο πραγματικό δείγμα έδινε ίντσες). Εδώ απαντά **άλλη
 * ερώτηση**: όχι «σε τι μονάδα είναι η γεωμετρία;» αλλά «σε τι μονάδα είναι ο ορισμός του
 * μοτίβου;». Μην τα ταυτίσεις — είναι ο λόγος που το ένα απορρίφθηκε και το άλλο ισχύει.
 *
 * Απόν/άγνωστο ⇒ 1 (metric): συντηρητικό, γιατί είναι η ιστορική συμπεριφορά.
 */
export function patternDefinitionUnitDivisor(measurement: number | undefined): number {
  return measurement === MEASUREMENT_ENGLISH ? INCH : 1;
}

/**
 * Πραγματική κλίμακα = προτεινόμενη (ανά μοτίβο) × user multiplier (`patternScale`).
 * SSoT — την καλούν ΚΑΙ ο geometry resolver ΚΑΙ ο DXF writer (group 41) ώστε
 * οθόνη + εξαγωγή να συμφωνούν (WYSIWYG).
 */
export function resolveEffectiveHatchScale(name: string | undefined, userScale: number | undefined): number {
  const u = userScale && userScale > 0 ? userScale : 1;
  return getSuggestedScale(name) * u;
}

/** Λίστα όλων των μοτίβων (σταθερή σειρά εισαγωγής) — για το UI dropdown. */
export function listHatchPatterns(): readonly HatchPattern[] {
  return Object.values(HATCH_PATTERN_CATALOG);
}

/**
 * Affine-transform ενός `inlinePattern` (ADR-647 Φ1) — SSoT που καλείται από ΚΑΘΕ per-entity
 * transform ώστε ο ΠΡΩΤΟΤΥΠΟΣ ορισμός μοτίβου (absolute world-unit lines) να ριδάρει ΑΚΡΙΒΩΣ τον
 * ίδιο μετασχηματισμό με το `boundaryPaths`:
 *   - **canonical-mm import** (`scaleEntity`, base=0, sx=sy=mmFactor): αλλιώς το boundary γίνεται mm
 *     αλλά το pattern μένει σε source units → «very large, dense hatch» στο AutoCAD (Giorgio 2026-07-13).
 *   - **block placement** (`applyBlockTransformGeometry` = scale∘rotate∘translate).
 *   - **user grips** (Scale / Rotate / Move).
 *
 * `p_world = placement + Rot(angleDeg)·Scale(sx,sy)·(p − base)`:
 *   - `origin` → world POINT transform (scale περί base → rotate περί base → translate).
 *   - `angle`  → `+ angleDeg` (η οικογένεια γραμμών στρέφεται μαζί).
 *   - `delta` (line-local `[along, perp]`) + `dashes` (world μήκη) → `× |sx|` (uniform· sx=sy σε κάθε
 *     πραγματικό hatch scale — non-uniform projection είναι ill-defined για hatch, όπως στο AutoCAD).
 */
export function transformInlinePattern(
  pattern: HatchPattern,
  base: Point2D,
  sx: number,
  sy: number,
  angleDeg: number,
  placement: Point2D,
): HatchPattern {
  const rad = degToRad(angleDeg);
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const scale = Math.abs(sx);
  const lines: PatternLine[] = pattern.lines.map((pl) => {
    const ax = (pl.origin[0] - base.x) * sx;
    const ay = (pl.origin[1] - base.y) * sy;
    return {
      angle: pl.angle + angleDeg,
      origin: [placement.x + ax * c - ay * s, placement.y + ax * s + ay * c],
      delta: [pl.delta[0] * scale, pl.delta[1] * scale],
      dashes: pl.dashes.map((d) => d * scale),
    };
  });
  return { ...pattern, lines };
}

/** Το προεπιλεγμένο όνομα μοτίβου όταν ο χρήστης διαλέξει «Predefined». */
export const DEFAULT_HATCH_PATTERN_NAME = 'ANSI31';
