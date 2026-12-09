/**
 * =============================================================================
 * ΜΕΤΑΦΟΡΑ ADR-963 §6 — τα παλιά πλήρη έγγραφα του Λογιστικού γίνονται «ταυτότητα στην επαφή + ρόλος» — καθαρή απόφαση
 * =============================================================================
 *
 * Χωρίς βάση, ώστε να ελέγχεται σε jest· τις αναγνώσεις και τις γραφές τις κάνει ο εκτελεστής
 * (`scripts/migrations/2026-12-adr-963-unify-bank-accounts.ts`) σε ΜΙΑ συναλλαγή ανά χώρο.
 *
 * | παλιό έγγραφο Λογιστικού | απόφαση |
 * |---|---|
 * | ίδιο id με ταυτότητα της επαφής | μόνο μετατροπή σε ρόλο |
 * | ίδιο IBAN με ταυτότητα της επαφής | **συγχώνευση**: ο ρόλος πάει στο id της επαφής, το παλιό σημαδεύεται `supersededBy` + ανενεργό |
 * | κανένα ταίρι | **δημιουργία** ταυτότητας στην επαφή με το **ΙΔΙΟ** id, το έγγραφο γίνεται ρόλος |
 *
 * 🔒 Συγχώνευση: ο **δικαιούχος του Λογιστικού** νικά (αυτός τυπώνεται σήμερα — απόφαση Giorgio §9.2)· το BIC της
 *    επαφής μένει, αλλιώς του Λογιστικού· αριθμός/υποκατάστημα σβήνουν **μόνο** αν αποδεικνύονται παραγωγή του παλιού
 *    αυτόματου κόφτη της φόρμας (θέσεις 7–11 του IBAN) — ποτέ κάτι που έγραψε άνθρωπος.
 * 🔒 Μοναδικότητα IBAN μόνο ανάμεσα σε **ενεργούς** (§9.1: δύο ανενεργοί με ίδιο IBAN μεταφέρονται και οι δύο).
 * 🔒 «Κύριος» και «προεπιλογή» λύνονται από τους **ίδιους** λύτες με τους γραφείς (`resolvePrimaryAccount` ·
 *    `resolveInvoiceDefault` πάνω στην προβολή) — ποτέ δεύτερος κανόνας.
 * 🔒 Παγωμένο τιμολόγιο: συμπληρώνεται **μόνο** η αναφορά `accountId` (+ `paymentAccountIds`) με ταίριασμα IBAN·
 *    κανένα τυπωμένο πεδίο δεν αγγίζεται.
 * ⛔ Καμία μαντεψιά: κάθε αμφίσημη περίπτωση γίνεται `conflicts` ⇒ ο χώρος **παραλείπεται ολόκληρος**.
 * 🔁 Ιδεμποτία από την κατάσταση: δεύτερη εκτέλεση ⇒ κανένα παλιό έγγραφο ⇒ άδειο σχέδιο.
 *
 * @module server/banking/bank-account-unification-migration
 * @see ADR-963 §6 · §9
 */

import { isArchivedBankAccount } from '@/config/banking/bank-account-removal';
import { resolveInvoiceDefault } from '@/subapps/accounting/services/payments/invoice-payment-accounts';
import { cleanBIC, cleanIBAN, maskIBAN, validateIBAN } from '@/types/contacts/banking';
import { bicAgreementWithIBAN } from '@/constants/greek-banks';

import { isPayloadOwnedByCompany } from '@/lib/auth/tenant-ownership';
import { resolvePrimaryAccount } from './bank-account-invariants';
import {
  invoiceRoleOf, isLegacyAccountingDocument, projectCompanyBankAccounts,
  type IdentityRecord, type InvoiceRole, type RoleDocument,
} from './bank-account-projection';

// ============================================================================
// ΤΥΠΟΙ
// ============================================================================

/** Ταυτότητα της επαφής του χώρου όπως διαβάστηκε. */
export interface MigrationIdentity {
  readonly record: IdentityRecord;
  readonly raw: Readonly<Record<string, unknown>>;
  readonly createdAtMs: number;
}

/** Λογαριασμός τυπωμένος σε παγωμένο τιμολόγιο. */
export interface FrozenInvoiceAccount {
  readonly iban: string;
  readonly accountId?: string | null;
  readonly [field: string]: unknown;
}

export interface FrozenInvoice {
  readonly id: string;
  readonly accounts: readonly FrozenInvoiceAccount[];
}

export interface UnificationInput {
  readonly companyId: string;
  readonly ownerContactId: string;
  readonly identities: readonly MigrationIdentity[];
  readonly roles: readonly RoleDocument[];
  readonly frozenInvoices: readonly FrozenInvoice[];
  readonly now: string;
}

/** Νέα ταυτότητα — `createdAt` σε ISO (ο εκτελεστής τη γράφει ως Timestamp). */
export interface IdentityCreate {
  readonly record: IdentityRecord;
  readonly companyId: string;
  readonly createdBy: string;
}

export type ReportAction = 'create' | 'merge' | 'convert' | 'primary' | 'invoice';

export interface ReportLine {
  readonly action: ReportAction;
  readonly accountId: string;
  /** Μόνο `maskIBAN` — ποτέ ολόκληρο IBAN. */
  readonly iban: string;
  readonly note: string;
}

export interface UnificationPlan {
  readonly identityCreates: readonly IdentityCreate[];
  readonly identityPatches: ReadonlyMap<string, Readonly<Record<string, unknown>>>;
  /** Πλήρης αντικατάσταση εγγράφου ρόλου (σβήνει τα παλιά πεδία ταυτότητας). */
  readonly roleSets: readonly InvoiceRole[];
  readonly supersedes: ReadonlyMap<string, string>;
  readonly invoicePatches: ReadonlyMap<string, { accounts: FrozenInvoiceAccount[]; paymentAccountIds: string[] }>;
  readonly report: readonly ReportLine[];
  readonly conflicts: readonly string[];
}

/** Η πρόθεση πριν λυθούν κύριος/προεπιλογή. */
interface Draft {
  creates: IdentityCreate[];
  patches: Map<string, Record<string, unknown>>;
  roles: Map<string, InvoiceRole>;
  supersedes: Map<string, string>;
  report: ReportLine[];
  conflicts: string[];
  claimed: Set<string>;
}

// ============================================================================
// ΒΟΗΘΟΙ
// ============================================================================

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const msOf = (iso: string): number => (Number.isFinite(Date.parse(iso)) ? Date.parse(iso) : 0);

/** Αριθμός/υποκατάστημα που έγραψε ο παλιός αυτόματος κόφτης (`BankAccountForm`, πριν το Βήμα 8) — απόδειξη, όχι υπόθεση. */
export function isAutoDerivedBranchPair(iban: string, accountNumber: unknown, branch: unknown): boolean {
  const cleaned = cleanIBAN(iban);
  const branchCode = cleaned.substring(7, 11);
  return branch === branchCode && accountNumber === `${branchCode}-${cleaned.substring(11)}`;
}

function line(action: ReportAction, accountId: string, iban: string, note: string): ReportLine {
  return { action, accountId, iban: maskIBAN(cleanIBAN(iban)), note };
}

/** Ο ρόλος από παλιό έγγραφο — η προεπιλογή λύνεται αργότερα. */
function roleFromLegacy(input: UnificationInput, legacy: RoleDocument, targetId: string): InvoiceRole {
  const { data } = legacy;
  return {
    accountId: targetId, companyId: input.companyId, ownerContactId: input.ownerContactId,
    showOnInvoices: data.showOnInvoices === true && data.isActive === true,
    isDefaultForInvoices: data.isDefaultForInvoices === true,
    label: typeof data.label === 'string' ? data.label : '', sortOrder: count(data.sortOrder),
    createdBy: text(data.createdBy) ?? '', createdAt: text(data.createdAt) ?? input.now, updatedAt: input.now,
  };
}

// ============================================================================
// ΤΑΙΡΙΑΣΜΑ
// ============================================================================

/** Η ταυτότητα που αντιστοιχεί: ίδιο id, αλλιώς ίδιο IBAN (πρώτα ενεργή) που δεν διεκδικήθηκε. */
function matchIdentity(input: UnificationInput, legacy: RoleDocument, claimed: ReadonlySet<string>): MigrationIdentity | null {
  const sameId = input.identities.find((identity) => identity.record.id === legacy.id);
  if (sameId) return sameId;
  const iban = cleanIBAN(String(legacy.data.iban));
  const candidates = input.identities
    .filter((identity) => !claimed.has(identity.record.id) && cleanIBAN(identity.record.iban) === iban)
    .sort((a, b) => Number(b.record.isActive) - Number(a.record.isActive));
  return candidates[0] ?? null;
}

/**
 * Σε ποιον χώρο ανήκει η ταυτότητα (ADR-742): `missing` = παλιό έγγραφο χωρίς χώρο,
 * συμπληρώνεται· `foreign` = ΑΛΛΟΣ χώρος, η μεταφορά ΔΕΝ τον αλλάζει σιωπηλά — σύγκρουση.
 */
function identityTenant(input: UnificationInput, raw: MigrationIdentity['raw']): 'owned' | 'missing' | 'foreign' {
  const owner = raw.companyId;
  if (owner === undefined || owner === null || owner === '') return 'missing';
  if (typeof owner !== 'string') return 'foreign';
  return isPayloadOwnedByCompany({ companyId: owner }, input.companyId) ? 'owned' : 'foreign';
}

/** Οι αλλαγές συγχώνευσης στην ταυτότητα — μόνο όσα διαφέρουν. */
function mergePatch(input: UnificationInput, identity: MigrationIdentity, legacy: RoleDocument): Record<string, unknown> {
  const { record, raw } = identity;
  const patch: Record<string, unknown> = {};
  const holder = text(legacy.data.holderName);
  if (holder !== null && holder !== record.holderName) patch.holderName = holder;
  const legacyBic = text(legacy.data.bankCode);
  if (record.bankCode === null && legacyBic !== null) patch.bankCode = cleanBIC(legacyBic);
  if (isAutoDerivedBranchPair(record.iban, raw.accountNumber, raw.branch)) {
    patch.accountNumber = null;
    patch.branch = null;
  }
  if (identityTenant(input, raw) === 'missing') patch.companyId = input.companyId;
  if (raw.ibanNormalized !== cleanIBAN(record.iban)) patch.ibanNormalized = cleanIBAN(record.iban);
  return patch;
}

function planMerge(input: UnificationInput, draft: Draft, legacy: RoleDocument, identity: MigrationIdentity): void {
  const id = identity.record.id;
  const iban = String(legacy.data.iban);
  if (cleanIBAN(iban) !== cleanIBAN(identity.record.iban)) {
    draft.conflicts.push(`ίδιο id ${id} με άλλο IBAN (${maskIBAN(cleanIBAN(iban))})`);
    return;
  }
  if (identityTenant(input, identity.raw) === 'foreign') {
    draft.conflicts.push(`ταυτότητα ${id} ανήκει σε άλλο χώρο (${maskIBAN(cleanIBAN(iban))})`);
    return;
  }
  if (legacy.data.isActive === true && !identity.record.isActive) {
    draft.conflicts.push(`ενεργό παλιό ${legacy.id} ⇔ ανενεργή ταυτότητα ${id} (${maskIBAN(cleanIBAN(iban))})`);
    return;
  }
  draft.claimed.add(id);
  const patch = mergePatch(input, identity, legacy);
  if (Object.keys(patch).length > 0) draft.patches.set(id, patch);
  draft.roles.set(id, roleFromLegacy(input, legacy, id));
  if (legacy.id === id) {
    draft.report.push(line('convert', id, iban, 'ίδιο id — μόνο ρόλος'));
    return;
  }
  draft.supersedes.set(legacy.id, id);
  draft.report.push(line('merge', id, iban, `από ${legacy.id} · πεδία: ${Object.keys(patch).join(', ') || '—'}`));
}

function createdRecord(input: UnificationInput, legacy: RoleDocument): IdentityRecord {
  const { data } = legacy;
  const iban = cleanIBAN(String(data.iban));
  const bic = text(data.bankCode);
  return {
    id: legacy.id, bankName: text(data.bankName) ?? '', bankCode: bic === null ? null : cleanBIC(bic), iban,
    holderName: text(data.holderName), accountType: text(data.type) ?? 'checking', currency: text(data.currency) ?? 'EUR',
    isActive: data.isActive === true, isPrimary: false, notes: text(data.notes),
    ibanChecksumWarning: !validateIBAN(iban).valid, createdAt: text(data.createdAt) ?? input.now, updatedAt: input.now,
  };
}

function planCreate(input: UnificationInput, draft: Draft, legacy: RoleDocument): void {
  const record = createdRecord(input, legacy);
  const notes: string[] = [record.isActive ? 'ενεργός' : 'ανενεργός'];
  if (record.ibanChecksumWarning) notes.push('⚠️ IBAN χωρίς έγκυρο mod-97 — δεν τυπώνεται');
  if (record.bankCode !== null && bicAgreementWithIBAN(record.iban, record.bankCode) === 'mismatch') {
    notes.push('⚠️ BIC άλλης τράπεζας — μεταφέρεται ως έχει');
  }
  draft.creates.push({ record, companyId: input.companyId, createdBy: text(legacy.data.createdBy) ?? '' });
  draft.roles.set(record.id, roleFromLegacy(input, legacy, record.id));
  draft.report.push(line('create', record.id, record.iban, notes.join(' · ')));
}

// ============================================================================
// ΛΥΣΗ ΚΥΡΙΟΥ / ΠΡΟΕΠΙΛΟΓΗΣ / ΜΟΝΑΔΙΚΟΤΗΤΑΣ
// ============================================================================

/** Η ταυτότητα με τα πεδία συγχώνευσης που αφορούν την προβολή (δικαιούχος · BIC). */
function patchedRecord(record: IdentityRecord, patch: Readonly<Record<string, unknown>> | undefined): IdentityRecord {
  if (patch === undefined) return record;
  return {
    ...record,
    ...(typeof patch.holderName === 'string' && { holderName: patch.holderName }),
    ...(typeof patch.bankCode === 'string' && { bankCode: patch.bankCode }),
  };
}

/** Οι ταυτότητες μετά το σχέδιο (με τις αλλαγές συγχώνευσης). */
function finalIdentities(input: UnificationInput, draft: Draft): { record: IdentityRecord; createdAtMs: number }[] {
  const existing = input.identities.map((identity) => ({
    record: patchedRecord(identity.record, draft.patches.get(identity.record.id)),
    createdAtMs: identity.createdAtMs,
  }));
  return [...existing, ...draft.creates.map((create) => ({ record: create.record, createdAtMs: msOf(create.record.createdAt) }))];
}

function assertActiveIbansUnique(draft: Draft, identities: readonly { record: IdentityRecord }[]): void {
  const seen = new Map<string, string>();
  for (const { record } of identities.filter((identity) => identity.record.isActive)) {
    const iban = cleanIBAN(record.iban);
    const other = seen.get(iban);
    if (other !== undefined) draft.conflicts.push(`δύο ενεργοί με ίδιο IBAN: ${other} · ${record.id} (${maskIBAN(iban)})`);
    seen.set(iban, record.id);
  }
}

/** Ο ΕΝΑΣ κύριος της επαφής — ο λύτης του γραφέα· γράφονται μόνο οι διαφορές. */
function resolvePrimary(draft: Draft, identities: { record: IdentityRecord; createdAtMs: number }[]): IdentityRecord[] {
  const primaryId = resolvePrimaryAccount(
    identities.map(({ record, createdAtMs }) => ({ id: record.id, isActive: record.isActive, isPrimary: record.isPrimary, createdAtMs })),
    null,
  );
  const created = new Set(draft.creates.map((create) => create.record.id));
  return identities.map(({ record }) => {
    const isPrimary = record.id === primaryId;
    if (isPrimary !== record.isPrimary && !created.has(record.id)) {
      draft.patches.set(record.id, { ...draft.patches.get(record.id), isPrimary });
      draft.report.push(line('primary', record.id, record.iban, isPrimary ? 'γίνεται κύριος' : 'παύει να είναι κύριος'));
    }
    return { ...record, isPrimary };
  });
}

/** Η ΜΙΑ προεπιλογή τιμολογίων — ο λύτης του γραφέα ρόλου, πάνω στην προβολή μετά το σχέδιο. */
function resolveDefault(input: UnificationInput, draft: Draft, records: readonly IdentityRecord[]): InvoiceRole[] {
  const planned = new Set(draft.roles.keys());
  const roles: RoleDocument[] = [
    ...input.roles.filter((doc) => !planned.has(doc.id) && !draft.supersedes.has(doc.id) && !isLegacyAccountingDocument(doc.data)),
    ...[...draft.roles.values()].map((role) => ({ id: role.accountId, data: { ...role } })),
  ];
  const projected = projectCompanyBankAccounts({ ownerContactId: input.ownerContactId, identities: records, roles });
  const defaultId = resolveInvoiceDefault(projected, null);
  const sets = [...draft.roles.values()];
  for (const doc of roles.filter((candidate) => !planned.has(candidate.id))) {
    const role = invoiceRoleOf(doc, input.ownerContactId);
    if (role !== null && role.isDefaultForInvoices !== (role.accountId === defaultId)) sets.push(role);
  }
  return sets.map((role) => ({ ...role, isDefaultForInvoices: role.accountId === defaultId, updatedAt: input.now }));
}

// ============================================================================
// ΤΙΜΟΛΟΓΙΑ
// ============================================================================

/** Συμπλήρωση `accountId` σε παγωμένα — ταίρι IBAN σε ΑΚΡΙΒΩΣ μία ταυτότητα, αλλιώς σύγκρουση. */
function planInvoices(input: UnificationInput, draft: Draft, records: readonly IdentityRecord[]): UnificationPlan['invoicePatches'] {
  const patches = new Map<string, { accounts: FrozenInvoiceAccount[]; paymentAccountIds: string[] }>();
  for (const invoice of input.frozenInvoices) {
    if (invoice.accounts.every((account) => text(account.accountId) !== null)) continue;
    const accounts = invoice.accounts.map((account) => {
      if (text(account.accountId) !== null) return account;
      const matches = records.filter((record) => cleanIBAN(record.iban) === cleanIBAN(account.iban));
      if (matches.length !== 1) draft.conflicts.push(`τιμολόγιο ${invoice.id}: ${matches.length} ταίρια για ${maskIBAN(cleanIBAN(account.iban))}`);
      return { ...account, accountId: matches[0]?.id ?? null };
    });
    const paymentAccountIds = [...new Set(accounts.map((account) => text(account.accountId)).filter((id): id is string => id !== null))];
    patches.set(invoice.id, { accounts, paymentAccountIds });
    draft.report.push(line('invoice', invoice.id, invoice.accounts[0]?.iban ?? '', 'συμπλήρωση αναφοράς accountId'));
  }
  return patches;
}

// ============================================================================
// ΣΧΕΔΙΟ
// ============================================================================

/**
 * Τα παλιά πλήρη έγγραφα που δεν έχουν ήδη μεταφερθεί. Τα **αρχειοθετημένα** (διαγραφή με αναφορές, ADR-963
 * §4.5.1) μένουν όπου είναι: μεταφορά θα τα ξανάφερνε στη λίστα της επαφής.
 */
export function pendingLegacyDocuments(roles: readonly RoleDocument[]): RoleDocument[] {
  return roles.filter((doc) =>
    isLegacyAccountingDocument(doc.data) && text(doc.data.supersededBy) === null && !isArchivedBankAccount(doc.data));
}

export function planBankAccountUnification(input: UnificationInput): UnificationPlan {
  const draft: Draft = {
    creates: [], patches: new Map(), roles: new Map(), supersedes: new Map(), report: [], conflicts: [], claimed: new Set(),
  };
  const legacyDocs = [...pendingLegacyDocuments(input.roles)].sort((a, b) => Number(b.data.isActive === true) - Number(a.data.isActive === true));
  for (const legacy of legacyDocs) {
    const identity = matchIdentity(input, legacy, draft.claimed);
    if (identity) planMerge(input, draft, legacy, identity);
    else planCreate(input, draft, legacy);
  }
  const identities = finalIdentities(input, draft);
  assertActiveIbansUnique(draft, identities);
  const records = resolvePrimary(draft, identities);
  const roleSets = legacyDocs.length > 0 ? resolveDefault(input, draft, records) : [];
  const invoicePatches = planInvoices(input, draft, records);
  const creates = draft.creates.map((create) => ({ ...create, record: records.find((r) => r.id === create.record.id) ?? create.record }));
  return {
    identityCreates: creates, identityPatches: draft.patches, roleSets, supersedes: draft.supersedes,
    invoicePatches, report: draft.report, conflicts: draft.conflicts,
  };
}

/** Σχέδιο χωρίς καμία γραφή; (δεύτερη εκτέλεση ⇒ `true`) */
export function isEmptyPlan(plan: UnificationPlan): boolean {
  return plan.identityCreates.length === 0 && plan.identityPatches.size === 0 && plan.roleSets.length === 0
    && plan.supersedes.size === 0 && plan.invoicePatches.size === 0;
}
