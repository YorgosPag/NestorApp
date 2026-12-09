/**
 * @fileoverview **«ΥΙΟΘΕΤΗΣΗ ΕΠΩΝΥΜΙΑΣ ΓΕΜΗ»** — η ρητή πράξη του κατόχου (ADR-841 §7 Α23, Φ3.2 Γ).
 * @module services/company-registry/legal-name-adoption.service
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🏆 ΠΡΟΤΥΠΟ STRIPE REMEDIATION — ΚΑΙ ΕΞΥΠΝΟΤΕΡΑ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Η Stripe ζητά από τον κάτοχο να **ξαναγράψει** την επωνυμία και μετά την ξανακρίνει. Εδώ η τιμή
 * έρχεται **από την ίδια την αρχή** (το αποθηκευμένο αντίγραφο ΓΕΜΗ), άρα το «επαληθευμένη» είναι
 * άμεσο — και ο διακομιστής **ξανακρίνει** αντί να εμπιστευτεί την οθόνη:
 *
 * | Κρίση μέσα στη συναλλαγή | Αποτέλεσμα | HTTP |
 * |---|---|---|
 * | ήδη `verified` | `already-adopted` — **καμία** γραφή (ιδεμποτής) | 200 |
 * | κενό ≠ `name-mismatch` (κλειστή, άλλος αριθμός, χωρίς έλεγχο…) | `not-adoptable` | 422 |
 * | η απάντηση ΓΕΜΗ ≠ ό,τι είδε ο άνθρωπος | `registry-changed` — **CAS** (Google AIP-154 `ABORTED`) | 409 |
 * | αλλιώς | `adopted` | 200 |
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΜΙΑ ΣΥΝΑΛΛΑΓΗ: ΑΛΛΑΓΗ ΚΑΙ ΙΧΝΟΣ ΜΑΖΙ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Προφίλ και αντίγραφο ΓΕΜΗ διαβάζονται με `transaction.get` (ο **ίδιος** αναγνώστης με τη βιτρίνα):
 * μια αποθήκευση προφίλ ή μια νέα επαλήθευση που προλαβαίνει **ξανατρέχει** την κρίση. Η εγγραφή
 * audit μπαίνει **στην ίδια** συναλλαγή — ποτέ επωνυμία που άλλαξε χωρίς ίχνος (το κενό που έκλεισε).
 * Γράφεται **μόνο** η επωνυμία της **επαφής της εταιρείας** (`companyName`) + σφραγίδες (`update`, ποτέ `set`).
 *
 * 🔑 ADR-964: η επωνυμία ζει **μόνο** στην επαφή της εταιρείας (`companies/{id}.selfContact`). Χωρίς
 * συνδεδεμένη επαφή δεν υπάρχει πού να γραφτεί ⇒ `not-adoptable` (ποτέ γραφή στο παλιό αντίγραφο της
 * Ρύθμισης, που κανείς δεν διαβάζει πια). Η αλλαγή της επαφής καταγράφεται και στο ιστορικό της (CDC, ADR-195).
 *
 * ⚖️ **GDPR**: άρθ. 6(1)(β) — ρητή πράξη του κατόχου στο δικό του προφίλ, με στοιχείο δημόσιου μητρώου
 * που ήδη κρατάμε · audit 6(1)(γ) (ΚΦΔ) + 5(2) λογοδοσία.
 *
 * ⚠️ Οι **συνέπειες** (βιτρίνα, αγγελίες — `propagateCompanyRename`) ανήκουν στη διαδρομή, μετά το commit:
 * παρενέργεια μέσα στο σώμα συναλλαγής θα έφευγε σε κάθε επανάληψη.
 *
 * **Layering**: service — Admin SDK, μία συναλλαγή, καθαρή κρίση.
 */

import 'server-only';

import { FieldValue, type Firestore as AdminFirestore, type Transaction } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { userPerformer } from '@/lib/audit/audit-performer';
import { readComposedProfileInTransaction } from '@/server/company/company-profile-record.server';
import { performerStamp, resolvePerformer, type ResolvedPerformer } from '@/server/lib/performer-stamp';
import { adoptableRegistryCheckOf, judgeRegistryIdentity } from '@/lib/company/registry-identity-judgment';
import { readLegalIdentityInputs } from '@/services/mandate/showcase-legal-identity-custody';
import { accountingAuditEntryOf } from '@/subapps/accounting/services/accounting-audit-service';
import { legalNameChangeAudit } from '@/subapps/accounting/services/audit/company-legal-name-audit';
import { appendAuditEntryInTransaction } from '@/subapps/accounting/services/repository/accounting-repo-audit';
import type {
  CompanyRegistryDeclaration,
  RegistryCheck,
  RegistryIdentityJudgment,
  RegistryIdentityReport,
} from '@/types/company-registry';

import { NO_REGISTRY_DECLARATION, NOT_ASKED, declaredIdentityOf } from './company-registry-verification.service';

export interface LegalNameAdoptionRequest {
  readonly companyId: string;
  readonly actorUid: string;
  /** Η επωνυμία ΓΕΜΗ **όπως την είδε** ο άνθρωπος στην προεπισκόπηση — ακριβής σύγκριση. */
  readonly expectedLegalName: string;
}

export type LegalNameAdoptionKind = 'adopted' | 'already-adopted' | 'not-adoptable' | 'registry-changed';

/** Κάθε έκβαση κουβαλά τη **νέα** αναφορά: η οθόνη δείχνει πάντα την τρέχουσα αλήθεια. */
export interface LegalNameAdoption {
  readonly kind: LegalNameAdoptionKind;
  readonly report: RegistryIdentityReport;
  /** Μόνο στο `adopted`: η επαφή που μετονομάστηκε — η διαδρομή διαδίδει το όνομα μετά το commit. */
  readonly renamedContact?: { readonly contactId: string; readonly name: string };
}

type NextStep =
  | { readonly kind: Exclude<LegalNameAdoptionKind, 'adopted'> }
  | { readonly kind: 'adopt'; readonly check: RegistryCheck };

/** **Η απόφαση** — μόνο από την κρίση και από ό,τι είδε ο άνθρωπος. */
function nextStepOf(judgment: RegistryIdentityJudgment, expectedLegalName: string): NextStep {
  if (judgment.state === 'verified') return { kind: 'already-adopted' };
  // 🔑 Ο ΙΔΙΟΣ κανόνας με την οθόνη (προεπισκόπηση + κουμπί) — ADR-841 §7 Α23.9 Φέτα Β.
  const check = adoptableRegistryCheckOf(judgment);
  if (check === null) return { kind: 'not-adoptable' };
  if (check.record.legalName !== expectedLegalName) return { kind: 'registry-changed' };
  return { kind: 'adopt', check };
}

function reportOf(declaration: CompanyRegistryDeclaration, judgment: RegistryIdentityJudgment): RegistryIdentityReport {
  return { declaration, judgment, freshness: NOT_ASKED };
}

/** Πού γράφεται η επωνυμία: η επαφή της εταιρείας και ο άνθρωπος που την υιοθετεί. */
interface AdoptionTarget {
  readonly selfContactId: string;
  readonly performer: ResolvedPerformer;
}

/** Επωνυμία (στην επαφή) + ίχνος, στην **ίδια** συναλλαγή. Επιστρέφει την αναφορά μετά την υιοθέτηση. */
function writeAdoption(
  adminDb: AdminFirestore,
  transaction: Transaction,
  request: LegalNameAdoptionRequest,
  declaration: CompanyRegistryDeclaration,
  check: RegistryCheck,
  target: AdoptionTarget,
): RegistryIdentityReport {
  const legalName = check.record.legalName;
  const contactRef = adminDb.collection(COLLECTIONS.CONTACTS).doc(target.selfContactId);
  transaction.update(contactRef, {
    companyName: legalName,
    updatedAt: FieldValue.serverTimestamp(),
    // ADR-195 — η σφραγίδα που διαβάζει ο CDC της επαφής.
    ...performerStamp(target.performer),
  });

  const audit = legalNameChangeAudit({
    from: declaration.businessName,
    to: legalName,
    source: 'gemi-adoption',
    registry: { registrationNumber: check.record.registrationNumber, checkedAt: check.checkedAt },
  });
  if (audit !== null) {
    const entry = accountingAuditEntryOf({
      eventType: 'COMPANY_LEGAL_NAME_CHANGED',
      entityType: 'company_profile',
      entityId: request.companyId,
      userId: request.actorUid,
      ...audit,
    });
    appendAuditEntryInTransaction(adminDb, transaction, { companyId: request.companyId }, entry);
  }

  const adopted: CompanyRegistryDeclaration = { ...declaration, businessName: legalName };
  return reportOf(adopted, judgeRegistryIdentity(declaredIdentityOf(adopted), { kind: 'present', check }));
}

/**
 * **Η πράξη.** Αποτυχία ανάγνωσης **πετά** (ο καλών απαντά 5xx «ξαναδοκίμασε») — ένα «χωρίς προφίλ»
 * σε βλάβη θα αρνιόταν με λάθος λόγο.
 */
export async function adoptRegistryLegalName(
  adminDb: AdminFirestore,
  request: LegalNameAdoptionRequest,
): Promise<LegalNameAdoption> {
  // Εκτός συναλλαγής: το όνομα του ανθρώπου διαβάζεται μία φορά, όχι σε κάθε επανάληψη.
  const performer = await resolvePerformer(userPerformer(request.actorUid));
  return adminDb.runTransaction(async (transaction) => {
    const [inputs, profile] = await Promise.all([
      readLegalIdentityInputs(adminDb, transaction, request.companyId, []),
      readComposedProfileInTransaction(adminDb, transaction, request.companyId),
    ]);
    const declaration = inputs.declaration ?? NO_REGISTRY_DECLARATION;
    const judgment = judgeRegistryIdentity(declaredIdentityOf(declaration), inputs.stored);
    const step = nextStepOf(judgment, request.expectedLegalName);
    if (step.kind !== 'adopt') return { kind: step.kind, report: reportOf(declaration, judgment) };
    const selfContactId = typeof profile?.selfContactId === 'string' ? profile.selfContactId : null;
    // ADR-964: χωρίς επαφή εταιρείας δεν υπάρχει πού να ζήσει η επωνυμία.
    if (selfContactId === null) return { kind: 'not-adoptable', report: reportOf(declaration, judgment) };
    const target: AdoptionTarget = { selfContactId, performer };
    const report = writeAdoption(adminDb, transaction, request, declaration, step.check, target);
    return { kind: 'adopted', report, renamedContact: { contactId: selfContactId, name: step.check.record.legalName } };
  });
}
