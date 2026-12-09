/**
 * @fileoverview **ΠΟΙΟΙ IBAN ΓΡΑΦΕΙ ΑΥΤΟ ΤΟ ΚΕΙΜΕΝΟ;** — εύρεση IBAN σε ελεύθερο κείμενο (PDF ή OCR), ADR-963 §4.10 Βήμα 3
 * @module lib/banking/iban-in-text
 *
 * 🔑 **Γείωση = mod-97.** Επιστρέφονται **μόνο** IBAN που περνούν τον {@link validateIBAN} (μήκος χώρας από το SWIFT
 *   IBAN Registry + ISO 7064). Ένα στραβό διάβασμα δεν γίνεται ποτέ «άλλος IBAN»: αποτυγχάνει στο mod-97 και **χάνεται**.
 * 🔑 **Μήκος από τη χώρα, όχι από τα κενά**: το «GR16 0110 1250 0000 0001 2300 695 BIC: …» διαβάζεται μέχρι τον 27ο
 *   χαρακτήρα και σταματά· κενά και παύλες ανάμεσα στις ομάδες δεν μετρούν, άλλη λέξη μετά το IBAN δεν «κολλά».
 * 🔑 **Διόρθωση συγχύσεων OCR μόνο υπό απόδειξη**: αν η ωμή ανάγνωση αποτύχει, δοκιμάζεται **μία** εκδοχή όπου τα
 *   γράμματα που η ανάγνωση μπερδεύει με ψηφία (O→0 · I/L→1 · S→5 · B→8 · Z→2 · G→6) γίνονται ψηφία στα ψηφία ελέγχου
 *   και στο BBAN· κρατιέται **μόνο** αν περάσει το mod-97 (ψευδής διόρθωση περνά με πιθανότητα ~1/97). Χώρες με γράμματα
 *   στο BBAN (π.χ. GB, NL) δοκιμάζονται πρώτα ωμές — η διόρθωση είναι εφεδρεία, ποτέ υποκατάστατο.
 * ⚠️ Μεικτό αλφάβητο (ελληνικό «Ο» μέσα σε λατινικό IBAN): αναδιπλώνεται πρώτα από το ΕΝΑ SSoT
 *   `normalizeMixedScriptHomoglyphs`.
 *
 * **Layering**: καθαρή — καμία I/O, κανένα log (κανένα IBAN σε log).
 */

import { IBAN_LENGTH_BY_COUNTRY } from '@/config/banking/iban-registry';
import { cleanIBAN, validateIBAN } from '@/types/contacts/banking';
import { normalizeMixedScriptHomoglyphs } from '@/utils/greek-text';

/** Γράμματα που η ανάγνωση συγχέει με ψηφία — εφαρμόζονται **μόνο** σε θέσεις που κρίνει μετά το mod-97. */
const OCR_DIGIT_CONFUSIONS: Readonly<Record<string, string>> = {
  O: '0', D: '0', Q: '0', I: '1', L: '1', S: '5', B: '8', Z: '2', G: '6',
};

/**
 * Αρχή υποψήφιου IBAN: δύο λατινικά κεφαλαία **στην αρχή λέξης** + δύο χαρακτήρες ελέγχου (ψηφία ή συγχεόμενα).
 * Η αρχή λέξης κόβει το «TRANSFER» / «NUMBER» από το να γεννήσουν ψεύτικη αρχή «ER…».
 */
const IBAN_START = /(?<![A-Z0-9])([A-Z]{2})[ \t]?([0-9ODQILSBZG]{2})/g;

/** Επιτρεπτοί διαχωριστές μέσα σε IBAN: κενό · tab · παύλα · τελεία (όπως τα τυπώνουν οι τράπεζες). */
const SEPARATOR = /[ \t\-.]/;
const ALNUM = /[A-Z0-9]/;

/** Οι επόμενοι `count` αλφαριθμητικοί, αγνοώντας **μονούς** διαχωριστές· διπλό κενό ή άλλο σύμβολο = τέλος IBAN. */
function collectBban(text: string, from: number, count: number): string | null {
  let bban = '';
  let previousWasSeparator = false;
  for (let i = from; i < text.length && bban.length < count; i += 1) {
    const char = text[i];
    if (ALNUM.test(char)) {
      bban += char;
      previousWasSeparator = false;
    } else if (SEPARATOR.test(char) && !previousWasSeparator) {
      previousWasSeparator = true;
    } else {
      break;
    }
  }
  return bban.length === count ? bban : null;
}

const repairDigits = (part: string): string => [...part].map((char) => OCR_DIGIT_CONFUSIONS[char] ?? char).join('');

/** Ο έγκυρος IBAN αυτού του υποψηφίου — ωμός πρώτα, μετά με διόρθωση συγχύσεων — ή `null`. */
function validCandidate(country: string, check: string, bban: string): string | null {
  const raw = `${country}${check}${bban}`;
  if (validateIBAN(raw).valid) return raw;
  // Χωρίς ούτε ένα πραγματικό ψηφίο ελέγχου είναι λέξη (π.χ. «BIGBANK» = BI·GB…), όχι IBAN: καμία διόρθωση.
  if (!/\d/.test(check)) return null;
  const repaired = `${country}${repairDigits(check)}${repairDigits(bban)}`;
  return repaired !== raw && validateIBAN(repaired).valid ? repaired : null;
}

/**
 * Όλοι οι **έγκυροι** IBAN του κειμένου, καθαροί (`cleanIBAN`), χωρίς διπλότυπα, με τη σειρά εμφάνισης. Κανένας ⇒ `[]`
 * (που για τον καλούντα σημαίνει «δεν διαβάστηκε», **ποτέ** «δεν υπάρχει»).
 */
export function validIbansInText(text: string): readonly string[] {
  const upper = normalizeMixedScriptHomoglyphs(text).toUpperCase();
  const found = new Set<string>();
  for (const match of upper.matchAll(IBAN_START)) {
    const [whole, country, check] = match;
    const length = IBAN_LENGTH_BY_COUNTRY[country];
    if (length === undefined || match.index === undefined) continue;
    const bban = collectBban(upper, match.index + whole.length, length - 4);
    const iban = bban === null ? null : validCandidate(country, check, bban);
    if (iban !== null) found.add(cleanIBAN(iban));
  }
  return [...found];
}

/** Η ανάγνωση IBAN μιας βεβαίωσης — ίδιο λεξιλόγιο με το `ATTESTATION_READINGS`. */
export type IbanReading = 'match' | 'mismatch' | 'unreadable';

/**
 * Συγκρίνει τον IBAN του λογαριασμού με όσους **βεβαιωμένα** γράφει το έγγραφο:
 * ανάμεσά τους ⇒ `match` · έγκυροι αλλά όλοι άλλοι ⇒ `mismatch` · κανένας έγκυρος ⇒ `unreadable`.
 */
export function ibanReadingOf(text: string, accountIban: string): IbanReading {
  const ibans = validIbansInText(text);
  if (ibans.length === 0) return 'unreadable';
  return ibans.includes(cleanIBAN(accountIban)) ? 'match' : 'mismatch';
}
