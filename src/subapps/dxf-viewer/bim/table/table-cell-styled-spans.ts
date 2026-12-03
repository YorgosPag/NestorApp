/**
 * 🔴 ADR-753 Φ2 — **το κείμενο ενός κελιού σπασμένο σε ομοιογενή τμήματα, και πού κάθεται
 * το καθένα.** Ο ΕΝΑΣ τόπος όπου η μορφοποίηση ανά χαρακτήρα γίνεται γεωμετρία.
 *
 * ## 🔴 Γιατί υπάρχει: η μέτρηση προθεμάτων παύει να ορίζεται
 *
 * Το ADR-751 τοποθετεί τους συνδέσμους μετρώντας **προθέματα του ίδιου string**
 * (`measure(text.slice(0, k))`), ώστε κάθε ζεύγος kerning μέσα στο πρόθεμα να μετριέται
 * ακριβώς όπως θα το μετρούσε ο ζωγράφος του πλήρους κειμένου. Αυτό είναι σωστό **επειδή**
 * ένας σύνδεσμος αλλάζει μόνο **χρώμα**: ο καμβάς ξαναγράφει ολόκληρο το string μέσα σε
 * αποκοπή, άρα όλα τα περάσματα παράγουν **ταυτόσημες** θέσεις glyph.
 *
 * Ένα τμήμα με άλλο βάρος, μέγεθος ή οικογένεια το ακυρώνει. Δεν υπάρχει «το πρόθεμα» πια:
 * οι πρώτοι k χαρακτήρες δεν έχουν **ένα** στυλ, άρα δεν υπάρχει μετρητής να τους μετρήσει.
 *
 * ⚠️ Η ερώτηση «με ποιο στυλ μετριέται το πρόθεμα — του τρέχοντος ή του προηγούμενου
 * τμήματος;» **δεν έχει απάντηση, γιατί είναι λάθος ερώτηση.** Η θέση ενός τμήματος δεν
 * επιλέγεται· την **επιβάλλει ο τρόπος σχεδίασης**:
 *
 * ```
 *   offsetMm(τμήμα k)  =  Σ advance(κείμενο_j, στυλ_j)   για j < k
 *   ────────────────────────────────────────────────────────────────
 *   μέσα σε τμήμα:  offset(χαρακτήρας i) = offsetMm + measure(πρόθεμα ΤΟΥ ΤΜΗΜΑΤΟΣ)
 * ```
 *
 * Δηλαδή το kerning διατηρείται **μέσα** σε κάθε ομοιογενές τμήμα και χάνεται **μόνο** πάνω
 * στα όρια — όχι από επιλογή μας, αλλά επειδή δύο `fillText` με διαφορετική γραμματοσειρά
 * δεν έχουν κοινό ζεύγος να μετρηθεί. Καμία υλοποίηση δεν μπορεί να το ανακτήσει.
 *
 * ## 🔒 Η αναλλοίωτη που κρατά το ADR-751 ανέπαφο — και γιατί είναι δομική
 * Χωρίς `runs` παράγεται **ένα** τμήμα. Τότε το άθροισμα είναι κενό, το «πρόθεμα του
 * τμήματος» είναι το πρόθεμα ολόκληρου του κειμένου, και το στυλ είναι το στυλ του κελιού —
 * δηλαδή **η ίδια αριθμητική πράξη, με τα ίδια ορίσματα**. Η υπογράμμιση των συνδέσμων δεν
 * μετακινείται ούτε κατά ένα mm σε κανέναν πίνακα που υπάρχει σήμερα, και αυτό δεν είναι
 * υπόσχεση: είναι εκφυλισμός του γενικού τύπου.
 *
 * Το ίδιο ισχύει όταν ο χρήστης βάψει έντονη μια επιλογή και μετά την ξεβάψει: τα γειτονικά
 * τμήματα με **ίσα επιλυμένα** μετρικά ξανασυγχωνεύονται ({@link resolveCellStyledSpans}),
 * οπότε επιστρέφει και το χαμένο ζεύγος kerning. Χωρίς αυτή τη συγχώνευση, ένα «Β» και ένα
 * «όχι Β» θα άφηναν μόνιμο αποτύπωμα στη στοίχιση για μηδέν οπτική διαφορά.
 *
 * @module subapps/dxf-viewer/bim/table/table-cell-styled-spans
 * @see bim/table/table-cell-run-ops.ts — οι πράξεις που παράγουν τα `runs` (ADR-753 Φ1)
 * @see bim/table/table-cell-link-spans.ts — το **άλλο** επίπεδο τμημάτων (χρώμα, μετρικά ουδέτερο)
 * @see docs/centralized-systems/reference/adrs/ADR-753-table-cell-rich-text.md §10
 */

import { fittingPrefixLengthByWidth } from '@/lib/text/text-fit';
import type { TableCellTextRun } from '../../types/table';
import type { TableTextMeasurer, TableTextStyleSpan } from './table-layout-types';
import type { TableCellStyle } from './table-style';
// 🔴 ADR-753 §28 — **η διαμέριση σε ομοιογενή τμήματα μετακόμισε**: απέκτησε δεύτερο
// καταναλωτή (ο in-place επεξεργαστής τη ζωγραφίζει ως `span` του DOM) και η ερώτηση «ποια
// γράμματα ανήκουν μαζί» είναι άλλη από τη «πόσο πλατύ είναι το καθένα». Δες την κεφαλίδα
// εκείνου του module για το τι σπάει με δύο σώματα.
import {
  cellTypographyRanges,
  sameSpanTypography,
  spanTypographyOf,
} from './table-cell-typography-ranges';

export interface CellStyledSpansInput {
  /**
   * Το **ορατό** κείμενο του κελιού — ό,τι θα ζωγραφιστεί, ήδη περικομμένο. Ποτέ το
   * `TableCell.value`: μετά την περικοπή οι δείκτες των δύο δεν αντιστοιχούν.
   */
  readonly text: string;
  /** Τα κανονικοποιημένα runs του μοντέλου (ADR-753 Φ1). Απόντα ⇒ ένα τμήμα, το κελί ολόκληρο. */
  readonly runs?: readonly TableCellTextRun[];
  /**
   * 🔴 Πόσοι από τους πρώτους χαρακτήρες του {@link text} είναι **περιεχόμενο του χρήστη**.
   * Απόν ⇒ όλοι.
   *
   * Ό,τι είναι πέρα από αυτό είναι **σημάδι του πίνακα** — τα αποσιωπητικά της περικοπής ή το
   * `####` — και παίρνει το στυλ του **κελιού**, ποτέ του τελευταίου ορατού χαρακτήρα.
   *
   * Δεν είναι λεπτομέρεια υλοποίησης αλλά **απόφαση**: ο δείκτης «εδώ κόπηκε» δεν ανήκει στο
   * κείμενο του χρήστη, ανήκει στον πίνακα που το έκοψε. Ένα «…» που κληρονομούσε τα έντονα
   * του τελευταίου γράμματος θα διαβαζόταν ως μέρος της τιμής — και το `####`, που
   * **αντικαθιστά** ολόκληρο τον αριθμό, δεν θα είχε καν χαρακτήρα να κληρονομήσει.
   */
  readonly runsLimit?: number;
  /** Το **επιλυμένο** στυλ του κελιού — η βάση κάθε κληρονομιάς. */
  readonly style: TableCellStyle;
  /** Ο μετρητής **της διάταξης**, ο ίδιος που αποφάσισε τα πλάτη στηλών. Ποτέ δεύτερος (N.18). */
  readonly measure: TableTextMeasurer;
}

/**
 * Το κείμενο σπασμένο σε **μέγιστα ομοιογενή** τμήματα, μετρημένα και τοποθετημένα.
 *
 * Κενός πίνακας για κενό κείμενο· **ακριβώς ένα** τμήμα όταν δεν υπάρχει καμία μορφοποίηση
 * ανά χαρακτήρα — δες την αναλλοίωτη στην κεφαλίδα.
 */
export function resolveCellStyledSpans(
  input: CellStyledSpansInput,
): readonly TableTextStyleSpan[] {
  const { text, style, measure } = input;
  if (!text) return [];

  const merged = cellTypographyRanges({
    textLength: text.length,
    runs: input.runs,
    runsLimit: input.runsLimit,
    style,
  });

  let offsetMm = 0;
  return merged.map((range) => {
    const segment = text.slice(range.start, range.end);
    const advanceMm = measure(segment, range.typography.heightMm, range.typography);
    const span: TableTextStyleSpan = {
      text: segment,
      start: range.start,
      end: range.end,
      offsetMm,
      advanceMm,
      ...range.typography,
    };
    offsetMm += advanceMm;
    return span;
  });
}

/**
 * Το συνολικό πλάτος του κειμένου, ως άθροισμα **ετερογενών** τμημάτων.
 *
 * Διαβάζεται από το τελευταίο τμήμα αντί να ξανααθροιστεί: το `offsetMm` **είναι** ήδη το
 * τρέχον άθροισμα, και μια δεύτερη πρόσθεση των ίδιων αριθμών σε άλλη σειρά μπορεί να δώσει
 * άλλο τελευταίο bit κινητής υποδιαστολής — δηλαδή δύο απαντήσεις στο «πόσο πλατύ είναι».
 */
export function styledSpansWidthMm(spans: readonly TableTextStyleSpan[]): number {
  const last = spans[spans.length - 1];
  return last === undefined ? 0 : last.offsetMm + last.advanceMm;
}

/**
 * Το πλάτος των πρώτων `index` χαρακτήρων — η **γενίκευση** του `measure(text.slice(0, k))`.
 *
 * Ο δείκτης εντοπίζεται στο τμήμα του, το πρόθεμα μετριέται **μέσα σε αυτό** με το στυλ του,
 * και προστίθεται το ήδη συσσωρευμένο `offsetMm`. Με ένα τμήμα εκφυλίζεται στην ταυτόσημη
 * σημερινή έκφραση (βλ. κεφαλίδα).
 */
export function styledPrefixWidthMm(
  spans: readonly TableTextStyleSpan[],
  index: number,
  measure: TableTextMeasurer,
): number {
  if (index <= 0) return 0;
  for (const span of spans) {
    if (index >= span.end) continue;
    // Ακριβώς στην αρχή τμήματος: το άθροισμα **είναι** η απάντηση. Χωρίς αυτόν τον κλάδο θα
    // ζητούσαμε μέτρηση κενής συμβολοσειράς σε κάθε όριο — κόστος για γνωστό μηδέν.
    if (index <= span.start) return span.offsetMm;
    return span.offsetMm + measure(span.text.slice(0, index - span.start), span.heightMm, span);
  }
  return styledSpansWidthMm(spans);
}

/**
 * «Πόσοι χαρακτήρες χωρούν σε αυτό το πλάτος;» πάνω σε **ετερογενές** κείμενο.
 *
 * Ο χάρακας είναι ο ΕΝΑΣ του έργου ({@link fittingPrefixLengthByWidth}) — η δυαδική αναζήτηση
 * δεν ξαναγράφεται εδώ. Το μόνο που αλλάζει είναι **πώς απαντιέται το πλάτος ενός προθέματος**,
 * που είναι ακριβώς η παράμετρος που ο χάρακας δέχεται (N.18 / CHECK 3.28).
 */
export function fittingPrefixLengthAcrossSpans(
  spans: readonly TableTextStyleSpan[],
  availableMm: number,
  measure: TableTextMeasurer,
): number {
  const last = spans[spans.length - 1];
  if (last === undefined) return 0;
  return fittingPrefixLengthByWidth(last.end, availableMm, (n) =>
    styledPrefixWidthMm(spans, n, measure),
  );
}

/**
 * `true` όταν τα τμήματα λένε κάτι που το `TableTextRun` **δεν λέει ήδη μόνο του**.
 *
 * 🔴 Ο φύλακας του σχήματος: όσο επιστρέφει `false`, το `spans` **λείπει** από το run και κάθε
 * χαρακτηρισμένο στιγμιότυπο του έργου μένει byte-ταυτόσημο. Ίδια αρχή με τα `clipped`,
 * `links` και `diagonals` — παρόν μόνο όταν έχει κάτι να πει.
 *
 * ## 🔴 Γιατί ΔΕΝ αρκεί το «πάνω από ένα τμήμα» — ελάττωμα που βρέθηκε γράφοντας το test
 * Ένα run που βάφει έντονο **ολόκληρο** το κελί συγχωνεύεται σε **ένα** τμήμα. Με κριτήριο
 * το πλήθος, το `spans` θα παραλειπόταν — και τότε ο ζωγράφος θα διάβαζε `run.bold` (που
 * έρχεται από το **στυλ του κελιού**, δηλαδή `false`) ενώ η διάταξη είχε μετρήσει **έντονα**.
 *
 * Δηλαδή μέτρηση και ζωγραφική θα απαντούσαν διαφορετικά για το ίδιο κελί: το κείμενο θα
 * ζωγραφιζόταν κανονικό μέσα σε στήλη μετρημένη για έντονα. Είναι **η ίδια** κατηγορία
 * ελαττώματος που πλήρωσε η ADR-739 Φ.Ε (ο καμβάς ζωγράφιζε καρφωτά Arial ενώ η διάταξη
 * τιμούσε το `fontFamily`) — και όπως τότε, θα φαινόταν μόνο σε όσους το χρησιμοποιούσαν.
 *
 * Το κριτήριο είναι επομένως **σημασιολογικό**: παραλείπεται μόνο το τμήμα που δεν προσθέτει
 * τίποτα πάνω στο στυλ του κελιού. Έτσι καλύπτονται και οι δύο σιωπηλές περιπτώσεις — κελί
 * χωρίς runs, και run που δηλώνει ό,τι ισχύει ήδη.
 */
export function hasStyledSpans(
  spans: readonly TableTextStyleSpan[],
  style: TableCellStyle,
): boolean {
  if (spans.length === 0) return false;
  if (spans.length > 1) return true;
  return !sameSpanTypography(spans[0], spanTypographyOf(style, undefined));
}
