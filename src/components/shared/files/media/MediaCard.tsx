/**
 * =============================================================================
 * 🏢 ENTERPRISE: MediaCard Component
 * =============================================================================
 *
 * Thumbnail card for displaying media files (photos/videos) in gallery.
 * Enterprise-grade with centralized design system integration.
 *
 * @module components/shared/files/media/MediaCard
 * @enterprise ADR-031 - Canonical File Storage System
 *
 * Features:
 * - Lazy loading thumbnails
 * - Selection checkbox
 * - Hover effects (INTERACTIVE_PATTERNS)
 * - Video play indicator
 * - File metadata display
 * - Accessibility (ARIA)
 */

'use client';

import React, { useState, useCallback, useMemo, useRef } from 'react';
import { Play, Check, Image as ImageIcon, AlertCircle, Film, Copy } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useIconSizes } from '@/hooks/useIconSizes';
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors';
import { useBorderTokens } from '@/hooks/useBorderTokens';
import { INTERACTIVE_PATTERNS, HOVER_SHADOWS } from '@/components/ui/effects/hover-effects';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatFileSize } from '@/utils/file-validation';
import { formatDate } from '@/lib/intl-utils'; // 🏢 ENTERPRISE: Centralized date formatting
import type { FileRecord } from '@/types/file-record';
import { steppedUpperBound, useElementSize, type ElementSize } from '@/hooks/media/useElementSize';
import { FileItemOverlay } from '../file-item-actions';
import { thumbnailCandidatesOf, type ThumbnailBox } from '../file-thumbnail-sources';
import { useThumbnailCandidate } from '../use-thumbnail-candidate';
import '@/lib/design-system';

// ============================================================================
// TYPES
// ============================================================================

export interface MediaCardProps {
  /** File record to display */
  file: FileRecord;
  /** Whether the card is selected */
  isSelected: boolean;
  /** Selection toggle handler */
  onSelect: (fileId: string) => void;
  /** Click handler for preview */
  onClick: () => void;
  /** Card size variant */
  size?: 'sm' | 'md' | 'lg';
  /** Show selection checkbox */
  showCheckbox?: boolean;
  /** Custom className */
  className?: string;
  /**
   * 🧬 **«Ίδια με»** — το όνομα του αρχείου με **ίδια bytes** (μετρημένο `contentSha256`, ADR-899 §3.7.4 · ADR-841
   * Α14.7.6). Το αποφασίζει η γκαλερί με τον ΕΝΑ κριτή (`duplicateContentGroups`)· η κάρτα μόνο το δείχνει.
   */
  sameAs?: string;
}

// ============================================================================
// CONSTANTS
// ============================================================================

const CARD_SIZES = {
  sm: {
    container: 'w-full min-h-[140px]',
    image: 'aspect-[4/3]',
    text: 'text-xs',
    icon: 'w-8 h-8',
  },
  md: {
    container: 'w-full min-h-[180px]',
    image: 'aspect-[4/3]',
    text: 'text-sm',
    icon: 'w-10 h-10',
  },
  lg: {
    container: 'w-full min-h-[220px]',
    image: 'aspect-[4/3]',
    text: 'text-sm',
    icon: 'w-12 h-12',
  },
} as const;

/** Σκαλοπάτι μέτρησης του κουτιού της εικόνας (css px) — νέο `sizes` μόνο σε ουσιαστική αλλαγή μεγέθους. */
const IMAGE_BOX_STEP_PX = 16;

/**
 * Το κουτί πριν από τη μέτρηση (SSR · jsdom · χωρίς `ResizeObserver`): **άνω φράγμα** της στήλης του πλέγματος —
 * `auto-fill, minmax(160px, 1fr)` ⇒ η στήλη μένει κάτω από 2 × 160 px (αλλιώς θα χωρούσε δεύτερη) — σε `aspect-[4/3]`.
 */
const UNMEASURED_IMAGE_BOX: ThumbnailBox = { width: 320, height: 240 };

/**
 * ADR-899 Ε2: το κουτί που ζωγραφίζει η εικόνα, ως **άνω φράγμα** του σκαλοπατιού (+½) — υπερεκτίμηση λίγων pixel,
 * ποτέ θόλωμα από στρογγύλευση προς τα κάτω (`steppedUpperBound` — ο ίδιος κανόνας με το `lightboxSizesOf` και το zoom).
 */
function imageBoxOf(measured: ElementSize): ThumbnailBox {
  if (measured.width === 0 || measured.height === 0) return UNMEASURED_IMAGE_BOX;
  return steppedUpperBound(measured, IMAGE_BOX_STEP_PX);
}

// ============================================================================
// UTILITIES
// ============================================================================

/**
 * Check if file is a video
 */
function isVideoFile(file: FileRecord): boolean {
  return file.contentType?.startsWith('video/') ?? false;
}

// ============================================================================
// COMPONENT
// ============================================================================

/**
 * 🏢 ENTERPRISE: Media Card Component
 *
 * Displays a media file (photo/video) as a thumbnail card with:
 * - Lazy loaded image
 * - Selection state
 * - Hover effects
 * - Video play indicator
 * - File metadata
 */
export function MediaCard({
  file,
  isSelected,
  onSelect,
  onClick,
  size = 'md',
  showCheckbox = true,
  className,
  sameAs,
}: MediaCardProps) {
  const iconSizes = useIconSizes();
  const colors = useSemanticColors();
  const borders = useBorderTokens();
  const { t } = useTranslation('files');

  const [imageLoaded, setImageLoaded] = useState(false);

  const sizeConfig = CARD_SIZES[size];
  const isVideo = isVideoFile(file);

  // ADR-899 Ε2: η κάρτα είναι **μικρογραφία** — παράγωγο του server στο μετρημένο κουτί (`object-cover`), με την ίδια
  // σειρά πηγών και κλιμάκωση σφαλμάτων με το `FileThumbnail`. Πριν: `fileDisplayUrl` ⇒ 3,27 MB πρωτότυπο για 160 px.
  const imageBoxRef = useRef<HTMLElement | null>(null);
  const measuredBox = useElementSize(imageBoxRef, IMAGE_BOX_STEP_PX);
  const candidates = useMemo(
    () => (isVideo ? [] : thumbnailCandidatesOf(file, { isImage: true }, imageBoxOf(measuredBox))),
    [file, isVideo, measuredBox],
  );
  const { candidate, handleError: handleImageError } = useThumbnailCandidate(candidates);
  const imageError = candidate === null && candidates.length > 0;

  // =========================================================================
  // HANDLERS
  // =========================================================================

  const handleCheckboxClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    onSelect(file.id);
  }, [file.id, onSelect]);

  const handleImageLoad = useCallback(() => {
    setImageLoaded(true);
  }, []);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick();
    }
  }, [onClick]);

  // =========================================================================
  // RENDER
  // =========================================================================

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      aria-label={`${isVideo ? t('media.video') : t('media.photo')}: ${file.displayName}`}
      aria-selected={isSelected}
      className={cn(
        // Base styles
        'relative flex flex-col rounded-lg overflow-hidden cursor-pointer',
        'bg-card border',
        borders.getElementBorder('card', 'default'),
        // Size
        sizeConfig.container,
        // Hover effects (centralized)
        INTERACTIVE_PATTERNS.CARD_STANDARD,
        // Selection state
        isSelected && [
          'ring-2 ring-primary ring-offset-2',
          borders.getStatusBorder('info'),
        ],
        // Focus state
        'focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
        className
      )}
    >
      {/* Selection Checkbox */}
      {showCheckbox && (
        <div
          role="checkbox"
          aria-checked={isSelected}
          aria-label={t('media.selectFile')}
          onClick={handleCheckboxClick}
          className={cn(
            'absolute top-2 left-2 z-10',
            'w-5 h-5 rounded border-2 flex items-center justify-center',
            'transition-all duration-200',
            isSelected
              ? 'bg-primary border-primary text-primary-foreground'
              : 'bg-background/80 border-muted-foreground/50 hover:border-primary'
          )}
        >
          {isSelected && <Check className="w-3 h-3" aria-hidden="true" />}
        </div>
      )}

      {/* Thumbnail Container */}
      <figure ref={imageBoxRef} className={cn('relative w-full overflow-hidden bg-muted', sizeConfig.image)}>
        {/* Ό,τι πρόσθεσε ο κάτοχος της οθόνης σε αυτό το αρχείο (ADR-866 §2.13.2) — τίποτα χωρίς πάροχο. */}
        <FileItemOverlay file={file} fileName={file.displayName} />
        {/* Video Placeholder - Videos don't have image thumbnails */}
        {isVideo ? (
          <div
            className={cn(
              'absolute inset-0 flex flex-col items-center justify-center',
              'bg-gradient-to-br from-slate-700 to-slate-900'
            )}
            aria-label={t('media.video')}
          >
            {/* Video Icon Background */}
            <div
              className={cn(
                'rounded-full bg-white/10 flex items-center justify-center mb-2',
                size === 'sm' ? 'w-10 h-10' : size === 'md' ? 'w-14 h-14' : 'w-16 h-16'
              )}
            >
              <Film
                className={cn(
                  'text-white/70',
                  size === 'sm' ? 'w-5 h-5' : size === 'md' ? 'w-7 h-7' : 'w-8 h-8'
                )}
              />
            </div>
            {/* Play Button Overlay */}
            <div
              className={cn(
                'absolute inset-0 flex items-center justify-center',
                'bg-black/20 hover:bg-black/30 transition-colors duration-200'
              )}
            >
              <div
                className={cn(
                  'rounded-full bg-white/90 flex items-center justify-center shadow-lg',
                  sizeConfig.icon,
                  HOVER_SHADOWS.SUBTLE
                )}
              >
                <Play className="w-1/2 h-1/2 text-primary ml-0.5" fill="currentColor" />
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Loading Skeleton - Images Only */}
            {!imageLoaded && !imageError && (
              <div
                className="absolute inset-0 bg-muted animate-pulse flex items-center justify-center"
                aria-hidden="true"
              >
                <ImageIcon className={cn(sizeConfig.icon, `${colors.text.muted}/30`)} />
              </div>
            )}

            {/* Error State - Images Only */}
            {imageError && (
              <div
                className="absolute inset-0 bg-muted flex flex-col items-center justify-center gap-1"
                aria-label={t('media.loadError')}
              >
                <AlertCircle className={cn(iconSizes.lg, `${colors.text.muted}/50`)} />
                <span className={cn("text-xs", colors.text.muted)}>{t('media.loadError')}</span>
              </div>
            )}

            {/* Actual Image - Images Only */}
            {candidate !== null && (
              <img
                src={candidate.src}
                srcSet={candidate.srcSet}
                sizes={candidate.sizes}
                alt={file.displayName}
                loading="lazy"
                onLoad={handleImageLoad}
                onError={handleImageError}
                className={cn(
                  'w-full h-full object-cover',
                  'transition-opacity duration-300',
                  imageLoaded ? 'opacity-100' : 'opacity-0'
                )}
              />
            )}
          </>
        )}
      </figure>

      {/* Metadata Footer */}
      <footer className="flex-1 p-2 flex flex-col justify-between min-h-0">
        {/* File Name */}
        <Tooltip>
          <TooltipTrigger asChild>
            <h3
              className={cn(
                'font-medium truncate',
                sizeConfig.text,
                colors.text.primary
              )}
            >
              {file.displayName}
            </h3>
          </TooltipTrigger>
          <TooltipContent>{file.displayName}</TooltipContent>
        </Tooltip>

        {/* File Info */}
        <div className={cn('flex items-center justify-between gap-1 mt-1', sizeConfig.text)}>
          <time
            dateTime={String(file.createdAt)}
            className={colors.text.muted}
          >
            {formatDate(file.createdAt)}
          </time>
          {file.sizeBytes && (
            <span className={colors.text.muted}>
              {formatFileSize(file.sizeBytes)}
            </span>
          )}
        </div>
        {sameAs !== undefined && <SameContentBadge name={sameAs} textClass={sizeConfig.text} />}
      </footer>
    </article>
  );
}

/** 🧬 Το σήμα «Ίδια με» — δηλωτικό, όχι σφάλμα: ο άνθρωπος αποφασίζει αν κρατά και τα δύο. */
function SameContentBadge({ name, textClass }: { readonly name: string; readonly textClass: string }) {
  const { t } = useTranslation('files');
  const colors = useSemanticColors();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <p className={cn('mt-1 flex items-center gap-1 min-w-0', textClass, colors.text.warning)}>
          <Copy className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{t('media.sameAs', { name })}</span>
        </p>
      </TooltipTrigger>
      <TooltipContent>{t('media.sameAsHint', { name })}</TooltipContent>
    </Tooltip>
  );
}
