import 'server-only';

/**
 * @fileoverview Το Ιστορικό των τραπεζικών λογαριασμών — ΜΙΑ γραμμή στην επαφή-κάτοχο, IBAN ΠΑΝΤΑ μασκαρισμένο
 * @description Κάθε πράξη (ταυτότητα **και** ρόλος τιμολόγησης) γράφει στο Ιστορικό της επαφής μέσω του
 *   `EntityAuditService` (ADR-195) — από όποια οθόνη κι αν ήρθε (Επαφές · Ρύθμιση Λογιστικού · AI). Το «στα τιμολόγια /
 *   προεπιλογή» φαίνεται έτσι στο Ιστορικό της επαφής της εταιρείας (ADR-963 §4.7).
 *
 *   🔒 Ποτέ πλήρες IBAN: το Ιστορικό διαβάζεται από όποιον βλέπει την επαφή, και μένει για πάντα. Η ΜΙΑ ετικέτα
 *   λογαριασμού (`bankAccountHistoryLabel`) περνά από το `maskIBAN` — κανένας καλών δεν συνθέτει δική του.
 *
 * @module server/banking/bank-account-history
 * @see ADR-963 §4.7 · ADR-195
 */

import { ENTITY_TYPES } from '@/config/domain-constants';
import { EntityAuditService } from '@/services/entity-audit.service';
import type { AuditFieldChange } from '@/types/audit-trail';
import { maskIBAN } from '@/types/contacts/banking';
import type { BankAccountConfig } from '@/subapps/accounting/types/bank';

/** Ποιος έκανε την πράξη και σε ποιο βιβλίο. */
export interface BankAccountHistoryActor {
  readonly companyId: string;
  readonly performedBy: string;
  readonly performedByName: string | null;
}

/** Ό,τι χρειάζεται η ετικέτα λογαριασμού. */
export interface BankAccountHistorySubject {
  readonly bankName: string;
  readonly iban: string;
}

/** Η ΜΙΑ ετικέτα λογαριασμού στο Ιστορικό: «Τράπεζα (GR16 **** … 695)». */
export function bankAccountHistoryLabel(subject: BankAccountHistorySubject): string {
  return `${subject.bankName} (${maskIBAN(subject.iban)})`;
}

/** Τιμή πεδίου για το Ιστορικό — το IBAN μασκαρίζεται, ό,τι κι αν είναι το πεδίο που το φέρει. */
export function historyValueOf(field: string, value: string | number | boolean | null): string | number | boolean | null {
  return field.endsWith('iban') && typeof value === 'string' && value !== '' ? maskIBAN(value) : value;
}

const yesNo = (value: boolean): string => (value ? 'Ναι' : 'Όχι');

/** Νέος λογαριασμός — `isPrimary` = ό,τι **αποθηκεύτηκε** (απόφαση του γραφέα), ποτέ το αίτημα (ADR-963 Βήμα 8). */
export function createdAccountChanges(subject: BankAccountHistorySubject, isPrimary: boolean): AuditFieldChange[] {
  return [
    { field: 'bank_accounts', oldValue: null, newValue: bankAccountHistoryLabel(subject), label: 'Τραπεζικός λογαριασμός' },
    { field: 'bankAccounts.isPrimary', oldValue: null, newValue: yesNo(isPrimary), label: 'Κύριος λογαριασμός' },
  ];
}

/** Απενεργοποίηση (soft) λογαριασμού. */
export function deactivatedAccountChanges(subject: BankAccountHistorySubject, wasActive: boolean): AuditFieldChange[] {
  return [
    { field: 'bank_accounts', oldValue: bankAccountHistoryLabel(subject), newValue: null, label: 'Τραπεζικός λογαριασμός' },
    { field: 'bankAccounts.isActive', oldValue: yesNo(wasActive), newValue: yesNo(false), label: 'Ενεργός λογαριασμός' },
  ];
}

/** Τι έπαθε ο λογαριασμός στη διαγραφή — ως κείμενο του Ιστορικού (ADR-963 §4.5.1). */
const REMOVAL_OUTCOME_TEXT: Readonly<Record<'deleted' | 'archived', string>> = {
  deleted: 'Οριστική διαγραφή (δεν είχε χρησιμοποιηθεί)',
  archived: 'Απόκρυψη — είχε χρησιμοποιηθεί, διατηρείται για τα παραστατικά',
};

/** Διαγραφή λογαριασμού: ποιος λογαριασμός (IBAN μασκαρισμένο) και αν διαγράφηκε οριστικά ή κρύφτηκε. */
export function removedAccountChanges(
  subject: BankAccountHistorySubject, outcome: 'deleted' | 'archived',
): AuditFieldChange[] {
  return [
    { field: 'bank_accounts', oldValue: bankAccountHistoryLabel(subject), newValue: null, label: 'Τραπεζικός λογαριασμός' },
    { field: 'bankAccounts.removal', oldValue: null, newValue: REMOVAL_OUTCOME_TEXT[outcome], label: 'Διαγραφή λογαριασμού' },
  ];
}

/** Η βεβαίωση όπως τη βλέπει το Ιστορικό — ημερομηνία έκδοσης + εγγραφή αρχείου, ποτέ περιεχόμενο. */
export interface AttestationHistoryState {
  readonly issuedOn: string;
  readonly fileId: string;
}

const attestationText = (state: AttestationHistoryState | null): string | null =>
  state === null ? null : `Έκδοση ${state.issuedOn} (${state.fileId})`;

/** Βεβαίωση τράπεζας: νέα (`before === null`) · αντικατάσταση · απόσυρση (`after === null`). ADR-963 §4.10. */
export function attestationChanges(
  subject: BankAccountHistorySubject, before: AttestationHistoryState | null, after: AttestationHistoryState | null,
): AuditFieldChange[] {
  if (before?.fileId === after?.fileId) return [];
  return [{
    field: 'bankAccounts.attestation', oldValue: attestationText(before), newValue: attestationText(after),
    label: `Βεβαίωση τράπεζας — ${bankAccountHistoryLabel(subject)}`,
  }];
}

/**
 * Το **άνοιγμα** της βεβαίωσης (υπογεγραμμένος σύνδεσμος) — ίχνος `document_accessed` στην επαφή-κάτοχο: ποιος είδε
 * ποιο έγγραφο ποιου λογαριασμού (IBAN μασκαρισμένο). Χωρίς ίχνος, κανένας σύνδεσμος (ο καλών το γράφει ΠΡΙΝ δώσει URL).
 */
export async function recordBankAccountAttestationAccess(
  contactId: string, actor: BankAccountHistoryActor, subject: BankAccountHistorySubject, fileId: string,
): Promise<void> {
  await EntityAuditService.recordChange({
    entityType: ENTITY_TYPES.CONTACT,
    entityId: contactId,
    entityName: null,
    action: 'document_accessed',
    changes: [{ field: 'bankAccounts.attestation', oldValue: null, newValue: fileId, label: `Βεβαίωση τράπεζας — ${bankAccountHistoryLabel(subject)}` }],
    performedBy: actor.performedBy,
    performedByName: actor.performedByName,
    companyId: actor.companyId,
  });
}

/** Ο ρόλος τιμολόγησης όπως τον βλέπει το Ιστορικό. */
export interface InvoiceRoleHistoryState {
  readonly showOnInvoices: boolean;
  readonly isDefaultForInvoices: boolean;
  readonly label: string;
}

/** Οι αλλαγές του ρόλου τιμολόγησης (μόνο όσες άλλαξαν). `before === null` ⇒ νέος ρόλος. */
export function invoiceRoleChanges(
  subject: BankAccountHistorySubject, before: InvoiceRoleHistoryState | null, after: InvoiceRoleHistoryState,
): AuditFieldChange[] {
  const account = bankAccountHistoryLabel(subject);
  const rows: Array<[keyof InvoiceRoleHistoryState, string]> = [
    ['showOnInvoices', 'Τυπώνεται στα τιμολόγια'],
    ['isDefaultForInvoices', 'Προεπιλογή τιμολογίων'],
    ['label', 'Εσωτερική ετικέτα'],
  ];
  return rows.flatMap(([field, label]) => {
    const previous = before === null ? null : before[field];
    if (previous === after[field]) return [];
    const show = (value: string | boolean | null) => (typeof value === 'boolean' ? yesNo(value) : value);
    return [{ field: `bankAccounts.${field}`, oldValue: show(previous), newValue: show(after[field]), label: `${label} — ${account}` }];
  });
}

/** Τα πεδία ταυτότητας που φαίνονται στο Ιστορικό (το IBAN μασκαρίζεται από το `historyValueOf`). */
const IDENTITY_ROWS: ReadonlyArray<[keyof BankAccountConfig, string]> = [
  ['bankName', 'Τράπεζα'],
  ['iban', 'IBAN'],
  ['bankCode', 'BIC / SWIFT'],
  ['holderName', 'Δικαιούχος'],
  ['isActive', 'Ενεργός λογαριασμός'],
];

type HistoryScalar = string | number | boolean | null;

function scalarOf(value: BankAccountConfig[keyof BankAccountConfig]): HistoryScalar {
  if (typeof value === 'boolean') return yesNo(value);
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

const roleStateOf = (account: BankAccountConfig): InvoiceRoleHistoryState => ({
  showOnInvoices: account.showOnInvoices === true,
  isDefaultForInvoices: account.isDefaultForInvoices === true,
  label: account.label,
});

/**
 * Πράξη της ρύθμισης Λογιστικού (ταυτότητα + ρόλος στην ίδια συναλλαγή): οι αλλαγές «πριν → μετά» της προβολής.
 * `before === null` ⇒ νέος λογαριασμός.
 */
export function accountingAccountChanges(before: BankAccountConfig | null, after: BankAccountConfig): AuditFieldChange[] {
  if (before === null) {
    return [
      { field: 'bank_accounts', oldValue: null, newValue: bankAccountHistoryLabel(after), label: 'Τραπεζικός λογαριασμός' },
      ...invoiceRoleChanges(after, null, roleStateOf(after)),
    ];
  }
  const identity = IDENTITY_ROWS.flatMap(([field, label]) => {
    const previous = historyValueOf(field, scalarOf(before[field]));
    const next = historyValueOf(field, scalarOf(after[field]));
    return previous === next ? [] : [{ field: `bankAccounts.${field}`, oldValue: previous, newValue: next, label }];
  });
  return [...identity, ...invoiceRoleChanges(after, roleStateOf(before), roleStateOf(after))];
}

/**
 * Γράφει τη γραμμή Ιστορικού στην επαφή-κάτοχο. Καμία αλλαγή ⇒ καμία γραμμή. `contactId === null` (παλιό έγγραφο
 * Λογιστικού σε χώρο χωρίς επαφή, ADR-963 §6) ⇒ η γραμμή πάει στον ίδιο τον χώρο — ποτέ πράξη χωρίς ίχνος.
 */
export async function recordBankAccountHistory(
  contactId: string | null, actor: BankAccountHistoryActor, changes: readonly AuditFieldChange[],
): Promise<void> {
  if (changes.length === 0) return;
  await EntityAuditService.recordChange({
    entityType: contactId === null ? ENTITY_TYPES.COMPANY : ENTITY_TYPES.CONTACT,
    entityId: contactId ?? actor.companyId,
    entityName: null,
    action: 'updated',
    changes: [...changes],
    performedBy: actor.performedBy,
    performedByName: actor.performedByName,
    companyId: actor.companyId,
  });
}
