/**
 * ADR-963 §4.10 — η ρίζα της επαλήθευσης τραπεζικού λογαριασμού (ισομορφική, καθαρή).
 *
 * Κάθε test δηλώνει ΤΗ ΜΕΤΑΛΛΑΞΗ που πιάνει. Συνθετικά στοιχεία — κανένα πραγματικό IBAN.
 */

import {
  ATTESTATION_MAX_AGE_MONTHS,
  bankAttestationProofId,
  isAttestationStale,
  isValidIssuedOn,
  verificationOf,
  verificationStateOf,
  verificationViewOf,
  type BankAccountAttestation,
  type BankAccountConfirmation,
} from '../bank-account-verification';
import { visibleProofKindOf } from '@/lib/files/file-hold';

const NOW = new Date('2026-12-09T12:00:00.000Z');

const ATTESTATION: BankAccountAttestation = {
  fileId: 'file_1', sha256: 'a'.repeat(64), issuedOn: '2026-11-01', uploadedAt: '2026-12-09T10:00:00.000Z',
  uploadedBy: 'uid_admin', ibanReading: 'match', holderReading: 'match',
};

const CONFIRMATION: BankAccountConfirmation = {
  method: 'phone', phoneSource: 'on-file', contactedNumberMasked: '+30 21•••••78', contactedPerson: 'Υπάλληλος τράπεζας',
  confirmedAt: '2026-12-09T11:00:00.000Z', confirmedBy: 'uid_other', approvalMode: 'four-eyes',
};

describe('bankAttestationProofId — η απόδειξη διατήρησης ΕΙΝΑΙ το id του λογαριασμού', () => {
  it('επιστρέφει αυτούσιο το id (μετάλλαξη: πρόθεμα/σύνθετο id ⇒ ο κάδος δεν αναγνωρίζει το είδος)', () => {
    expect(bankAttestationProofId('bacc_abc123')).toBe('bacc_abc123');
  });

  it('ο κριτής κάδου αναγνωρίζει το αποτέλεσμα ως «bank-attestation» (μετάλλαξη: `bank-account:${id}` ⇒ σιωπηλή διατήρηση)', () => {
    expect(visibleProofKindOf({ preservedFor: [bankAttestationProofId('bacc_abc123')] })).toBe('bank-attestation');
  });
});

describe('isValidIssuedOn', () => {
  it.each(['2026-12-09', '2026-11-30', '2020-02-29', '2025-12-09'])('έγκυρη ημερομηνία %s ⇒ true', (value) => {
    expect(isValidIssuedOn(value, NOW)).toBe(true);
  });

  it('σημερινή ημερομηνία γίνεται δεκτή ακόμη κι όταν η ώρα είναι μετά τα μεσάνυχτα (μετάλλαξη: `<` αντί `<=`)', () => {
    expect(isValidIssuedOn('2026-12-09', new Date('2026-12-09T00:00:00.000Z'))).toBe(true);
  });

  it('μελλοντική ημερομηνία ⇒ false (μετάλλαξη: αφαίρεση του ελέγχου μέλλοντος)', () => {
    expect(isValidIssuedOn('2026-12-10', NOW)).toBe(false);
  });

  it.each(['2026-02-30', '2026-13-01', '2025-02-29', '2026-00-10'])('ανύπαρκτη ημέρα %s ⇒ false (μετάλλαξη: χωρίς round-trip του ISO)', (value) => {
    expect(isValidIssuedOn(value, NOW)).toBe(false);
  });

  it.each(['', '2026-1-1', '09/12/2026', '2026-12-09T00:00:00Z', ' 2026-12-09', 'not-a-date'])('μορφή %j ⇒ false (μετάλλαξη: χαλάρωση του regexp)', (value) => {
    expect(isValidIssuedOn(value, NOW)).toBe(false);
  });
});

describe('isAttestationStale — όριο ' + String(ATTESTATION_MAX_AGE_MONTHS) + ' μηνών', () => {
  it('ακριβώς στο όριο (12 μήνες πριν) ⇒ ΔΕΝ είναι παλιά (μετάλλαξη: `<=`)', () => {
    expect(isAttestationStale('2025-12-09', new Date('2026-12-09T00:00:00.000Z'))).toBe(false);
  });

  it('το όριο μετρά ΗΜΕΡΟΜΗΝΙΑ, όχι στιγμή: η βεβαίωση ισχύει ΟΛΗ την τελευταία μέρα του 12μήνου (μετάλλαξη: σύγκριση στιγμών)', () => {
    expect(isAttestationStale('2025-12-09', NOW)).toBe(false);
    expect(isAttestationStale('2025-12-09', new Date('2026-12-09T23:59:59.999Z'))).toBe(false);
    expect(isAttestationStale('2025-12-09', new Date('2026-12-10T00:00:00.000Z'))).toBe(true);
  });

  it('μία μέρα πριν το όριο ⇒ παλιά (μετάλλαξη: `>` αντί `<`)', () => {
    expect(isAttestationStale('2025-12-08', NOW)).toBe(true);
  });

  it('πρόσφατη ⇒ όχι παλιά', () => {
    expect(isAttestationStale('2026-11-01', NOW)).toBe(false);
  });

  it('άκυρη ημερομηνία ⇒ παλιά — ποτέ σιωπηλά «καλή» (μετάλλαξη: NaN συγκρίνεται false)', () => {
    expect(isAttestationStale('garbage', NOW)).toBe(true);
    expect(isAttestationStale('', NOW)).toBe(true);
    expect(isAttestationStale('2026-02-30', NOW)).toBe(true);
  });

  it('δεν μεταλλάσσει το `now` του καλούντα (μετάλλαξη: setUTCMonth πάνω στο ίδιο αντικείμενο)', () => {
    const now = new Date('2026-12-09T12:00:00.000Z');
    isAttestationStale('2026-01-01', now);
    expect(now.toISOString()).toBe('2026-12-09T12:00:00.000Z');
  });
});

describe('verificationOf — ο ΕΝΑΣ αναγνώστης, αλλοιωμένο σκέλος ⇒ απόν', () => {
  it('χωρίς έγγραφο / πεδίο / null / μη αντικείμενο ⇒ undefined', () => {
    expect(verificationOf(undefined)).toBeUndefined();
    expect(verificationOf({})).toBeUndefined();
    expect(verificationOf({ verification: null })).toBeUndefined();
    expect(verificationOf({ verification: 'x' })).toBeUndefined();
    expect(verificationOf({ verification: {} })).toBeUndefined();
  });

  it('έγκυρη βεβαίωση + επιβεβαίωση ⇒ και τα δύο, χωρίς επιπλέον πεδία', () => {
    const result = verificationOf({ verification: { attestation: { ...ATTESTATION, extra: 1 }, confirmation: { ...CONFIRMATION, extra: 1 } } });
    expect(result).toEqual({ attestation: ATTESTATION, confirmation: CONFIRMATION });
  });

  it.each(['fileId', 'sha256', 'issuedOn', 'uploadedAt', 'uploadedBy'] as const)(
    'βεβαίωση χωρίς %s ⇒ απόν (μετάλλαξη: μισό στοιχείο δείχνεται ως έγκυρο)',
    (field) => {
      expect(verificationOf({ verification: { attestation: { ...ATTESTATION, [field]: '' } } })).toBeUndefined();
      expect(verificationOf({ verification: { attestation: { ...ATTESTATION, [field]: 5 } } })).toBeUndefined();
    },
  );

  it('άγνωστη ανάγνωση IBAN/δικαιούχου ⇒ `unreadable`, ποτέ «match» (μετάλλαξη: αντιγραφή αυτούσιας τιμής)', () => {
    const result = verificationOf({ verification: { attestation: { ...ATTESTATION, ibanReading: 'ok', holderReading: undefined } } });
    expect(result?.attestation).toMatchObject({ ibanReading: 'unreadable', holderReading: 'unreadable' });
  });

  it('αλλοιωμένη επιβεβαίωση (λάθος method / phoneSource / approvalMode / κενό πεδίο) ⇒ απόν — ποτέ «επιβεβαιωμένος»', () => {
    for (const broken of [
      { method: 'email' }, { phoneSource: 'free-text' }, { approvalMode: 'self' }, { confirmedBy: '' }, { contactedNumberMasked: '' },
      { contactedPerson: '' }, { confirmedAt: '' },
    ]) {
      expect(verificationOf({ verification: { confirmation: { ...CONFIRMATION, ...broken } } })).toBeUndefined();
    }
  });

  it('αλλοιωμένη βεβαίωση δεν παίρνει μαζί της την έγκυρη επιβεβαίωση', () => {
    const result = verificationOf({ verification: { attestation: { fileId: '' }, confirmation: CONFIRMATION } });
    expect(result).toEqual({ confirmation: CONFIRMATION });
  });
});

describe('verificationStateOf — η ιεραρχία confirmed > attested > unverified', () => {
  it('τίποτα ⇒ unverified', () => {
    expect(verificationStateOf(undefined)).toBe('unverified');
    expect(verificationStateOf({})).toBe('unverified');
  });

  it('μόνο βεβαίωση ⇒ attested, ΠΟΤΕ confirmed — ούτε με ibanReading «match» (μετάλλαξη: match ⇒ confirmed)', () => {
    expect(verificationStateOf({ attestation: ATTESTATION })).toBe('attested');
  });

  it('τηλεφωνική επιβεβαίωση ⇒ confirmed, με ή χωρίς βεβαίωση', () => {
    expect(verificationStateOf({ confirmation: CONFIRMATION })).toBe('confirmed');
    expect(verificationStateOf({ attestation: ATTESTATION, confirmation: CONFIRMATION })).toBe('confirmed');
  });
});

describe('verificationViewOf — σήματα προσοχής', () => {
  it('mismatch ΚΑΙ παλιά ⇒ και τα τρία σήματα με τη σειρά, η κατάσταση μένει attested', () => {
    const view = verificationViewOf(
      { attestation: { ...ATTESTATION, ibanReading: 'mismatch', holderReading: 'mismatch', issuedOn: '2020-01-01' } },
      { now: NOW, sharedWithOtherContact: false },
    );
    expect(view).toEqual({ state: 'attested', attention: ['iban-mismatch', 'holder-mismatch', 'attestation-stale'] });
  });

  it('κοινός IBAN με άλλη επαφή προστίθεται και χωρίς βεβαίωση', () => {
    expect(verificationViewOf(undefined, { now: NOW, sharedWithOtherContact: true }))
      .toEqual({ state: 'unverified', attention: ['iban-shared-with-other-contact'] });
  });

  it('καθαρή πρόσφατη βεβαίωση ⇒ κανένα σήμα', () => {
    expect(verificationViewOf({ attestation: ATTESTATION }, { now: NOW, sharedWithOtherContact: false }).attention).toEqual([]);
  });
});
