/**
 * @fileoverview Η προβολή του Λογιστικού — λογαριασμοί της επαφής του χώρου ⨝ ρόλος τιμολόγησης (καθαρή)
 * @description Το `BankAccountConfig` δεν αποθηκεύεται πια ως αντίγραφο: είναι **προβολή** (read model) δύο εγγράφων
 *   με το ΙΔΙΟ id (ADR-963 §4.1 — Odoo `res.partner.bank` ⨝ `account.journal`):
 *
 *   - **ταυτότητα** `contacts/{selfContact}/bank_accounts/{bacc_…}` — IBAN, τράπεζα, BIC, δικαιούχος, ενεργός·
 *   - **ρόλος** `accounting_bank_accounts/{bacc_…}` — στα τιμολόγια, προεπιλογή, ετικέτα, σειρά.
 *
 *   Κατά τη μετάβαση (ADR-963 §6, σειρά ανάπτυξης 1→4) ο αναγνώστης δέχεται **και** το παλιό πλήρες έγγραφο του
 *   Λογιστικού (`iban` μέσα στο έγγραφο του ρόλου). Κανόνες, με αυτή τη σειρά:
 *
 *   1. Ταυτότητα με ρόλο του **ίδιου** κατόχου ⇒ σύνθεση. Ρόλος άλλου κατόχου (άλλαξε η επαφή του χώρου) ⇒ αγνοείται.
 *   2. Ταυτότητα χωρίς ρόλο ⇒ λογαριασμός που **δεν** τυπώνεται — εκτός αν ενεργό παλιό έγγραφο έχει το ίδιο IBAN:
 *      τότε τον εκπροσωπεί το παλιό μέχρι τη μεταφορά (ποτέ ο ίδιος λογαριασμός δύο φορές στη λίστα).
 *   3. Παλιό έγγραφο χωρίς ταυτότητα ⇒ ως έχει· με `supersededBy` ⇒ κρυφό (συγχωνεύθηκε).
 *   4. IBAN με `ibanChecksumWarning` (AI, lenient) **ποτέ** δεν τυπώνεται — ό,τι κι αν λέει ο ρόλος (§4.3).
 *   5. **Αρχειοθετημένο** παλιό έγγραφο (διαγραφή με αναφορές, §4.5.1) ⇒ κρυφό. Οι αρχειοθετημένες ταυτότητες δεν
 *      φτάνουν καν ως εδώ (τις αφήνουν έξω οι αναγνώστες).
 *
 * @module server/banking/bank-account-projection
 * @see ADR-963 §4.1 · §4.3 · §6
 */

import { isArchivedBankAccount } from '@/config/banking/bank-account-removal';
import { BANK_ACCOUNT_TYPES, type BankAccountConfig, type BankAccountType } from '@/subapps/accounting/types/bank';
import { cleanIBAN, isCurrencyCode, type CurrencyCode } from '@/types/contacts/banking';

/** Η ταυτότητα όπως τη χρειάζεται η προβολή — χρόνοι ήδη σε ISO 8601. */
export interface IdentityRecord {
  readonly id: string;
  readonly bankName: string;
  readonly bankCode: string | null;
  readonly iban: string;
  readonly holderName: string | null;
  readonly accountType: string;
  readonly currency: string;
  readonly isActive: boolean;
  readonly isPrimary: boolean;
  readonly notes: string | null;
  readonly ibanChecksumWarning: boolean;
  readonly createdAt: string;
  readonly updatedAt: string | null;
}

/** Ένα έγγραφο του `accounting_bank_accounts` — ρόλος (νέο σχήμα) ή παλιό πλήρες αντίγραφο. */
export interface RoleDocument {
  readonly id: string;
  readonly data: Readonly<Record<string, unknown>>;
}

/** Τα πεδία του ρόλου τιμολόγησης — ΜΟΝΟ αυτά γράφονται στο νέο σχήμα (ADR-963 §4.1 Β). */
export interface InvoiceRole {
  readonly accountId: string;
  readonly companyId: string;
  readonly ownerContactId: string;
  readonly showOnInvoices: boolean;
  readonly isDefaultForInvoices: boolean;
  readonly label: string;
  readonly sortOrder: number;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProjectionInput {
  /** Η επαφή του χώρου (`companies/{id}.selfContact.contactId`)· `null` ⇒ μόνο παλιά έγγραφα. */
  readonly ownerContactId: string | null;
  readonly identities: readonly IdentityRecord[];
  readonly roles: readonly RoleDocument[];
}

const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null);
const num = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/** Παλιό πλήρες έγγραφο του Λογιστικού; (κρατά δικό του IBAN) */
export function isLegacyAccountingDocument(data: Readonly<Record<string, unknown>>): boolean {
  return str(data.iban) !== null;
}

/** Παλιό πλήρες έγγραφο που **ζει** ακόμη: ούτε αρχειοθετημένο ούτε συγχωνευμένο (`supersededBy`) σε ταυτότητα της επαφής. */
export function isLiveLegacyAccountingDocument(data: Readonly<Record<string, unknown>>): boolean {
  return isLegacyAccountingDocument(data) && !isArchivedBankAccount(data) && str(data.supersededBy) === null;
}

function isBankAccountType(value: string): value is BankAccountType {
  return (BANK_ACCOUNT_TYPES as readonly string[]).includes(value);
}

/** Ο ρόλος από έγγραφο νέου σχήματος — `null` για παλιό έγγραφο ή ρόλο άλλου κατόχου. */
export function invoiceRoleOf(doc: RoleDocument, ownerContactId: string | null): InvoiceRole | null {
  const { data } = doc;
  if (isLegacyAccountingDocument(data) || ownerContactId === null || data.ownerContactId !== ownerContactId) return null;
  return {
    accountId: doc.id,
    companyId: str(data.companyId) ?? '',
    ownerContactId,
    showOnInvoices: data.showOnInvoices === true,
    isDefaultForInvoices: data.isDefaultForInvoices === true,
    label: typeof data.label === 'string' ? data.label : '',
    sortOrder: num(data.sortOrder) ?? 0,
    createdBy: str(data.createdBy) ?? '',
    createdAt: str(data.createdAt) ?? '',
    updatedAt: str(data.updatedAt) ?? '',
  };
}

/** Σύνθεση ταυτότητας + (προαιρετικού) ρόλου. Κανόνας 4: IBAN χωρίς επαλήθευση δεν τυπώνεται ποτέ. */
export function composeBankAccount(identity: IdentityRecord, role: InvoiceRole | null): BankAccountConfig {
  const prints = role !== null && role.showOnInvoices && identity.isActive && !identity.ibanChecksumWarning;
  return {
    accountId: identity.id,
    bankName: identity.bankName,
    iban: cleanIBAN(identity.iban),
    label: role?.label ?? '',
    type: isBankAccountType(identity.accountType) ? identity.accountType : 'checking',
    currency: (isCurrencyCode(identity.currency) ? identity.currency : 'EUR') satisfies CurrencyCode,
    isActive: identity.isActive,
    isPrimary: identity.isPrimary,
    bankCode: identity.bankCode,
    holderName: identity.holderName,
    showOnInvoices: prints,
    isDefaultForInvoices: prints && role?.isDefaultForInvoices === true,
    sortOrder: role?.sortOrder ?? 0,
    notes: identity.notes,
    ...(role !== null && { companyId: role.companyId, createdBy: role.createdBy }),
    createdAt: identity.createdAt,
    ...(identity.updatedAt !== null && { updatedAt: identity.updatedAt }),
  };
}

/** Παλιό πλήρες έγγραφο ως έχει (μόνο κατά τη μετάβαση). */
function legacyBankAccount(doc: RoleDocument): BankAccountConfig {
  return { ...(doc.data as unknown as BankAccountConfig), accountId: doc.id };
}

/** Τα ενεργά παλιά IBAN — κανόνας 2: εκπροσωπούν τον λογαριασμό μέχρι τη μεταφορά. */
function activeLegacyIbans(legacy: readonly RoleDocument[]): ReadonlySet<string> {
  return new Set(legacy.filter((d) => d.data.isActive === true).map((d) => cleanIBAN(String(d.data.iban))));
}

/** Η λίστα του Λογιστικού — κάθε λογαριασμός **μία** φορά (χωρίς ταξινόμηση· ο καλών ταξινομεί). */
export function projectCompanyBankAccounts(input: ProjectionInput): BankAccountConfig[] {
  const identityIds = new Set(input.identities.map((identity) => identity.id));
  const rolesById = new Map(input.roles.map((doc) => [doc.id, doc]));
  const legacy = input.roles.filter((doc) => isLiveLegacyAccountingDocument(doc.data) && !identityIds.has(doc.id));
  const shadowed = activeLegacyIbans(legacy);

  const composed = input.identities.flatMap((identity) => {
    const roleDoc = rolesById.get(identity.id);
    const role = roleDoc ? invoiceRoleOf(roleDoc, input.ownerContactId) : null;
    if (role === null && shadowed.has(cleanIBAN(identity.iban))) return [];
    return [composeBankAccount(identity, role)];
  });
  return [...composed, ...legacy.map(legacyBankAccount)];
}
