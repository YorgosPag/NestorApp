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

/** Γράφει τη γραμμή Ιστορικού στην επαφή-κάτοχο. Καμία αλλαγή ⇒ καμία γραμμή. */
export async function recordBankAccountHistory(
  contactId: string, actor: BankAccountHistoryActor, changes: readonly AuditFieldChange[],
): Promise<void> {
  if (changes.length === 0) return;
  await EntityAuditService.recordChange({
    entityType: ENTITY_TYPES.CONTACT,
    entityId: contactId,
    entityName: null,
    action: 'updated',
    changes: [...changes],
    performedBy: actor.performedBy,
    performedByName: actor.performedByName,
    companyId: actor.companyId,
  });
}
