/**
 * =============================================================================
 * FilesList — Enterprise-grade file list display component
 * =============================================================================
 *
 * Displays FileRecords with professional UI patterns (Salesforce/Microsoft style).
 * Inline rename, description editing, delete/unlink confirmations.
 *
 * @module components/shared/files/FilesList
 * @enterprise ADR-031 - Canonical File Storage System
 */

'use client';

import React from 'react';
import { getStatusColor, getStatusSurfaceClass } from '@/lib/design-system';
import { FileText, Calendar, HardDrive, Link2, Check, X } from 'lucide-react';
import type { FileRecord } from '@/types/file-record';
import type { FileRecordWithLinkStatus } from './hooks/useEntityFiles';
import { FileThumbnail } from './FileThumbnail';
import { fileSequenceItem } from '@/lib/files/file-sequence';
import { fileTrashBlockOf } from '@/lib/files/file-hold';
import { FileRowActions } from './FileRowActions';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useIconSizes } from '@/hooks/useIconSizes';
import { useBorderTokens } from '@/hooks/useBorderTokens';
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors';
import { INTERACTIVE_PATTERNS } from '@/components/ui/effects';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { useFileDisplayName } from '@/hooks/useFileDisplayName';
import { formatFileSize } from '@/utils/file-validation';
import { formatDate } from '@/lib/intl-utils';
import { DeleteConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DeletionBlockedDialog } from '@/components/shared/DeletionBlockedDialog';
import { useFileListActions } from './hooks/useFileListActions';
import { useClassifyAgain } from './ClassifyAgainProvider';
import { useRetiredKind } from '@/lib/firestore/retired-record-context';
import { useUserDisplayNames, seedUserNameCache } from '@/hooks/useUserDisplayNames';
import { useAuth } from '@/auth/hooks/useAuth';
import { FileHandoverBadge } from './FileHandoverBadge';
import { FileRecordBadge } from './FileRecordBadge';
import { FileProofBadge } from './FileProofBadge';
import { ClassifyAgainButton } from './ClassifyAgainButton';
import { ContactEvidenceBadge } from '@/components/contacts/document-evidence/ContactEvidenceBadge';
import { needsEvidenceReading } from '@/lib/contacts/contact-evidence-comparison';
import { purposeHasEvidence } from '@/config/contact-document-evidence';

// ============================================================================
// TYPES
// ============================================================================

export interface FilesListProps {
  files: FileRecordWithLinkStatus[];
  loading?: boolean;
  onDelete?: (fileId: string) => Promise<void>;
  onView?: (file: FileRecord) => void;
  onDownload?: (file: FileRecord) => void;
  onRename?: (fileId: string, newDisplayName: string) => void;
  onDescriptionUpdate?: (fileId: string, description: string) => void;
  currentUserId?: string;
  onLink?: (file: FileRecord) => void;
  onUnlink?: (fileId: string) => Promise<void>;
  showLinkAction?: boolean;
  entityType?: string;
  selectedIds?: Set<string>;
  onToggleSelect?: (fileId: string) => void;
}

// ============================================================================
// COMPONENT
// ============================================================================

export function FilesList({
  files,
  loading = false,
  onDelete,
  onView,
  onDownload,
  onRename,
  onDescriptionUpdate,
  currentUserId,
  onLink,
  onUnlink,
  showLinkAction = false,
  entityType,
  selectedIds,
  onToggleSelect,
}: FilesListProps) {
  const iconSizes = useIconSizes();
  const { quick } = useBorderTokens();
  const colors = useSemanticColors();
  const { t } = useTranslation('files');
  const translateDisplayName = useFileDisplayName();

  const { user } = useAuth();
  // Pre-seed cache with current user (displayName may be null for email/password accounts)
  if (user?.uid) {
    const name = user.displayName || user.email || '';
    if (name) seedUserNameCache(user.uid, name);
  }

  const uploaderUids = files.map(f => f.createdBy).filter(Boolean);
  const uploaderNames = useUserDisplayNames(uploaderUids);

  // Dynamic entity name for link/unlink tooltips
  const entityName = t(`list.entityName.${entityType ?? 'building'}`);
  const linkFileLabel = t('list.linkFile', { entity: entityName });
  const unlinkFileLabel = t('list.unlinkFile', { entity: entityName });

  // ADR-950 §8.12 — η ΜΙΑ πράξη «ξαναδιάβασε + ανανέωσε» (`ClassifyAgainProvider`), κοινή με τον πίνακα τεκμηρίων.
  const { classifyAgain, classifyingIds } = useClassifyAgain();
  // Αποσυρμένη μητρική εγγραφή (ADR-329 §3.9): η επανάληψη ταξινόμησης ΓΡΑΦΕΙ στο αρχείο ⇒ δεν προσφέρεται.
  // Η ίδια απάντηση κρίνει και την κενή κατάσταση (Ν1): προτροπή προς κουμπί μόνο όπου το κουμπί ζωγραφίζεται.
  const parentIsLive = useRetiredKind() === null;
  const canRetryClassify = parentIsLive;

  // All interactive state + handlers from extracted hook
  const actions = useFileListActions({
    onDelete, onView, onDownload, onRename, onDescriptionUpdate,
    onLink, onUnlink, currentUserId,
  });

  // Loading state
  if (loading) {
    return (
      <section className="space-y-2" role="status" aria-label={t('list.loadingFiles')}>
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className={`p-2 bg-card ${quick.card} border animate-pulse`}
            aria-hidden="true"
          >
            <div className="flex items-center space-x-3">
              <div className={`w-12 h-12 bg-muted ${quick.card}`} />
              <div className="flex-1 space-y-2">
                <div className="h-4 bg-muted rounded w-3/4" />
                <div className="h-3 bg-muted rounded w-1/2" />
              </div>
            </div>
          </div>
        ))}
      </section>
    );
  }

  // Empty state
  if (files.length === 0) {
    return (
      <section
        className={`p-2 text-center ${colors.bg.muted} ${quick.card}`}
        role="status"
        aria-label={t('list.noFiles')}
      >
        <FileText className={`${iconSizes.xl} mx-auto mb-2 ${colors.text.muted}`} />
        <p className={cn("text-sm", colors.text.muted)}>
          {parentIsLive ? t('list.noFilesDescription') : t('list.noFiles')}
        </p>
      </section>
    );
  }

  // Files list
  return (
    <section className="space-y-2" role="region" aria-labelledby="files-list-heading">
      <h3 id="files-list-heading" className="sr-only">
        {t('list.filesList')}
      </h3>

      {files.map((file) => (
        <article
          key={file.id}
          {...fileSequenceItem(file.id)}
          className={`group flex items-center justify-between gap-2 p-2 bg-card ${quick.card} border ${INTERACTIVE_PATTERNS.SUBTLE_HOVER} cursor-pointer`}
          aria-label={`${t('list.file')}: ${translateDisplayName(file)}`}
          onClick={() => onView?.(file)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onView?.(file); } }}
          draggable
          onDragStart={(e) => {
            const ids = selectedIds?.has(file.id) ? Array.from(selectedIds) : [file.id];
            e.dataTransfer.setData('application/x-file-ids', JSON.stringify(ids));
            e.dataTransfer.effectAllowed = 'move';
          }}
        >
          {/* Checkbox for multi-select */}
          {onToggleSelect && (
            <label className="flex-shrink-0 flex items-center justify-center w-6 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedIds?.has(file.id) ?? false}
                onChange={() => onToggleSelect(file.id)}
                className="h-4 w-4 rounded border-border accent-control-accent cursor-pointer"
                aria-label={t('list.selectFile', { name: translateDisplayName(file) })}
              />
            </label>
          )}

          {/* File info */}
          <div className="flex items-center space-x-3 flex-1 min-w-0">
            <FileThumbnail
              file={file}
              displayName={translateDisplayName(file)}
              size="sm"
              borderRadius={quick.card}
            />

            <div className="flex-1 min-w-0">
              {/* Display name — inline editable */}
              {actions.editingFileId === file.id ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={actions.editingName}
                    onChange={(e) => actions.setEditingName(e.target.value)}
                    onKeyDown={actions.handleRenameKeyDown}
                    className="flex-1 text-sm font-medium border rounded px-1.5 py-0.5 bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                    disabled={actions.renameLoading}
                    autoFocus
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={actions.handleRenameConfirm}
                    disabled={actions.renameLoading || !actions.editingName.trim()}
                    className={`h-6 w-6 ${getStatusColor('active', 'text')}`}
                    aria-label={t('list.confirmRename')}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={actions.handleRenameCancel}
                    disabled={actions.renameLoading}
                    className={`h-6 w-6 ${getStatusColor('error', 'text')}`}
                    aria-label={t('common.cancel')}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                <p className="text-sm font-medium text-foreground truncate">
                  {translateDisplayName(file)}
                </p>
              )}

              {/* Metadata */}
              <div className={cn("flex items-center gap-2 text-xs mt-1", colors.text.muted)}>
                {(() => {
                  const uploaderName = file.uploaderName
                    ?? uploaderNames.get(file.createdBy)
                    ?? (file.createdBy && file.createdBy === user?.uid
                      ? (user.displayName || user.email || null)
                      : null);
                  return uploaderName
                    ? <span className="truncate max-w-[120px]">{uploaderName}</span>
                    : null;
                })()}
                <span className="flex items-center gap-1">
                  <HardDrive className={iconSizes.xs} aria-hidden="true" />
                  {formatFileSize(file.sizeBytes ?? 0)}
                </span>
                <span className="flex items-center gap-1">
                  <Calendar className={iconSizes.xs} aria-hidden="true" />
                  {formatDate(file.createdAt)}
                </span>
                <span className="uppercase">.{file.ext}</span>

                {/* Classification badge */}
                {file.classification && file.classification !== 'internal' && (
                  <span className={cn(
                    'px-1.5 py-0.5 rounded text-[10px] font-medium leading-none',
                    file.classification === 'confidential' && 'bg-destructive/15 text-destructive',
                    file.classification === 'public' && getStatusSurfaceClass('available'),
                  )}>
                    {t(`batch.classification.${file.classification}`)}
                  </span>
                )}

                {/* ADR-916 Φ-Γ1 · Σ5 — προέλευση παράδοσης / Πρωτόκολλο· μόνο από σημάδια που γράφει ο διακομιστής */}
                <FileHandoverBadge file={file} />
                {/* ADR-916 Φ-Δ.6 — record: ο ίδιος κριτής που κρύβει τη διαγραφή, με εξήγηση γιατί λείπει */}
                <FileRecordBadge file={file} />
                {/* ADR-900 §3.8.2 — σε χρήση ως απόδειξη (ΠΚΑ σε έλεγχο/επαληθευμένο): ίδιος κριτής με τη διαγραφή που λείπει */}
                <FileProofBadge file={file} />

                {/* AI classification state badge */}
                {file.ingestion?.state === 'classifying' && (
                  <span className={`animate-pulse px-1.5 py-0.5 rounded text-[10px] font-medium leading-none ${getStatusSurfaceClass('pending')}`}>
                    {t('list.classifying')}
                  </span>
                )}
                {file.ingestion?.state === 'classification_failed' && (
                  <span className="inline-flex items-center gap-1">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium leading-none ${getStatusSurfaceClass('error')}`}>
                      {t('list.classificationFailed')}
                    </span>
                    {canRetryClassify && (
                      <ClassifyAgainButton
                        label={t('list.retryClassification')}
                        busy={classifyingIds.has(file.id)}
                        onClick={() => void classifyAgain(file.id)}
                      />
                    )}
                  </span>
                )}
                {file.ingestion?.analysis?.documentType && (
                  // ADR-950 §8.8 — ζεύγος `accent`/`accent-foreground` (θεματικό): το `text-primary` στο σκοτεινό θέμα
                  // ήταν σκούρο σε σκούρο (CHECK 3.38). Και όταν η AI λέει «Άλλο» για έγγραφο που ο ΑΝΘΡΩΠΟΣ δήλωσε
                  // (π.χ. «Σφραγίδα & Υπογραφή»), δείχνουμε τη δήλωση — εκείνος ξέρει τι ανέβασε.
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-medium leading-none bg-accent text-accent-foreground">
                    {file.ingestion.analysis.documentType === 'other' && file.purpose && purposeHasEvidence(file.purpose)
                      ? t(`purposes.${file.purpose}`)
                      : t(`documentType.${file.ingestion.analysis.documentType}`, file.ingestion.analysis.documentType)}
                  </span>
                )}
                {/* ADR-950 §4.6 — ίδια πράξη με την επανάληψη: ανάγνωση στοιχείων για ήδη ταξινομημένο έγγραφο επαφής */}
                {canRetryClassify && needsEvidenceReading(file) && (
                  <ClassifyAgainButton
                    label={t('list.readEvidence')}
                    busy={classifyingIds.has(file.id)}
                    onClick={() => void classifyAgain(file.id)}
                    showLabel
                  />
                )}
                <ContactEvidenceBadge file={file} />

                {/* Linked file indicator */}
                {file.isLinkedFile && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className={`flex items-center gap-1 ${getStatusColor('pending', 'text')}`}>
                        <Link2 className={iconSizes.xs} aria-hidden="true" />
                        {t('list.linkedFromProject')}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>{t('list.linkedFromProject')}</TooltipContent>
                  </Tooltip>
                )}
              </div>

              {/* Description — inline editable */}
              {actions.editingDescFileId === file.id ? (
                <div className="flex items-center gap-1 mt-1">
                  <input
                    type="text"
                    value={actions.editingDesc}
                    onChange={(e) => actions.setEditingDesc(e.target.value)}
                    onKeyDown={actions.handleDescriptionKeyDown}
                    onBlur={actions.handleDescriptionSave}
                    placeholder={t('list.descriptionPlaceholder')}
                    className={cn("flex-1 text-xs border rounded px-1.5 py-0.5 bg-background focus:outline-none focus:ring-2 focus:ring-ring", colors.text.muted)}
                    autoFocus
                  />
                </div>
              ) : file.description ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <p
                      className={cn("text-xs mt-0.5 truncate cursor-pointer hover:text-foreground transition-colors", colors.text.muted)}
                      onClick={(e) => { e.stopPropagation(); if (onDescriptionUpdate) actions.handleDescriptionStart(file); }}
                    >
                      {file.description}
                    </p>
                  </TooltipTrigger>
                  <TooltipContent>{file.description}</TooltipContent>
                </Tooltip>
              ) : onDescriptionUpdate ? (
                <button
                  type="button"
                  className={cn("text-xs mt-0.5 transition-colors", `${colors.text.muted}/50`, `hover:${colors.text.muted}`)}
                  onClick={(e) => { e.stopPropagation(); actions.handleDescriptionStart(file); }}
                >
                  {t('list.addDescription')}
                </button>
              ) : null}
            </div>
          </div>

          {/* Ενέργειες: γρήγορα κουμπιά όπου υπάρχει δείκτης, «⋮» παντού, ο κάδος μόνο στο μενού (ADR-912 §12.14). */}
          <FileRowActions
            fileName={translateDisplayName(file)}
            onRename={onRename && !file.isLinkedFile ? () => actions.handleRenameStart(file) : undefined}
            onLink={showLinkAction && onLink && !file.isLinkedFile ? () => actions.handleLinkClick(file) : undefined}
            linkLabel={linkFileLabel}
            onUnlink={file.isLinkedFile && onUnlink ? () => actions.handleUnlinkClick(file.id) : undefined}
            unlinkLabel={unlinkFileLabel}
            onDelete={onDelete && currentUserId && !file.isLinkedFile && fileTrashBlockOf(file) === null
              ? () => actions.handleDeleteClick(file.id)
              : undefined}
          />
        </article>
      ))}

      {/* Delete Confirmation Modal */}
      <DeleteConfirmDialog
        open={actions.deleteConfirmOpen}
        onOpenChange={actions.setDeleteConfirmOpen}
        title={t('list.deleteFile')}
        description={t('list.deleteConfirm')}
        onConfirm={actions.handleDeleteConfirm}
        confirmText={t('list.delete')}
        cancelText={t('list.cancel')}
        loading={actions.deleteLoading}
      />

      {/* File Hold Blocked Modal */}
      <DeletionBlockedDialog
        open={actions.deleteBlockedOpen}
        onOpenChange={actions.setDeleteBlockedOpen}
        dependencies={[]}
        message={actions.deleteBlockedMessage}
      />

      {/* Unlink Confirmation Modal */}
      <DeleteConfirmDialog
        open={actions.unlinkConfirmOpen}
        onOpenChange={actions.setUnlinkConfirmOpen}
        title={unlinkFileLabel}
        description={t('list.unlinkConfirm')}
        onConfirm={actions.handleUnlinkConfirm}
        confirmText={t('list.unlink')}
        cancelText={t('list.cancel')}
        loading={actions.unlinkLoading}
      />
    </section>
  );
}

