/**
 * Αναλλοίωτες της ταυτότητας τραπεζικού λογαριασμού (ADR-963 §4.2) + ο κοινός λύτης «ακριβώς ένας».
 * Καθαρές συναρτήσεις — χωρίς βάση. Τα IBAN είναι δημόσια παραδείγματα δοκιμών, όχι πραγματικοί λογαριασμοί.
 */

import { resolveExclusiveChoice } from '@/lib/selection/resolve-exclusive-choice';
import {
  BicIbanMismatchError, DuplicateBankAccountError, IbanImmutableError, InactiveDuplicateBankAccountError, InactivePrimaryError,
  bankAccountRefusalDetails,
} from '../bank-account-errors';
import {
  assertBicAgreesWithIban, assertIbanNotHeld, assertIbanUnchanged, assertPrimaryRequestAllowed, assertUniqueActiveIban,
  resolvePrimaryAccount, type PrimaryCandidate,
} from '../bank-account-invariants';

const PIRAEUS_IBAN = 'GR1601720010005001012345678';
const OTHER_IBAN = 'GR1601101250000000012300695';

describe('resolveExclusiveChoice — ποτέ δύο, ποτέ μηδέν όσο υπάρχει επιλέξιμος', () => {
  const c = (id: string, eligible = true, chosen = false) => ({ id, eligible, chosen });

  it('ο ζητούμενος κερδίζει αν είναι επιλέξιμος', () => {
    expect(resolveExclusiveChoice([c('a', true, true), c('b')], 'b')).toBe('b');
  });
  it('ζητούμενος μη επιλέξιμος ⇒ μένει ο σημερινός', () => {
    expect(resolveExclusiveChoice([c('a', true, true), c('b', false)], 'b')).toBe('a');
  });
  it('κανένας επιλεγμένος ⇒ ο πρώτος επιλέξιμος στη σειρά του καλούντα', () => {
    expect(resolveExclusiveChoice([c('x', false), c('a'), c('b')], null)).toBe('a');
  });
  it('αποεπιλογή ⇒ άλλος, εκτός αν είναι ο μόνος', () => {
    expect(resolveExclusiveChoice([c('a', true, true), c('b')], null, 'a')).toBe('b');
    expect(resolveExclusiveChoice([c('a', true, true)], null, 'a')).toBe('a');
  });
  it('κανένας επιλέξιμος ⇒ null', () => {
    expect(resolveExclusiveChoice([c('a', false, true)], 'a')).toBeNull();
  });
});

describe('assertUniqueActiveIban — επανενεργοποίηση: μοναδικός μεταξύ ενεργών (Ε4)', () => {
  const accounts = [
    { id: 'a', iban: PIRAEUS_IBAN, isActive: true },
    { id: 'b', iban: OTHER_IBAN, isActive: false },
  ];

  it('ίδιο IBAN σε άλλον ενεργό (και με κενά/πεζά) ⇒ 409', () => {
    expect(() => assertUniqueActiveIban(accounts, 'gr16 0172 0010 0050 0101 2345 678', null))
      .toThrow(DuplicateBankAccountError);
  });
  it('ίδιο IBAN μόνο σε ανενεργό ⇒ δεκτό', () => {
    expect(() => assertUniqueActiveIban(accounts, OTHER_IBAN, null)).not.toThrow();
  });
  it('ο ίδιος ο λογαριασμός δεν συγκρούεται με τον εαυτό του', () => {
    expect(() => assertUniqueActiveIban(accounts, PIRAEUS_IBAN, 'a')).not.toThrow();
  });
});

describe('assertIbanNotHeld — νέος λογαριασμός: ένα IBAN ανά κάτοχο, και στους ανενεργούς (Ε4 · πρότυπο Odoo)', () => {
  it('ίδιο IBAN σε ενεργό (με κενά/πεζά) ⇒ 409 DuplicateBankAccountError', () => {
    const accounts = [{ id: 'a', iban: PIRAEUS_IBAN, isActive: true }];
    expect(() => assertIbanNotHeld(accounts, 'gr16 0172 0010 0050 0101 2345 678')).toThrow(DuplicateBankAccountError);
  });
  it('ίδιο IBAN μόνο σε ανενεργό ⇒ 409 InactiveDuplicateBankAccountError με το id του (επανενεργοποίηση, όχι δεύτερο)', () => {
    const accounts = [{ id: 'b', iban: OTHER_IBAN, isActive: false }];
    let caught: unknown = null;
    try { assertIbanNotHeld(accounts, ` ${OTHER_IBAN.toLowerCase()} `); } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(InactiveDuplicateBankAccountError);
    expect(caught).toMatchObject({ httpStatus: 409, existingAccountId: 'b', name: 'InactiveDuplicateBankAccountError' });
  });
  it('δύο ανενεργοί (διπλότυπα πριν από τον κανόνα) ⇒ ίδια άρνηση· ενεργός ανάμεσά τους ⇒ η άρνηση του ενεργού', () => {
    const inactive = [{ id: 'b1', iban: OTHER_IBAN, isActive: false }, { id: 'b2', iban: OTHER_IBAN, isActive: false }];
    expect(() => assertIbanNotHeld(inactive, OTHER_IBAN)).toThrow(InactiveDuplicateBankAccountError);
    expect(() => assertIbanNotHeld([...inactive, { id: 'b3', iban: OTHER_IBAN, isActive: true }], OTHER_IBAN))
      .toThrow(DuplicateBankAccountError);
  });
  it('άλλο IBAN ⇒ δεκτό', () => {
    expect(() => assertIbanNotHeld([{ id: 'a', iban: PIRAEUS_IBAN, isActive: false }], OTHER_IBAN)).not.toThrow();
  });
  it('το σώμα της άρνησης κουβαλά ΜΟΝΟ το id του υπάρχοντος — ποτέ IBAN· άλλες αρνήσεις τίποτα', () => {
    expect(bankAccountRefusalDetails(new InactiveDuplicateBankAccountError(OTHER_IBAN, 'b'))).toEqual({ existingAccountId: 'b' });
    expect(bankAccountRefusalDetails(new DuplicateBankAccountError(OTHER_IBAN))).toBeUndefined();
  });
});

describe('assertBicAgreesWithIban', () => {
  it('BIC άλλης τράπεζας από του IBAN ⇒ 422 (PIABORAA σε IBAN Πειραιώς)', () => {
    expect(() => assertBicAgreesWithIban(PIRAEUS_IBAN, 'PIABORAA')).toThrow(BicIbanMismatchError);
  });
  it('σωστός BIC ή κενός ⇒ δεκτό', () => {
    expect(() => assertBicAgreesWithIban(PIRAEUS_IBAN, 'PIRBGRAA')).not.toThrow();
    expect(() => assertBicAgreesWithIban(PIRAEUS_IBAN, null)).not.toThrow();
    expect(() => assertBicAgreesWithIban(PIRAEUS_IBAN, '  ')).not.toThrow();
  });
});

describe('assertIbanUnchanged — το IBAN δεν αλλάζει μετά τη δημιουργία', () => {
  it('ίδιο IBAN με άλλη μορφοποίηση ⇒ «καμία αλλαγή»', () => {
    expect(() => assertIbanUnchanged(PIRAEUS_IBAN, 'GR16 0172 0010 0050 0101 2345 678')).not.toThrow();
    expect(() => assertIbanUnchanged(PIRAEUS_IBAN, undefined)).not.toThrow();
  });
  it('διαφορετικό IBAN ⇒ 422', () => {
    expect(() => assertIbanUnchanged(PIRAEUS_IBAN, OTHER_IBAN)).toThrow(IbanImmutableError);
  });
});

describe('κύριος λογαριασμός — ακριβώς ένας όσο υπάρχει ενεργός', () => {
  const p = (id: string, createdAtMs: number, over: Partial<PrimaryCandidate> = {}): PrimaryCandidate =>
    ({ id, createdAtMs, isActive: true, isPrimary: false, ...over });

  it('ρητό «κάνε κύριο» σε ανενεργό ⇒ άρνηση, ποτέ σιωπηλή αγνόηση', () => {
    expect(() => assertPrimaryRequestAllowed(false, true)).toThrow(InactivePrimaryError);
    expect(() => assertPrimaryRequestAllowed(true, true)).not.toThrow();
    expect(() => assertPrimaryRequestAllowed(false, false)).not.toThrow();
  });
  it('χωρίς κύριο ⇒ ο παλαιότερος ενεργός (όχι ο πρώτος στη λίστα)', () => {
    expect(resolvePrimaryAccount([p('new', 20), p('old', 10)], null)).toBe('old');
  });
  it('απενεργοποίηση του κύριου ⇒ περνά σε άλλον ενεργό', () => {
    expect(resolvePrimaryAccount([p('a', 10, { isActive: false }), p('b', 20)], null, 'a')).toBe('b');
  });
  it('ανενεργός με παλιά σημαία κύριου δεν μένει κύριος (αυτο-θεραπεία)', () => {
    expect(resolvePrimaryAccount([p('a', 10, { isActive: false, isPrimary: true }), p('b', 20)], null)).toBe('b');
  });
  it('κανένας ενεργός ⇒ κανένας κύριος', () => {
    expect(resolvePrimaryAccount([p('a', 10, { isActive: false })], null)).toBeNull();
  });
});
