/**
 * Helpers for POST /api/contacts/resolve — schemas, name matching, email/bank storage.
 * @see route.ts
 */

import 'server-only';

import { z } from 'zod';
import { getAdminFirestore, FieldValue } from '@/lib/firebaseAdmin';
import { COLLECTIONS } from '@/config/firestore-collections';
import { EntityAuditService } from '@/services/entity-audit.service';
import { ENTITY_TYPES } from '@/config/domain-constants';
import { BankAccountsServerService } from '@/services/banking/bank-accounts-server.service';
import type { CurrencyCode } from '@/types/contacts/banking';
import { createModuleLogger } from '@/lib/telemetry';
import { isPayloadOwnedByCompany } from '@/lib/auth/tenant-ownership';
import { contactOwnerKindOf } from '@/lib/contact/contact-owner-kind';
import { inferEmailType } from '@/lib/contact/email-type-vocabulary';
import { CONTACT_EMAIL_KEYS_FIELD, emailKeyOf } from '@/lib/contacts/contact-email-keys';
import { fuzzyGreekMatch } from '@/services/ai-pipeline/shared/greek-text-utils';
import { getErrorMessage } from '@/lib/error-utils';
import { isAbsentText } from '@/lib/ai-structured-output';
import type { AuditPerformer } from '@/lib/audit/audit-performer';
import { performerStamp, resolvePerformer, type ResolvedPerformer } from '@/server/lib/performer-stamp';
import { isWorkspaceSelfContact } from '@/lib/company/self-contact-ref';
import { readWorkspaceIdentity } from '@/server/company/workspace-identity-read.server';

const logger = createModuleLogger('ContactResolveRoute');

// ── Schemas ──────────────────────────────────────────────────────────────────

export const BankAccountSchema = z.object({
  bankName: z.string().min(1),
  bic: z.string().nullable().optional(),
  iban: z.string().min(5),
  currency: z.string().nullable().optional(),
  accountHolder: z.string().nullable().optional(),
});

export const ResolveContactSchema = z.object({
  vatNumber: z.string().nullable().optional(),
  name: z.string().min(1).nullable().optional(),
  phone: z.string().nullable().optional(),
  emails: z.array(z.string()).optional(),
  logoUrl: z.string().nullable().optional(),
  vendorAddress: z.string().nullable().optional(),
  vendorCity: z.string().nullable().optional(),
  vendorPostalCode: z.string().nullable().optional(),
  vendorCountry: z.string().nullable().optional(),
  bankAccounts: z.array(BankAccountSchema).optional(),
});

// ── Name / VAT helpers ────────────────────────────────────────────────────────

export function normalizeVat(vat: string | null | undefined): string {
  // «null»/«N/A» ως ΚΕΙΜΕΝΟ (έξοδος μοντέλου σε ήδη αποθηκευμένες σαρώσεις) δεν είναι ΑΦΜ: αλλιώς ταιριάζει με
  // κάθε επαφή που το κουβαλά και γράφεται σε νέα (ADR-327, 2026-10-28 — `@/lib/ai-structured-output`).
  if (!vat || isAbsentText(vat)) return '';
  return vat.replace(/^BG/i, '').replace(/\s/g, '').toLowerCase();
}

const SUFFIX_RE =
  /\b(α\.?ε\.?|ε\.?π\.?ε\.?|ι\.?κ\.?ε\.?|ο\.?ε\.?|еоод|оод|ад|ltd|llc|inc|gmbh|s\.?a\.?|s\.?r\.?l\.?|b\.?v\.?|n\.?v\.?)\b\.?/gi;

export function stripLegalSuffix(name: string): string {
  return name.replace(SUFFIX_RE, '').replace(/\s+/g, ' ').trim();
}

export function resolveDisplayName(doc: Record<string, unknown>): string {
  return (
    (doc['displayName'] as string | undefined) ??
    (doc['name'] as string | undefined) ??
    ([doc['firstName'], doc['lastName']].filter(Boolean).join(' ') ||
      ((doc['companyName'] as string | undefined) ?? ''))
  );
}

// ── Το άνοιγμα «δική μου επαφή;» ──────────────────────────────────────────────

/**
 * Ανοίγει την επαφή **μόνο αν ανήκει** στον καλούντα — αλλιώς `null`.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ΓΙΑΤΙ (ADR-742 §7octies · N.18)
 * ─────────────────────────────────────────────────────────────────────────────
 * Τρεις συναρτήσεις αυτού του αρχείου (`storeContactEmail`,
 * `setContactLogoIfEmpty`, `ensureSupplierPersona`) έγραφαν **αυτολεξεί** την
 * ίδια τριάδα:
 *
 * ```ts
 * const docRef = db.collection(COLLECTIONS.CONTACTS).doc(contactId);
 * const snap = await docRef.get();
 * if (!snap.exists || snap.data()?.companyId !== companyId) return;
 * ```
 *
 * 🔴 **Και οι τρεις είχαν την παγίδα του κενού** (§4): σκέτο `!==` σημαίνει ότι
 * καλών με χαλασμένο token (`companyId: ''`) **έγραφε** σε κάθε επαφή με κενό ή
 * απόν `companyId` — και εδώ η ζημιά δεν είναι διαρροή αλλά **εγγραφή**:
 * προσθήκη email, αλλαγή λογότυπου, προσθήκη ρόλου προμηθευτή σε ξένο έγγραφο.
 *
 * ⚠️ Η πολιτική παραμένει **σιωπηλή** (`null`, όχι ρίψη) — αυτές οι συναρτήσεις
 * είναι βοηθητικά βήματα του `resolve`, όχι σύνορα HTTP, και το ADR-742 §7ter
 * τις είχε ήδη ταξινομήσει ως **Δ** (σιωπούν ήδη). Αλλάζει ο **έλεγχος**, όχι η
 * σημασιολογία της αστοχίας.
 */
async function openOwnedContact(
  contactId: string,
  companyId: string,
): Promise<{ ref: FirebaseFirestore.DocumentReference; data: FirebaseFirestore.DocumentData } | null> {
  const db = getAdminFirestore();
  const ref = db.collection(COLLECTIONS.CONTACTS).doc(contactId);
  const snap = await ref.get();

  if (!snap.exists) return null;

  const data = snap.data();
  if (!isPayloadOwnedByCompany(data, companyId)) {
    logger.warn('Cross-tenant contact write blocked', { contactId, callerCompanyId: companyId });
    return null;
  }

  return { ref, data: data! };
}

/**
 * Καταγράφει **μία** αλλαγή πεδίου επαφής στο ημερολόγιο οντότητας.
 *
 * ⚠️ Εξήχθη επειδή το `jscpd` το μέτρησε ως κλώνο (10 γρ. / 57 tokens) ανάμεσα
 * στο `storeContactEmail` και στο `ensureSupplierPersona` — **και ο κλώνος
 * γεννήθηκε από τη ίδια αυτή δουλειά**: όσο τα δύο σημεία διάβαζαν το φορτίο με
 * διαφορετικό τρόπο (`snap.data()` το καθένα) έμοιαζαν λιγότερο· μόλις το
 * άνοιγμα ενοποιήθηκε στο {@link openOwnedContact}, οι δύο ουρές έγιναν
 * **πανομοιότυπες**. Ακριβώς η αστοχία που προβλέπει ο N.18 — απλώς προέκυψε
 * **ως συνέπεια** μιας σωστής κεντρικοποίησης, όχι πριν από αυτήν.
 */
async function recordContactChange(
  contactId: string,
  data: FirebaseFirestore.DocumentData,
  performer: ResolvedPerformer,
  companyId: string,
  change: { field: string; newValue: string; label: string },
): Promise<void> {
  await EntityAuditService.recordChange({
    entityType: ENTITY_TYPES.CONTACT,
    entityId: contactId,
    entityName: resolveDisplayName(data as Record<string, unknown>),
    action: 'updated',
    changes: [{ ...change, oldValue: null }],
    performedBy: performer.id,
    performedByName: performer.name,
    companyId,
  });
}

// ── Email storage ─────────────────────────────────────────────────────────────

export async function storeContactEmail(
  contactId: string,
  companyId: string,
  performer: ResolvedPerformer,
  email: string,
): Promise<void> {
  const owned = await openOwnedContact(contactId, companyId);
  if (owned === null) return;
  const { ref: docRef, data } = owned;
  const currentEmails = (data.emails ?? []) as Array<{ email: string }>;
  const normalized = email.toLowerCase().trim();
  if (currentEmails.some((e) => e.email.toLowerCase() === normalized)) return;
  // ADR-327 §8.5.4 — ο ΕΝΑΣ κανόνας (`lib/contact/email-type-vocabulary`): το τοπικό αντίγραφο έγραφε `general`/`info`
  // και σε ΠΡΟΣΩΠΟ, τιμή που η φόρμα του δεν προσφέρει ⇒ κενή λίστα «Τύπος».
  const emailType = inferEmailType(email, contactOwnerKindOf(data.type), 'work');
  await docRef.update({
    emails: FieldValue.arrayUnion({ email: normalized, type: emailType, isPrimary: currentEmails.length === 0 }),
    // ADR-944 — το κλειδί στην ίδια εγγραφή με το email, από το ΕΝΑ SSoT.
    [CONTACT_EMAIL_KEYS_FIELD]: FieldValue.arrayUnion(emailKeyOf(email) ?? normalized),
    updatedAt: FieldValue.serverTimestamp(),
    ...performerStamp(performer),
  });
  await recordContactChange(contactId, data, performer, companyId, {
    field: 'emails',
    newValue: `${normalized} (${emailType})`,
    label: 'Email',
  });
}

// ── Logo storage ─────────────────────────────────────────────────────────────

/**
 * ⛔ **Ποτέ στην επαφή του χώρου** (ADR-951 §4.8): εκείνη ΔΕΙΧΝΕΙ το λογότυπο του χώρου και το δικό της `logoURL` είναι
 * κρυφό ιστορικό που ξαναφαίνεται στην αποσύνδεση — ένα λογότυπο από email/AI δεν το γράφει σιωπηλά. Το λογότυπο του
 * χώρου αλλάζει μόνο από τον ΕΝΑ γραφέα του (Ρυθμίσεις).
 */
export async function setContactLogoIfEmpty(
  contactId: string,
  companyId: string,
  performer: ResolvedPerformer,
  logoUrl: string,
): Promise<void> {
  const owned = await openOwnedContact(contactId, companyId);
  if (owned === null) return;
  if (owned.data.logoURL) return;
  const { selfContact } = await readWorkspaceIdentity(companyId);
  if (isWorkspaceSelfContact(contactId, selfContact)) return;
  await owned.ref.update({ logoURL: logoUrl, updatedAt: FieldValue.serverTimestamp(), ...performerStamp(performer) });
}

// ── Supplier persona ──────────────────────────────────────────────────────────

const SUPPLIER_PERSONA = { personaType: 'supplier', status: 'active', supplierCategory: null, paymentTermsDays: null, tradeSpecialties: [] } as const;

export async function ensureSupplierPersona(
  contactId: string,
  companyId: string,
  performer: ResolvedPerformer,
): Promise<void> {
  const owned = await openOwnedContact(contactId, companyId);
  if (owned === null) return;
  const { ref: docRef, data } = owned;
  const personaTypes = (data.personaTypes ?? []) as string[];
  if (personaTypes.includes('supplier')) return;
  await docRef.update({
    personas: FieldValue.arrayUnion(SUPPLIER_PERSONA),
    personaTypes: FieldValue.arrayUnion('supplier'),
    updatedAt: FieldValue.serverTimestamp(),
    ...performerStamp(performer),
  });
  await recordContactChange(contactId, data, performer, companyId, {
    field: 'personaTypes',
    newValue: 'supplier',
    label: 'Persona',
  });
}

// ── Bank account storage ──────────────────────────────────────────────────────

export type BankAccountInput = z.infer<typeof BankAccountSchema>;

export async function storeBankAccounts(
  contactId: string,
  companyId: string,
  uid: string,
  accounts: BankAccountInput[],
  contactDisplayName?: string,
): Promise<void> {
  for (let i = 0; i < accounts.length; i++) {
    const b = accounts[i];
    const result = await BankAccountsServerService.addAccount(
      contactId,
      {
        bankName: b.bankName,
        bankCode: b.bic ?? undefined,
        iban: b.iban,
        accountType: 'business',
        currency: (b.currency as CurrencyCode | undefined) ?? 'EUR',
        isPrimary: i === 0,
        isActive: true,
        holderName: contactDisplayName ?? b.accountHolder ?? undefined,
      },
      companyId,
      uid,
      { lenientIban: true },
    );
    if (!result.success && !result.error.includes('already exists')) {
      logger.warn('Bank account store failed', { contactId, iban: b.iban, error: result.error });
    }
  }
}

// ── Matching + enrichment (ONE path for every match kind and for a new contact) ─────

type ContactRow = Record<string, unknown> & { id: string };

/** Ντετερμινιστικό ταίριασμα με email (ADR-327 §8.5 Γ) — `emails[]` και το legacy `email`. */
export function findContactByEmail(contacts: readonly ContactRow[], normalizedEmails: readonly string[]): ContactRow | undefined {
  if (normalizedEmails.length === 0) return undefined;
  const wanted = new Set(normalizedEmails);
  return contacts.find((c) => {
    const listed = Array.isArray(c['emails']) ? (c['emails'] as Array<{ email?: unknown }>) : [];
    const all = [...listed.map((e) => e.email), c['email']];
    return all.some((e) => typeof e === 'string' && wanted.has(e.trim().toLowerCase()));
  });
}

/** Ασαφές ταίριασμα ονόματος (ελληνικά/λατινικά, χωρίς νομική μορφή). */
export function findContactByName(contacts: readonly ContactRow[], name: string): ContactRow | undefined {
  const stripped = stripLegalSuffix(name);
  return contacts.find((c) => {
    const cName = resolveDisplayName(c);
    if (!cName) return false;
    const cStripped = stripLegalSuffix(cName);
    return fuzzyGreekMatch(cStripped, stripped) || fuzzyGreekMatch(stripped, cStripped);
  });
}

interface EnrichmentInput {
  emails?: readonly string[];
  bankAccounts?: readonly BankAccountInput[];
  logoUrl?: string | null;
}

/**
 * Ό,τι μάθαμε για τον προμηθευτή πάει στην επαφή — **ποτέ** εις βάρος της απάντησης: κάθε βήμα είναι ανεξάρτητο,
 * μια αποτυχία καταγράφεται και δεν ακυρώνει το ταίριασμα. (Ήταν αντιγραμμένο τρεις φορές στο route.)
 */
export async function enrichMatchedContact(
  contactId: string,
  companyId: string,
  /** Ο φορέας (ADR-195) — λύνεται **μία** φορά για όλα τα βήματα. */
  actor: AuditPerformer,
  displayName: string | undefined,
  input: EnrichmentInput,
): Promise<void> {
  const performer = await resolvePerformer(actor);
  const step = async (label: string, run: () => Promise<void>) => {
    try { await run(); } catch (e) { logger.warn(`${label} failed`, { contactId, error: getErrorMessage(e) }); }
  };
  await step('ensureSupplierPersona', () => ensureSupplierPersona(contactId, companyId, performer));
  if (input.bankAccounts?.length) {
    await step('storeBankAccounts', () => storeBankAccounts(contactId, companyId, performer.id, [...input.bankAccounts!], displayName));
  }
  for (const em of input.emails ?? []) {
    if (em) await step('storeContactEmail', () => storeContactEmail(contactId, companyId, performer, em));
  }
  if (input.logoUrl) {
    const logoUrl = input.logoUrl;
    await step('setContactLogoIfEmpty', () => setContactLogoIfEmpty(contactId, companyId, performer, logoUrl));
  }
}
