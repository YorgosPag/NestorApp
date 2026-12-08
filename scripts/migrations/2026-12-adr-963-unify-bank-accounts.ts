/**
 * =============================================================================
 * ΜΕΤΑΦΟΡΑ ADR-963 §6 — ενιαίοι τραπεζικοί λογαριασμοί (ταυτότητα στην επαφή του χώρου + ρόλος στο Λογιστικό)
 * =============================================================================
 *
 * Η **απόφαση** ζει καθαρή στο `src/server/banking/bank-account-unification-migration.ts` (jest)· εδώ μόνο
 * αναγνώσεις, αντίγραφο ασφαλείας, γραφές και αναφορά.
 *
 * ┌─ ΣΥΜΒΟΛΑΙΟ ────────────────────────────────────────────────────────────────┐
 * │ 👁️  ΞΗΡΟ ΤΡΕΞΙΜΟ εξ ορισμού· γράφει ΜΟΝΟ με --execute.                    │
 * │ ⛔ Το --execute τρέχει ΜΟΝΟ με ρητή εντολή Giorgio.                         │
 * │ 🔒 Αναγνώσεις + κρίση + γραφές σε ΜΙΑ συναλλαγή ανά χώρο (καμία ενδιάμεση   │
 * │    αλλαγή από την οθόνη δεν χάνεται)· ξηρό ⇒ συναλλαγή μόνο ανάγνωσης.     │
 * │ 💾 Αντίγραφο JSON ΕΞΩ από το repo πριν από οτιδήποτε (εκεί μόνο ολόκληρα    │
 * │    IBAN)· σε log/αναφορά ΜΟΝΟ `maskIBAN`.                                   │
 * │ ⛔ Σύγκρουση ⇒ ο χώρος παραλείπεται ολόκληρος, χωρίς καμία γραφή.          │
 * │ 🔁 Ιδεμποτία από την κατάσταση: μετά το --execute ξαναχτίζεται το σχέδιο και │
 * │    πρέπει να είναι ΑΔΕΙΟ — αλλιώς αποτυχία.                                 │
 * │ Αγγίζει ΜΟΝΟ: λογαριασμούς της επαφής του χώρου · ρόλους Λογιστικού του     │
 * │ χώρου · `accountId`/`paymentAccountIds` παγωμένων τιμολογίων.              │
 * └────────────────────────────────────────────────────────────────────────────┘
 *
 * USAGE:
 * ```bash
 * npx cross-env NODE_OPTIONS=--conditions=react-server tsx scripts/migrations/2026-12-adr-963-unify-bank-accounts.ts --company comp_…
 * npx cross-env NODE_OPTIONS=--conditions=react-server tsx scripts/migrations/2026-12-adr-963-unify-bank-accounts.ts --company comp_… --execute
 * ```
 * Προαιρετικά `--backup-dir <φάκελος>` (προεπιλογή `~/nestor-backups/adr-963`).
 *
 * @see ADR-963 §6 · §9
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import type { Firestore as AdminFirestore, Transaction } from 'firebase-admin/firestore';

import type { FrozenInvoice, IdentityCreate, UnificationPlan } from '@/server/banking/bank-account-unification-migration';

import { applyEnvLocal } from '../_shared/loadEnvLocal';

// ⚠️ ΠΡΙΝ από κάθε άλλη φόρτωση: τα ονόματα συλλογών και ο Admin SDK διαβάζουν `process.env` όταν φορτώνονται.
applyEnvLocal();

const ARGS = process.argv.slice(2);
const EXECUTE = ARGS.includes('--execute');
const argValue = (flag: string): string | null => (ARGS.includes(flag) ? ARGS[ARGS.indexOf(flag) + 1] ?? null : null);
const COMPANY_ID = argValue('--company') ?? '';
const BACKUP_DIR = resolve(argValue('--backup-dir') ?? join(homedir(), 'nestor-backups', 'adr-963'));

async function loadDeps() {
  const [collections, adminSdk, firestore, planner, identityTx, roleTx, invoiceSchemas] = await Promise.all([
    import('@/config/firestore-collections'),
    import('@/lib/firebaseAdmin'),
    import('firebase-admin/firestore'),
    import('@/server/banking/bank-account-unification-migration'),
    import('@/server/banking/bank-account-identity-tx.server'),
    import('@/server/banking/bank-account-invoice-role.server'),
    import('@/app/api/accounting/invoices/invoice-schemas'),
  ]);
  return {
    COLLECTIONS: collections.COLLECTIONS,
    db: adminSdk.getAdminFirestore() as AdminFirestore,
    Timestamp: firestore.Timestamp,
    FieldValue: firestore.FieldValue,
    planner, identityTx, roleTx,
    IMMUTABLE_STATUSES: invoiceSchemas.IMMUTABLE_STATUSES as ReadonlySet<string>,
  };
}

type Deps = Awaited<ReturnType<typeof loadDeps>>;

// ============================================================================
// ΑΝΑΓΝΩΣΕΙΣ
// ============================================================================

const invoicesQuery = (deps: Deps, companyId: string) =>
  deps.db.collection(deps.COLLECTIONS.ACCOUNTING_INVOICES).where('companyId', '==', companyId);

/** Παγωμένα τιμολόγια με λογαριασμούς πληρωμής — τα μόνα που μπορεί να χρειάζονται αναφορά `accountId`. */
async function readFrozenInvoices(deps: Deps, tx: Transaction, companyId: string): Promise<FrozenInvoice[]> {
  const snap = await tx.get(invoicesQuery(deps, companyId));
  return snap.docs.flatMap((doc) => {
    const data = doc.data();
    const status: unknown = data.mydata?.status;
    const accounts: unknown = data.issuer?.bankAccounts;
    if (typeof status !== 'string' || !deps.IMMUTABLE_STATUSES.has(status)) return [];
    if (!Array.isArray(accounts) || accounts.length === 0) return [];
    return [{ id: doc.id, accounts: accounts as FrozenInvoice['accounts'] }];
  });
}

/** Όλες οι αναγνώσεις της συναλλαγής + το σχέδιο. */
async function planInTx(deps: Deps, tx: Transaction, companyId: string) {
  const ownerContactId = await deps.roleTx.readSelfContactIdInTx(deps.db, tx, companyId);
  const roles = await deps.roleTx.readRoleDocumentsInTx(deps.db, tx, companyId);
  const stored = await deps.identityTx.readOwnerAccounts(deps.db, tx, { companyId, contactId: ownerContactId });
  const frozenInvoices = await readFrozenInvoices(deps, tx, companyId);
  const plan = deps.planner.planBankAccountUnification({
    companyId, ownerContactId, roles, frozenInvoices, now: new Date().toISOString(),
    identities: stored.map((account) => ({ record: account.record, raw: account.raw, createdAtMs: account.createdAtMs })),
  });
  return { ownerContactId, plan };
}

// ============================================================================
// ΑΝΤΙΓΡΑΦΟ ΑΣΦΑΛΕΙΑΣ (εκτός repo — τα ΜΟΝΑ ολόκληρα IBAN)
// ============================================================================

async function writeBackup(deps: Deps, companyId: string): Promise<string> {
  const company = (await deps.db.collection(deps.COLLECTIONS.COMPANIES).doc(companyId).get()).data();
  const ownerContactId: unknown = company?.selfContact?.contactId;
  const roles = await deps.db.collection(deps.COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS).where('companyId', '==', companyId).get();
  const identities = typeof ownerContactId === 'string'
    ? (await deps.identityTx.ownerAccountsCollection(deps.db, ownerContactId).get()).docs : [];
  const invoices = await invoicesQuery(deps, companyId).get();
  const backup = {
    adr: 'ADR-963 §6', companyId, ownerContactId: ownerContactId ?? null, takenAt: new Date().toISOString(),
    roles: roles.docs.map((doc) => ({ id: doc.id, data: doc.data() })),
    identities: identities.map((doc) => ({ id: doc.id, data: doc.data() })),
    invoices: invoices.docs.map((doc) => ({
      id: doc.id, issuer: doc.data().issuer ?? null, mydata: doc.data().mydata ?? null,
      paymentAccountIds: doc.data().paymentAccountIds ?? null,
    })),
  };
  mkdirSync(BACKUP_DIR, { recursive: true });
  const file = join(BACKUP_DIR, `${companyId}_${backup.takenAt.replace(/[:.]/g, '-')}.json`);
  writeFileSync(file, JSON.stringify(backup, null, 2), 'utf-8');
  return file;
}

// ============================================================================
// ΓΡΑΦΕΣ (μόνο --execute, μέσα στη συναλλαγή, ΜΕΤΑ από όλες τις αναγνώσεις)
// ============================================================================

function identityDocumentOf(deps: Deps, create: IdentityCreate): Record<string, unknown> {
  const { record } = create;
  const created = Date.parse(record.createdAt);
  return {
    bankName: record.bankName, bankCode: record.bankCode, iban: record.iban, ibanNormalized: record.iban,
    accountNumber: null, branch: null, accountType: record.accountType, currency: record.currency,
    isPrimary: record.isPrimary, holderName: record.holderName, notes: record.notes,
    ibanChecksumWarning: record.ibanChecksumWarning || null, isActive: record.isActive,
    companyId: create.companyId, createdBy: create.createdBy,
    createdAt: Number.isFinite(created) ? deps.Timestamp.fromMillis(created) : deps.FieldValue.serverTimestamp(),
    updatedAt: deps.FieldValue.serverTimestamp(),
  };
}

function applyPlan(deps: Deps, tx: Transaction, ownerContactId: string, plan: UnificationPlan): void {
  const accounts = deps.identityTx.ownerAccountsCollection(deps.db, ownerContactId);
  const now = deps.FieldValue.serverTimestamp();
  for (const create of plan.identityCreates) tx.create(accounts.doc(create.record.id), identityDocumentOf(deps, create));
  for (const [id, patch] of plan.identityPatches) tx.update(accounts.doc(id), { ...patch, updatedAt: now });
  for (const role of plan.roleSets) tx.set(deps.roleTx.invoiceRoleRef(deps.db, role.accountId), { ...role });
  for (const [legacyId, targetId] of plan.supersedes) {
    tx.update(deps.roleTx.invoiceRoleRef(deps.db, legacyId), {
      supersededBy: targetId, isActive: false, showOnInvoices: false, isDefaultForInvoices: false, updatedAt: new Date().toISOString(),
    });
  }
  const invoices = deps.db.collection(deps.COLLECTIONS.ACCOUNTING_INVOICES);
  for (const [id, patch] of plan.invoicePatches) {
    tx.update(invoices.doc(id), { 'issuer.bankAccounts': patch.accounts, paymentAccountIds: patch.paymentAccountIds });
  }
}

// ============================================================================
// ΑΝΑΦΟΡΑ
// ============================================================================

const ACTION_LABEL: Record<UnificationPlan['report'][number]['action'], string> = {
  create: '➕ θα δημιουργηθεί', merge: '🔗 θα συγχωνευθεί', convert: '🔁 θα γίνει ρόλος',
  primary: '⭐ κύριος', invoice: '🧾 τιμολόγιο',
};

function printPlan(plan: UnificationPlan): void {
  for (const row of plan.report) console.log(`   ${ACTION_LABEL[row.action]} · ${row.accountId} · ${row.iban} · ${row.note}`);
  const defaults = plan.roleSets.filter((role) => role.isDefaultForInvoices).map((role) => role.accountId);
  console.log(`   ρόλοι: ${plan.roleSets.length} · προεπιλογή τιμολογίων: ${defaults.join(', ') || '—'}`);
  console.log(`   ταυτότητες: +${plan.identityCreates.length} νέες · ${plan.identityPatches.size} αλλαγές · ` +
    `παλιά σημαδεμένα: ${plan.supersedes.size} · τιμολόγια: ${plan.invoicePatches.size}`);
  for (const conflict of plan.conflicts) console.log(`   ⛔ ${conflict}`);
}

// ============================================================================
// ΚΥΡΙΟ
// ============================================================================

async function runCompany(deps: Deps, companyId: string): Promise<number> {
  console.log(`   💾 αντίγραφο: ${await writeBackup(deps, companyId)}`);
  const outcome = await deps.db.runTransaction(async (tx) => {
    const { ownerContactId, plan } = await planInTx(deps, tx, companyId);
    if (EXECUTE && plan.conflicts.length === 0) applyPlan(deps, tx, ownerContactId, plan);
    return plan;
  }, { readOnly: !EXECUTE });
  printPlan(outcome);
  if (outcome.conflicts.length > 0) {
    console.log('   ⛔ ο χώρος ΠΑΡΑΛΕΙΦΘΗΚΕ — καμία γραφή');
    return 1;
  }
  if (!EXECUTE) return 0;
  const second = await deps.db.runTransaction((tx) => planInTx(deps, tx, companyId), { readOnly: true });
  const clean = deps.planner.isEmptyPlan(second.plan);
  console.log(clean ? '   ✅ επαλήθευση: δεύτερο σχέδιο ΑΔΕΙΟ' : '   ❌ επαλήθευση: το δεύτερο σχέδιο ΔΕΝ είναι άδειο');
  return clean ? 0 : 1;
}

async function main(): Promise<void> {
  if (!COMPANY_ID.startsWith('comp_')) {
    console.error('❌ Δώσε --company comp_…');
    process.exit(1);
  }
  const deps = await loadDeps();
  console.log('\n🏦 Ενιαίοι τραπεζικοί λογαριασμοί — ADR-963 §6');
  console.log(`   χώρος: ${COMPANY_ID} · τρόπος: ${EXECUTE ? '✍️  ΕΓΓΡΑΦΗ (--execute)' : '👁️  ΞΗΡΟ ΤΡΕΞΙΜΟ'}`);
  try {
    const code = await runCompany(deps, COMPANY_ID);
    if (!EXECUTE) console.log('\n   (χωρίς γραφή — το --execute τρέχει ΜΟΝΟ με εντολή Giorgio)');
    process.exit(code);
  } catch (error) {
    // ΜΟΝΟ το όνομα: μηνύματα αρνήσεων κουβαλούν IBAN (π.χ. `DuplicateBankAccountError`) — ποτέ σε log.
    console.error(`❌ ${error instanceof Error ? error.name : 'άγνωστο σφάλμα'}`);
    process.exit(1);
  }
}

void main();
