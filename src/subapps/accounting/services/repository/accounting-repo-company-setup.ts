/**
 * @fileoverview Accounting Repository — Company Setup (M-001): **ΜΙΑ συναλλαγή — ανάγνωση → μάσκα →
 *   γραφή → ίχνος** (ADR-841 §7 Α23 Φ3.2 Γ3 · ADR-439 · ADR-440 · ADR-256).
 *
 * 🔴 Ως τις 2026-09-15: `get`, μετά `set(ολόκληρο)` χωρίς συναλλαγή, και ίχνος **μετά** και **έξω**
 * από τη γραφή. Μια μπαγιάτικη οθόνη ξανάγραφε σιωπηλά επωνυμία που είχε υιοθετηθεί στο μεταξύ, και
 * η διαδρομή έκρινε τις συνέπειες από **δεύτερη** ανάγνωση.
 *
 * 🔑 Τώρα (Firestore: read-modify-write **μόνο** μέσα σε συναλλαγή):
 * - το αποθηκευμένο διαβάζεται με `transaction.get` ⇒ ταυτόχρονη γραφή ⇒ το σώμα **ξανατρέχει**·
 * - γράφονται **μόνο** τα πεδία της μάσκας (`mergeProfileFields` — Figma · AIP-134 · Protobuf `oneof`)·
 * - το ίχνος (`auditOf`) μπαίνει στην **ίδια** συναλλαγή — αλλαγή χωρίς ίχνος είναι αδύνατη·
 * - τίποτα δεν άλλαξε ⇒ **καμία** γραφή (ιδεμποτής: ούτε `updatedAt`, ούτε ίχνος).
 *
 * ⚠️ Το σώμα μπορεί να τρέξει **πολλές** φορές: μόνο αναγνώσεις/γραφές της συναλλαγής και καθαρές
 * συναρτήσεις. Οι συνέπειες (βιτρίνα, αγγελίες) ανήκουν στον καλούντα, **μετά** το commit.
 *
 * 🔑 ADR-964 — το προφίλ που **διαβάζεται** είναι ρόλος ⨝ ταυτότητα (`readCompanyProfileRecord`): επωνυμία,
 * ΑΦΜ, ΔΟΥ, ΓΕΜΗ, έδρα, επικοινωνία και ΚΑΔ έρχονται από την επαφή της εταιρείας. Το προφίλ που **γράφεται**
 * είναι μόνο ο ρόλος (`CompanyRole`)· τα παλιά πεδία ταυτότητας του εγγράφου περνούν αυτούσια από τη
 * συγχώνευση — κανείς δεν τα γράφει, κανείς δεν τα σβήνει.
 *
 * ⚖️ GDPR: άρθ. 6(1)(β) — πράξη του κατόχου στο δικό του προφίλ · ίχνος 6(1)(γ) (ΚΦΔ) + 5(2) ·
 * 5(1)(γ) — γράφεται μόνο ό,τι άλλαξε.
 */

import type { Firestore, Transaction } from 'firebase-admin/firestore';

import { safeFirestoreOperation } from '@/lib/firebaseAdmin';
import { COLLECTIONS } from '@/config/firestore-collections';

import { readCompanyProfileRecord, type CompanyProfileRecord } from '@/server/company/company-profile-record.server';

import type { CompanyIdentityView, CompanyProfile, CompanyRole, CompanySetupInput, CompanySetupView } from '../../types/company';
import { LEGACY_DEFAULT_ENTITY_TYPE } from '../../types/entity';
import type { TenantContext } from '../../types/common';
import type { CompanySetupSaveOptions, CompanySetupSaveResult } from '../../types/interfaces';
import { storedBusinessStart } from '../setup/business-start';
import { changedProfileFields, mergeProfileFields } from '../setup/company-profile-field-mask';

import { appendAuditEntryInTransaction } from './accounting-repo-audit';
import { isoNow, sanitizeForFirestore } from './firestore-helpers';

/** Πίνακες προσώπων του προφίλ που κουβαλούσαν το αποσυρμένο `isFirstFiveYears`. */
const PERSON_ARRAY_KEYS = ['partners', 'members', 'shareholders'] as const;

/**
 * Το αποσυρμένο `isFirstFiveYears` (checkbox ανά πρόσωπο, ADR-ACC-023 §2) πέφτει στην ανάγνωση: η μείωση
 * προκαταβολής υπολογίζεται πλέον από το `businessStart` της επιχείρησης — και ό,τι διαβάζεται, ξαναγράφεται.
 */
function withoutRetiredPersonFields(raw: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = { ...raw };
  for (const key of PERSON_ARRAY_KEYS) {
    const people = raw[key];
    if (!Array.isArray(people)) continue;
    cleaned[key] = people.map((person: unknown) => {
      if (typeof person !== 'object' || person === null) return person;
      const { isFirstFiveYears: _retired, ...rest } = person as Record<string, unknown>;
      return rest;
    });
  }
  return cleaned;
}

/**
 * Ο ΕΝΑΣ κανονικοποιητής του **αποθηκευμένου ρόλου**: έγγραφο χωρίς `entityType` ⇒ ατομική (ADR-841 Α23)·
 * χωρίς/άκυρο `businessStart` ⇒ `null`· αποσυρμένα πεδία προσώπων ⇒ εκτός.
 */
function companyRoleOf(raw: Record<string, unknown>): CompanyRole {
  const role = {
    ...withoutRetiredPersonFields(raw),
    entityType: raw.entityType || LEGACY_DEFAULT_ENTITY_TYPE,
    businessStart: storedBusinessStart(raw.businessStart),
  };
  return role as unknown as CompanyRole;
}

function profileRefOf(db: Firestore, tenant: TenantContext) {
  return db.collection(COLLECTIONS.ACCOUNTING_SETTINGS).doc(tenant.companyId);
}

/**
 * Το προφίλ = ο αποθηκευμένος ρόλος **με την ταυτότητα της επαφής από πάνω** (ADR-964). Χωρίς αποθηκευμένο
 * ρόλο ⇒ `null`: η Ρύθμιση δεν έχει γίνει ακόμη (η ταυτότητα μόνη της δεν είναι προφίλ λογιστικού).
 */
function identityViewOf(record: CompanyProfileRecord): CompanyIdentityView {
  return { ...record.identity, identitySource: record.identitySource, selfContactId: record.selfContactId };
}

function profileOf(record: CompanyProfileRecord): CompanyProfile | null {
  if (record.stored === null) return null;
  return { ...companyRoleOf(record.stored), ...identityViewOf(record) } as CompanyProfile;
}

export async function getCompanySetup(tenant: TenantContext): Promise<CompanyProfile | null> {
  return safeFirestoreOperation(async (db) => profileOf(await readCompanyProfileRecord(db, tenant.companyId)), null);
}

/**
 * Η οθόνη της Ρύθμισης (ADR-964): ο ρόλος **και** η ταυτότητα, από **μία** ανάγνωση. Η ταυτότητα υπάρχει και
 * χωρίς αποθηκευμένο ρόλο — ένας χώρος με επαφή αλλά χωρίς ρύθμιση λογιστικού βλέπει ήδη τα στοιχεία του.
 * Αποτυχία ανάγνωσης **πετά** (καμία ψευδής «κενή» ταυτότητα).
 */
export async function getCompanySetupView(db: Firestore, tenant: TenantContext): Promise<CompanySetupView> {
  const record = await readCompanyProfileRecord(db, tenant.companyId);
  return { profile: profileOf(record), identity: identityViewOf(record) };
}

/** Ίδιο περιεχόμενο **και** ήδη σφραγισμένο για τον οργανισμό ⇒ τίποτα να γραφτεί. */
function isUnchanged(
  stored: Record<string, unknown> | null,
  before: CompanyRole | null,
  merged: CompanySetupInput,
  tenant: TenantContext,
): before is CompanyRole {
  return before !== null
    && stored?.companyId === tenant.companyId
    && changedProfileFields(before, merged).length === 0;
}

/** Σφραγίδες του διακομιστή — ο πελάτης δεν τις γράφει ποτέ. */
function stampedRole(merged: CompanySetupInput, before: CompanyRole | null, tenant: TenantContext): CompanyRole {
  const now = isoNow();
  return companyRoleOf({ ...merged, companyId: tenant.companyId, createdAt: before?.createdAt ?? now, updatedAt: now });
}

async function writeCompanySetup(
  db: Firestore,
  transaction: Transaction,
  tenant: TenantContext,
  data: CompanySetupInput,
  options: CompanySetupSaveOptions,
): Promise<CompanySetupSaveResult> {
  const ref = profileRefOf(db, tenant);
  const snap = await transaction.get(ref);
  const stored = snap.exists ? (snap.data() as Record<string, unknown>) : null;
  const before = stored === null ? null : companyRoleOf(stored);
  const merged = mergeProfileFields(before, data, options.fields);
  if (isUnchanged(stored, before, merged, tenant)) return { before, after: before };

  const after = stampedRole(merged, before, tenant);
  transaction.set(ref, sanitizeForFirestore({ ...after }));
  for (const entry of options.auditOf?.(before, after) ?? []) {
    appendAuditEntryInTransaction(db, transaction, tenant, entry);
  }
  return { before, after };
}

/** Αποτυχία **πετά**: μια αποθήκευση δεν προσποιείται ποτέ επιτυχία (κανένα fallback). */
export async function saveCompanySetup(
  tenant: TenantContext,
  data: CompanySetupInput,
  options: CompanySetupSaveOptions = {},
): Promise<CompanySetupSaveResult> {
  return safeFirestoreOperation((db) =>
    db.runTransaction((transaction) => writeCompanySetup(db, transaction, tenant, data, options)),
  );
}
