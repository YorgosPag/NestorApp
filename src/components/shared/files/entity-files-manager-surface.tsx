/**
 * =============================================================================
 * EntityFilesManagerSurface — Enterprise orchestrator for file management
 * =============================================================================
 *
 * ⚠️ Μην το καταναλώνεις απευθείας: πέρνα από το `EntityFilesManager`, που το δένει (`key`) στην οντότητα.
 * Orchestrates file management for entities by composing:
 * - useEntityFiles (data + CRUD)
 * - useFileUpload (canonical 3-step upload pipeline)
 * - useFileDownload (authenticated backend-proxy download)
 * - useFileAudit (audit trail recording)
 * - useFloorplanAutoProcess (auto-process unprocessed floorplans)
 * - useBatchFileOperations (multi-select + batch operations)
 * - EntityFilesToolbar (toolbar UI)
 * - EntityFilesContent (content area UI)
 *
 * @module components/shared/files/entity-files-manager-surface
 * @enterprise ADR-031 - Canonical File Storage System
 *
 * @example
 * ```tsx
 * <EntityFilesManager
 *   entityType="contact"
 *   entityId="contact_123"
 *   custody={{ companyId: "company_xyz" }}
 *   domain="admin"
 *   category="photos"
 *   currentUserId="user_abc"
 * />
 * ```
 */

/* eslint-disable design-system/prefer-design-system-imports */
'use client';

import React, { useCallback, useState } from 'react';
import { Card } from '@/components/ui/card';
import { useFullscreen } from '@/hooks/useFullscreen';
import { FullscreenOverlay } from '@/core/containers/FullscreenOverlay';
import { NESTED_IN_DETAILS_FLUSH } from '@/core/containers/DetailsContainer';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { cn } from '@/lib/utils';
import type { EntityType, FileDomain, FileCategory } from '@/config/domain-constants';
import { UPLOAD_LIMITS, DEFAULT_DOCUMENT_ACCEPT } from '@/config/file-upload-config';
import type { FileRecord } from '@/types/file-record';
import type { ContactType } from '@/types/contacts';
import type { PersonaType } from '@/types/contacts/personas';
import type { UploadEntryPoint, FloorInfo } from '@/config/upload-entry-points';
import { syncPropertyCoverageForRemainingFiles } from '@/services/property/property-file-mutation-gateway';
import {
  buildPropertyFileBatchDeletePreview,
  buildPropertyFileDeletePreview,
  buildPropertyFileUnlinkPreview,
} from '@/services/property/property-file-mutation-preview';
import { buildPlotDrawingTrashPreview } from '@/services/property-dossier/plot-drawing-trash-preview';
import { unlinkFileFromEntityWithPolicy } from '@/services/filesystem/file-mutation-gateway';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { fileCustodyKindOf, type FileCustody } from '@/lib/files/file-custody';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

// Hooks
import { useEntityFiles } from './hooks/useEntityFiles';
import { useBatchFileOperations } from './hooks/useBatchFileOperations';
import { useFileAudit } from './hooks/useFileAudit';
import { useFloorplanAutoProcess } from './hooks/useFloorplanAutoProcess';
import { useFileUpload } from './hooks/useFileUpload';
import { useFileDownload } from './hooks/useFileDownload';
import { useEntityFilesSearch } from './hooks/useEntityFilesSearch';
import { useStableFileCustody } from './hooks/useStableFileCustody';
import { fileListIsLive, tabReadParams, type FilesTabScopePolicy } from '@/lib/files/upload-scope';

// Components
import { EntityFilesToolbar } from './EntityFilesToolbar';
import { EntityFilesContent } from './EntityFilesContent';
import { LinkToBuildingModal } from './LinkToBuildingModal';

// ============================================================================
// TYPES
// ============================================================================

export interface EntityFilesManagerProps {
  entityType: EntityType;
  entityId: string;
  /**
   * **Ποιος κατέχει τα αρχεία** (ADR-866 §5.2) — εταιρεία `{ companyId }` ή άνθρωπος `{ userId }`.
   * Ορίζει ρίζα Storage, διαμέρισμα Firestore, φίλτρο κατόχου **και** ποιες ενέργειες γραφείου φαίνονται.
   */
  custody: FileCustody;
  domain: FileDomain;
  category: FileCategory;
  currentUserId: string;
  companyName?: string;
  entityLabel?: string;
  projectId?: string;
  purpose?: string;
  maxFileSize?: number;
  acceptedTypes?: string;
  entryPointCategoryFilter?: FileCategory;
  entryPointExcludeCategories?: FileCategory[];
  allowedEntryPointIds?: string[];
  displayStyle?: 'standard' | 'media-gallery' | 'floorplan-gallery';
  contactType?: ContactType;
  activePersonas?: PersonaType[];
  floors?: FloorInfo[];
  enableBuildingLink?: boolean;
  onNavigateToFloors?: () => void;
  navigateToFloorsLabel?: string;
  fetchAllDomains?: boolean;
  /** Controls how files are grouped in list view */
  listGroupingMode?: 'studyGroup' | 'domainCategory';
  /** ADR-236 Phase 3: Filter/tag files by multi-level floor ID */
  levelFloorId?: string;
  /** Open a specific tab on first render (e.g. 'trash' when parent entity is in trash) */
  defaultActiveTab?: 'files' | 'archived' | 'trash';
  /** ADR-866 §2.10 Β1 — «τι διαβάζω» παραγόμενο από «τι προσφέρω» (`upload-scope.ts`). Παράλειψη ⇒ `domain`/`category`. */
  scopePolicy?: FilesTabScopePolicy;
  /** Κείμενο κενής όψης της καρτέλας (π.χ. «Τοπογραφικό») — παράλειψη ⇒ το γενικό της `displayStyle`. */
  emptyMessage?: string;
}

// ============================================================================
// COMPONENT
// ============================================================================

export function EntityFilesManagerSurface({
  entityType,
  entityId,
  custody: custodyProp,
  domain,
  category,
  currentUserId,
  companyName,
  entityLabel,
  projectId,
  purpose,
  maxFileSize = UPLOAD_LIMITS.MAX_FILE_SIZE,
  acceptedTypes = DEFAULT_DOCUMENT_ACCEPT,
  entryPointCategoryFilter,
  entryPointExcludeCategories,
  allowedEntryPointIds,
  displayStyle = 'standard',
  contactType,
  activePersonas,
  floors,
  enableBuildingLink = false,
  onNavigateToFloors,
  navigateToFloorsLabel,
  fetchAllDomains,
  listGroupingMode,
  levelFloorId,
  defaultActiveTab,
  scopePolicy,
  emptyMessage,
}: EntityFilesManagerProps) {
  const { t } = useTranslation('files');
  const fullscreen = useFullscreen();
  const custody = useStableFileCustody(custodyProp);
  // Ενέργειες ΓΡΑΦΕΙΟΥ (AI/διαβάθμιση/αρχειοθέτηση/ZIP) κρυμμένες για προσωπικό κάτοχο — §2.6.8 Β6.
  const officeActions = custody?.userId === undefined;

  // =========================================================================
  // UI STATE
  // =========================================================================
  const [showUploadZone, setShowUploadZone] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'tree' | 'gallery'>(
    displayStyle === 'standard' ? 'list' : 'gallery',
  );
  const [activeTab, setActiveTab] = useState<'files' | 'archived' | 'trash'>(defaultActiveTab ?? 'files');
  const [treeViewMode, setTreeViewMode] = useState<'business' | 'technical'>('business');
  const [selectedEntryPoint, setSelectedEntryPoint] = useState<UploadEntryPoint | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [linkModalFile, setLinkModalFile] = useState<FileRecord | null>(null);
  const [selectedFile, setSelectedFile] = useState<FileRecord | null>(null);
  const { confirm, dialogProps } = useConfirmDialog();
  const liveList = fileListIsLive(displayStyle, scopePolicy?.readScopes, entityType);

  // =========================================================================
  // DATA FETCHING
  // =========================================================================
  const {
    files,
    loading,
    error,
    refetch,
    deleteFile,
    renameFile,
    updateDescription,
    totalStorageBytes,
  } = useEntityFiles({
    entityType,
    entityId,
    custody,
    domain: fetchAllDomains ? undefined : domain,
    category: fetchAllDomains ? undefined : category,
    purpose: fetchAllDomains ? undefined : purpose,
    ...tabReadParams(scopePolicy),
    levelFloorId,
    autoFetch: true,
    realtime: liveList,
  });

  // =========================================================================
  // FILE FILTERING
  // =========================================================================
  const filteredFiles = useEntityFilesSearch(files, searchTerm);

  // =========================================================================
  // EXTRACTED HOOKS
  // =========================================================================
  const { recordFileActivity, getFileName } = useFileAudit({
    entityType, entityId, files,
  });

  useFloorplanAutoProcess({
    displayStyle, files: filteredFiles, refetch,
  });

  const { handleUpload, handleCapture, uploading } = useFileUpload({
    custody, projectId, entityType, entityId,
    domain, category, entityLabel, purpose, purposeAuthority: scopePolicy?.purposeAuthority, levelFloorId,
    currentUserId, selectedEntryPoint, customTitle, refetch, recordFileActivity,
    onUploadComplete: () => {
      setShowUploadZone(false);
      setSelectedEntryPoint(null);
      setCustomTitle('');
    },
  });

  const { handleDownload } = useFileDownload();

  // =========================================================================
  // CRUD HANDLERS (thin wrappers for audit trail)
  // =========================================================================
  const handleDelete = useCallback(async (fileId: string) => {
    const file = files.find((candidate) => candidate.id === fileId);
    if (!file) {
      return;
    }
    const name = getFileName(fileId);
    const remainingFiles = files.filter((file) => file.id !== fileId);
    // ADR-920 §14.11 Ζ4 — τοπογραφικό σχέδιο με επιβεβαιωμένο περίγραμμα: ο διάλογος ΛΕΕΙ ότι το περίγραμμα μένει
    // (copy semantics, Revit/Civil 3D/Figma), από πού ήρθε και πού αφαιρείται.
    const preview = entityType === 'property'
      ? buildPropertyFileDeletePreview({ category, file, remainingFiles, t })
      : buildPlotDrawingTrashPreview(file, t);
    if (preview) {
      const confirmed = await confirm(preview);
      if (!confirmed) {
        return;
      }
    }
    await deleteFile(fileId, currentUserId);
    await syncPropertyCoverageForRemainingFiles({
      entityType,
      entityId,
      category,
      remainingFiles,
    });
    recordFileActivity('deleted', 'file_trash', name, null, t('audit.fileTrash'));
  }, [category, confirm, currentUserId, deleteFile, entityId, entityType, files, getFileName, recordFileActivity, t]);

  const handleRename = useCallback((fileId: string, newDisplayName: string) => {
    const oldName = getFileName(fileId);
    renameFile(fileId, newDisplayName, currentUserId);
    recordFileActivity('updated', 'file_rename', oldName, newDisplayName, t('audit.fileRename'));
  }, [renameFile, currentUserId, getFileName, recordFileActivity]);

  const handleDescriptionUpdate = useCallback((fileId: string, description: string) => {
    const name = getFileName(fileId);
    updateDescription(fileId, description);
    recordFileActivity('updated', 'file_description', name, description, t('audit.fileDescriptionUpdate'));
  }, [updateDescription, getFileName, recordFileActivity]);

  const handleLinkClick = useCallback((file: FileRecord) => {
    setLinkModalFile(file);
  }, []);

  const handleUnlink = useCallback(async (fileId: string) => {
    const file = files.find((candidate) => candidate.id === fileId);
    if (!file) {
      return;
    }
    const name = getFileName(fileId);
    if (entityType === 'property') {
      const preview = buildPropertyFileUnlinkPreview({
        category,
        file,
        t,
      });
      if (preview) {
        const confirmed = await confirm(preview);
        if (!confirmed) {
          return;
        }
      }
    }
    // ADR-866 §2.6.8 Β4 — το διαμέρισμα το αποδεικνύει το ΙΔΙΟ το έγγραφο.
    const fileCustody = fileCustodyKindOf(file);
    if (fileCustody === null) return;
    await unlinkFileFromEntityWithPolicy(fileId, fileCustody, entityType, entityId);
    recordFileActivity('unlinked', 'file_unlink', name, null, t('audit.fileUnlink'));
    await refetch();
  }, [category, confirm, entityId, entityType, files, getFileName, recordFileActivity, refetch, t]);

  const handleView = useCallback((file: FileRecord) => {
    setSelectedFile(file);
  }, []);

  // =========================================================================
  // BATCH OPERATIONS
  // =========================================================================
  const {
    selectedIds, toggleSelect, selectAll, clearSelection,
    handleBatchDelete: batchDeleteRaw,
    handleBatchDownload,
    handleBatchClassify,
    handleBatchArchive: batchArchiveRaw,
    handleAIClassify, aiClassifying,
  } = useBatchFileOperations({
    files: filteredFiles, contentPeers: files, confirm, currentUserId, refetch,
  });

  const handleBatchDelete = useCallback(async () => {
    const deletedIds = new Set(selectedIds);
    const names = Array.from(selectedIds).map(getFileName);
    const filesToDelete = files.filter((file) => deletedIds.has(file.id));
    const remainingFiles = files.filter((file) => !deletedIds.has(file.id));

    // Property-specific confirmation (coverage impact)
    if (entityType === 'property') {
      const preview = buildPropertyFileBatchDeletePreview({
        category,
        filesToDelete,
        remainingFiles,
        t,
      });
      if (preview) {
        const confirmed = await confirm(preview);
        if (!confirmed) {
          return;
        }
      }
    } else {
      // Generic batch delete confirmation for all other entity types
      const confirmed = await confirm({
        title: t('batch.deleteConfirmTitle'),
        description: t('batch.deleteConfirmDescription', { count: selectedIds.size }),
        confirmText: t('batch.deleteConfirmText'),
      });
      if (!confirmed) {
        return;
      }
    }

    await batchDeleteRaw();
    await syncPropertyCoverageForRemainingFiles({
      entityType,
      entityId,
      category,
      remainingFiles,
    });
    for (const name of names) {
      recordFileActivity('deleted', 'file_trash', name, null, t('audit.fileBatchTrash'));
    }
  }, [batchDeleteRaw, category, confirm, entityId, entityType, files, getFileName, recordFileActivity, selectedIds, t]);

  const handleBatchArchive = useCallback(async () => {
    const names = Array.from(selectedIds).map(getFileName);
    await batchArchiveRaw();
    for (const name of names) {
      recordFileActivity('updated', 'file_archive', name, null, t('audit.fileArchive'));
    }
  }, [batchArchiveRaw, selectedIds, getFileName, recordFileActivity]);

  // =========================================================================
  // RENDER
  // =========================================================================
  return (
    <FullscreenOverlay
      isFullscreen={fullscreen.isFullscreen}
      onToggle={fullscreen.toggle}
      fullscreenClassName="rounded-none"
      ariaLabel={t('manager.filesTitle')}
    >
      {/* Μέσα στην κάρτα λεπτομερειών, στο κινητό, η κάρτα αρχείων γίνεται επίπεδη (ADR-912 §12.14). */}
      <Card className={cn('w-full', NESTED_IN_DETAILS_FLUSH, fullscreen.isFullscreen && 'h-full flex flex-col rounded-none border-0')}>
        <EntityFilesToolbar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          treeViewMode={treeViewMode}
          onTreeViewModeChange={setTreeViewMode}
          displayStyle={displayStyle}
          category={category}
          onOpenUploadZone={() => setShowUploadZone(true)}
          onCapture={handleCapture}
          uploading={uploading}
          loading={loading}
          onRefresh={() => refetch()}
          fullscreen={fullscreen}
          fileCount={files.length}
          liveList={liveList}
          searchTerm={searchTerm}
          onSearchTermChange={setSearchTerm}
          showWorkspace={officeActions}
        />

        <EntityFilesContent
          activeTab={activeTab}
          isFullscreen={fullscreen.isFullscreen}
          showUploadZone={showUploadZone}
          onCloseUploadZone={() => setShowUploadZone(false)}
          selectedEntryPoint={selectedEntryPoint}
          onSelectEntryPoint={setSelectedEntryPoint}
          customTitle={customTitle}
          onCustomTitleChange={setCustomTitle}
          entityType={entityType}
          entryPointCategoryFilter={entryPointCategoryFilter}
          entryPointExcludeCategories={entryPointExcludeCategories}
          allowedEntryPointIds={allowedEntryPointIds}
          contactType={contactType}
          activePersonas={activePersonas}
          floors={floors}
          onNavigateToFloors={onNavigateToFloors}
          navigateToFloorsLabel={navigateToFloorsLabel}
          onUpload={handleUpload}
          acceptedTypes={acceptedTypes}
          maxFileSize={maxFileSize}
          uploading={uploading}
          files={files}
          filteredFiles={filteredFiles}
          loading={loading}
          error={error}
          searchTerm={searchTerm}
          viewMode={viewMode}
          treeViewMode={treeViewMode}
          displayStyle={displayStyle}
          emptyMessage={emptyMessage}
          fetchAllDomains={fetchAllDomains}
          listGroupingMode={listGroupingMode}
          companyName={companyName}
          onDelete={handleDelete}
          onRename={handleRename}
          onDescriptionUpdate={handleDescriptionUpdate}
          onView={handleView}
          onDownload={handleDownload}
          onLinkClick={enableBuildingLink ? handleLinkClick : undefined}
          onUnlink={handleUnlink}
          enableBuildingLink={enableBuildingLink}
          currentUserId={currentUserId}
          selectedIds={selectedIds}
          toggleSelect={toggleSelect}
          selectedFile={selectedFile}
          onSelectFile={setSelectedFile}
          batchActions={{
            selectAll,
            clearSelection,
            onBatchDelete: handleBatchDelete,
            // ADR-866 §2.6.9 — η λήψη ΔΕΝ είναι ενέργεια γραφείου: κατεβαίνει και το προσωπικό αρχείο.
            onBatchDownload: handleBatchDownload,
            onBatchClassify: officeActions ? handleBatchClassify : undefined,
            onAIClassify: officeActions ? handleAIClassify : undefined,
            aiClassifying,
            onBatchArchive: officeActions ? handleBatchArchive : undefined,
          }}
          totalStorageBytes={totalStorageBytes}
          custody={custody}
          entityId={entityId}
          onRestore={(fileId: string) => {
            recordFileActivity('updated', 'file_restore', null, fileId, t('audit.fileRestore'));
            refetch();
          }}
          onUnarchive={(fileId: string, displayName: string) => {
            recordFileActivity('updated', 'file_unarchive', displayName, null, t('audit.fileUnarchive'));
            refetch();
          }}
          onClassified={() => refetch()}
        />

        {enableBuildingLink && linkModalFile && entityId && (
          <LinkToBuildingModal
            open={!!linkModalFile}
            onOpenChange={(open) => { if (!open) setLinkModalFile(null); }}
            file={linkModalFile}
            projectId={entityId}
            onSaved={() => {
              setLinkModalFile(null);
              refetch();
            }}
          />
        )}
      </Card>
      <ConfirmDialog {...dialogProps} />
    </FullscreenOverlay>
  );
}
