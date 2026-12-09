/**
 * =============================================================================
 * Ο ΚΡΙΤΗΣ ΔΕΣΜΕΥΣΗΣ ΑΡΧΕΙΟΥ — καθαρός, χωρίς SDK (ADR-864 §21)
 * =============================================================================
 *
 * **Το ερώτημα**: *«επιτρέπεται να σβηστεί ΟΡΙΣΤΙΚΑ αυτό το αρχείο τώρα;»*
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 🔑 ΣΙΩΠΗΛΗ ΔΕΣΜΕΥΣΗ — ΟΠΩΣ ΤΑ GOOGLE VAULT · BOX GOVERNANCE · MICROSOFT PURVIEW
 * ─────────────────────────────────────────────────────────────────────────────
 * Η δέσμευση **δεν** απαγορεύει τον κάδο. Ο χρήστης που «σβήνει» αρχείο σε δέσμευση
 * το βλέπει να φεύγει· αυτό που **δεν** γίνεται ποτέ είναι η **οριστική** διαγραφή
 * (Firestore **και** bytes) ώσπου να αρθεί. Vault: *«the user can't access the file
 * anymore but the file isn't purged»*· Box: *«users can delete content under Legal
 * Hold … a silent legal hold»*. Γι' αυτό αυτός ο κριτής **δεν** ρωτιέται από τον κάδο —
 * ρωτιέται από **κάθε** διαδρομή οριστικής διαγραφής.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 📜 Η ΜΙΑ ΕΞΑΙΡΕΣΗ: RECORD — ΟΠΩΣ ΤΟ «DECLARE AS RECORD» ΤΟΥ MICROSOFT PURVIEW (ADR-916 Φ-Δ.6)
 * ─────────────────────────────────────────────────────────────────────────────
 * Νομικό τεκμήριο (το αντίτυπο Πρωτοκόλλου παράδοσης της εταιρείας): Purview *«Delete: Blocked»* — άρα **ούτε κάδος**.
 * Δεν τοποθετείται και δεν αίρεται από άνθρωπο (`PlaceableHoldType` το αποκλείει· ο γραφέας αρνείται `record-immutable`).
 * `isDeclaredRecord` = **ίδια απάντηση** με το `fileIsNotDeclaredRecord()` του `firestore.rules`, σκέλος προς σκέλος.
 *
 * ⚠️ **Χωρίς `server-only`, επίτηδες**: τον ρωτούν και ο διακομιστής (`isFileHeld`) και
 * το client module του κύκλου ζωής — ένας κριτής, όχι δύο αντίγραφα που αποκλίνουν.
 *
 * @module lib/files/file-hold
 * @see services/file-record/file-hold.service — ο ΕΝΑΣ γραφέας
 */

import { HOLD_TYPES, type HoldType } from '@/config/domain-constants';
import { normalizeToMillisOrNull } from '@/lib/date-local';
import { fileCustodyKindOf, type FileOwnerFields } from '@/lib/files/file-custody';
import { enterpriseIdType } from '@/services/enterprise-id-parse';
import { ENTERPRISE_ID_PREFIXES, type EnterpriseIdPrefix } from '@/services/enterprise-id-prefixes';

/**
 * **Τα κλειδιά της δέσμευσης** — έξοδος **μόνο** του γραφέα του διακομιστή (AIP-216
 * output-only). Ο `holdCustodyUnchanged()` του `firestore.rules` απαριθμεί **ακριβώς**
 * αυτά· η άγκυρα `file-hold.test.ts` κοκκινίζει σε απόκλιση.
 */
export const FILE_HOLD_FIELDS = [
  'hold',
  'holdPlacedBy',
  'holdPlacedAt',
  'holdReason',
  'holdReleasedBy',
  'holdReleasedAt',
  'retentionUntil',
  'preservedFor',
] as const;

/**
 * Οι δεσμεύσεις που **τοποθετούνται** από άνθρωπο — το `none` είναι η απουσία, όχι είδος· το `record` το βάζει μόνο σύστημα
 * στη γέννηση (Purview: ο χρήστης δεν «αφαιρεί» record).
 */
export type PlaceableHoldType = Exclude<HoldType, typeof HOLD_TYPES.NONE | typeof HOLD_TYPES.RECORD>;

const PLACEABLE_HOLD_TYPES: readonly PlaceableHoldType[] = [HOLD_TYPES.LEGAL, HOLD_TYPES.REGULATORY, HOLD_TYPES.ADMIN];

/** Φρουρός του σύρματος: `unknown → PlaceableHoldType`. */
export function isPlaceableHoldType(value: unknown): value is PlaceableHoldType {
  return typeof value === 'string' && (PLACEABLE_HOLD_TYPES as readonly string[]).includes(value);
}

/** Ανώτατο μήκος αιτιολογίας δέσμευσης — κείμενο συμμόρφωσης, όχι έγγραφο. */
export const HOLD_REASON_MAX_LENGTH = 500;

/**
 * **Η αιτιολογία από το σύρμα** — κομμένη, μη κενή, εντός ορίου — ή `null` (⇒ 400).
 * Κοινή σε **κάθε** δέσμευση (αρχείο · αποδεικτικό): Vault και Purview απαιτούν όνομα/λόγο.
 */
export function holdReasonOf(value: unknown): string | null {
  const reason = typeof value === 'string' ? value.trim() : '';
  return reason.length === 0 || reason.length > HOLD_REASON_MAX_LENGTH ? null : reason;
}

/** Το ελάχιστο σχήμα που χρειάζεται ο κριτής — δέχεται `FileRecord` ή ωμό έγγραφο. */
export interface FileHoldSubject {
  readonly hold?: HoldType | string | null;
  readonly retentionUntil?: unknown;
  /** ADR-916 Φ-Δ.7α — ωμό: ο κριτής ρωτά μόνο «κρατά κάποιος ακόμη απόδειξη;» (`isPreserved`). */
  readonly preservedFor?: unknown;
}

/** Υπάρχει ενεργή (μη `none`) δέσμευση; Απουσία ⇒ όχι. */
export function hasActiveHold(subject: FileHoldSubject): boolean {
  return typeof subject.hold === 'string' && subject.hold !== HOLD_TYPES.NONE;
}

/**
 * **Δεσμεύεται το αρχείο;** — δέσμευση **ή** διατήρηση που δεν έληξε.
 *
 * 🔒 **Fail-closed**: `retentionUntil` που **δεν διαβάζεται** ⇒ δεσμεύεται. Ο παλιός
 * έλεγχος (`new Date(x) > new Date()`) έδινε `false` σε άκυρη ημερομηνία, δηλαδή
 * αλλοιωμένη διατήρηση **άνοιγε** τη διαγραφή.
 */
export function isHoldActive(subject: FileHoldSubject, nowMillis: number): boolean {
  if (hasActiveHold(subject)) return true;
  const retention = subject.retentionUntil;
  if (retention === undefined || retention === null) return false;
  const retainUntil = normalizeToMillisOrNull(retention);
  return retainUntil === null || retainUntil > nowMillis;
}

/**
 * **Διατηρείται;** — ο ΔΕΥΤΕΡΟΣ άξονας του ίδιου συστήματος (ADR-916 Φ-Δ.7α · ADR-864 §21.11).
 *
 * 🧷 Purview «retention wins over deletion» + «πολλές διατηρήσεις ενώνονται»: το `preservedFor` κρατά τις αποδείξεις
 * (`phdl_*` — γραμμές καθολικού παράδοσης χωρίς sha256) που χρειάζονται ακόμη τα bytes ως **γενιά-πηγή**. Όχι νέο είδος
 * `hold`: η δέσμευση είναι **μία** τη φορά, και μια πηγή υπό νόμιμη δέσμευση πρέπει να διατηρείται **και** για παράδοση.
 * Σιωπηλή, όπως η δέσμευση: **δεν** απαγορεύει τον κάδο, μόνο την οριστική διαγραφή — και μόνο όσο λείπει η απόδειξη.
 *
 * 🔒 **Fail-closed**, σκέλος προς σκέλος με το `holdAllowsHardDelete()`: απουσία / `null` / κενός πίνακας ⇒ όχι·
 * οτιδήποτε άλλο (μη κενός πίνακας **ή** αλλοιωμένη τιμή) ⇒ διατηρείται.
 */
export function isPreserved(subject: FileHoldSubject): boolean {
  const { preservedFor } = subject;
  if (preservedFor === undefined || preservedFor === null) return false;
  return !Array.isArray(preservedFor) || preservedFor.length > 0;
}

/** Το ελάχιστο σχήμα του record — δέσμευση · σημάδι Πρωτοκόλλου (ωμό: ο κριτής ρωτά μόνο «υπάρχει;») · κάτοχος. */
export interface FileRecordSubject extends FileHoldSubject, FileOwnerFields {
  readonly handoverProtocolOf?: unknown;
}

/**
 * **Είναι record;** — δέσμευση `record` **ή** σημάδι Πρωτοκόλλου **έξω από το προσωπικό διαμέρισμα** (ADR-916 Φ-Δ.6).
 *
 * 🔒 Δύο ανεξάρτητα κλειδιά, όπως ο κανόνας. Το σημάδι μετρά με την **παρουσία** του (`in`), όχι με την εγκυρότητά του:
 * ο γραφέας το γράφει μόνο όταν υπάρχει (`file-record-core.ts`), άρα κλειδί με `null` = αλλοιωμένο ⇒ fail-closed.
 * ⚠️ Το αντίτυπο του **αγοραστή** (`files_personal`) κουβαλά το **ίδιο** σημάδι και είναι **δικό του** — ο κανόνας ζει μόνο
 * στο `match /files`. Ο κριτής το ξεχωρίζει από τον **κάτοχο** του εγγράφου· άγνωστος κάτοχος ⇒ record (fail-closed).
 */
export function isDeclaredRecord(subject: FileRecordSubject): boolean {
  if (subject.hold === HOLD_TYPES.RECORD) return true;
  return subject.handoverProtocolOf !== undefined && fileCustodyKindOf(subject) !== 'personal';
}

// =============================================================================
// 👁️ ΟΡΑΤΗ ΔΙΑΤΗΡΗΣΗ — ΤΟ ΑΡΧΕΙΟ ΕΙΝΑΙ ΣΕ ΧΡΗΣΗ ΩΣ ΑΠΟΔΕΙΞΗ (ADR-900 §3.8.2 · ADR-864 §21)
// =============================================================================

/**
 * **Τα είδη απόδειξης που ο κάτοχος ΞΕΡΕΙ ότι ξεκίνησε** — κλειστό σύνολο, ανά πρόθεμα id (N.6). Η διατήρηση αυτών
 * **δεν** είναι σιωπηλή: ο κάδος αρνείται με λόγο και διέξοδο, η γραμμή του φακέλου δείχνει σήμα (Odoo: διαγραφή
 * εγγράφου δεμένου σε ενεργή πράξη ⇒ ρητό σφάλμα· DMS: έγγραφο σε ενεργή διαδικασία δεν σβήνεται).
 *
 * ⚠️ Ό,τι **δεν** είναι εδώ μένει σιωπηλό, όπως ορίζει ο {@link isPreserved}: οι γραμμές παράδοσης (`phdl_*`,
 * ADR-916) κρατούν πηγές που ο χρήστης **δεν** ξέρει ότι κρατιούνται (Purview «retention wins over deletion»).
 */
const VISIBLE_PROOF_KINDS = {
  [ENTERPRISE_ID_PREFIXES.OWNERSHIP_VERIFICATION]: 'ownership-verification',
  // ADR-963 §4.10 — η βεβαίωση τράπεζας ζει όσο ζει ο λογαριασμός· αποσύρεται από την κάρτα του λογαριασμού.
  [ENTERPRISE_ID_PREFIXES.BANK_ACCOUNT]: 'bank-attestation',
} as const satisfies Partial<Record<EnterpriseIdPrefix, string>>;

export type VisibleProofKind = (typeof VISIBLE_PROOF_KINDS)[keyof typeof VISIBLE_PROOF_KINDS];

/** Φρουρός του σύρματος: `unknown → VisibleProofKind` — η άρνηση κάδου ταξιδεύει ως κείμενο, ο πελάτης δεν την εμπιστεύεται. */
export function isVisibleProofKind(value: unknown): value is VisibleProofKind {
  return typeof value === 'string' && (Object.values(VISIBLE_PROOF_KINDS) as readonly string[]).includes(value);
}

function visibleProofKindOfId(proofId: unknown): VisibleProofKind | null {
  if (typeof proofId !== 'string') return null;
  const prefix = enterpriseIdType(proofId);
  return prefix !== null && Object.prototype.hasOwnProperty.call(VISIBLE_PROOF_KINDS, prefix)
    ? VISIBLE_PROOF_KINDS[prefix as keyof typeof VISIBLE_PROOF_KINDS]
    : null;
}

/** **Σε ποια ορατή διαδικασία χρησιμοποιείται το αρχείο;** — η πρώτη που βρεθεί, ή `null` (καμία / μόνο σιωπηλές). */
export function visibleProofKindOf(subject: FileHoldSubject): VisibleProofKind | null {
  const { preservedFor } = subject;
  if (!Array.isArray(preservedFor)) return null;
  for (const proofId of preservedFor) {
    const kind = visibleProofKindOfId(proofId);
    if (kind !== null) return kind;
  }
  return null;
}

/** Γιατί **δεν** πετιέται στον κάδο — κλειστό σύνολο. Η απλή δέσμευση **δεν** είναι λόγος (σιωπηλή). */
export type FileTrashBlock = 'record' | 'in-use-as-proof';

/**
 * **Ο ΕΝΑΣ κριτής κάδου** για κουμπί **και** πόρτα (`judgeFileTrash`) — `null` = ο κάδος επιτρέπεται από αυτή την πλευρά.
 * Σειρά: το record (μόνιμο) πριν από τη χρήση ως απόδειξη (παροδική — λύνεται με απόσυρση/αποδέσμευση).
 */
export function fileTrashBlockOf(subject: FileRecordSubject): FileTrashBlock | null {
  if (isDeclaredRecord(subject)) return 'record';
  return visibleProofKindOf(subject) !== null ? 'in-use-as-proof' : null;
}
