/**
 * ADR-963 §4.10 Βήμα 3 — ποιον δικαιούχο γράφει η βεβαίωση τράπεζας.
 *
 * `mismatch` μόνο με **ετικέτα** δικαιούχου, **επαρκή βεβαιότητα** και πραγματική διαφορά ονομάτων· κάθε άλλη αβεβαιότητα
 * ⇒ `unreadable`. Συνθετικά ονόματα.
 */

import { HOLDER_LINE_MIN_CONFIDENCE, holderReadingOf, type ReadLine } from '../attestation-holder';

const line = (text: string, confidence = 95): ReadLine => ({ text, confidence });
const GEORGIOS = 'Γεώργιος Παπαδόπουλος';

describe('holderReadingOf — η γραμμή του δικαιούχου', () => {
  it('ετικέτα + όνομα στην ΙΔΙΑ γραμμή ⇒ match (κεφαλαία, χωρίς τόνους, άλλη σειρά)', () => {
    expect(holderReadingOf([line('Δικαιούχος: ΠΑΠΑΔΟΠΟΥΛΟΣ ΓΕΩΡΓΙΟΣ')], [GEORGIOS])).toBe('match');
  });

  it('ετικέτα μόνη της ⇒ το όνομα από την ΕΠΟΜΕΝΗ γραμμή', () => {
    expect(holderReadingOf([line('Δικαιούχος:'), line('ΠΑΠΑΔΟΠΟΥΛΟΣ ΓΕΩΡΓΙΟΣ')], [GEORGIOS])).toBe('match');
    expect(holderReadingOf([line('Δικαιούχος:'), line('ΚΩΝΣΤΑΝΤΙΝΟΥ ΜΑΡΙΑ')], [GEORGIOS])).toBe('mismatch');
  });

  it('ετικέτα στην τελευταία γραμμή χωρίς όνομα ⇒ unreadable', () => {
    expect(holderReadingOf([line('IBAN: …'), line('Δικαιούχος:')], [GEORGIOS])).toBe('unreadable');
  });

  it('η ΜΑΚΡΥΤΕΡΗ ετικέτα νικά: το «λογαριασμού» δεν μπαίνει στο όνομα (μετάλλαξη: η πρώτη/κοντύτερη ετικέτα)', () => {
    // Αν νικούσε το «δικαιούχος», το όνομα θα ήταν «λογαριασμού ΠΑΠΑΔΟΠΟΥΛΟΣ ΓΕΩΡΓΙΟΣ» — ούτε υποσύνολο ούτε υπερσύνολο.
    const lines = [line('Δικαιούχος λογαριασμού: ΠΑΠΑΔΟΠΟΥΛΟΣ ΓΕΩΡΓΙΟΣ')];
    expect(holderReadingOf(lines, ['Γεώργιος Ιωάννης Παπαδόπουλος'])).toBe('match');
  });

  it('αγγλικές ετικέτες + λατινική γραφή ⇒ μεταγραφή', () => {
    expect(holderReadingOf([line('Beneficiary name: GEORGIOS PAPADOPOULOS')], [GEORGIOS])).toBe('match');
    expect(holderReadingOf([line('Account holder: JOHN SMITH')], [GEORGIOS])).toBe('mismatch');
  });

  it('λέξη που απλώς ΑΡΧΙΖΕΙ όπως μια ετικέτα («Holders…») δεν είναι ετικέτα', () => {
    expect(holderReadingOf([line('Holdership: JOHN SMITH')], [GEORGIOS])).toBe('unreadable');
  });
});

describe('holderReadingOf — η απουσία ανάγνωσης ΔΕΝ είναι ποτέ διαφορά', () => {
  it('χωρίς ετικέτα δικαιούχου ⇒ unreadable, ακόμη κι αν το χαρτί γράφει άλλο όνομα (μετάλλαξη: «δεν βρέθηκε» ⇒ mismatch)', () => {
    const lines = [line('ΚΩΝΣΤΑΝΤΙΝΟΥ ΜΑΡΙΑ'), line('IBAN: GR16 0110 1250 0000 0001 2300 695')];
    expect(holderReadingOf(lines, [GEORGIOS])).toBe('unreadable');
  });

  it(`βεβαιότητα κάτω από ${HOLDER_LINE_MIN_CONFIDENCE} ⇒ unreadable· ακριβώς ${HOLDER_LINE_MIN_CONFIDENCE} ⇒ κρίνεται`, () => {
    const named = 'Δικαιούχος: ΚΩΝΣΤΑΝΤΙΝΟΥ ΜΑΡΙΑ';
    expect(holderReadingOf([line(named, HOLDER_LINE_MIN_CONFIDENCE - 1)], [GEORGIOS])).toBe('unreadable');
    expect(holderReadingOf([line(named, HOLDER_LINE_MIN_CONFIDENCE)], [GEORGIOS])).toBe('mismatch');
  });

  it('η βεβαιότητα της ΕΠΟΜΕΝΗΣ γραμμής κρίνει όταν το όνομα είναι εκεί', () => {
    expect(holderReadingOf([line('Δικαιούχος:', 99), line('ΚΩΝΣΤΑΝΤΙΝΟΥ ΜΑΡΙΑ', 40)], [GEORGIOS])).toBe('unreadable');
  });

  it('κανένα (μη κενό) αναμενόμενο όνομα ⇒ unreadable', () => {
    expect(holderReadingOf([line('Δικαιούχος: ΚΩΝΣΤΑΝΤΙΝΟΥ ΜΑΡΙΑ')], [])).toBe('unreadable');
    expect(holderReadingOf([line('Δικαιούχος: ΚΩΝΣΤΑΝΤΙΝΟΥ ΜΑΡΙΑ')], ['', '   '])).toBe('unreadable');
  });

  it('ετικέτα με μόνο σύμβολα μετά ⇒ unreadable', () => {
    expect(holderReadingOf([line('Δικαιούχος: — / —')], [GEORGIOS])).toBe('unreadable');
  });
});

describe('holderReadingOf — προσαρμογές για τυπωμένα έγγραφα', () => {
  it('«Α.Ε.» ≡ «ΑΕ» (μετάλλαξη: χωρίς ένωση τελειών το «Α.Ε.» γίνεται δύο αρχικά/λέξεις)', () => {
    expect(holderReadingOf([line('Επωνυμία: ΔΟΚΙΜΗ Α.Ε.')], ['ΔΟΚΙΜΗ ΑΕ'])).toBe('match');
    expect(holderReadingOf([line('Επωνυμία: ΔΟΚΙΜΗ ΑΕ')], ['Δοκιμή Α.Ε.'])).toBe('match');
  });

  it('αρχικό «Γ.» ταιριάζει με λέξη που αρχίζει από αυτό· άλλο αρχικό ⇒ mismatch', () => {
    expect(holderReadingOf([line('Δικαιούχος: Γ. ΠΑΠΑΔΟΠΟΥΛΟΣ')], [GEORGIOS])).toBe('match');
    expect(holderReadingOf([line('Δικαιούχος: Μ. ΠΑΠΑΔΟΠΟΥΛΟΣ')], [GEORGIOS])).toBe('mismatch');
  });

  it('κοινός λογαριασμός: ο ένας δικαιούχος είναι υποσύνολο ⇒ match', () => {
    const lines = [line('Συνδικαιούχοι: ΠΑΠΑΔΟΠΟΥΛΟΣ ΓΕΩΡΓΙΟΣ, ΠΑΠΑΔΟΠΟΥΛΟΥ ΜΑΡΙΑ')];
    expect(holderReadingOf(lines, [GEORGIOS])).toBe('match');
  });

  it('συμφωνία με ΟΠΟΙΟΔΗΠΟΤΕ αναμενόμενο όνομα ⇒ match', () => {
    expect(holderReadingOf([line('Δικαιούχος: ΔΟΚΙΜΗ ΑΕ')], [GEORGIOS, 'ΔΟΚΙΜΗ Α.Ε.'])).toBe('match');
  });

  it('μεικτό αλφάβητο από OCR (λατινικά A/O/E/P/I/Y μέσα σε ελληνικές λέξεις) ⇒ match', () => {
    expect(holderReadingOf([line('Δικαιούχος: ΠAΠAΔOΠOYΛOΣ ΓEΩPΓIOΣ')], [GEORGIOS])).toBe('match');
  });

  it('ετικέτα με τόνο σε NFD (χωριστός συνδυαστικός χαρακτήρας) ⇒ η ετικέτα κόβεται σωστά', () => {
    const label = 'Δικαιούχος:'.normalize('NFD');
    expect(holderReadingOf([line(`${label} ΠΑΠΑΔΟΠΟΥΛΟΣ ΓΕΩΡΓΙΟΣ`)], [GEORGIOS])).toBe('match');
    expect(holderReadingOf([line(`${label} ΚΩΝΣΤΑΝΤΙΝΟΥ ΜΑΡΙΑ`)], [GEORGIOS])).toBe('mismatch');
  });

  it('ΟΝΟΜΑ με τόνους σε NFD (στη γραμμή ή στο αναμενόμενο) ⇒ match', () => {
    expect(holderReadingOf([line('Δικαιούχος: Παπαδόπουλος Γεώργιος'.normalize('NFD'))], [GEORGIOS])).toBe('match');
    expect(holderReadingOf([line('Δικαιούχος: ΠΑΠΑΔΟΠΟΥΛΟΣ ΓΕΩΡΓΙΟΣ')], [GEORGIOS.normalize('NFD')])).toBe('match');
  });
});
