/**
 * =============================================================================
 * 🏢 ENTERPRISE: FileThumbnail Component
 * =============================================================================
 *
 * Universal file thumbnail component that handles:
 * - Images → server-side derivative (`preview` srcset, ADR-899 §4.1) → client `_thumb` → icon
 * - PDFs → auto-generated page 1 preview (via pdfjs-dist)
 * - Other files → semantic file type icon
 *
 * @module components/shared/files/FileThumbnail
 * @enterprise ADR-191 - Enterprise Document Management System
 */

'use client';

import React, { useMemo } from 'react';
import { fileDisplayUrl } from '@/lib/files/file-display-url';
import { cn } from '@/lib/utils';
import { getFileIconInfo, isImageFile, isPdfFile } from './utils/file-icons';
import { usePdfThumbnail } from './hooks/usePdfThumbnail';
import {
  THUMBNAIL_SIZE_CONFIG,
  thumbnailCandidatesOf,
  type FileThumbnailSubject,
  type ThumbnailCandidate,
  type ThumbnailSize,
} from './file-thumbnail-sources';
import { useThumbnailCandidate } from './use-thumbnail-candidate';
import '@/lib/design-system';

// ============================================================================
// TYPES
// ============================================================================

interface FileThumbnailProps {
  /**
   * Η εγγραφή — **ολόκληρη**, όχι ένα `downloadUrl` (ADR-899 §4.1): η μικρογραφία ρωτά τον ΕΝΑ αναγνώστη
   * (`fileDisplayUrlOf`) και παίρνει παράγωγο του server στο μέγεθος του κουτιού.
   */
  file: FileThumbnailSubject;
  /** Display name for alt text */
  displayName?: string;
  /** Size variant */
  size?: ThumbnailSize;
  /** Additional className */
  className?: string;
  /** Border radius class override */
  borderRadius?: string;
  /**
   * Πώς γεμίζει η εικόνα το κουτί. `cover` (προεπιλογή) κόβει — σωστό για φωτογραφίες. `contain` δείχνει
   * **ολόκληρο** το περιεχόμενο — σωστό για σχέδιο, όπου μια κομμένη άκρη είναι πληροφορία που λείπει.
   */
  fit?: 'cover' | 'contain';
}

// ============================================================================
// COMPONENT
// ============================================================================

export function FileThumbnail({
  file,
  displayName = '',
  size = 'sm',
  className,
  borderRadius = 'rounded-md',
  fit = 'cover',
}: FileThumbnailProps) {
  const sizeConfig = THUMBNAIL_SIZE_CONFIG[size];
  const ext = file.ext ?? undefined;
  const contentType = file.contentType ?? undefined;
  const isImage = isImageFile(ext, contentType);
  const isPdf = isPdfFile(ext, contentType);

  const candidates = useMemo(
    () => thumbnailCandidatesOf(file, { isImage }, sizeConfig.px),
    [file, isImage, sizeConfig.px],
  );
  // Κλιμάκωση σφαλμάτων: κάθε `onError` προχωρά στην επόμενη πηγή (κοινή με την κάρτα της γκαλερί).
  const { candidate, handleError: handleImageError } = useThumbnailCandidate(candidates);

  // PDF: σελίδα 1, μόνο όταν εξαντληθούν οι έτοιμες πηγές (π.χ. δεν υπάρχει `_thumb`).
  const { thumbnailUrl: pdfThumbUrl, loading: pdfLoading } = usePdfThumbnail(
    fileDisplayUrl(file) ?? undefined,
    isPdf && !candidate,
  );

  const shown: ThumbnailCandidate | null = candidate ?? (isPdf && pdfThumbUrl ? { src: pdfThumbUrl } : null);

  // Show image/thumbnail preview
  if (shown) {
    return (
      <figure
        className={cn(
          'flex-shrink-0 overflow-hidden bg-muted',
          sizeConfig.container,
          borderRadius,
          className,
        )}
      >
        <img
          src={shown.src}
          srcSet={shown.srcSet}
          sizes={shown.sizes}
          alt={displayName}
          loading="lazy"
          decoding="async"
          onError={candidate ? handleImageError : undefined}
          // `contain`: το περιθώριο είναι χαρτί, όχι διαφάνεια — η σκακιέρα θα έλεγε «διαφανές» για ό,τι δεν είναι.
          className={cn('w-full h-full', fit === 'contain' ? 'object-contain' : 'object-cover bg-transparency-grid')}
        />
      </figure>
    );
  }

  // PDF loading state
  if (isPdf && pdfLoading) {
    return (
      <figure
        className={cn(
          'flex-shrink-0 flex items-center justify-center bg-muted animate-pulse',
          sizeConfig.container,
          borderRadius,
          className,
        )}
        aria-label="Loading PDF preview..."
      >
        <div className={cn('bg-muted-foreground/20 rounded', size === 'xs' ? 'w-4 h-5' : 'w-6 h-8')} />
      </figure>
    );
  }

  // Fallback: file type icon
  const { icon: IconComponent, colorClass } = getFileIconInfo(ext, contentType);

  return (
    <figure
      className={cn(
        'flex-shrink-0 flex items-center justify-center bg-primary/10',
        sizeConfig.container,
        borderRadius,
        className,
      )}
      aria-hidden="true"
    >
      <IconComponent className={cn(sizeConfig.iconSize, colorClass)} />
    </figure>
  );
}
