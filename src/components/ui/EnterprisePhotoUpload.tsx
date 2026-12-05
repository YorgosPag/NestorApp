'use client';

/**
 * 🏢 ENTERPRISE: EnterprisePhotoUpload with full i18n support
 * ZERO HARDCODED STRINGS - All labels from centralized translations
 */

import { COMMON_NAMESPACES } from '@/i18n/namespace-bundles';
import React, { useEffect } from 'react';
import { Camera, AlertCircle, CheckCircle } from 'lucide-react';
import { Spinner } from '@/components/ui/spinner';
import { useEnterpriseFileUpload } from '@/hooks/useEnterpriseFileUpload';
import { useIconSizes } from '@/hooks/useIconSizes';
import { useBorderTokens } from '@/hooks/useBorderTokens';
import type { UseEnterpriseFileUploadConfig, FileUploadResult, FileUploadProgress } from '@/hooks/useEnterpriseFileUpload';
import { PhotoPreview } from './utils/PhotoPreview';
import { usePhotoUploadLogic } from './utils/usePhotoUploadLogic';
import { getDynamicBackgroundClass } from './utils/dynamic-styles';
import {
  getProgressBarWidthStyles
} from '@/subapps/dxf-viewer/ui/DxfViewerComponents.styles';
import {
  PHOTO_HEIGHTS,
  PHOTO_TEXT_COLORS,
  PHOTO_COLORS,
  PHOTO_HOVER_EFFECTS,
  PHOTO_TRANSITIONS,
  PHOTO_TYPOGRAPHY,
  PHOTO_SEMANTIC_COLORS,
  PHOTO_BORDERS
} from '@/components/generic/config/photo-config';
// 🏢 ENTERPRISE: i18n - Full internationalization support
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { ContactFormData } from '@/types/ContactFormTypes';
import { createModuleLogger } from '@/lib/telemetry';
import '@/lib/design-system';

const logger = createModuleLogger('EnterprisePhotoUpload');

// ============================================================================
// TYPES & INTERFACES
// ============================================================================

export interface EnterprisePhotoUploadProps extends Omit<UseEnterpriseFileUploadConfig, 'fileType' | 'contactData'> {
  /** Current photo file */
  photoFile?: File | null;
  /** Current photo preview URL */
  photoPreview?: string;
  /** File change handler */
  onFileChange: (file: File | null) => void;
  /** Upload completion handler */
  onUploadComplete?: (result: FileUploadResult) => void;
  /** Disabled state */
  disabled?: boolean;
  /** Custom upload handler */
  uploadHandler?: (file: File, onProgress: (progress: FileUploadProgress) => void) => Promise<FileUploadResult>;
  /** Custom CSS classes */
  className?: string;
  /** Show upload progress (default: true) */
  showProgress?: boolean;
  /** Compact mode (smaller UI) */
  compact?: boolean;
  /** External loading state (για sync με parent state) */
  isLoading?: boolean;
  /** 🔥 RESTORED: Contact data for FileNamingService */
  contactData?: ContactFormData;
  /** 🔥 RESTORED: Photo index for FileNamingService */
  photoIndex?: number;
  /** 🔥 RESTORED: Custom filename override */
  customFileName?: string;
  /** Photo preview click handler (for gallery modal) */
  onPreviewClick?: () => void;
  /**
   * ADR-956 Φ1/Φ2 · ADR-054 — **επιλογή αρχείου ενώ η θέση είναι κλειστή**. Ενεργό ΜΟΝΟ όταν `disabled` και η θέση είναι
   * **άδεια**: κλικ/ρίψη ⇒ ο ΙΔΙΟΣ έλεγχος εγκυρότητας ⇒ το αρχείο στον καλούντα. **Κανένα** `onFileChange`, **κανένα**
   * ανέβασμα — ο καλών αποφασίζει (π.χ. ανοίγει την ίδια θέση με `photoFile`). Απούσα ⇒ συμπεριφορά ακριβώς ως πριν.
   */
  onPickWhileDisabled?: (file: File) => void;

  // =========================================================================
  // 🏢 CANONICAL PIPELINE FIELDS (ADR-031)
  // =========================================================================
  // If provided, the upload will use the canonical pipeline
  // (createPendingFileRecord → upload → finalize).
  // =========================================================================

  /** 🏢 CANONICAL: Contact ID for FileRecord linkage */
  contactId?: string;
  /** 🏢 CANONICAL: Company ID for multi-tenant isolation */
  companyId?: string;
  /** 🏢 CANONICAL: User ID who is uploading */
  createdBy?: string;
  /** 🏢 CANONICAL: Contact name for display name generation */
  contactName?: string;
}

// ============================================================================
// SLOT HELPERS (κοινά για compact και full — ΕΝΑΣ ορισμός)
// ============================================================================

/** Οι χειριστές του κουτιού της θέσης — ίδιο σχήμα και στις δύο όψεις. */
interface SlotContainerHandlers {
  readonly onDrop: ((e: React.DragEvent) => void) | undefined;
  readonly onDragOver: ((e: React.DragEvent) => void) | undefined;
  readonly onClick: (() => void) | undefined;
}

/** Ανοίγει τον επιλογέα εικόνας του browser και δίνει το πρώτο αρχείο (ή `null`). */
function openImagePicker(onFile: (file: File | null) => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = (e) => {
    onFile((e.target as HTMLInputElement).files?.[0] || null);
  };
  input.click();
}

/** Το πρώτο αρχείο μιας ρίψης — η ρίψη δεν φτάνει στον browser (καμία πλοήγηση στο αρχείο). */
function takeDroppedFile(e: React.DragEvent): File | null {
  e.preventDefault();
  e.stopPropagation();
  return Array.from(e.dataTransfer.files)[0] ?? null;
}

/** Η όψη της κλειστής θέσης· η άδεια θέση που δέχεται επιλογή (ADR-956 Φ1) **δεν** δείχνεται «απαγορευμένη». */
function slotDisabledClass(disabled: boolean, hasPreview: boolean, pickable: boolean): string {
  if (!disabled || pickable) return '';
  return hasPreview ? 'cursor-default' : 'opacity-50 cursor-not-allowed';
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

/**
 * Enterprise Photo Upload Component
 *
 * Based on the most advanced upload system with enterprise features:
 * - Progress tracking with cancellation
 * - File validation with multiple checks
 * - Memory cleanup and error handling
 * - Drag & drop support
 * - Preview functionality
 * - Toast notifications
 *
 * Single source of truth for all photo/image uploads in the application.
 */
export function EnterprisePhotoUpload({
  purpose,
  maxSize,
  acceptedTypes,
  showToasts = true,
  photoFile,
  photoPreview,
  onFileChange,
  onUploadComplete,
  disabled = false,
  uploadHandler,
  className = '',
  showProgress = true,
  compact = false,
  isLoading: externalIsLoading,
  contactData,
  photoIndex,
  customFileName,
  onPreviewClick,
  onPickWhileDisabled,
  // 🏢 CANONICAL: New fields for canonical pipeline (ADR-031)
  contactId,
  companyId,
  createdBy,
  contactName
}: EnterprisePhotoUploadProps) {
  // ========================================================================
  // HOOKS & STATE
  // ========================================================================

  // 🏢 ENTERPRISE: i18n hook
  const { t } = useTranslation(COMMON_NAMESPACES);
  const iconSizes = useIconSizes();
  const { quick } = useBorderTokens();

  const upload = useEnterpriseFileUpload({
    fileType: 'image',
    purpose,
    maxSize,
    acceptedTypes,
    showToasts,
    contactData,
    photoIndex,
    customFileName,
    // 🏢 ADR-292: Pass canonical fields for tenant-isolated storage
    companyId,
    contactId,
    createdBy,
    contactName,
  });

  // 🏢 ENTERPRISE: Log only when an actual file is selected (not on empty renders)
  useEffect(() => {
    if (photoFile instanceof File) {
      logger.info('PhotoFile selected', { fileName: photoFile.name, fileSize: photoFile.size });
    }
  }, [photoFile]);

  // 🔥 EXTRACTED: Photo upload logic (70+ lines extracted)
  const uploadLogic = usePhotoUploadLogic({
    photoFile,
    upload,
    onUploadComplete,
    uploadHandler,
    purpose,
    contactData,
    photoIndex,
    customFileName,
    // 🏢 CANONICAL: Pass canonical fields for ADR-031 pipeline
    contactId,
    companyId,
    createdBy,
    contactName
  });

  // ========================================================================
  // ENHANCED HANDLERS (WITH VALIDATION)
  // ========================================================================

  const handleFileSelectionWithValidation = (file: File | null) => {
    if (!file) {
      onFileChange(null);
      upload.clearState();
      return;
    }

    // Validate and preview
    const validation = upload.validateAndPreview(file);
    if (validation.isValid) {
      onFileChange(file);
      uploadLogic.handleFileSelection(file);
    }
  };

  const handleDropWithValidation = (e: React.DragEvent) => {
    if (disabled) return;
    const file = takeDroppedFile(e);
    if (file) handleFileSelectionWithValidation(file);
  };

  const handleClickWithValidation = () => {
    if (disabled) return;
    openImagePicker(handleFileSelectionWithValidation);
  };

  const handleRemoveWithCleanup = (e: React.MouseEvent) => {
    onFileChange(null);
    uploadLogic.handleRemove(e);
  };

  // ========================================================================
  // COMPUTED VALUES
  // ========================================================================

  const rawCurrentPreview = photoPreview || upload.previewUrl;

  // 🔴 BROWSER DEBUG: Log preview state to browser console (not filtered in production)
  React.useEffect(() => {
    if (photoPreview || upload.previewUrl || photoFile) {
      console.log(`🔴 PHOTO DEBUG [EnterprisePhotoUpload ${purpose}]`, {
        photoPreview: photoPreview?.substring(0, 60),
        uploadPreviewUrl: upload.previewUrl?.substring(0, 60),
        rawCurrentPreview: rawCurrentPreview?.substring(0, 60),
        hasPhotoFile: !!photoFile,
        uploadSuccess: upload.success,
        isUploading: upload.isUploading
      });
    }
  }, [purpose, photoPreview, upload.previewUrl, rawCurrentPreview, photoFile, upload.success, upload.isUploading]);

  // 🔥 CONDITIONAL CACHE BUSTER: Μόνο όταν χρειάζεται (όχι πάντα)
  // ΠΡΟΒΛΗΜΑ: Browser cache κρατάει τις Firebase images για 1 χρόνο
  // ΛΥΣΗ: Cache buster μόνο όταν υπάρχει λόγος (π.χ. διαγραφή φωτογραφίας)
  // ΣΗΜΕΙΩΣΗ: Για τώρα κρατάμε το default - χρειάζεται smart logic εδώ
  const currentPreview = rawCurrentPreview;

  // ADR-956 Φ1 — κλειστή ΑΛΛΑ άδεια θέση με `onPickWhileDisabled` ⇒ δέχεται επιλογή (ίδιος έλεγχος, κανένα ανέβασμα).
  const pickWhileDisabled = disabled && !currentPreview ? onPickWhileDisabled : undefined;
  const acceptPickedFile = (file: File | null) => {
    if (file && pickWhileDisabled && upload.validateAndPreview(file).isValid) pickWhileDisabled(file);
  };
  const containerHandlers = (clickBlocked: boolean): SlotContainerHandlers => (pickWhileDisabled
    ? {
      onDrop: (e) => acceptPickedFile(takeDroppedFile(e)),
      onDragOver: uploadLogic.handleDragOver,
      onClick: () => openImagePicker(acceptPickedFile),
    }
    : {
      onDrop: disabled ? undefined : handleDropWithValidation,
      onDragOver: disabled ? undefined : uploadLogic.handleDragOver,
      onClick: clickBlocked ? undefined : handleClickWithValidation,
    });
  const disabledStateClass = slotDisabledClass(disabled, Boolean(currentPreview), pickWhileDisabled !== undefined);

  const currentFile = photoFile || upload.currentFile;
  const hasError = upload.error || upload.validationError;
  const isLoading = externalIsLoading ?? upload.isUploading;

  // Delete button visibility logic for compact mode


  // ========================================================================
  // RENDER
  // ========================================================================

  // Compact mode
  if (compact) {
    // Enterprise compact upload area styling - centralized pattern
    const compactUploadClasses = currentPreview
      ? `border border-dashed ${quick.success} bg-[hsl(var(--bg-success))]/10`
      : `${PHOTO_COLORS.PHOTO_BACKGROUND} ${quick.card} flex items-center justify-center text-center cursor-pointer transition-colors ${PHOTO_BORDERS.EMPTY_HOVER} p-6 flex-col`;

    return (
      <div className={`relative ${className}`}>
        <div
          className={`
            relative h-full w-full text-center cursor-pointer ${PHOTO_TRANSITIONS.COLORS} overflow-hidden
            ${compactUploadClasses}
            ${disabledStateClass}
            ${hasError ? `${quick.error} bg-destructive/10` : ''}
            ${!currentPreview ? getDynamicBackgroundClass(PHOTO_COLORS.EMPTY_STATE_BACKGROUND) : ''}
          `}
          {...containerHandlers(disabled)}
        >
          {currentPreview ? (
            <PhotoPreview
              previewUrl={currentPreview}
              fileName={currentFile?.name}
              compact
              purpose={purpose}
              onRemove={!disabled && !isLoading ? handleRemoveWithCleanup : undefined}
              onPreviewClick={disabled && onPreviewClick ? () => {
                logger.info('Preview click triggered (disabled mode)', { onPreviewClickExists: !!onPreviewClick });
                onPreviewClick();
              } : handleClickWithValidation}
              disabled={disabled}
              className="w-full h-full"
            />
          ) : (
            <div className="flex flex-col items-center justify-center">
              <Camera className={`${iconSizes.xl} ${PHOTO_TEXT_COLORS.MUTED} mb-3`} />
              <span className={`${PHOTO_TYPOGRAPHY.UPLOAD_TEXT} ${PHOTO_TEXT_COLORS.LIGHT_MUTED} mb-2`}>
                {purpose === 'logo' ? t('upload.addLogo') : t('upload.addPhoto')}
              </span>
              <span className={`${PHOTO_TYPOGRAPHY.METADATA} ${PHOTO_TEXT_COLORS.MUTED}`}>{t('upload.clickOrDrag')}</span>
            </div>
          )}

          {/* Remove button handled by PhotoPreview component */}
        </div>

        {/* Error display */}
        {hasError && (
          <p className={`${PHOTO_TYPOGRAPHY.ERROR_TEXT} ${PHOTO_SEMANTIC_COLORS.ERROR} mt-1`}>{hasError}</p>
        )}
      </div>
    );
  }

  // Full mode
  // Enterprise full upload area styling - centralized pattern
  const fullUploadClasses = currentPreview
    ? `border border-dashed ${quick.success} bg-[hsl(var(--bg-success))]/10`
    : `${PHOTO_COLORS.PHOTO_BACKGROUND} ${quick.card} flex items-center justify-center text-center cursor-pointer transition-colors ${PHOTO_BORDERS.EMPTY_HOVER}`;

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Header αφαιρέθηκε - δεν θέλουμε το "Φωτογραφία" text και Camera icon πάνω από κάθε slot */}

      {/* Upload Area */}
      <div
        className={`
          relative p-6 text-center cursor-pointer ${PHOTO_TRANSITIONS.COLORS} ${PHOTO_HEIGHTS.STANDARD} flex flex-col items-center justify-center
          ${fullUploadClasses}
          ${disabledStateClass}
          ${hasError ? `${quick.error} bg-destructive/10` : ''}
          ${isLoading ? 'pointer-events-none' : ''}
          ${!currentPreview ? getDynamicBackgroundClass(PHOTO_COLORS.EMPTY_STATE_BACKGROUND) : ''}
        `}
        {...containerHandlers(disabled || Boolean(isLoading))}
      >
        {/* Loading State */}
        {isLoading && (
          <div className={`absolute inset-0 ${PHOTO_COLORS.LOADING_OVERLAY} flex items-center justify-center`}>
            <div className="text-center">
              <Spinner size="large" className={`${PHOTO_SEMANTIC_COLORS.LOADING} mx-auto mb-2`} />
              <p className={`${PHOTO_TYPOGRAPHY.UPLOAD_TEXT} ${PHOTO_SEMANTIC_COLORS.INFO}`}>
                {upload.uploadPhase === 'upload' && t('upload.phases.uploading')}
                {upload.uploadPhase === 'processing' && t('upload.phases.processing')}
                {upload.uploadPhase === 'complete' && t('upload.phases.complete')}
              </p>
              {showProgress && (
                <div className={`${iconSizes.xl8} ${PHOTO_COLORS.PROGRESS_BACKGROUND} rounded-full h-2 mt-2 mx-auto`}>
                  <div
                    className={`bg-primary h-2 rounded-full ${PHOTO_TRANSITIONS.STANDARD}`}
                    style={getProgressBarWidthStyles(upload.progress)}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Preview State */}
        {currentPreview ? (
          <PhotoPreview
            previewUrl={currentPreview}
            fileName={currentFile?.name}
            compact={false}
            purpose={purpose}
            onRemove={!disabled && !isLoading ? handleRemoveWithCleanup : undefined}
            onPreviewClick={disabled && onPreviewClick ? () => {
              logger.info('Preview click triggered (full/disabled mode)', { onPreviewClickExists: !!onPreviewClick });
              onPreviewClick();
            } : handleClickWithValidation}
            disabled={disabled}
          />
        ) : (
          /* Empty State */
          <div>
            {hasError ? (
              <>
                <AlertCircle className={`${iconSizes.xl} ${PHOTO_SEMANTIC_COLORS.ERROR} mx-auto mb-2`} />
                <p className={`${PHOTO_TYPOGRAPHY.DESCRIPTION} ${PHOTO_SEMANTIC_COLORS.ERROR} mb-1`}>{t('upload.errors.fileSelection')}</p>
                <p className={`${PHOTO_TYPOGRAPHY.ERROR_TEXT} ${PHOTO_SEMANTIC_COLORS.ERROR}`}>{hasError}</p>
              </>
            ) : (
              <>
                <Camera className={`${iconSizes.xl} ${PHOTO_TEXT_COLORS.ICON_LIGHT} mx-auto mb-2`} />
                <p className={`${PHOTO_TYPOGRAPHY.DESCRIPTION} ${PHOTO_TEXT_COLORS.ICON_LIGHT} mb-1`}>
                  {purpose === 'logo' ? t('upload.clickOrDragLogo') : t('upload.clickOrDragPhoto')}
                </p>
                <p className={`text-xs ${PHOTO_TEXT_COLORS.ICON_LIGHT}`}>
                  {t('upload.supportedFormats', { size: maxSize ? Math.round(maxSize / 1024 / 1024) : 5 })}
                </p>
              </>
            )}
          </div>
        )}

        {/* Remove Button handled by PhotoPreview component */}
      </div>

      {/* Upload Actions */}
      {currentFile && !isLoading && upload.success && (
        <div className="text-center">
          <p className={`${PHOTO_TYPOGRAPHY.LABEL} ${PHOTO_SEMANTIC_COLORS.SUCCESS} flex items-center justify-center gap-1`}>
            <CheckCircle className={iconSizes.sm} />
            {purpose === 'logo' ? t('upload.success.logoUploaded') : t('upload.success.photoUploaded')}
          </p>
        </div>
      )}

      {/* Cancel Upload */}
      {isLoading && (
        <div className="text-center">
          <button
            type="button"
            onClick={upload.cancelUpload}
            className={`px-3 py-1 ${PHOTO_COLORS.CANCEL_BUTTON} ${PHOTO_TEXT_COLORS.LABEL} text-xs rounded ${PHOTO_HOVER_EFFECTS.BUTTON}`}
          >
            {t('buttons.cancel')}
          </button>
        </div>
      )}
    </div>
  );
}

export default EnterprisePhotoUpload;
