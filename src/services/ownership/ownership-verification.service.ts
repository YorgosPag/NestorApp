/**
 * @module services/ownership/ownership-verification.service
 * @description **Η ΥΠΟΒΟΛΗ ΕΠΑΛΗΘΕΥΣΗΣ ΚΑΤΟΧΗΣ** (ADR-900 §3.8) — ο ΕΝΑΣ γραφέας του `ownership_verifications`.
 *
 * Ροή (σχήμα Zillow «Claim ownership», με απόδειξη Κτηματολογίου αντί για ερωτηματολόγιο):
 *
 *   κατοχή αγγελίας (ιδιωτική, ΔΙΚΗ του) → ταυτότητα λογαριασμού (όνομα + ΑΦΜ, `readOwnerIdentity`)
 *   → κριτής αρχείου (`judgePkaFile`) → bytes → σφραγίδα (PAdES) + κείμενο (ΚΑΕΚ, δικαιούχοι)
 *   → **ΜΙΑ συναλλαγή**: κλειδαριές ΚΑΕΚ/ΑΦΜ + κρίση (`judgeOwnershipVerification`) + εγγραφή
 *
 * 🔑 **Η κρίση τρέχει ΜΕΣΑ στη συναλλαγή**, πάνω στις κλειδαριές που διάβασε η ίδια: δύο λογαριασμοί που
 * υποβάλλουν τον ίδιο ΚΑΕΚ ταυτόχρονα δεν μπορούν να βγουν και οι δύο `verified` (ο δεύτερος ξαναπαίζει
 * και βλέπει `kaek-claimed-elsewhere`). Μηδέν αγώνας δρόμου (N.7.2 #2).
 *
 * 🔑 **Ταυτότητα = η ΠΗΓΗ** (`users/{uid}`, ADR-834 §6.2), ποτέ πεδίο της φόρμας: ο ΑΦΜ του λογαριασμού
 * έχει **έναν** γραφέα με mod-11 (`tax-identity.service`). Ένα δεύτερο πεδίο ΑΦΜ εδώ θα ήταν δεύτερη αλήθεια.
 *
 * ⚠️ Ιδεμποτία: ίδια υποβολή ⇒ ίδια κρίση (καθαρός κριτής)· η διαδρομή φέρει `Idempotency-Key` (CHECK 3.92),
 * άρα επανάληψη του πελάτη δεν γεννά δεύτερο `ovr_*`.
 *
 * 🔑 **ΜΙΑ ενεργή αίτηση** (ADR-900 §3.8.2 — Stripe «μην ξαναστέλνεις όσο εκκρεμεί»): εκκρεμής αίτηση του ίδιου για
 * την ίδια αγγελία ⇒ `request-pending`, κριμένο **μέσα** στη συναλλαγή (δύο ταυτόχρονες υποβολές δεν γεννούν δύο).
 * Η διέξοδος είναι ρητή: **απόσυρση** (`withdrawOwnershipVerification`) → νέα υποβολή.
 * 🔒 **Το ΠΚΑ δεσμεύεται** όσο κρίνεται/αποδεικνύει (`ownership-evidence-preservation.ts`): bytes **πρώτα**, βάση
 * μέσα στη συναλλαγή, συμφιλίωση μετά.
 */

import 'server-only';

import type { DocumentReference, Firestore as AdminFirestore, Transaction } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { custodyOf, mayAdminister } from '@/lib/owner-property/listing-custody';
import { ownerPropertyFromDocument } from '@/lib/owner-property/owner-property-from-document';
import { classifyPkaDocument } from '@/lib/ownership/pka-document-form';
import { judgePkaFile, type PkaFileRefusal } from '@/lib/ownership/pka-file-verdict';
import { readPkaText } from '@/lib/ownership/pka-text';
import { judgeOwnershipVerification, type OwnershipVerdict } from '@/lib/ownership/verification-verdict';
import { createModuleLogger } from '@/lib/telemetry';
import { composedDisplayName } from '@/auth/utils/profile-names';
import { generateOwnershipVerificationId } from '@/services/enterprise-id.service';
import { readOwnerIdentity } from '@/services/mandate/mandate-owner-identity';
import { protectTaxId, taxIdHmac } from '@/server/ownership/tax-id-protection';
import { downloadPka, sealSummaryOf, type PkaBytesReader } from './ownership-verification-inputs';
import { preserveObjectBytes } from '@/services/file-record/file-preservation.service';
import { readClaimLocks, writeClaimLocks } from './ownership-claim-locks';
import { announceOwnershipDecision, announceSupersededOwnership } from './ownership-decision-notifier.service';
import {
  evidenceMoveOf,
  readEvidenceFile,
  reconcileEvidenceBytes,
  stageEvidenceMoves,
} from './ownership-evidence-preservation';
import { evidenceDisplayNameOf, recordVerificationAudit, viewOfVerification } from './ownership-verification-record';
import { ownPendingVerificationQuery } from './verified-ownership.reader';
import type { PdfSealVerifier } from '@/server/pdf-seal/pdf-seal.types';
import type {
  OwnershipEligibility,
  OwnershipVerification,
  OwnershipVerificationView,
} from '@/types/ownership-verification';

const logger = createModuleLogger('ownership-verification');

/** `request-pending` — υπάρχει ήδη εκκρεμής αίτηση για αυτή την αγγελία (§3.8.2): πρώτα απόσυρση, μετά νέα. */
export type SubmitRefusal =
  | 'not-your-property'
  | 'identity-incomplete'
  | 'certificate-too-large'
  | 'request-pending'
  /** §3.8.3 — το αποτύπωμα που δήλωσε ο πελάτης **δεν** είναι των bytes που διαβάστηκαν: ποτέ κρίση πάνω σε άλλο έγγραφο. */
  | 'evidence-mismatch'
  | PkaFileRefusal;

export type SubmitOutcome =
  | { readonly kind: 'judged'; readonly view: OwnershipVerificationView }
  | { readonly kind: 'refused'; readonly reason: SubmitRefusal }
  | { readonly kind: 'unavailable' };

export interface SubmitInput {
  readonly uid: string;
  readonly ownerPropertyId: string;
  readonly fileId: string;
  /** SHA-256 (πεζό hex) που υπολόγισε ο πελάτης πριν το ανέβασμα (§3.8.3) — `null` από παλιό πελάτη· αν δοθεί, ελέγχεται. */
  readonly sha256?: string | null;
}

export interface SubmitDeps {
  readonly verifySeal: PdfSealVerifier;
  readonly readPdfText: (pdf: Buffer) => Promise<string[]>;
  readonly readBytes?: PkaBytesReader;
  readonly nowIso: string;
}

/** Η αγγελία, **μόνο** αν είναι ιδιωτική και δική του — αλλιώς `null`. Το γραφείο δεν επαληθεύει κατοχή. */
async function ownDossierOf(db: AdminFirestore, ownerPropertyId: string, uid: string): Promise<string | null | false> {
  const snap = await db.collection(COLLECTIONS.OWNER_PROPERTIES).doc(ownerPropertyId).get();
  const property = ownerPropertyFromDocument(snap.data(), ownerPropertyId);
  if (property === null) return false;
  const custody = custodyOf(property);
  if (custody.kind !== 'personal' || !mayAdminister(custody, { uid, companyId: null })) return false;
  return property.dossierId ?? null;
}

interface Evidence {
  readonly fileId: string;
  readonly digest: string;
  readonly kaekCodes: ReadonlyArray<string>;
  readonly beneficiaries: ReadonlyArray<{ readonly name: string; readonly taxIdHmac: string | null }>;
  readonly seal: OwnershipVerification['seal'];
  /** §3.8.4 */
  readonly document: NonNullable<OwnershipVerification['document']>;
}

function recordOf(
  id: string,
  input: SubmitInput,
  claimant: OwnershipVerification['claimant'],
  evidence: Evidence,
  verdict: OwnershipVerdict,
  nowIso: string,
): OwnershipVerification {
  const verified = verdict.status === 'verified';
  return {
    id,
    uid: input.uid,
    ownerPropertyId: input.ownerPropertyId,
    kaek: verdict.kaek,
    evidence: { fileId: evidence.fileId, digest: evidence.digest },
    seal: evidence.seal,
    document: evidence.document,
    claimant,
    status: verdict.status,
    reasons: verdict.reasons,
    createdAt: nowIso,
    decidedAt: verified ? nowIso : null,
    decidedBy: verified ? 'system' : null,
    reviewNote: null,
  };
}

/**
 * Ό,τι γράφτηκε — ποια απόδειξη έχασε τον ΚΑΕΚ (για να το μάθει ο κάτοχός της, ADR-900 §8 #2 Β3) και ποια αρχεία
 * άγγιξε η δέσμευση (για τα bytes, μετά) — ή η άρνηση της «μίας ενεργής αίτησης».
 */
type JudgedRecord =
  | {
      readonly kind: 'written';
      readonly record: OwnershipVerification;
      readonly supersededVerificationId: string | null;
      readonly touchedFiles: ReadonlyArray<DocumentReference>;
    }
  | { readonly kind: 'request-pending' };

/** Κρίση + κλειδαριές + δέσμευση ΠΚΑ + εγγραφή — ΜΙΑ συναλλαγή· όλες οι αναγνώσεις πριν από κάθε εγγραφή. */
async function commitJudgement(
  db: AdminFirestore,
  input: SubmitInput,
  claimant: OwnershipVerification['claimant'],
  evidence: Evidence,
  nowIso: string,
): Promise<JudgedRecord> {
  const id = generateOwnershipVerificationId();
  const singleKaek = evidence.kaekCodes.length === 1 ? evidence.kaekCodes[0] : null;

  return db.runTransaction(async (tx: Transaction): Promise<JudgedRecord> => {
    const pending = await tx.get(ownPendingVerificationQuery(db, input.ownerPropertyId, input.uid));
    if (!pending.empty) return { kind: 'request-pending' };
    const locks = await readClaimLocks(db, tx, singleKaek, claimant.taxId.hmac, input.ownerPropertyId);
    const evidenceFile = await readEvidenceFile(db, tx, evidence.fileId);
    const verdict = judgeOwnershipVerification({
      seal: evidence.seal,
      form: evidence.document.form,
      issuedOn: evidence.document.issuedOn,
      kaekCodes: evidence.kaekCodes,
      beneficiaries: evidence.beneficiaries,
      claimant: { legalName: claimant.legalName, taxIdHmac: claimant.taxId.hmac },
      kaekHolderUid: locks.kaekHolderUid,
      taxIdHolderUid: locks.taxIdHolderUid,
      uid: input.uid,
      nowIso,
    });
    const record = recordOf(id, input, claimant, evidence, verdict, nowIso);
    tx.set(db.collection(COLLECTIONS.OWNERSHIP_VERIFICATIONS).doc(id), record);
    const written = record.status === 'verified' ? writeClaimLocks(db, tx, locks, record, claimant.taxId.last3) : null;
    const touchedFiles = stageEvidenceMoves(tx, [
      evidenceMoveOf(evidenceFile, record.id, record.status),
      written?.supersededEvidence ?? null,
    ]);
    return { kind: 'written', record, supersededVerificationId: written?.supersededVerificationId ?? null, touchedFiles };
  });
}

/** Ταυτότητα λογαριασμού → ό,τι κρατά η επαλήθευση (όνομα + ΑΦΜ προστατευμένος). */
async function claimantOf(db: AdminFirestore, uid: string): Promise<OwnershipVerification['claimant'] | 'incomplete' | 'unavailable'> {
  const reading = await readOwnerIdentity(db, uid);
  if (reading.kind !== 'complete') return reading.kind;
  const { givenName, familyName, vatNumber } = reading.identity;
  return { legalName: composedDisplayName({ givenName, familyName }), taxId: protectTaxId(vatNumber) };
}

/**
 * Δέσμευση ΠΚΑ → κρίση σε συναλλαγή → bytes · ίχνος · ειδοποιήσεις **μετά**. Τα bytes κλειδώνουν **πρώτα** (δόγμα του
 * γραφέα διατήρησης): κάθε κρίση της υποβολής κρατά το ΠΚΑ (`pending-review` | `verified`).
 */
async function judgeAndAnnounce(
  db: AdminFirestore,
  input: SubmitInput,
  claimant: OwnershipVerification['claimant'],
  file: { readonly ref: DocumentReference; readonly data: Readonly<Record<string, unknown>> | undefined },
  evidence: Evidence,
  nowIso: string,
): Promise<SubmitOutcome> {
  if (file.data !== undefined) await preserveObjectBytes(file.data);
  const judged = await commitJudgement(db, input, claimant, evidence, nowIso);
  if (judged.kind === 'request-pending') {
    // Τα bytes κλειδώθηκαν πριν από την άρνηση — η βάση λέει πια την αλήθεια, τα bytes την ακολουθούν.
    await reconcileEvidenceBytes([file.ref]);
    return { kind: 'refused', reason: 'request-pending' };
  }
  const { record, supersededVerificationId, touchedFiles } = judged;
  await reconcileEvidenceBytes(touchedFiles);
  await recordVerificationAudit(record, null);
  await announceOwnershipDecision(db, record);
  await announceSupersededOwnership(db, supersededVerificationId);
  return { kind: 'judged', view: viewOfVerification(record, evidenceDisplayNameOf(file.data)) };
}

/**
 * **Επιλεξιμότητα πριν το αρχείο** (§3.8.3) — ο **ίδιος** αναγνώστης ταυτότητας με την υποβολή (`readOwnerIdentity`),
 * ώστε η οθόνη να μη ζητά ΠΚΑ που θα απορριπτόταν. `unavailable` ⇒ ο καλών δεν κρύβει τίποτα (κρίνει το `POST`).
 */
export async function readOwnershipEligibility(db: AdminFirestore, uid: string): Promise<OwnershipEligibility | 'unavailable'> {
  const reading = await readOwnerIdentity(db, uid);
  if (reading.kind === 'complete') return { identity: 'complete' };
  return reading.kind === 'incomplete' ? { identity: 'incomplete' } : 'unavailable';
}

/** Η υποβολή. Ποτέ δεν ρίχνει: κάθε αποτυχία γίνεται `unavailable` με log. */
export async function submitOwnershipVerification(
  db: AdminFirestore,
  input: SubmitInput,
  deps: SubmitDeps,
): Promise<SubmitOutcome> {
  try {
    const dossierId = await ownDossierOf(db, input.ownerPropertyId, input.uid);
    if (dossierId === false) return { kind: 'refused', reason: 'not-your-property' };

    const claimant = await claimantOf(db, input.uid);
    if (claimant === 'unavailable') return { kind: 'unavailable' };
    if (claimant === 'incomplete') return { kind: 'refused', reason: 'identity-incomplete' };

    const fileSnap = await db.collection(COLLECTIONS.FILES_PERSONAL).doc(input.fileId).get();
    const fileData = fileSnap.exists ? fileSnap.data() : undefined;
    const fileVerdict = judgePkaFile(input.fileId, fileData ?? null, { uid: input.uid, dossierId });
    if (fileVerdict.kind === 'refused') return fileVerdict;

    const pka = await downloadPka(fileVerdict.file, deps.readBytes);
    if (pka.kind === 'too-large') return { kind: 'refused', reason: 'certificate-too-large' };
    // 🔒 Ο διακομιστής ΔΕΝ εμπιστεύεται το αποτύπωμα του πελάτη: το ξαναϋπολογίζει από τα ίδια τα bytes.
    if (typeof input.sha256 === 'string' && pka.digest !== `sha256:${input.sha256}`) return { kind: 'refused', reason: 'evidence-mismatch' };

    const [sealVerdict, pages] = await Promise.all([deps.verifySeal(pka.bytes), deps.readPdfText(pka.bytes)]);
    const reading = readPkaText(pages);
    const seal = sealSummaryOf(sealVerdict);
    const form = classifyPkaDocument({ sealValid: seal.kind === 'valid', pageTexts: pages });
    return await judgeAndAnnounce(db, input, claimant, { ref: fileSnap.ref, data: fileData }, {
      fileId: input.fileId,
      digest: pka.digest,
      kaekCodes: reading.kaekCodes,
      beneficiaries: reading.beneficiaries.map((b) => ({ name: b.name, taxIdHmac: b.taxId === null ? null : taxIdHmac(b.taxId) })),
      seal,
      document: { form, issuedOn: reading.issuedOn },
    }, deps.nowIso);
  } catch (error) {
    logger.error('Η επαλήθευση κατοχής δεν ολοκληρώθηκε', {
      data: { ownerPropertyId: input.ownerPropertyId },
      error: error instanceof Error ? error.message : String(error),
    });
    return { kind: 'unavailable' };
  }
}
