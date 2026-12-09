/**
 * ADR-963 §4.10 Βήμα 3 — ποιοι IBAN γράφει ένα κείμενο (ψηφιακό PDF ή OCR).
 *
 * Η γείωση είναι το mod-97: ένα στραβό διάβασμα δεν γίνεται ποτέ «άλλος IBAN». Συνθετικά στοιχεία — κανένα πραγματικό
 * IBAN (τα GR16…/GB82…/DE89… είναι τα δημόσια παραδείγματα του προτύπου).
 */

import { ibanReadingOf, validIbansInText } from '../iban-in-text';

const GR = 'GR1601101250000000012300695';
const GR_OTHER = 'GR1201704900000012345678901';
const GB = 'GB82WEST12345698765432';
/** Έγκυρος IBAN Μπουρούντι (μήκος 27) με ψηφία ελέγχου «68» — «BIGB…» αν διαβαστεί με συγχύσεις. */
const BI_68 = 'BI6812345678901234560000044';

describe('validIbansInText — έγκυροι IBAN μέσα σε ελεύθερο κείμενο', () => {
  it.each([
    ['ενωμένος', `IBAN: ${GR}`],
    ['με κενά ανά τετράδα', 'IBAN: GR16 0110 1250 0000 0001 2300 695'],
    ['με παύλες', 'IBAN GR16-0110-1250-0000-0001-2300-695'],
    ['με κενό μετά τη χώρα', 'GR 16 0110 1250 0000 0001 2300 695'],
    ['πεζά', `iban: ${GR.toLowerCase()}`],
  ])('%s ⇒ ο καθαρός IBAN', (_label, text) => {
    expect(validIbansInText(text)).toEqual([GR]);
  });

  it('σταματά στο μήκος της χώρας: «… 695 BIC: ETHNGRAA» δεν κολλά τίποτα από το BIC', () => {
    expect(validIbansInText('IBAN: GR16 0110 1250 0000 0001 2300 695 BIC: ETHNGRAA')).toEqual([GR]);
  });

  it('«BIC: ETHNGRAA» μόνο του ⇒ κανένας υποψήφιος', () => {
    expect(validIbansInText('BIC: ETHNGRAA')).toEqual([]);
  });

  it('χώρα με γράμματα στο BBAN (GB) διαβάζεται ωμή', () => {
    expect(validIbansInText(`Account ${GB} sort code 12-34-56`)).toEqual([GB]);
  });

  it('δύο IBAN ⇒ και οι δύο, με τη σειρά εμφάνισης· ο ίδιος δύο φορές ⇒ μία', () => {
    expect(validIbansInText(`${GR_OTHER}\n${GR}\nGR16 0110 1250 0000 0001 2300 695`)).toEqual([GR_OTHER, GR]);
  });

  it('λάθος ψηφίο (αποτυγχάνει στο mod-97) ⇒ χάνεται, ΠΟΤΕ «άλλος IBAN»', () => {
    expect(validIbansInText('GR16 0110 1250 0000 0001 2300 696')).toEqual([]);
  });

  it('λέξη πριν το «GR» (π.χ. «TRANSFERGR…») δεν γεννά αρχή IBAN στη μέση της λέξης', () => {
    expect(validIbansInText(`TRANSFER${GR}`)).toEqual([]);
  });
});

describe('validIbansInText — διόρθωση συγχύσεων OCR, ΜΟΝΟ υπό απόδειξη mod-97', () => {
  it('λατινικό «O» αντί για «0» ⇒ διορθώνεται, γιατί η διορθωμένη εκδοχή περνά το mod-97', () => {
    expect(validIbansInText('IBAN: GR16 O110 I250 OOOO OOO1 23OO 695')).toEqual([GR]);
  });

  it('η διόρθωση ΔΕΝ περνά το mod-97 ⇒ τίποτα (μετάλλαξη: κράτα τη διόρθωση χωρίς επικύρωση)', () => {
    expect(validIbansInText('GR16 O110 1250 0000 0001 2300 696')).toEqual([]);
  });

  it('«BIGB…» (ψηφία ελέγχου χωρίς ΚΑΝΕΝΑ πραγματικό ψηφίο) ⇒ τίποτα, ακόμη κι αν η διόρθωση θα περνούσε το mod-97', () => {
    // Μετάλλαξη: αφαίρεση του φρουρού «≥1 πραγματικό ψηφίο ελέγχου» ⇒ «BIGB…» → «BI68…» έγκυρος ⇒ ψευδής IBAN.
    expect(validIbansInText(`BIGB${BI_68.slice(4)}`)).toEqual([]);
    expect(validIbansInText(BI_68)).toEqual([BI_68]);
  });

  it('ελληνικό «Ο» μέσα σε λατινικό IBAN ⇒ αναδιπλώνεται και διορθώνεται', () => {
    expect(validIbansInText(`GR16Ο${GR.slice(5)}`)).toEqual([GR]);
  });
});

describe('ibanReadingOf — η κρίση της βεβαίωσης', () => {
  it('ο IBAN του λογαριασμού ανάμεσα στους διαβασμένους ⇒ match (ο λογαριασμός με κενά επίσης)', () => {
    expect(ibanReadingOf(`Λογαριασμοί: ${GR_OTHER}, ${GR}`, 'GR16 0110 1250 0000 0001 2300 695')).toBe('match');
  });

  it('έγκυροι IBAN, όλοι άλλοι ⇒ mismatch', () => {
    expect(ibanReadingOf(`IBAN: ${GR_OTHER}`, GR)).toBe('mismatch');
  });

  it('κανένας έγκυρος IBAN ⇒ unreadable (ΠΟΤΕ mismatch)', () => {
    expect(ibanReadingOf('Βεβαίωση τράπεζας — IBAN: GR16 0110 1250 0000 00', GR)).toBe('unreadable');
    expect(ibanReadingOf('', GR)).toBe('unreadable');
  });
});
