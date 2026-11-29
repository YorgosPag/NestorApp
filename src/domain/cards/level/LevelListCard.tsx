// 🌐 i18n: All labels converted to i18n keys - 2026-01-25
'use client';

/**
 * 🏢 ENTERPRISE LEVEL LIST CARD - Domain Component
 *
 * Domain-specific card for DXF Viewer floor levels in list views.
 * Extends ListCard with level-specific defaults and stats.
 *
 * @fileoverview Level domain card using centralized ListCard.
 * @enterprise Fortune 500 compliant - ZERO hardcoded values
 * @see ListCard for base component
 * @see NAVIGATION_ENTITIES for entity config
 * @see src/subapps/dxf-viewer/systems/levels/config.ts for Level types
 * @author Enterprise Architecture Team
 * @since 2026-01-25
 */

import React, { useMemo } from 'react';
// 🏢 ENTERPRISE: All icons from centralized NAVIGATION_ENTITIES
import { NAVIGATION_ENTITIES } from '@/components/navigation/config';
// 🏢 Action icons
import { Edit, Trash2, Layers, X, Copy } from 'lucide-react';
// 🏢 ENTERPRISE: Centralized action icon colors
import { HOVER_TEXT_EFFECTS } from '@/components/ui/effects';

// 🏢 DESIGN SYSTEM
import { ListCard } from '@/design-system';
import type { StatItem, ListCardAction } from '@/design-system';

// 🏢 DOMAIN TYPES - Level from DXF Viewer
import type { Level } from '@/subapps/dxf-viewer/systems/levels/config';
import type { LevelDrawingSummary } from './level-drawing-summary.types';
import { FileThumbnail } from '@/components/shared/files/FileThumbnail';
import type { FileThumbnailSubject } from '@/components/shared/files/file-thumbnail-sources';

// 🏢 ENTERPRISE: i18n support
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { ENTITY_TYPES } from '@/config/domain-constants';
import '@/lib/design-system';

// =============================================================================
// 🏢 TYPES
// =============================================================================

export interface LevelListCardProps {
  /** Level data from DXF Viewer */
  level: Level;
  /**
   * ADR-462 — how much drawing this level has (`useLevelDrawingSummaries`): live count, server
   * metadata count, loading (skeleton), linked-without-summary, or empty. Absent ⇒ loading.
   */
  drawingSummary?: LevelDrawingSummary;
  /**
   * ADR-922 §3.10 — the server thumbnail of this level's drawing (`useLevelDrawingSummaries().thumbnails`).
   * Absent / `null` ⇒ no image (never a placeholder that pretends there is a drawing).
   */
  thumbnailUrl?: string | null;
  /** Whether card is selected (current level) */
  isSelected?: boolean;
  /** Whether this is the only level (prevents delete) */
  isOnlyLevel?: boolean;
  /** Click handler - select this level */
  onSelect?: () => void;
  /** Edit/Rename handler */
  onEdit?: (event: React.MouseEvent) => void;
  /** Delete handler (with confirmation — trashes floorplan file) */
  onDelete?: (event: React.MouseEvent) => void;
  /** Close handler (unloads floorplan from canvas without trashing file) */
  onClose?: (event: React.MouseEvent) => void;
  /** Duplicate handler — copy this floor's floorplan to another floor (ADR-465) */
  onDuplicate?: (event: React.MouseEvent) => void;
  /** Compact mode */
  compact?: boolean;
  /** Additional className */
  className?: string;
}

const LOADING_SUMMARY: LevelDrawingSummary = { kind: 'loading' };

/** Η εγγραφή που χρειάζεται το `FileThumbnail` για τη μικρογραφία ενός σχεδίου DXF. */
const DXF_THUMBNAIL_SUBJECT = (thumbnailUrl: string): FileThumbnailSubject => ({ ext: 'dxf', thumbnailUrl });

type Translate = ReturnType<typeof useTranslation>['t'];

/** ADR-462 — the stat value of each drawing-summary state (i18n, N.11). */
function drawingSummaryLabel(summary: LevelDrawingSummary, t: Translate): string {
  switch (summary.kind) {
    case 'count':   return t('panels.levels.elementsCount', { count: summary.count });
    case 'linked':  return t('panels.levels.drawingLinked');
    case 'loading': return t('panels.levels.drawingLoading');
    case 'empty':   return t('panels.levels.emptyLevel');
  }
}

// =============================================================================
// 🏢 COMPONENT
// =============================================================================

/**
 * 🏢 LevelListCard Component
 *
 * Domain-specific card for DXF Viewer floor levels.
 * Uses ListCard with level defaults from NAVIGATION_ENTITIES.
 *
 * @example
 * ```tsx
 * <LevelListCard
 *   level={level}
 *   drawingSummary={drawingSummaries[level.id]}
 *   isSelected={currentLevelId === level.id}
 *   isOnlyLevel={levels.length === 1}
 *   onSelect={() => setCurrentLevel(level.id)}
 *   onEdit={(e) => startEditing(level)}
 *   onDelete={(e) => handleDeleteLevel(level.id)}
 * />
 * ```
 */
export function LevelListCard({
  level,
  drawingSummary = LOADING_SUMMARY,
  thumbnailUrl = null,
  isSelected = false,
  isOnlyLevel = false,
  onSelect,
  onEdit,
  onDelete,
  onClose,
  onDuplicate,
  compact = false,
  className,
}: LevelListCardProps) {
  const { t } = useTranslation('dxf-viewer');

  // ==========================================================================
  // 🏢 COMPUTED VALUES (Memoized)
  // ==========================================================================

  /**
   * ADR-309 Phase 3: Context-aware title based on floorplanType + entityLabel.
   * Falls back to level.name for legacy levels without context.
   */
  const contextTitle = useMemo<string>(() => {
    if (!level.floorplanType || !level.entityLabel) return level.name;
    switch (level.floorplanType) {
      case 'project':  return t('levelCard.title.project',  { label: level.entityLabel });
      case 'building': return t('levelCard.title.building', { label: level.entityLabel });
      case 'floor':    return t('levelCard.title.floor',    { label: level.entityLabel });
      case 'unit':     return t('levelCard.title.unit',     { label: level.entityLabel });
      default:         return level.name;
    }
  }, [level.floorplanType, level.entityLabel, level.name, t]);

  /**
   * 🏢 Build stats array for level info
   */
  const stats = useMemo<StatItem[]>(() => {
    const items: StatItem[] = [];

    // ADR-462 — drawing summary with layer icon: one row, four states, never «empty» before the server says so.
    const hasDrawing = drawingSummary.kind === 'count' || drawingSummary.kind === 'linked';
    items.push({
      icon: Layers,
      iconColor: hasDrawing ? NAVIGATION_ENTITIES.building.color : 'text-muted-foreground',
      label: t('levelCard.stats.elements'),
      value: drawingSummaryLabel(drawingSummary, t),
      pending: drawingSummary.kind === 'loading',
    });

    return items;
  }, [drawingSummary, t]);

  /**
   * 🏢 Build badges from level properties
   */
  const badges = useMemo(() => {
    const items: Array<{ label: string; variant: 'default' | 'secondary' | 'info' }> = [];

    // Default level badge
    if (level.isDefault) {
      items.push({
        label: t('levelCard.badges.default'),
        variant: 'info',
      });
    }

    return items;
  }, [level.isDefault, t]);

  /**
   * 🏢 Build actions array for ListCard
   * Actions: Edit (Rename), Delete
   */
  const actions = useMemo<ListCardAction[]>(() => {
    const items: ListCardAction[] = [];

    // Edit/Rename action - 🏢 ENTERPRISE: Centralized BLUE color
    if (onEdit) {
      items.push({
        id: 'edit',
        label: t('panels.levels.renameLevel'),
        icon: Edit,
        onClick: onEdit,
        className: HOVER_TEXT_EFFECTS.BLUE,
      });
    }

    // Delete action (only if not the only level) - 🏢 ENTERPRISE: Centralized RED color
    if (onDelete && !isOnlyLevel) {
      items.push({
        id: 'delete',
        label: t('panels.levels.deleteLevel'),
        icon: Trash2,
        onClick: onDelete,
        className: HOVER_TEXT_EFFECTS.RED,
      });
    }

    // Duplicate action — copy this floor's floorplan to another floor (ADR-465)
    if (onDuplicate) {
      items.push({
        id: 'duplicate',
        label: t('panels.levels.duplicateFloorplan.action'),
        icon: Copy,
        onClick: onDuplicate,
        className: HOVER_TEXT_EFFECTS.BLUE,
      });
    }

    // Close action — unloads floorplan from canvas without trashing file
    if (onClose) {
      items.push({
        id: 'close',
        label: t('panels.levels.closeLevel'),
        icon: X,
        onClick: onClose,
        className: HOVER_TEXT_EFFECTS.BLUE,
      });
    }

    return items;
  }, [onEdit, onDelete, onClose, onDuplicate, isOnlyLevel, t]);

  // ==========================================================================
  // 🏢 HANDLERS
  // ==========================================================================

  const handleClick = () => {
    onSelect?.();
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect?.();
    }
  };

  // ==========================================================================
  // 🏢 RENDER
  // ==========================================================================

  return (
    <ListCard
      entityType={ENTITY_TYPES.BUILDING}
      title={contextTitle}
      badges={badges}
      stats={stats}
      actions={actions}
      isSelected={isSelected}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      compact
      hideStats={false}
      inlineBadges
      hideIcon // Hide icon to keep it minimal like current design
      className={className}
      aria-label={t('levelCard.ariaLabel', { name: contextTitle })}
    >
      {thumbnailUrl && (
        // SSoT μικρογραφίας αρχείου (κλιμάκωση σφαλμάτων → εικονίδιο)· `contain`: σχέδιο χωρίς κόψιμο.
        <FileThumbnail
          file={DXF_THUMBNAIL_SUBJECT(thumbnailUrl)}
          displayName={t('panels.levels.drawingThumbnailAlt', { name: contextTitle })}
          size="lg"
          fit="contain"
          className="w-full"
        />
      )}
    </ListCard>
  );
}

LevelListCard.displayName = 'LevelListCard';

export default LevelListCard;
