'use client';

/**
 * @fileoverview **ΑΝΕΒΑΣΜΑ ΜΕ ΤΑΥΤΟΤΗΤΑ ΑΠΟ ΤΟ ΠΕΡΙΕΧΟΜΕΝΟ** — ίδια bytes στην ίδια οντότητα ⇒ **ένα** αρχείο (ADR-900 §3.8.3).
 * @related services/filesystem/upload-entity-file (ο ΕΝΑΣ αγωγός) · lib/hash/sha256 · services/enterprise-id.service
 * @module services/filesystem/content-addressed-upload
 *
 * 🔴 **Το περιστατικό** (2026-11-30): κάθε προσπάθεια επαλήθευσης κατοχής ανέβαζε το ΠΚΑ με **νέα τυχαία** ταυτότητα,
 * **πριν** κριθεί η υποβολή ⇒ πέντε αντίγραφα του ίδιου εγγράφου στον φάκελο. Το `Idempotency-Key` προστάτευε μόνο το
 * POST, όχι το ανέβασμα.
 *
 * 🔑 **Η ταυτότητα ΕΙΝΑΙ το αποτύπωμα** (σχήμα Dropbox `content_hash` / Drive `md5Checksum`, ένα βήμα πιο πέρα): εκείνοι
 * **ψάχνουν** διπλότυπο με ερώτημα· εδώ το `fileId = generateDeterministicFileId('{entityType}:{entityId}:{sha256}')`, άρα
 * «υπάρχει ήδη;» είναι **μία** ανάγνωση κατά ταυτότητα — κανένας δείκτης, καμία λίστα, κανένας αγώνας δύο καρτελών που να
 * γεννά δύο (οι κανόνες δέχονται γέννηση **μόνο** σε κενό: `resource == null`). Προηγούμενο στο έργο:
 * `server/catalog/media-quarantine.server.ts` · ADR-736 (συνημμένα DXF).
 *
 * | Τι βρίσκει η ανάγνωση | Τι γίνεται |
 * |---|---|
 * | τίποτα | ανέβασμα στην ταυτότητα του περιεχομένου |
 * | ζωντανό αρχείο (`ready`, όχι στον κάδο) | **επαναχρησιμοποίηση** — μηδέν bytes |
 * | `pending` (κομμένο ανέβασμα) | **συνέχιση** στην ίδια διαδρομή, από τον ίδιο αγωγό (`pending → ready`) |
 * | `failed` ή στον κάδο | νέο αρχείο με **τυχαία** ταυτότητα — ⛔ ποτέ σιωπηλή επαναφορά από τον κάδο: ο άνθρωπος το πέταξε |
 *
 * ⚠️ Ο διακομιστής **δεν εμπιστεύεται** το αποτύπωμα του πελάτη: το ξαναϋπολογίζει από τα bytes και αρνείται διαφορά
 * (`evidence-mismatch`).
 */

import type { DocumentData } from 'firebase/firestore';

import { FILE_STATUS } from '@/config/domain-constants';
import { FILE_COLLECTION } from '@/lib/files/file-custody';
import { isPermissionDeniedError } from '@/lib/error-utils';
import { isLiveFileRecord } from '@/lib/files/container-file-verdict';
import { sha256Hex } from '@/lib/hash/sha256';
import { custodyKindOfScope } from '@/lib/workspace/custody-scope';
import { generateDeterministicFileId } from '@/services/enterprise-id.service';
import { firestoreQueryService } from '@/services/firestore/firestore-query.service';
import {
  transferAndFinalizeEntityFile,
  uploadEntityFile,
  type EntityFileUploadSpec,
} from '@/services/filesystem/upload-entity-file';

export interface ContentAddressedUpload {
  readonly fileId: string;
  /** SHA-256 των bytes, πεζό δεκαεξαδικό — ο διακομιστής το επαληθεύει. */
  readonly sha256: string;
  /** `true` ⇒ το αρχείο υπήρχε ήδη ζωντανό· δεν μεταφέρθηκε κανένα byte. */
  readonly reused: boolean;
}

/** Η ταυτότητα των bytes **μέσα σε μια οντότητα** — η ίδια φωτογραφία σε δύο φακέλους είναι δύο αρχεία. */
export function contentAddressedFileId(entityType: string, entityId: string, sha256: string): string {
  return generateDeterministicFileId(`${entityType}:${entityId}:${sha256}`);
}

type ExistingRecord =
  | { readonly kind: 'absent' }
  | { readonly kind: 'live' }
  | { readonly kind: 'interrupted'; readonly storagePath: string }
  | { readonly kind: 'unusable' };

/**
 * **«Υπάρχει ήδη;»** — μία ανάγνωση κατά ταυτότητα, όπου η **άρνηση σημαίνει «όχι δικό μου ⇒ απόν»**.
 *
 * 🔴 **Μετρημένο ζωντανά (2026-11-30)**: ο κανόνας `get` του `files_personal` κρίνει `resource.data.userId` ⇒ σε έγγραφο
 * που **δεν υπάρχει** (κάθε ΠΡΩΤΟ ανέβασμα) απαντά `permission-denied` — και το ίδιο κάνει ερώτημα `userId == uid ∧
 * documentId() == id` (μετρημένο). Το jest με ψεύτικο `getDoc` ήταν πράσινο.
 *
 * 🔑 **Γιατί η άρνηση ⇒ `absent` είναι ορθή, όχι μαντεψιά** (σχήμα «create-if-absent»): η ταυτότητα παράγεται από τη
 * **δική μου** οντότητα· αν το αρχείο υπάρχει **και** είναι δικό μου, η ανάγνωση **περνά**. Ό,τι άλλο μένει (απόν, ή ξένο)
 * το κρίνει ο κανόνας `create`, που δέχεται γέννηση **μόνο** σε κενό (`resource == null`) ⇒ πάνω σε ξένο η γέννηση
 * **αποτυγχάνει ρητά**, τίποτα δεν γράφεται.
 *
 * ⛔ **Απορρίφθηκε**: χαλάρωση του κανόνα σε `resource == null || …` — θα έκανε την ταυτότητα-από-περιεχόμενο **μαντείο
 * ύπαρξης** για ξένους («περιέχει ο φάκελος Χ αυτό το έγγραφο;»), η γνωστή διαρροή του dedup της Dropbox.
 */
async function existingRecordOf(spec: EntityFileUploadSpec, fileId: string): Promise<ExistingRecord> {
  let data: DocumentData | null;
  try {
    data = await firestoreQueryService.getById<DocumentData>(FILE_COLLECTION[custodyKindOfScope(spec.custody)], fileId);
  } catch (error) {
    if (isPermissionDeniedError(error)) return { kind: 'absent' };
    throw error;
  }
  if (data === null) return { kind: 'absent' };
  if (isLiveFileRecord(data)) return { kind: 'live' };
  if (data.isDeleted !== true && data.status === FILE_STATUS.PENDING && typeof data.storagePath === 'string') {
    return { kind: 'interrupted', storagePath: data.storagePath };
  }
  return { kind: 'unusable' };
}

/**
 * **Ανεβάζει το αρχείο μία φορά** — όσες φορές κι αν κληθεί με τα ίδια bytes για την ίδια οντότητα.
 * Πετά σε αποτυχία, όπως ο {@link uploadEntityFile}.
 */
export async function uploadEntityFileOnce(spec: EntityFileUploadSpec, file: File): Promise<ContentAddressedUpload> {
  const sha256 = await sha256Hex(await file.arrayBuffer());
  const addressed = contentAddressedFileId(spec.entityType, spec.entityId, sha256);
  const existing = await existingRecordOf(spec, addressed);

  switch (existing.kind) {
    case 'live':
      return { fileId: addressed, sha256, reused: true };
    case 'interrupted':
      await transferAndFinalizeEntityFile(
        { fileId: addressed, storagePath: existing.storagePath, custody: spec.custody, onProgress: spec.onProgress },
        file,
      );
      return { fileId: addressed, sha256, reused: false };
    case 'absent': {
      const { fileId } = await uploadEntityFile({ ...spec, fileId: addressed }, file);
      return { fileId, sha256, reused: false };
    }
    case 'unusable': {
      // Χωρίς `fileId` στο spec ⇒ νέα τυχαία ταυτότητα (ο καλών δεν δίνει ποτέ δική του εδώ).
      const { fileId } = await uploadEntityFile(spec, file);
      return { fileId, sha256, reused: false };
    }
  }
}
