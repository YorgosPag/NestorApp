/**
 * 📄 READ-ONLY MEDIA SUB-TABS — Shared tab content components
 *
 * TabContentWrapper, FloorFloorplanTabContent, UnitFloorplanTabContent.
 * Extracted from ReadOnlyMediaViewer (Google SRP).
 *
 * @enterprise ADR-031, ADR-236
 */

'use client';

import '@/lib/design-system';
import React from 'react';
import { MediaViewerPanelState } from '@/components/shared/media/viewer/MediaViewerShell';
import { useFloorFloorplans } from '@/hooks/useFloorFloorplans';
import { useFloorOverlays } from '@/hooks/useFloorOverlays';
import { useLiveFileScaleFacts } from '@/hooks/files/useLiveFileScaleFacts';
// ADR-954 §2 — ο θεατής κατόψεων φορτώνει στη χρήση, με τα κείμενά του στο chunk.
import { LazyFloorplanGallery } from '@/components/shared/files/media/floorplan-gallery-surfaces';
import { adaptFloorFloorplanToFileRecord } from './read-only-media-types';
import type { FileRecord } from '@/types/file-record';
import { floorplansOfLevel } from '@/lib/files/level-floorplans';

// ── Shared prop types ──

export interface TabContentWrapperProps {
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  t: (key: string, options?: Record<string, unknown>) => string;
  children: React.ReactNode;
}

// ── TabContentWrapper — loading/error states ──

export function TabContentWrapper({
  loading, error, onRetry, t, children,
}: TabContentWrapperProps) {
  // Οι καταστάσεις της σκηνής ζουν στο κοινό κέλυφος· εδώ μένει μόνο η μετάφραση των ετικετών του χώρου.
  return (
    <MediaViewerPanelState
      loading={loading}
      error={error}
      onRetry={onRetry}
      labels={{ loading: t('common:loading.message'), error: t('common:error'), retry: t('common:retry') }}
    >
      {children}
    </MediaViewerPanelState>
  );
}

// ── FloorFloorplanTabContent — per-floor hook isolation (ADR-236) ──

interface FloorFloorplanTabContentProps {
  /** `null` ⇒ ο όροφος λύνεται από `buildingId` + `floorNumber` (ακίνητο ενός επιπέδου χωρίς δηλωμένο `floorId`). */
  floorId: string | null;
  buildingId: string | null;
  floorNumber: number | null;
  companyId: string | null;
  t: (key: string, options?: Record<string, unknown>) => string;
  onHoverOverlay?: (propertyId: string | null) => void;
  onClickOverlay?: (propertyId: string) => void;
  highlightedOverlayUnitId?: string | null;
  propertyLabels?: ReadonlyMap<string, import('@/components/shared/files/media/overlay-polygon-renderer').OverlayLabel>;
}

export function FloorFloorplanTabContent({
  floorId, buildingId, floorNumber, companyId,
  t,
  onHoverOverlay, onClickOverlay, highlightedOverlayUnitId,
  propertyLabels,
}: FloorFloorplanTabContentProps) {
  const { floorFloorplan, loading, error, refetch } = useFloorFloorplans({
    floorId, buildingId, floorNumber, companyId,
  });

  // Ο όροφος μπορεί να λύθηκε από `buildingId` + `floorNumber`: τα overlays ζητούνται για τον ΛΥΜΕΝΟ όροφο, όχι για
  // το (κενό) `floorId` του καλούντα — αλλιώς η κάτοψη εμφανιζόταν χωρίς τα περιγράμματά της.
  const { overlays } = useFloorOverlays(floorId ?? floorFloorplan?.floorId ?? null);
  // 📏 ADR-340 §3.13 Β — η κλίμακα ζει στο ΑΡΧΕΙΟ (ζωντανά)· καμία εφεδρεία ορόφου (Φάση 5).
  const scaleFacts = useLiveFileScaleFacts(floorFloorplan?.fileRecordId ?? null);

  const files = React.useMemo<FileRecord[]>(() => {
    if (!floorFloorplan) return [];
    return [adaptFloorFloorplanToFileRecord(floorFloorplan, companyId || '', scaleFacts)];
  }, [floorFloorplan, companyId, scaleFacts]);

  return (
    <TabContentWrapper
      loading={loading}
      error={error ? new Error(error) : null}
      onRetry={refetch}
      t={t}
    >
      <LazyFloorplanGallery
        files={files}
        floorplanId={files[0]?.id ?? null}
        overlays={overlays}
        highlightedOverlayUnitId={highlightedOverlayUnitId}
        onHoverOverlay={onHoverOverlay}
        onClickOverlay={onClickOverlay}
        propertyLabels={propertyLabels}
        emptyMessage={t('viewer.media.noFloorFloorplans', { ns: 'properties' })}
        layout="fill"
        className="h-full"
      />
    </TabContentWrapper>
  );
}

// ── UnitFloorplanTabContent — per-level filtering (ADR-236 Phase 3) ──

interface PropertyFloorplanTabContentProps {
  allUnitFloorplans: FileRecord[];
  levelFloorId: string;
  isFirstLevel: boolean;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
  t: (key: string, options?: Record<string, unknown>) => string;
}

export function UnitFloorplanTabContent({
  allUnitFloorplans, levelFloorId, isFirstLevel,
  loading, error, onRetry, t,
}: PropertyFloorplanTabContentProps) {
  const filteredFiles = React.useMemo(
    () => floorplansOfLevel(allUnitFloorplans, levelFloorId, isFirstLevel),
    [allUnitFloorplans, levelFloorId, isFirstLevel],
  );

  // 📏 ADR-340 §3.13 Β (σφάλμα Γ) — κάθε αρχείο μονάδας δείχνει τη ΔΙΚΗ του κλίμακα (έρχεται με το έγγραφό του)·
  //    η κλίμακα του ορόφου ανήκει σε ΑΛΛΟ αρχείο και δεν περνά εδώ.

  return (
    <TabContentWrapper
      loading={loading} error={error} onRetry={onRetry}
      t={t}
    >
      <LazyFloorplanGallery
        files={filteredFiles}
        emptyMessage={t('viewer.media.noFloorplans', { ns: 'properties' })}
        layout="fill"
        className="h-full"
      />
    </TabContentWrapper>
  );
}
