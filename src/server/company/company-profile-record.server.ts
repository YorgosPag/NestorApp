/**
 * @module server/company/company-profile-record
 * @enterprise ADR-964 — Ενιαία ταυτότητα επιχείρησης · ADR-951 (επαφή του χώρου) · ADR-439 (προφίλ)
 *
 * **Ο ΕΝΑΣ τρόπος να διαβαστεί το προφίλ της επιχείρησης: ρόλος του Λογιστικού ⨝ ταυτότητα της επαφής.**
 *
 * 🔑 Πρακτική Odoo (`res.company` ⨝ `partner_id`), ίδιο σχήμα με τους τραπεζικούς λογαριασμούς (ADR-963):
 * - `accounting_settings/{companyId}` κρατά τον **ρόλο** (νομική μορφή, επάγγελμα, ΦΠΑ, σειρές, εταίροι…)·
 * - η **ταυτότητα** (επωνυμία, ΑΦΜ, ΔΟΥ, ΓΕΜΗ, έδρα, επικοινωνία, ΚΑΔ) **προβάλλεται** από την επαφή
 *   `companies/{companyId}.selfContact` (`projectCompanyIdentity`).
 *
 * Κάθε αναγνώστης (Ρύθμιση, εκδότης παραστατικού, δήλωση ΓΕΜΗ, βιτρίνα, έγγραφα) περνά από εδώ — και ο
 * δεύτερος δρόμος το απαγορεύει η πύλη 3.122. Με `transactionGetter` οι αναγνώσεις γίνονται **μέσα** στη
 * συναλλαγή του καλούντος: μια ταυτόχρονη αλλαγή της επαφής ξανατρέχει τη συναλλαγή αντί να γραφτεί
 * μπαγιάτικη ταυτότητα.
 *
 * ⚠️ Χωρίς σύνδεση (ή με σύνδεση σε επαφή που λείπει / ανήκει σε άλλο χώρο) η ταυτότητα διαβάζεται από το
 * **παλιό** αντίγραφο του προφίλ με `identitySource: 'legacy'` — μόνο για ανάγνωση, ώστε τίποτα να μη
 * σπάσει πριν συνδεθεί η επαφή (σειρά ανάπτυξης ADR-963 §6).
 */

import 'server-only';

import type { DocumentData, DocumentReference, DocumentSnapshot, Firestore, Transaction } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { projectCompanyIdentity, type CompanyIdentity, type CompanyIdentitySource } from '@/lib/company/company-identity';
import { legacyIdentityOf } from '@/lib/company/company-identity-legacy';
import { selfContactOf } from '@/lib/company/self-contact-ref';
import { createModuleLogger } from '@/lib/telemetry';
import type { Contact } from '@/types/contacts';

const logger = createModuleLogger('CompanyProfileRecord');

/** Πώς διαβάζεται ένα έγγραφο: σκέτα ή μέσα σε συναλλαγή. */
export type DocumentGetter = (ref: DocumentReference) => Promise<DocumentSnapshot>;

export const plainGetter: DocumentGetter = (ref) => ref.get();

export function transactionGetter(transaction: Transaction): DocumentGetter {
  return (ref) => transaction.get(ref);
}

/** Ό,τι έμαθε η ανάγνωση — ο ρόλος όπως αποθηκεύτηκε και η ταυτότητα με την προέλευσή της. */
export interface CompanyProfileRecord {
  /** Το αποθηκευμένο έγγραφο ρόλου, ή `null` όταν η Ρύθμιση δεν έχει γίνει ακόμη. */
  readonly stored: DocumentData | null;
  readonly identity: CompanyIdentity;
  readonly identitySource: CompanyIdentitySource;
  /** Η συνδεδεμένη **και** αναγνώσιμη επαφή της εταιρείας — `null` στο `legacy`. */
  readonly selfContactId: string | null;
}

function profileRef(db: Firestore, companyId: string): DocumentReference {
  return db.collection(COLLECTIONS.ACCOUNTING_SETTINGS).doc(companyId);
}

/** Η επαφή, μόνο αν υπάρχει **και** ανήκει στον ίδιο χώρο — ποτέ ταυτότητα από ξένο χώρο. */
async function readOwnedContact(
  db: Firestore,
  get: DocumentGetter,
  companyId: string,
  contactId: string,
): Promise<Contact | null> {
  const snapshot = await get(db.collection(COLLECTIONS.CONTACTS).doc(contactId));
  const data = snapshot.exists ? snapshot.data() : undefined;
  if (!data || data.companyId !== companyId) {
    logger.warn('Η επαφή της εταιρείας δεν διαβάζεται — χρησιμοποιείται το παλιό αντίγραφο', { companyId, contactId });
    return null;
  }
  return { ...data, id: snapshot.id } as unknown as Contact;
}

/** **Η μία ανάγνωση** του προφίλ (ρόλος ⨝ ταυτότητα). Σφάλμα Firestore ⇒ πετά: ο καλών αποφασίζει. */
export async function readCompanyProfileRecord(
  db: Firestore,
  companyId: string,
  get: DocumentGetter = plainGetter,
): Promise<CompanyProfileRecord> {
  const [profile, company] = await Promise.all([
    get(profileRef(db, companyId)),
    get(db.collection(COLLECTIONS.COMPANIES).doc(companyId)),
  ]);
  const stored = profile.exists ? (profile.data() ?? null) : null;
  const link = selfContactOf(company.data());
  const contact = link ? await readOwnedContact(db, get, companyId, link.contactId) : null;
  if (contact) {
    return { stored, identity: projectCompanyIdentity(contact), identitySource: 'contact', selfContactId: contact.id ?? null };
  }
  return { stored, identity: legacyIdentityOf(stored), identitySource: 'legacy', selfContactId: null };
}

/**
 * Το προφίλ ως **ένα** έγγραφο: ο αποθηκευμένος ρόλος με την ταυτότητα **από πάνω** — το παλιό αντίγραφο
 * που ζει ακόμη στο έγγραφο δεν φτάνει ποτέ σε αναγνώστη. Για τους καθαρούς parsers που δέχονται έγγραφο
 * (`registryDeclarationOf`, `seatDeclarationOf`).
 */
export function composedProfileData(record: CompanyProfileRecord): DocumentData {
  return {
    ...(record.stored ?? {}),
    ...record.identity,
    identitySource: record.identitySource,
    selfContactId: record.selfContactId,
  };
}

/**
 * Το συντεθειμένο προφίλ, ή `null` όταν **δεν υπάρχει τίποτα**: ούτε ρόλος ούτε συνδεδεμένη επαφή.
 * Μια συνδεδεμένη επαφή είναι ταυτότητα **και πριν** γίνει η Ρύθμιση του Λογιστικού.
 */
export function composedProfileOrNull(record: CompanyProfileRecord): DocumentData | null {
  return record.stored === null && record.identitySource !== 'contact' ? null : composedProfileData(record);
}

/** Η ίδια ανάγνωση **μέσα** σε συναλλαγή — για όσους κρίνουν και γράφουν στην ίδια δέσμευση. */
export async function readComposedProfileInTransaction(
  db: Firestore,
  transaction: Transaction,
  companyId: string,
): Promise<DocumentData | null> {
  return composedProfileOrNull(await readCompanyProfileRecord(db, companyId, transactionGetter(transaction)));
}
