import 'server-only';

/**
 * @fileoverview **Ο ΕΝΑΣ γραφέας του δεσμού «χώρος ↔ επαφή»** — `companies/{companyId}.selfContact` (ADR-951).
 * @module server/company/self-contact-store.server
 * @related types/company-self-contact · lib/company/self-contact-ref · server/company/brand-logo-store.server
 *
 * Τρεις πράξεις, όλες εδώ (CHECK της ADR-951: κανείς άλλος δεν γράφει το πεδίο):
 * - **σύνδεση** υπάρχουσας επαφής — προαιρετικά με «η εικόνα της επαφής γίνεται λογότυπο του χώρου», που περνά από
 *   τον ΕΝΑ γραφέα λογοτύπου σε δύο βήματα (ADR-951 §4.4): `stageBrandLogo` (κανονικοποίηση, αμετάβλητο asset) έξω
 *   από τη συναλλαγή, και `prepareBrandLogoSwap`/`writeBrandLogoSwap` **μέσα** στη συναλλαγή του δεσμού ⇒ λογότυπο
 *   **και** δεσμός ή τίποτα (πριν: δύο συναλλαγές — σε συναγωνισμό άλλαζε λογότυπο χωρίς δεσμό)·
 * - **δημιουργία** επαφής από τα στοιχεία του χώρου (μοτίβο Odoo `res.company.create` → partner) — επαφή **και**
 *   δεσμός στην **ίδια** συναλλαγή: ποτέ επαφή-ορφανή, ποτέ δεσμός σε επαφή που δεν γράφτηκε. Αν άλλη επαφή του
 *   χώρου έχει ήδη το ΑΦΜ του προφίλ (και αρχειοθετημένη — μοτίβο Odoo· στον κάδο όχι, ADR-944 §9.7), κρίνει ο
 *   ΕΝΑΣ κανόνας `decideVatDuplicate` (ADR-944 §9): `confirm` ⇒ άρνηση `tax-id-taken` με τους κατόχους, εκτός αν ο
 *   άνθρωπος τους είδε και επιβεβαίωσε ρητά· `block` ⇒ άρνηση πάντα. Ο έλεγχος γίνεται **μέσα** στη συναλλαγή·
 * - **αποσύνδεση** — μόνο ο δεσμός· η επαφή μένει ως έχει.
 *
 * 🔑 **Ιδεμποτία εκ κατασκευής**: σύνδεση με την ήδη συνδεδεμένη επαφή ⇒ τίποτα να γραφτεί.
 * 🔑 Κάθε κρίση επαναλαμβάνεται **μέσα** στη συναλλαγή: ο προέλεγχος πριν το λογότυπο υπάρχει μόνο για να μην αλλάξει
 *    λογότυπο μια σύνδεση που ήδη ξέρουμε ότι θα αρνηθεί.
 */

import { COLLECTIONS } from '@/config/firestore-collections';
import { ENTITY_TYPES } from '@/config/domain-constants';
import { performerId, type AuditPerformer } from '@/lib/audit/audit-performer';
import { ownedOrNull } from '@/lib/auth/tenant-ownership';
import { SELF_CONTACT_FIELD, selfContactOf } from '@/lib/company/self-contact-ref';
import { nowISO } from '@/lib/date-local';
import { FieldValue, getAdminFirestore } from '@/lib/firebaseAdmin';
import { createModuleLogger } from '@/lib/telemetry';
import { decideVatDuplicate } from '@/lib/contacts/contact-identifier-duplicate-policy';
import { normalizeVat } from '@/lib/validation/greek-vat-number';
import { findContactVatHolders, transactionQueryReader, type ContactVatHolder } from '@/server/lib/contact-vat-holders.server';
import { auditActorOf, performerStamp, resolvePerformer, type ResolvedPerformer } from '@/server/lib/performer-stamp';
import { buildContactDocument } from '@/services/ai-pipeline/shared/contact-document-builder';
import { readCompanyContactDeclaration, readCompanyTaxDeclaration } from '@/services/company/company-legal-identity';
import { recordAccountContactBirth } from '@/services/contact/account-contact-resolver';
import { isInactiveContact } from '@/services/contact/platform-company-contact-resolver';
import { generateContactId } from '@/services/enterprise-id-convenience';
import { EntityAuditService } from '@/services/entity-audit.service';
import type { CompanyBrandLogo } from '@/types/company-brand';
import type {
  SelfContactLogoChoice,
  SelfContactRefusal,
  SelfContactTaxIdHolder,
  WorkspaceSelfContact,
} from '@/types/company-self-contact';
import {
  brandLogoAfter,
  brandLogoChangeOf,
  prepareBrandLogoSwap,
  recordBrandLogoChange,
  stageBrandLogo,
  writeBrandLogoSwap,
  type BrandLogoChange,
} from './brand-logo-store.server';
import { readContactImageBytes } from './contact-image-bytes.server';

const logger = createModuleLogger('SelfContactStore');

export type SelfContactWriteOutcome =
  | { readonly kind: 'linked'; readonly selfContact: WorkspaceSelfContact }
  | { readonly kind: 'unlinked' }
  | { readonly kind: 'refused'; readonly refusal: SelfContactRefusal }
  /** Άλλη επαφή έχει ήδη το ΑΦΜ του προφίλ — καμία εγγραφή· οι κάτοχοι, για να προσφέρει η οθόνη σύνδεση. */
  | { readonly kind: 'tax-id-taken'; readonly holders: readonly SelfContactTaxIdHolder[] }
  /** Το έγγραφο του χώρου δεν υπάρχει. */
  | { readonly kind: 'absent' }
  /** Το προφίλ δεν διαβάστηκε (βλάβη) — ποτέ άρνηση «χωρίς επωνυμία» για δεδομένα που δεν είδαμε. */
  | { readonly kind: 'unavailable' };

type Data = FirebaseFirestore.DocumentData | undefined;

const companyRef = (companyId: string) => getAdminFirestore().collection(COLLECTIONS.COMPANIES).doc(companyId);
const contactRef = (contactId: string) => getAdminFirestore().collection(COLLECTIONS.CONTACTS).doc(contactId);

/**
 * Η μία κρίση «μπορεί αυτή η επαφή να είναι ο χώρος;» — ίδια στον προέλεγχο και στη συναλλαγή.
 * 🔑 Ξένη επαφή ≡ ανύπαρκτη (`ownedOrNull`, ADR-951 §4.11.3): ίδια άρνηση, η απόπειρα μόνο στο log· κενό/απόν
 *    `companyId` δεν ανήκει σε κανέναν (ADR-742 §4).
 */
function contactRefusalOf(companyId: string, contactId: string, exists: boolean, data: Data): SelfContactRefusal | null {
  const owned = ownedOrNull(exists ? data : null, companyId, { resource: 'contact', resourceId: contactId, path: 'self-contact' });
  if (owned === null) return 'contact-not-found';
  if (owned.type !== 'company') return 'not-a-company';
  if (isInactiveContact(owned)) return 'contact-inactive';
  return null;
}

/** «Ο χώρος δείχνει ήδη ΑΛΛΗ επαφή;» — ίδια επαφή ⇒ όχι άρνηση (ιδεμποτία). */
function linkRefusalOf(company: Data, contactId: string): SelfContactRefusal | null {
  const current = selfContactOf(company);
  return current !== null && current.contactId !== contactId ? 'already-linked' : null;
}

/** Η γραμμή Ιστορικού στον χώρο. Αποτυχία Ιστορικού δεν ακυρώνει την αλλαγή (ADR-195). */
async function recordSelfContactChange(
  companyId: string, previous: string | null, next: string | null, actor: ResolvedPerformer,
): Promise<void> {
  try {
    await EntityAuditService.recordChange({
      entityType: ENTITY_TYPES.COMPANY,
      entityId: companyId,
      entityName: null,
      action: 'updated',
      changes: [{ field: SELF_CONTACT_FIELD, oldValue: previous, newValue: next, label: SELF_CONTACT_FIELD }],
      ...auditActorOf(actor),
      companyId,
    });
  } catch (error) {
    logger.warn('Self-contact audit failed', { companyId, error: error instanceof Error ? error.message : String(error) });
  }
}

/**
 * Προέλεγχος εκτός συναλλαγής — για να μη γραφτεί asset λογοτύπου για σύνδεση που θα αρνηθεί, και για την
 * προεπισκόπηση (`self-contact-logo-preview.server`): η ΙΔΙΑ κρίση, ώστε η οθόνη να μη δείχνει επιλογή που θα αρνηθεί.
 */
export type LinkPrecheck =
  | { readonly passed: true; readonly contact: Data }
  | { readonly passed: false; readonly outcome: SelfContactWriteOutcome };

export async function precheckLink(companyId: string, contactId: string): Promise<LinkPrecheck> {
  const [company, contact] = await Promise.all([companyRef(companyId).get(), contactRef(contactId).get()]);
  if (!company.exists) return { passed: false, outcome: { kind: 'absent' } };
  const refusal = contactRefusalOf(companyId, contactId, contact.exists, contact.data()) ?? linkRefusalOf(company.data(), contactId);
  if (refusal !== null) return { passed: false, outcome: { kind: 'refused', refusal } };
  return { passed: true, contact: contact.data() };
}

/**
 * «Η εικόνα της επαφής γίνεται λογότυπο του χώρου» — **βήμα 1** του ΕΝΟΣ γραφέα λογοτύπου: το asset, όχι ο δείκτης.
 * `change: null` ⇒ ίδια bytes με το τρέχον λογότυπο: τίποτα να αλλάξει (ιδεμποτία).
 */
async function stageContactImage(
  companyId: string, contact: Data, performer: AuditPerformer,
): Promise<{ readonly change: BrandLogoChange | null } | { readonly outcome: SelfContactWriteOutcome }> {
  const imageUrl = typeof contact?.logoURL === 'string' ? contact.logoURL.trim() : '';
  const bytes = imageUrl === '' ? null : await readContactImageBytes(imageUrl, companyId);
  if (bytes === null) return { outcome: { kind: 'refused', refusal: 'contact-image-unavailable' } };
  const staged = await stageBrandLogo(companyId, bytes, performer);
  if (staged.kind === 'refused') return { outcome: { kind: 'refused', refusal: 'contact-image-refused' } };
  if (staged.kind === 'absent') return { outcome: { kind: 'absent' } };
  return { change: brandLogoChangeOf(staged, 'contact-image') };
}

interface LinkWrite {
  readonly outcome: SelfContactWriteOutcome;
  readonly previous: string | null;
  readonly changed: boolean;
  /** Το λογότυπο άλλαξε στην ίδια συναλλαγή — το προηγούμενο, για το Ιστορικό. */
  readonly logo: { readonly previous: CompanyBrandLogo | null } | null;
}

const unchangedLink = (outcome: SelfContactWriteOutcome, previous: string | null = null): LinkWrite =>
  ({ outcome, previous, changed: false, logo: null });

/**
 * Ο δεσμός — και το λογότυπο, αν ζητήθηκε — σε **μία** συναλλαγή, με όλες τις κρίσεις ξανά. Οι αναγνώσεις (χώρος ·
 * επαφή · έκδοση του τρέχοντος λογοτύπου) προηγούνται κάθε εγγραφής· ο χώρος γράφεται με ΕΝΑ `update`.
 */
async function writeLink(
  companyId: string, contactId: string, actor: ResolvedPerformer, logoChange: BrandLogoChange | null,
): Promise<LinkWrite> {
  return getAdminFirestore().runTransaction(async (tx): Promise<LinkWrite> => {
    const [company, contact] = await Promise.all([tx.get(companyRef(companyId)), tx.get(contactRef(contactId))]);
    if (!company.exists) return unchangedLink({ kind: 'absent' });
    const refusal = contactRefusalOf(companyId, contactId, contact.exists, contact.data()) ?? linkRefusalOf(company.data(), contactId);
    if (refusal !== null) return unchangedLink({ kind: 'refused', refusal });
    // Ήδη συνδεδεμένη (η ΙΔΙΑ — την άλλη την αρνήθηκε το `linkRefusalOf`): ο δεσμός μένει ως έχει, αλλά η επιλογή
    // εικόνας **ισχύει** (ADR-951 §4.8 — «Χρήση ως λογότυπο του χώρου» από τη σελίδα της επαφής). Χωρίς αλλαγή
    // λογοτύπου ⇒ τίποτα να γραφτεί (ιδεμποτία).
    const current = selfContactOf(company.data());
    if (current !== null && logoChange === null) return unchangedLink({ kind: 'linked', selfContact: current }, current.contactId);
    const swap = logoChange === null ? null : await prepareBrandLogoSwap(tx, companyId, company.data());
    const logoFields = swap === null || logoChange === null ? {} : writeBrandLogoSwap(tx, swap, logoChange, actor);
    const selfContact: WorkspaceSelfContact = current ?? { contactId, linkedAt: nowISO(), linkedBy: actor.id };
    const linkFields = current === null ? { [SELF_CONTACT_FIELD]: selfContact } : {};
    tx.update(companyRef(companyId), {
      ...logoFields, ...linkFields, updatedAt: FieldValue.serverTimestamp(), ...performerStamp(actor),
    });
    return {
      outcome: { kind: 'linked', selfContact },
      previous: current?.contactId ?? null,
      changed: current === null,
      logo: swap && { previous: swap.previous },
    };
  });
}

/**
 * **Σύνδεση υπάρχουσας επαφής** ως «ο χώρος». Με την ΗΔΗ συνδεδεμένη επαφή και `use-contact-image` ⇒ μόνο η εικόνα
 * της γίνεται λογότυπο του χώρου (ο δεσμός δεν ξαναγράφεται)· ίδια bytes ⇒ τίποτα (ADR-951 §4.6).
 */
export async function linkSelfContact(
  companyId: string, contactId: string, logoChoice: SelfContactLogoChoice, performer: AuditPerformer,
): Promise<SelfContactWriteOutcome> {
  const precheck = await precheckLink(companyId, contactId);
  if (!precheck.passed) return precheck.outcome;
  let logoChange: BrandLogoChange | null = null;
  if (logoChoice === 'use-contact-image') {
    const staged = await stageContactImage(companyId, precheck.contact, performer);
    if ('outcome' in staged) return staged.outcome;
    logoChange = staged.change;
  }
  const actor = await resolvePerformer(performer);
  const { outcome, previous, changed, logo } = await writeLink(companyId, contactId, actor, logoChange);
  if (logo !== null && logoChange !== null) {
    await recordBrandLogoChange(companyId, logo.previous, brandLogoAfter(logoChange), actor);
  }
  if (changed) {
    await recordSelfContactChange(companyId, previous, contactId, actor);
    logger.info('Self contact linked', { companyId, contactId, logoChoice, logoChanged: logo !== null });
  }
  return outcome;
}

interface ProfileContactSeed {
  readonly companyName: string;
  readonly vatNumber: string | null;
  readonly email: string | null;
  readonly phone: string | null;
}

/**
 * Τα στοιχεία του προφίλ (ADR-439) για τη νέα επαφή. Τρεις διακριτές απαντήσεις: στοιχεία · «χωρίς επωνυμία» (απόφαση
 * του ανθρώπου να τα συμπληρώσει) · «δεν διαβάστηκε» (βλάβη — η επαφή δεν γεννιέται από μισά στοιχεία).
 */
async function profileContactSeed(
  companyId: string,
): Promise<ProfileContactSeed | { readonly kind: 'unavailable' } | { readonly kind: 'refused'; readonly refusal: SelfContactRefusal }> {
  const [tax, channels] = await Promise.all([readCompanyTaxDeclaration(companyId), readCompanyContactDeclaration(companyId)]);
  if (tax.kind === 'unavailable' || channels.kind === 'unavailable') return { kind: 'unavailable' };
  const name = tax.kind === 'present' ? tax.declaration.businessName?.trim() ?? '' : '';
  if (name === '') return { kind: 'refused', refusal: 'profile-nameless' };
  const declaration = channels.kind === 'present' ? channels.declaration : null;
  return {
    companyName: name,
    vatNumber: tax.kind === 'present' && tax.taxId !== null ? normalizeVat(tax.taxId) : null,
    email: declaration?.email ?? null,
    phone: declaration?.phone ?? declaration?.mobile ?? null,
  };
}

const taxIdHolderOf = (holder: ContactVatHolder): SelfContactTaxIdHolder => ({
  contactId: holder.id, displayName: holder.name, type: holder.type, archived: holder.archived,
});

/**
 * «Μπορεί να γεννηθεί νέα επαφή με αυτό το ΑΦΜ;» — ο ΕΝΑΣ κανόνας του ADR-944 §9 πάνω στους κατόχους. `null` = ναι.
 * Χωρίς ΑΦΜ στο προφίλ δεν υπάρχει τι να συγκρουστεί.
 */
async function taxIdConflictOf(
  tx: FirebaseFirestore.Transaction, companyId: string, vatNumber: string | null, confirmed: boolean,
): Promise<SelfContactWriteOutcome | null> {
  if (vatNumber === null) return null;
  const holders = await findContactVatHolders(companyId, vatNumber, transactionQueryReader(tx));
  const decision = decideVatDuplicate('company', holders);
  if (decision === 'allow' || (decision === 'confirm' && confirmed)) return null;
  return { kind: 'tax-id-taken', holders: holders.map(taxIdHolderOf) };
}

interface CreateWrite {
  readonly companyId: string;
  readonly contactId: string;
  readonly vatNumber: string | null;
  readonly contactDoc: FirebaseFirestore.DocumentData;
  readonly actor: ResolvedPerformer;
  readonly confirmDuplicateTaxId: boolean;
}

/** Η συναλλαγή της δημιουργίας: κάθε κρίση (χώρος · δεσμός · ΑΦΜ) **πριν** από κάθε εγγραφή — όλα ή τίποτα. */
async function writeCreatedSelfContact(write: CreateWrite): Promise<SelfContactWriteOutcome> {
  const { companyId, contactId, actor } = write;
  return getAdminFirestore().runTransaction(async (tx): Promise<SelfContactWriteOutcome> => {
    const company = await tx.get(companyRef(companyId));
    if (!company.exists) return { kind: 'absent' };
    if (selfContactOf(company.data()) !== null) return { kind: 'refused', refusal: 'already-linked' };
    const conflict = await taxIdConflictOf(tx, companyId, write.vatNumber, write.confirmDuplicateTaxId);
    if (conflict !== null) return conflict;
    const selfContact: WorkspaceSelfContact = { contactId, linkedAt: nowISO(), linkedBy: actor.id };
    tx.create(contactRef(contactId), write.contactDoc);
    tx.update(companyRef(companyId), {
      [SELF_CONTACT_FIELD]: selfContact, updatedAt: FieldValue.serverTimestamp(), ...performerStamp(actor),
    });
    return { kind: 'linked', selfContact };
  });
}

/**
 * **Δημιουργία επαφής από τα στοιχεία του χώρου** + σύνδεση, σε ΜΙΑ συναλλαγή (μοτίβο Odoo).
 * `confirmDuplicateTaxId`: ο άνθρωπος είδε τους κατόχους του ίδιου ΑΦΜ (από προηγούμενη άρνηση) και ζητά ρητά νέα.
 * Ο `buildContactDocument` παίρνει `skipDuplicateCheck` γιατί ο έλεγχος ΑΦΜ γίνεται εδώ, **μέσα** στη συναλλαγή.
 */
export async function createSelfContactFromWorkspace(
  companyId: string, performer: AuditPerformer, confirmDuplicateTaxId = false,
): Promise<SelfContactWriteOutcome> {
  const seed = await profileContactSeed(companyId);
  if ('kind' in seed) return seed;
  const actor = await resolvePerformer(performer);
  const contactId = generateContactId();
  const built = buildContactDocument(
    { ...seed, type: 'company', companyId, firstName: '', lastName: '', performer, skipDuplicateCheck: true }, actor,
  );
  const outcome = await writeCreatedSelfContact({
    companyId, contactId, vatNumber: seed.vatNumber, contactDoc: built.doc, actor, confirmDuplicateTaxId,
  });
  if (outcome.kind !== 'linked') return outcome;
  await recordAccountContactBirth({
    contactId, displayName: built.displayName, companyId, performedBy: performerId(performer),
    origin: { field: SELF_CONTACT_FIELD, value: companyId, label: SELF_CONTACT_FIELD },
  });
  await recordSelfContactChange(companyId, null, contactId, actor);
  return outcome;
}

/** **Αποσύνδεση** — μόνο ο δεσμός· η επαφή και το λογότυπο μένουν. */
export async function unlinkSelfContact(companyId: string, performer: AuditPerformer): Promise<SelfContactWriteOutcome> {
  const actor = await resolvePerformer(performer);
  const previous = await getAdminFirestore().runTransaction(async (tx) => {
    const company = await tx.get(companyRef(companyId));
    if (!company.exists) return undefined;
    const current = selfContactOf(company.data());
    if (current === null) return null;
    tx.update(companyRef(companyId), {
      [SELF_CONTACT_FIELD]: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp(), ...performerStamp(actor),
    });
    return current.contactId;
  });
  if (previous === undefined) return { kind: 'absent' };
  if (previous !== null) await recordSelfContactChange(companyId, previous, null, actor);
  return { kind: 'unlinked' };
}
