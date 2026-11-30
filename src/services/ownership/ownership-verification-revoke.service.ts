/**
 * @module services/ownership/ownership-verification-revoke.service
 * @description **Ο ΓΡΑΦΕΑΣ ΤΩΝ ΜΕΤΑΒΑΣΕΩΝ ΤΟΥ ΚΑΤΟΧΟΥ** μιας επαλήθευσης κατοχής — η **ανάκληση** (`revoked`, ADR-900 §8 #2
 * Β3) και η **απόσυρση** (`withdrawn`, ADR-900 §3.8.2).
 *
 * Ανάκληση — δύο πόρτες, μία πράξη:
 * - **διαχειριστής** (`super_admin`, ουρά `/admin/ownership-verifications`): λόγος από το κλειστό σύνολο, από
 *   `verified` **ή** `superseded` (μια παλιά απόδειξη μπορεί να αποδειχθεί πλαστή αργότερα)·
 * - **ο ίδιος ο κάτοχος** (σχήμα Zillow «unclaim»): λόγος πάντα `owner-request`, μόνο τη **δική** του `verified`.
 *
 * Απόσυρση — **μόνο** ο ίδιος, **μόνο** από `pending-review` (σχήμα Google Business Profile «ακύρωση υποβολής»):
 * καμία κλειδαριά δεν γράφτηκε ποτέ για εκκρεμή αίτηση, άρα τίποτα να λυθεί εκτός από το ΠΚΑ. Η κούρσα με τον
 * διαχειριστή κλείνει από μόνη της: όποια συναλλαγή γράψει δεύτερη βλέπει `not-pending` / `not-withdrawable`.
 *
 * 🔑 **ΜΙΑ συναλλαγή** πάνω στις **ίδιες** κλειδαριές με την επαλήθευση (`ownership-claim-locks.ts`):
 * κατάσταση + κλειδαριές + (όταν έπεσε η τελευταία βεβαίωση) δημόσια μονάδα `historical` + λύση της δέσμευσης του
 * ΠΚΑ (`ownership-evidence-preservation.ts`). Bytes, ίχνος και ειδοποίηση **μετά**, ποτέ μέσα.
 *
 * Ο λόγος κρίνει τη μονάδα (UPRN · Zillow): `ownership-ended`/`owner-request` λένε «άλλαξε ο άνθρωπος», όχι
 * «δεν υπάρχει το σπίτι» ⇒ η μονάδα μένει. Καμία αυτόματη επαναφορά προηγούμενου κατόχου (Google Business
 * Profile): αν θέλει, ξαναϋποβάλλει.
 */

import 'server-only';

import type { DocumentReference, Firestore as AdminFirestore, Transaction } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { readReleaseLocks, releaseClaimLocks } from './ownership-claim-locks';
import { announceOwnershipDecision } from './ownership-decision-notifier.service';
import {
  evidenceMoveOf,
  readEvidenceFile,
  reconcileEvidenceBytes,
  stageEvidenceMoves,
} from './ownership-evidence-preservation';
import { recordVerificationAudit } from './ownership-verification-record';
import type {
  OwnershipRevocationReason,
  OwnershipVerification,
  OwnershipVerificationStatus,
} from '@/types/ownership-verification';

/** Ποιος ανακαλεί — η πόρτα **κρίνει** τι επιτρέπεται. */
export type RevocationActor =
  | { readonly kind: 'admin'; readonly uid: string }
  | { readonly kind: 'owner'; readonly uid: string };

export interface RevokeInput {
  readonly verificationId: string;
  readonly actor: RevocationActor;
  readonly reason: OwnershipRevocationReason;
  readonly note: string | null;
  readonly nowIso: string;
}

export type RevokeOutcome =
  | { readonly kind: 'revoked'; readonly unitRetired: boolean }
  | { readonly kind: 'refused'; readonly reason: 'not-found' | 'not-revocable' | 'reason-not-allowed' };

type RevokeResult = {
  readonly outcome: RevokeOutcome;
  readonly record: OwnershipVerification | null;
  /** Η κατάσταση **πριν** — για το ίχνος (`verified`/`superseded` → `revoked`). */
  readonly previous: OwnershipVerificationStatus | null;
  /** Τα ΠΚΑ που άγγιξε η λύση της δέσμευσης — τα bytes τα ακολουθούν μετά. */
  readonly touchedFiles: ReadonlyArray<DocumentReference>;
};

const refused = (reason: Extract<RevokeOutcome, { kind: 'refused' }>['reason']): RevokeResult => ({
  outcome: { kind: 'refused', reason },
  record: null,
  previous: null,
  touchedFiles: [],
});

/** Τι επιτρέπει η κάθε πόρτα — καθαρό, ελέγξιμο χωρίς Firestore. */
export function revocationRefusal(
  record: Pick<OwnershipVerification, 'uid' | 'status'>,
  actor: RevocationActor,
  reason: OwnershipRevocationReason,
): Extract<RevokeOutcome, { kind: 'refused' }>['reason'] | null {
  if (actor.kind === 'owner') {
    if (reason !== 'owner-request') return 'reason-not-allowed';
    // Ξένη απόδειξη = «δεν υπάρχει» για τον κάτοχο: η απάντηση δεν μαρτυρά ότι υπάρχει.
    if (record.uid !== actor.uid) return 'not-found';
    return record.status === 'verified' ? null : 'not-revocable';
  }
  if (reason === 'owner-request') return 'reason-not-allowed';
  return record.status === 'verified' || record.status === 'superseded' ? null : 'not-revocable';
}

async function applyRevocation(db: AdminFirestore, tx: Transaction, input: RevokeInput): Promise<RevokeResult> {
  const ref = db.collection(COLLECTIONS.OWNERSHIP_VERIFICATIONS).doc(input.verificationId);
  const snap = await tx.get(ref);
  if (!snap.exists) return refused('not-found');
  const current = snap.data() as OwnershipVerification;
  const refusal = revocationRefusal(current, input.actor, input.reason);
  if (refusal !== null) return refused(refusal);

  const locks = await readReleaseLocks(db, tx, current, input.reason);
  const evidenceFile = await readEvidenceFile(db, tx, current.evidence.fileId);
  const revoked: OwnershipVerification = {
    ...current,
    status: 'revoked',
    decidedAt: input.nowIso,
    decidedBy: input.actor.uid,
    reviewNote: input.note,
    revocationReason: input.reason,
  };
  const { unitRetired } = releaseClaimLocks(tx, locks, input.nowIso);
  const touchedFiles = stageEvidenceMoves(tx, [evidenceMoveOf(evidenceFile, revoked.id, revoked.status)]);
  tx.set(ref, revoked);
  return {
    outcome: { kind: 'revoked', unitRetired },
    record: revoked,
    previous: current.status,
    touchedFiles,
  };
}

/** Η ανάκληση — ΜΙΑ συναλλαγή· bytes, ίχνος + ειδοποίηση μετά. */
export async function revokeOwnershipVerification(db: AdminFirestore, input: RevokeInput): Promise<RevokeOutcome> {
  const result = await db.runTransaction((tx) => applyRevocation(db, tx, input));
  if (result.record !== null) {
    await reconcileEvidenceBytes(result.touchedFiles);
    await recordVerificationAudit(result.record, result.previous);
    await announceOwnershipDecision(db, result.record);
  }
  return result.outcome;
}

// ─── Η ΑΠΟΣΥΡΣΗ (ADR-900 §3.8.2) ─────────────────────────────────────────────────────────────────────────────

export interface WithdrawInput {
  readonly verificationId: string;
  /** Ο καλών — **πρέπει** να είναι ο ίδιος που υπέβαλε. */
  readonly uid: string;
  readonly nowIso: string;
}

export type WithdrawOutcome =
  | { readonly kind: 'withdrawn' }
  | { readonly kind: 'refused'; readonly reason: 'not-found' | 'not-withdrawable' };

/** Τι επιτρέπει η απόσυρση — καθαρό. Ξένη αίτηση = «δεν υπάρχει» (η απάντηση δεν μαρτυρά ότι υπάρχει). */
export function withdrawalRefusal(
  record: Pick<OwnershipVerification, 'uid' | 'status'>,
  uid: string,
): Extract<WithdrawOutcome, { kind: 'refused' }>['reason'] | null {
  if (record.uid !== uid) return 'not-found';
  return record.status === 'pending-review' ? null : 'not-withdrawable';
}

type WithdrawResult = {
  readonly outcome: WithdrawOutcome;
  readonly record: OwnershipVerification | null;
  readonly touchedFiles: ReadonlyArray<DocumentReference>;
};

async function applyWithdrawal(db: AdminFirestore, tx: Transaction, input: WithdrawInput): Promise<WithdrawResult> {
  const ref = db.collection(COLLECTIONS.OWNERSHIP_VERIFICATIONS).doc(input.verificationId);
  const snap = await tx.get(ref);
  const current = snap.exists ? (snap.data() as OwnershipVerification) : null;
  const refusal = current === null ? 'not-found' : withdrawalRefusal(current, input.uid);
  if (current === null || refusal !== null) {
    return { outcome: { kind: 'refused', reason: refusal ?? 'not-found' }, record: null, touchedFiles: [] };
  }

  const evidenceFile = await readEvidenceFile(db, tx, current.evidence.fileId);
  // Καμία απόφαση: `decidedBy` = ο ίδιος (το ίχνος λέει ποιος), καμία ειδοποίηση (ο notifier σωπαίνει στο `withdrawn`).
  const withdrawn: OwnershipVerification = { ...current, status: 'withdrawn', decidedAt: input.nowIso, decidedBy: input.uid };
  const touchedFiles = stageEvidenceMoves(tx, [evidenceMoveOf(evidenceFile, withdrawn.id, withdrawn.status)]);
  tx.set(ref, withdrawn);
  return { outcome: { kind: 'withdrawn' }, record: withdrawn, touchedFiles };
}

/** Η απόσυρση — ΜΙΑ συναλλαγή· bytes + ίχνος μετά. Καμία ειδοποίηση: πράξη του ίδιου. */
export async function withdrawOwnershipVerification(db: AdminFirestore, input: WithdrawInput): Promise<WithdrawOutcome> {
  const result = await db.runTransaction((tx) => applyWithdrawal(db, tx, input));
  if (result.record !== null) {
    await reconcileEvidenceBytes(result.touchedFiles);
    await recordVerificationAudit(result.record, 'pending-review');
  }
  return result.outcome;
}
