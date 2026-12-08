/**
 * ADR-963 Βήμα 8 — η ΚΟΙΝΗ κατάσταση ταυτότητας λογαριασμού (Επαφές + Λογιστικό).
 * Καθαρές συναρτήσεις: παράγωγη/χειροκίνητη τράπεζα, όλα τα σφάλματα ανά πεδίο, καθαρισμός για αποστολή.
 */

import {
  bankAccountIdentityErrors, bankAccountIdentityOf, cleanedBankAccountIdentity, emptyBankAccountIdentity,
  hasIdentityErrors, withDetectedBank, withManualBank,
} from '../bank-account-identity-state';

/** Έγκυρο IBAN Εθνικής (κωδικός τράπεζας 011 ⇒ ETHNGRAA) — το τυπικό παράδειγμα ISO 13616. */
const NBG_IBAN = 'GR1601101250000000012300695';

describe('withDetectedBank', () => {
  it('παράγει τράπεζα + BIC από έγκυρο IBAN όσο είναι παράγωγα', () => {
    const next = withDetectedBank(emptyBankAccountIdentity('Εταιρεία'), NBG_IBAN);
    expect(next).toMatchObject({ iban: NBG_IBAN, bankCode: 'ETHNGRAA', bankSource: 'derived' });
    expect(next.bankName).not.toBe('');
  });

  it('αδειάζει τα παράγωγα όταν το IBAN παύει να είναι έγκυρο (ποτέ η τράπεζα του προηγούμενου IBAN)', () => {
    const detected = withDetectedBank(emptyBankAccountIdentity(''), NBG_IBAN);
    const next = withDetectedBank(detected, 'GR16011');
    expect(next).toMatchObject({ bankName: '', bankCode: '', bankSource: 'derived' });
  });

  it('δεν αγγίζει χειροκίνητη επιλογή τράπεζας', () => {
    const manual = { ...emptyBankAccountIdentity(''), ...withManualBank({ bankName: 'Δική μου', bankCode: 'PIRBGRAA' }) };
    const next = withDetectedBank(manual, NBG_IBAN);
    expect(next).toMatchObject({ bankName: 'Δική μου', bankCode: 'PIRBGRAA', bankSource: 'manual', iban: NBG_IBAN });
  });

  it('ΔΕΝ συμπληρώνει αριθμό λογαριασμού / υποκατάστημα από το IBAN (ADR-963 §4.3)', () => {
    const next = withDetectedBank(emptyBankAccountIdentity(''), NBG_IBAN);
    expect(next).toMatchObject({ accountNumber: '', branch: '' });
  });
});

describe('bankAccountIdentityErrors', () => {
  const valid = withDetectedBank(emptyBankAccountIdentity('Εταιρεία'), NBG_IBAN);

  it('έγκυρη ταυτότητα ⇒ κανένα σφάλμα', () => {
    expect(hasIdentityErrors(bankAccountIdentityErrors(valid, { isCreate: true, holderRequired: true }))).toBe(false);
  });

  it('αναφέρει ΟΛΑ τα προβλήματα μαζί, ανά πεδίο', () => {
    const broken = { ...emptyBankAccountIdentity(''), iban: 'GR00', bankCode: 'XX' };
    expect(bankAccountIdentityErrors(broken, { isCreate: true, holderRequired: true })).toEqual({
      iban: 'ibanInvalid', bankName: 'bankNameRequired', bankCode: 'bicInvalid', holderName: 'holderNameRequired',
    });
  });

  it('BIC άλλης τράπεζας από του IBAN ⇒ bicMismatch', () => {
    const mismatch = { ...valid, ...withManualBank({ bankCode: 'PIRBGRAA' }) };
    expect(bankAccountIdentityErrors(mismatch, { isCreate: true, holderRequired: true }).bankCode).toBe('bicMismatch');
  });

  it('στην επεξεργασία το IBAN δεν ελέγχεται (δεν αλλάζει ποτέ)', () => {
    const editing = { ...valid, iban: 'legacy-not-checked' };
    expect(bankAccountIdentityErrors(editing, { isCreate: false, holderRequired: true }).iban).toBeUndefined();
  });

  it('δικαιούχος προαιρετικός όταν η οθόνη δεν τον τυπώνει (Επαφές)', () => {
    const noHolder = { ...valid, holderName: ' ' };
    expect(bankAccountIdentityErrors(noHolder, { isCreate: true, holderRequired: false }).holderName).toBeUndefined();
  });
});

describe('bankAccountIdentityOf / cleanedBankAccountIdentity', () => {
  it('αποθηκευμένος λογαριασμός ⇒ τράπεζα/BIC χειροκίνητα (δεν τα ξαναγράφει το IBAN)', () => {
    const state = bankAccountIdentityOf(
      { iban: NBG_IBAN, bankName: 'Εθνική', bankCode: 'ETHNGRAA', accountType: 'business', currency: 'EUR' },
      'Προεπιλογή',
    );
    expect(state).toMatchObject({ bankSource: 'manual', holderName: 'Προεπιλογή', notes: '' });
  });

  it('καθαρίζει IBAN/BIC και κάνει τα κενά `null`', () => {
    const state = { ...emptyBankAccountIdentity(''), iban: 'gr16 0110 1250 0000 0001 2300 695', bankName: ' Εθνική ', bankCode: 'ethngraa' };
    expect(cleanedBankAccountIdentity(state)).toMatchObject({
      iban: NBG_IBAN, bankName: 'Εθνική', bankCode: 'ETHNGRAA', holderName: null, accountNumber: null, branch: null, notes: null,
    });
  });
});
