/**
 * =============================================================================
 * 🏢 ENTERPRISE: useBatchFileOperations Hook
 * =============================================================================
 *
 * Shared hook for batch file operations (select, delete, download ZIP,
 * classify, AI classify, archive). Used by both FileManagerPageContent
 * and EntityFilesManager.
 *
 * @module components/shared/files/hooks/useBatchFileOperations
 * @enterprise ADR-031 - Canonical File Storage System
 */

import { useState, useCallback } from 'react';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  archiveFilesWithPolicy,
  unarchiveFilesWithPolicy,
  batchDownloadFilesWithPolicy,
  moveFilesToTrashWithPolicy,
  setFilesClassificationWithPolicy,
  type ArchiveFilesResponse,
} from '@/services/filesystem/file-mutation-gateway';
import { triggerExportDownload } from '@/lib/exports/trigger-export-download';
import { useNotifications } from '@/providers/NotificationProvider';
import { useFilesNotifications } from '@/hooks/notifications/useFilesNotifications';
import { useFileClassification, isAIClassifiable } from './useFileClassification';
import { createModuleLogger } from '@/lib/telemetry';
import type { FileRecord } from '@/types/file-record';
import { FILE_CLASSIFICATIONS, type FileClassification } from '@/config/domain-constants';
import { publishDuplicateConflicts } from '@/lib/files/duplicate-content-groups';
import { isPubliclyClassified } from '@/services/listings/agency-media-publication';
import type { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { fileCustodyKindOf, sharedFileCustodyKindOf } from '@/lib/files/file-custody';
import type { CustodyKind } from '@/lib/workspace/custody-scope';
import { nowISO } from '@/lib/date-local';

const logger = createModuleLogger('useBatchFileOperations');

// ============================================================================
// SSoT: Archive result feedback (used by entity + central file manager)
// ============================================================================

interface ArchiveFeedbackCallbacks {
  success: (msg: string) => void;
  warning: (msg: string) => void;
  error: (msg: string) => void;
}

/**
 * Handles archive API result and shows appropriate toast notification.
 * Returns true if the operation succeeded (caller should clear selection + refetch).
 */
export function showArchiveResultFeedback(
  result: ArchiveFilesResponse,
  totalCount: number,
  notify: ArchiveFeedbackCallbacks,
  t: (key: string, options?: Record<string, unknown>) => string,
): boolean {
  if (!result.success) {
    notify.error(result.errors[0] || t('batch.archiveError'));
    return false;
  }
  if (result.processedCount === 0) {
    notify.warning(t('batch.archiveNoChanges'));
    return true;
  }
  if (result.errors.length > 0) {
    notify.warning(t('batch.archivePartialSuccess', {
      processed: result.processedCount,
      failed: result.errors.length,
      total: totalCount,
    }));
    return true;
  }
  notify.success(t('batch.archiveSuccess', { count: result.processedCount }));
  return true;
}

// ============================================================================
// SSoT: Batch download as ZIP (used by entity + central file manager)
// ============================================================================

/**
 * Κατεβάζει τα δοσμένα αρχεία ως **ένα** ZIP.
 *
 * 🔑 **ΕΝΑ σώμα, δύο καλούντες** (N.18 / CHECK 3.28): ο κεντρικός διαχειριστής
 * (`file-manager-handlers`) και αυτό το hook έγραφαν **δίδυμο** σώμα 15 γραμμών —
 * ίδιο αίτημα, ίδιος χορός με `<a>`, ίδιο όνομα αρχείου. Η πύλη το έπιασε τη
 * στιγμή που το Β8 τα άγγιξε **και τα δύο** στο ίδιο commit.
 *
 * ⚠️ Ο χορός με το `<a>` **δεν** ξαναγράφεται εδώ: ζει στο
 * `lib/exports/trigger-export-download` (Domain B — το ZIP είναι ονομαστικά δικό
 * του), που καθαρίζει το object URL **μετά** το click αντί πριν.
 */
export async function downloadFilesAsZip(
  files: readonly FileRecord[],
  selectedIds: ReadonlySet<string>,
): Promise<void> {
  const selected = files.filter(file => selectedIds.has(file.id));
  if (selected.length === 0) return;

  // 🔑 ADR-866 §2.6.9 Β9 — ένα ZIP = **ένα** διαμέρισμα, αποδεδειγμένο από τα **ίδια** τα αρχεία
  //    (όπως το {@link trashFilesInBatch}). Μικτή επιλογή ⇒ άρνηση, ποτέ «το είδος του πρώτου».
  const custody = sharedFileCustodyKindOf(selected);
  if (custody === null) {
    logger.error('Batch download refused — selection spans custody partitions', { count: selected.length });
    return;
  }

  try {
    const blob = await batchDownloadFilesWithPolicy(selected.map(file => file.id), custody);
    triggerExportDownload({ blob, filename: `files_${nowISO().slice(0, 10)}.zip` });
  } catch (error) {
    logger.error('Batch download failed', { error });
  }
}

/**
 * Στέλνει τα δοσμένα αρχεία στον κάδο.
 *
 * 🔑 Ίδιος λόγος με το {@link downloadFilesAsZip}: **ΕΝΑ** σώμα για τους δύο
 * διαχειριστές αρχείων. Εδώ ο κλώνος ήταν **κάτω** από το κατώφλι των 50 tokens
 * της CHECK 3.28 — δηλαδή ο **επόμενος** που θα χτυπούσε, μόλις άλλαζε μια γραμμή.
 * Φεύγει τώρα μαζί με την κλάση του, όχι όταν κοκκινίσει.
 *
 * 🔑 ADR-866 §2.6.8 Β4 — δέχεται τα **αρχεία**, όχι σκέτα ids: το διαμέρισμα κάθε αρχείου το
 * αποδεικνύει το **ίδιο** το έγγραφο. Αρχείο χωρίς ακριβώς έναν κάτοχο ⇒ **άρνηση** πριν γραφτεί
 * οτιδήποτε (ποτέ μισή μαζική πράξη πάνω σε μαντεψιά).
 */
export async function trashFilesInBatch(
  files: readonly FileRecord[],
  selectedIds: ReadonlySet<string>,
  userId: string,
): Promise<void> {
  const targets: { id: string; custody: CustodyKind }[] = [];
  for (const file of files) {
    if (!selectedIds.has(file.id)) continue;
    const custody = fileCustodyKindOf(file);
    if (custody === null) throw new Error(`FILE_CUSTODY_UNKNOWN: ${file.id}`);
    targets.push({ id: file.id, custody });
  }
  // 🔑 ADR-845 §7.17 Α2 — τα εταιρικά σε ΕΝΑ αίτημα: ο διακομιστής ξαναπροβάλλει κάθε αγγελία μία φορά.
  await moveFilesToTrashWithPolicy(targets, userId);
}

/**
 * Χειροκίνητη διαβάθμιση δεδομένων σε πολλά αρχεία — ίδιος λόγος με το {@link trashFilesInBatch}.
 *
 * 🔑 **ΕΝΑ αίτημα για όλη τη δέσμη** (ADR-845 §7.17): ο διακομιστής ξαναπροβάλλει την αγγελία
 * **μία φορά ανά ακίνητο**, όχι μία ανά αρχείο.
 *
 * ⚠️ **Άρνηση ανά αρχείο ⇒ ρίψη**, όπως πριν: τότε την έδιναν οι κανόνες (`permission-denied`),
 * τώρα ο γραφέας με όνομα (`not-capable` · `not found`). Σιωπηλή μερική επιτυχία θα έλεγε στον
 * άνθρωπο «έγινε» για φωτογραφία που **έμεινε** δημόσια.
 */
export async function classifyFilesInBatch(
  fileIds: readonly string[],
  classification: FileClassification,
): Promise<void> {
  if (fileIds.length === 0) return;

  const result = await setFilesClassificationWithPolicy(fileIds, classification);
  if (result.errors.length > 0) {
    logger.error('Batch classification refused for some files', { errors: result.errors });
    throw new Error(`FILE_CLASSIFICATION_REFUSED: ${result.errors[0]}`);
  }
}

type ConfirmFn = ReturnType<typeof useConfirmDialog>['confirm'];
type TranslateFn = ReturnType<typeof useTranslation>['t'];

/**
 * 🧬 **Προειδοποίηση πριν δημοσιευτούν ίδια bytes δύο φορές** (ADR-841 Α14.7.6 · πρότυπο Google Photos «already backed
 * up»). Ο ΕΝΑΣ κριτής (`publishDuplicateConflicts`) πάνω σε **όλη** τη συλλογή — το ήδη δημόσιο αρχείο μπορεί να είναι
 * εκτός φίλτρου. Προειδοποίηση, **όχι** φραγμός: «Ακύρωση» ή «Δημοσίευση ούτως ή άλλως». `true` = προχώρα.
 */
async function confirmPublishDuplicates(
  peers: readonly FileRecord[],
  selectedIds: ReadonlySet<string>,
  confirm: ConfirmFn,
  t: TranslateFn,
): Promise<boolean> {
  const conflicts = publishDuplicateConflicts(peers, selectedIds, isPubliclyClassified);
  if (conflicts.length === 0) return true;
  const pairs = conflicts
    .map(({ file, sameAs }) => t('batch.publishDuplicatesPair', { file: file.displayName, sameAs: sameAs.displayName }))
    .join(' · ');
  return confirm({
    title: t('batch.publishDuplicatesTitle', { count: conflicts.length }),
    description: t('batch.publishDuplicatesDescription', { pairs }),
    variant: 'warning',
    confirmText: t('batch.publishDuplicatesConfirm'),
  });
}

// ============================================================================
// TYPES
// ============================================================================

interface UseBatchFileOperationsParams {
  /** Current file list (filtered) */
  files: FileRecord[];
  /**
   * 🧬 **Όλη** η συλλογή της οντότητας (όχι μόνο η φιλτραρισμένη) — η προειδοποίηση δημοσίευσης συγκρίνει με ό,τι είναι
   * **ήδη** δημόσιο, ακόμη κι αν το φίλτρο το κρύβει. Απόν ⇒ τα `files`.
   */
  contentPeers?: readonly FileRecord[];
  /** Ο διάλογος επιβεβαίωσης της οθόνης (`useConfirmDialog`)· απών ⇒ καμία προειδοποίηση δημοσίευσης. */
  confirm?: ConfirmFn;
  /** Current authenticated user ID */
  currentUserId: string;
  /** Refetch files callback */
  refetch: () => void | Promise<void>;
}

interface UseBatchFileOperationsReturn {
  /** Set of selected file IDs */
  selectedIds: Set<string>;
  /** Toggle selection of a single file */
  toggleSelect: (fileId: string) => void;
  /** Select all visible files */
  selectAll: () => void;
  /** Clear selection */
  clearSelection: () => void;
  /** Batch delete (move to trash) */
  handleBatchDelete: () => Promise<void>;
  /** Batch download as ZIP */
  handleBatchDownload: () => Promise<void>;
  /** Batch classify (manual data classification) */
  handleBatchClassify: (classification: FileClassification) => Promise<void>;
  /** Batch archive */
  handleBatchArchive: () => Promise<void>;
  /** Batch unarchive (restore from archive) */
  handleBatchUnarchive: () => Promise<void>;
  /** AI auto-classify selected files */
  handleAIClassify: () => Promise<void>;
  /** Whether AI classification is in progress */
  aiClassifying: boolean;
}

// ============================================================================
// HOOK
// ============================================================================

export function useBatchFileOperations({
  files,
  contentPeers,
  confirm,
  currentUserId,
  refetch,
}: UseBatchFileOperationsParams): UseBatchFileOperationsReturn {
  const { t } = useTranslation('files');
  // useNotifications kept only for showArchiveResultFeedback (needs raw callbacks + t)
  const { success, error, warning } = useNotifications();
  const fileNotifications = useFilesNotifications();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const { classifyBatch, classifyingIds } = useFileClassification();

  // ---- Selection ----

  const toggleSelect = useCallback((fileId: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(files.map(f => f.id)));
  }, [files]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  // ---- Batch Delete ----

  const handleBatchDelete = useCallback(async () => {
    if (!currentUserId) return;
    await trashFilesInBatch(files, selectedIds, currentUserId);
    setSelectedIds(new Set());
    refetch();
  }, [files, selectedIds, currentUserId, refetch]);

  // ---- Batch Download (ZIP) ----

  const handleBatchDownload = useCallback(async () => {
    // ⚠️ Το φίλτρο `f.downloadUrl` έφυγε στο Β8 — η ονομασία και η τοποθεσία είναι
    //    πλέον ευθύνη του διακομιστή.
    await downloadFilesAsZip(files, selectedIds);
  }, [selectedIds, files]);

  // ---- Batch Classify ----

  const handleBatchClassify = useCallback(async (classification: FileClassification) => {
    if (
      classification === FILE_CLASSIFICATIONS.PUBLIC &&
      confirm !== undefined &&
      !(await confirmPublishDuplicates(contentPeers ?? files, selectedIds, confirm, t))
    ) return;
    await classifyFilesInBatch(Array.from(selectedIds), classification);
    setSelectedIds(new Set());
    refetch();
  }, [selectedIds, refetch, confirm, contentPeers, files, t]);

  // ---- Batch Archive ----

  const handleBatchArchive = useCallback(async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    try {
      const result = await archiveFilesWithPolicy(ids);
      const succeeded = showArchiveResultFeedback(result, ids.length, { success, warning, error }, t);
      if (succeeded) {
        setSelectedIds(new Set());
        await refetch();
      }
    } catch (archiveError) {
      logger.error('Batch archive failed', { error: archiveError });
      fileNotifications.batch.archiveError();
    }
  }, [selectedIds, refetch, success, warning, error, t, fileNotifications]);

  // ---- Batch Unarchive ----

  const handleBatchUnarchive = useCallback(async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    try {
      const result = await unarchiveFilesWithPolicy(ids);
      if (!result.success) {
        fileNotifications.batch.unarchiveError(result.errors[0]);
        return;
      }
      fileNotifications.batch.unarchiveSuccess(result.processedCount);
      setSelectedIds(new Set());
      await refetch();
    } catch (unarchiveError) {
      logger.error('Batch unarchive failed', { error: unarchiveError });
      fileNotifications.batch.unarchiveError();
    }
  }, [selectedIds, refetch, fileNotifications]);

  // ---- AI Auto-Classify ----

  const handleAIClassify = useCallback(async () => {
    const classifiableIds = files
      .filter(f => selectedIds.has(f.id) && isAIClassifiable(f.contentType, f.originalFilename, f.ext, f.displayName))
      .map(f => f.id);

    if (classifiableIds.length === 0) {
      fileNotifications.batch.noAIClassifiableFiles();
      return;
    }

    await classifyBatch(classifiableIds, true);
    refetch();
  }, [selectedIds, files, classifyBatch, refetch, fileNotifications]);

  return {
    selectedIds,
    toggleSelect,
    selectAll,
    clearSelection,
    handleBatchDelete,
    handleBatchDownload,
    handleBatchClassify,
    handleBatchArchive,
    handleBatchUnarchive,
    handleAIClassify,
    aiClassifying: classifyingIds.size > 0,
  };
}
