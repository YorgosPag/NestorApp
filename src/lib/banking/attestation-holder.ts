/**
 * @fileoverview **ΠΟΙΟΝ ΔΙΚΑΙΟΥΧΟ ΓΡΑΦΕΙ Η ΒΕΒΑΙΩΣΗ;** — ανάγνωση της γραμμής δικαιούχου (ADR-963 §4.10 Βήμα 3)
 * @module lib/banking/attestation-holder
 *
 * Πρότυπο αγοράς (Adyen: «το έγγραφο δείχνει όνομα δικαιούχου που ταιριάζει» · EU Verification of Payee): το όνομα
 * κρίνεται **στη γραμμή του δικαιούχου**, όχι οπουδήποτε στο χαρτί. Γι' αυτό:
 *
 * 🔑 **`mismatch` μόνο με ετικέτα**: βρέθηκε γραμμή «Δικαιούχος / Beneficiary / Account holder …» **και** διαβάστηκε
 *   με επαρκή βεβαιότητα **και** τα ονόματα δεν συμφωνούν. Χωρίς ετικέτα, ή με θολή γραμμή ⇒ `unreadable`: η απουσία
 *   ανάγνωσης δεν είναι ποτέ ισχυρισμός διαφοράς.
 * 🔑 **Σύγκριση = ΕΝΑ SSoT** (`lib/text/name-words`): μεταγραφή, σύνολα λέξεων, υποσύνολο = ταίριασμα — άρα
 *   κοινός λογαριασμός («ΠΑΠΑΔΟΠΟΥΛΟΣ ΓΕΩΡΓΙΟΣ, ΠΑΠΑΔΟΠΟΥΛΟΥ ΜΑΡΙΑ») ταιριάζει με τον έναν δικαιούχο.
 * 🔑 Δύο προσαρμογές για τυπωμένα έγγραφα: τελείες συντομογραφίας ενώνονται («Α.Ε.» ≡ «ΑΕ») και ένα αρχικό ταιριάζει
 *   με λέξη που αρχίζει από αυτό («Γ. Παπαδόπουλος» ⊂ «Γεώργιος Παπαδόπουλος»).
 * ⚠️ Μεικτό αλφάβητο από OCR (λατινικό «Η» σε ελληνική λέξη) αναδιπλώνεται πρώτα (`normalizeMixedScriptHomoglyphs`).
 *
 * **Layering**: καθαρή — καμία I/O, κανένα log (κανένα όνομα σε log).
 */

import { isWordSubset, nameWordsOf } from '@/lib/text/name-words';
import { normalizeGreekText, normalizeMixedScriptHomoglyphs, transliterateGreekToLatin } from '@/utils/greek-text';

/** Μια γραμμή κειμένου με τη βεβαιότητα της ανάγνωσής της (0–100). Ψηφιακό PDF ⇒ 100. */
export interface ReadLine {
  readonly text: string;
  readonly confidence: number;
}

/**
 * Κάτω από αυτή τη βεβαιότητα (μέση βεβαιότητα λέξεων Tesseract, 0–100) η γραμμή δικαιούχου **δεν** κρίνεται.
 * Συντηρητικό επίτηδες: ένα ψευδές `mismatch` μαθαίνει τον άνθρωπο να αγνοεί το σήμα.
 */
export const HOLDER_LINE_MIN_CONFIDENCE = 80;

/**
 * Ετικέτες γραμμής δικαιούχου (κανονικοποιημένες: πεζά, χωρίς τόνους). Η **μακρύτερη** που ταιριάζει νικά, ώστε το
 * «δικαιουχος λογαριασμου:» να μην αφήσει «λογαριασμου» μέσα στο όνομα. Όχι κείμενο οθόνης — λεξιλόγιο εγγράφων.
 */
const HOLDER_LABELS: readonly string[] = [
  'ονοματεπωνυμο δικαιουχου', 'ονομα δικαιουχου', 'δικαιουχος λογαριασμου', 'δικαιουχοι λογαριασμου',
  'συνδικαιουχοι', 'συνδικαιουχος', 'δικαιουχοι', 'δικαιουχος', 'κατοχος λογαριασμου', 'κατοχος', 'επωνυμια',
  'account holder name', 'account holders', 'account holder', 'account name', 'beneficiary name', 'beneficiary',
  'holder name', 'holder',
].sort((a, b) => b.length - a.length);

/** Η ανάγνωση δικαιούχου — ίδιο λεξιλόγιο με το `ATTESTATION_READINGS`. */
export type HolderReading = 'match' | 'mismatch' | 'unreadable';

/** Το κείμενο μετά την ετικέτα (χωρίς «:»/«-»), ή `null` όταν η γραμμή δεν αρχίζει με ετικέτα δικαιούχου. */
function valueAfterLabel(line: string): string | null {
  const trimmed = line.trimStart();
  const normalized = normalizeGreekText(trimmed);
  const label = HOLDER_LABELS.find((candidate) =>
    normalized.startsWith(candidate) && !/\p{L}/u.test(normalized.charAt(candidate.length)));
  if (label === undefined) return null;
  // Πόσοι χαρακτήρες του **αρχικού** κειμένου δίνουν την ετικέτα (ο τόνος σε NFD είναι χωριστός χαρακτήρας).
  let consumed = 0;
  let produced = 0;
  for (const char of trimmed) {
    if (produced >= label.length) break;
    produced += normalizeGreekText(char).length;
    consumed += char.length;
  }
  return trimmed.slice(consumed).replace(/^[\p{M}\s:·\-–—]+/u, '').trim();
}

/** Η γραμμή του δικαιούχου: το κείμενο μετά την ετικέτα, ή — κενό — η επόμενη γραμμή. */
function holderLineOf(lines: readonly ReadLine[]): ReadLine | null {
  for (let i = 0; i < lines.length; i += 1) {
    const value = valueAfterLabel(lines[i].text);
    if (value === null) continue;
    if (value !== '') return { text: value, confidence: lines[i].confidence };
    return lines[i + 1] ?? null;
  }
  return null;
}

/** «Α.Ε.» → «ΑΕ»: τελείες ανάμεσα σε μονά γράμματα συντομογραφίας· το μοναχικό αρχικό «Γ.» μένει αρχικό. */
const joinAbbreviations = (text: string): string =>
  text.split(/\s+/u).map((token) => (/^(\p{L}\.){2,}$/u.test(token) ? token.replace(/\./g, '') : token)).join(' ');

/** Λέξεις + αρχικά ενός ονόματος, σε λατινική μεταγραφή. */
interface NameWords {
  readonly words: ReadonlySet<string>;
  readonly initials: readonly string[];
}

function nameWordsWithInitials(text: string): NameWords {
  // NFC πρώτα: σε NFD ο τόνος είναι χωριστός χαρακτήρας (όχι γράμμα) και θα έκοβε τη λέξη στα δύο ⇒ ψευδές `mismatch`.
  const tokens = joinAbbreviations(normalizeMixedScriptHomoglyphs(text.normalize('NFC'))).split(/[^\p{L}\p{N}.]+/u).filter((t) => t !== '');
  const isInitial = (token: string): boolean => /^\p{L}\.?$/u.test(token);
  return {
    words: nameWordsOf(...tokens.filter((t) => !isInitial(t))),
    initials: tokens.filter(isInitial).map((t) => transliterateGreekToLatin(t.replace('.', ''))),
  };
}

/** Το `small` χωρά στο `large`: κάθε λέξη υπάρχει, κάθε αρχικό ξεκινά κάποια λέξη του `large`. */
function fitsWithin(small: NameWords, large: NameWords): boolean {
  if (!isWordSubset(small.words, large.words)) return false;
  return small.initials.every((initial) => [...large.words].some((word) => word.startsWith(initial)));
}

function namesAgree(a: NameWords, b: NameWords): boolean {
  return fitsWithin(a, b) || fitsWithin(b, a);
}

/**
 * Κρίνει τον δικαιούχο της βεβαίωσης απέναντι στα **αναμενόμενα** ονόματα (π.χ. `holderName` του λογαριασμού και το
 * όνομα της επαφής): συμφωνία με **οποιοδήποτε** ⇒ `match`. Κανένα αναμενόμενο · καμία γραμμή δικαιούχου · θολή γραμμή ⇒
 * `unreadable`.
 */
export function holderReadingOf(lines: readonly ReadLine[], expectedNames: readonly string[]): HolderReading {
  const expected = expectedNames.map(nameWordsWithInitials).filter((n) => n.words.size > 0);
  if (expected.length === 0) return 'unreadable';
  const line = holderLineOf(lines);
  if (line === null || line.confidence < HOLDER_LINE_MIN_CONFIDENCE) return 'unreadable';
  const read = nameWordsWithInitials(line.text);
  if (read.words.size === 0) return 'unreadable';
  return expected.some((name) => namesAgree(name, read)) ? 'match' : 'mismatch';
}
