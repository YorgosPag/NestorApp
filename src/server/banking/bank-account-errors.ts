/**
 * @fileoverview Οι αποφασισμένες αρνήσεις του τομέα «τραπεζικός λογαριασμός» — ΜΙΑ δήλωση για Επαφές και Λογιστικό
 * @description Κάθε άρνηση δηλώνει τι **σημαίνει** και τον κωδικό HTTP της (ADR-ACC-018 §15 — `DomainRefusal`)·
 *   οι δρομολογητές (Επαφές · Λογιστικό · AI) μεταφράζουν, ποτέ ταίριασμα μηνύματος.
 *
 *   ⚠️ Κανένα μήνυμα δεν περιέχει IBAN· το πεδίο `iban` κρατιέται για τον κώδικα, **ποτέ** για log (ADR-963).
 *
 * @module server/banking/bank-account-errors
 * @see ADR-963 §4.2 · ADR-ACC-008 §2
 */

import { REACTIVATABLE_ACCOUNT_FIELD, type BankAccountRefusalCode } from '@/config/banking/bank-account-refusal-codes';
import { DomainRefusal } from '@/lib/errors/domain-refusal';

/** Το IBAN υπάρχει ήδη σε **ενεργό** λογαριασμό του ίδιου κατόχου (ADR-963 §4.2 · Ε4). */
export class DuplicateBankAccountError extends DomainRefusal {
  readonly httpStatus = 409;

  constructor(readonly iban: string) {
    super('An active bank account with this IBAN already exists');
    this.name = 'DuplicateBankAccountError' satisfies BankAccountRefusalCode;
  }
}

/**
 * Νέος λογαριασμός με IBAN που ο κάτοχος έχει ήδη **ανενεργό** ⇒ άρνηση, με το id του υπάρχοντος: επανενεργοποίηση,
 * ποτέ δεύτερο έγγραφο (ADR-963 §4.2 · Ε4 — πρότυπο Odoo `res.partner.bank`: «already exists … but is archived.
 * Please unarchive it instead»). Ο αρχειοθετημένος (`archivedAt`) δεν μετρά: δεν υπάρχει για κανέναν αναγνώστη.
 */
export class InactiveDuplicateBankAccountError extends DomainRefusal {
  readonly httpStatus = 409;

  constructor(readonly iban: string, readonly existingAccountId: string) {
    super('An inactive bank account with this IBAN already exists — reactivate it instead');
    this.name = 'InactiveDuplicateBankAccountError' satisfies BankAccountRefusalCode;
  }
}

/** Ο BIC ανήκει σε άλλη τράπεζα από αυτή που δηλώνει το IBAN — θα τυπωνόταν λάθος ίδρυμα στο EPC QR. */
export class BicIbanMismatchError extends DomainRefusal {
  readonly httpStatus = 422;

  constructor(readonly iban: string, readonly bic: string) {
    super('The BIC does not belong to the bank of this IBAN');
    this.name = 'BicIbanMismatchError' satisfies BankAccountRefusalCode;
  }
}

/** Το IBAN δεν αλλάζει μετά τη δημιουργία — άλλο IBAN = άλλος λογαριασμός (ίχνος, κινήσεις, αντι-BEC). */
export class IbanImmutableError extends DomainRefusal {
  readonly httpStatus = 422;

  constructor() {
    super('The IBAN of an existing bank account cannot be changed — create a new account instead');
    this.name = 'IbanImmutableError' satisfies BankAccountRefusalCode;
  }
}

/** Ανενεργός λογαριασμός δεν γίνεται κύριος. */
export class InactivePrimaryError extends DomainRefusal {
  readonly httpStatus = 422;

  constructor() {
    super('An inactive bank account cannot be the primary account');
    this.name = 'InactivePrimaryError' satisfies BankAccountRefusalCode;
  }
}

/** Η είσοδος απέτυχε την επικύρωση πεδίων (IBAN · BIC · νόμισμα · τράπεζα) — το μήνυμα είναι ο σταθερός κωδικός της. */
export class InvalidBankAccountInputError extends DomainRefusal {
  readonly httpStatus = 400;

  constructor(message: string) {
    super(message);
    this.name = 'InvalidBankAccountInputError' satisfies BankAccountRefusalCode;
  }
}

/** Ξένη ≡ ανύπαρκτη (ADR-742 §7octies): ποτέ μαρτυρία ύπαρξης. Το μήνυμα κρατά το υπάρχον συμβόλαιο των διαδρομών. */
export class BankAccountOwnerNotFoundError extends DomainRefusal {
  readonly httpStatus = 404;

  constructor() {
    super('Contact not found');
    this.name = 'BankAccountOwnerNotFoundError' satisfies BankAccountRefusalCode;
  }
}

export class BankAccountNotFoundError extends DomainRefusal {
  readonly httpStatus = 404;

  constructor() {
    super('Bank account not found');
    this.name = 'BankAccountNotFoundError' satisfies BankAccountRefusalCode;
  }
}

/** Ο χώρος δεν έχει συνδεδεμένη επαφή (ADR-951) ⇒ δεν υπάρχει κάτοχος για τους λογαριασμούς του (ADR-963 §4.8). */
export class SelfContactRequiredError extends DomainRefusal {
  readonly httpStatus = 409;

  constructor() {
    super('The workspace has no linked contact — link one before adding bank accounts');
    this.name = 'SelfContactRequiredError' satisfies BankAccountRefusalCode;
  }
}

/** IBAN που δεν πέρασε mod-97 (εξαγωγή AI) δεν τυπώνεται στα τιμολόγια (ADR-963 §4.3). */
export class UnverifiedIbanOnInvoicesError extends DomainRefusal {
  readonly httpStatus = 422;

  constructor() {
    super('A bank account with an unverified IBAN cannot be shown on invoices');
    this.name = 'UnverifiedIbanOnInvoicesError' satisfies BankAccountRefusalCode;
  }
}

/** Παλιό πλήρες έγγραφο του Λογιστικού — αλλάζει μόνο μετά τη μεταφορά στην επαφή του χώρου (ADR-963 §6). */
export class LegacyBankAccountPendingMigrationError extends DomainRefusal {
  readonly httpStatus = 409;

  constructor() {
    super('This bank account is pending migration to the workspace contact and cannot be changed yet');
    this.name = 'LegacyBankAccountPendingMigrationError' satisfies BankAccountRefusalCode;
  }
}

/** Ενεργός λογαριασμός δεν διαγράφεται — πρώτα απενεργοποίηση (ADR-963 §4.5.1). */
export class ActiveBankAccountRemovalError extends DomainRefusal {
  readonly httpStatus = 409;

  constructor() {
    super('An active bank account cannot be deleted — deactivate it first');
    this.name = 'ActiveBankAccountRemovalError' satisfies BankAccountRefusalCode;
  }
}

/** Ο προεπιλεγμένος λογαριασμός τιμολογίων δεν διαγράφεται — πρώτα άλλος ως προεπιλογή (ADR-963 §4.5.1). */
export class DefaultBankAccountRemovalError extends DomainRefusal {
  readonly httpStatus = 409;

  constructor() {
    super('The default invoice bank account cannot be deleted — make another account the default first');
    this.name = 'DefaultBankAccountRemovalError' satisfies BankAccountRefusalCode;
  }
}

/** Τα ψηφία επιβεβαίωσης δεν ταιριάζουν με το IBAN — ο server ξαναελέγχει ό,τι έλεγξε η οθόνη (ADR-963 §4.5.1). */
export class RemovalConfirmationMismatchError extends DomainRefusal {
  readonly httpStatus = 422;

  constructor() {
    super('The confirmation digits do not match the IBAN of this account');
    this.name = 'RemovalConfirmationMismatchError' satisfies BankAccountRefusalCode;
  }
}

/** Γιατί απορρίφθηκε το αρχείο βεβαίωσης — κρίνεται στα **bytes**, ποτέ στη δήλωση του browser (ADR-963 §4.10). */
export type AttestationFileDefect = 'too-large' | 'empty' | 'unsupported-type';

/** Το αρχείο βεβαίωσης δεν είναι PDF/JPG/PNG ή ξεπερνά το όριο (ADR-963 §4.10). */
export class AttestationFileRejectedError extends DomainRefusal {
  readonly httpStatus = 422;

  constructor(readonly defect: AttestationFileDefect) {
    super(`The attestation file was rejected: ${defect}`);
    this.name = 'AttestationFileRejectedError' satisfies BankAccountRefusalCode;
  }
}

/**
 * Τέσσερα μάτια (NetSuite · D365 · Odoo): όποιος καταχώρισε τον λογαριασμό δεν τον επιβεβαιώνει, όταν ο χώρος έχει
 * **και άλλον** διαχειριστή (ADR-963 §4.10).
 */
export class SelfConfirmationError extends DomainRefusal {
  readonly httpStatus = 403;

  constructor() {
    super('The person who added this bank account cannot confirm it — another administrator must');
    this.name = 'SelfConfirmationError' satisfies BankAccountRefusalCode;
  }
}

/** Ο αριθμός της τηλεφωνικής επιβεβαίωσης δεν είναι από όσους **ήδη** είχε η επαφή (FBI/IC3 callback, ADR-963 §4.10). */
export class PhoneNotOnFileError extends DomainRefusal {
  readonly httpStatus = 422;

  constructor() {
    super('The confirmation call must use a phone number already on file for this contact');
    this.name = 'PhoneNotOnFileError' satisfies BankAccountRefusalCode;
  }
}

/** Η πράξη θέλει **πρόσφατη** σύνδεση («sudo mode», `lib/auth/recent-sign-in`) — ο browser ζητά επιβεβαίωση ταυτότητας. */
export class ReauthenticationRequiredError extends DomainRefusal {
  readonly httpStatus = 403;

  constructor() {
    super('This action requires a recent sign-in');
    this.name = 'ReauthenticationRequiredError' satisfies BankAccountRefusalCode;
  }
}

/**
 * Τα πεδία που μια άρνηση προσθέτει στο σώμα της απάντησης (Λογιστικό: `ApiError.details` · Επαφές: σώμα της υπηρεσίας).
 * Ποτέ IBAN — μόνο id λογαριασμού του **ίδιου** κατόχου, που ο καλών ήδη βλέπει στη λίστα του.
 */
export function bankAccountRefusalDetails(error: DomainRefusal): Record<string, string> | undefined {
  return error instanceof InactiveDuplicateBankAccountError
    ? { [REACTIVATABLE_ACCOUNT_FIELD]: error.existingAccountId }
    : undefined;
}
