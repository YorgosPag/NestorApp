/**
 * =============================================================================
 * 🏢 ENTERPRISE: Media Gallery Components - Barrel Export
 * =============================================================================
 *
 * Centralized media gallery system for photos and videos.
 *
 * @module components/shared/files/media
 * @enterprise ADR-031 - Canonical File Storage System
 *
 * Usage:
 * ```tsx
 * import { MediaGallery, MediaCard, VideoPlayer } from '@/components/shared/files/media';
 *
 * <MediaGallery
 *   files={mediaFiles}
 *   onDelete={handleDelete}
 *   onDownload={handleDownload}
 * />
 * ```
 */

// Main Components
export { MediaGallery } from './MediaGallery';
export type { MediaGalleryProps } from './MediaGallery';

export { MediaCard } from './MediaCard';
export type { MediaCardProps } from './MediaCard';

export { VideoPlayer } from './VideoPlayer';
export type { VideoPlayerProps } from './VideoPlayer';

// ⛔ ADR-954 §2 — ΟΧΙ `FloorplanGallery` σε αυτό το barrel: εισάγει στατικά όλο τον θεατή DXF/BIM/3Δ (~2.500 αρχεία).
//    Ο θεατής φορτώνει στη χρήση μέσω `LazyFloorplanGallery` (`floorplan-gallery-surfaces.tsx`)· οι τύποι του ζουν στο
//    `floorplan-gallery-props.ts`. Ένα barrel που τον επανεξάγει ξαναφέρνει τον θεατή σε κάθε εισαγωγέα του barrel.

// Hooks
export { useMediaGallery } from './hooks/useMediaGallery';
export type {
  MediaViewMode,
  MediaSortField,
  MediaSortDirection,
  MediaTypeFilter,
  MediaGalleryState,
  UseMediaGalleryReturn,
} from './hooks/useMediaGallery';
