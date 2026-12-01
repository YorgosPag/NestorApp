'use client';

/**
 * @fileoverview **Ο ΕΝΑΣ χώρος εργασίας σημείων λήψης ανά λίστα υλικού** — κατάσταση ανά φωτογραφία + άνοιγμα του
 *   επεξεργαστή, από το κουμπί **ή** από την ετικέτα μιας γραμμής (ADR-897 §3.9).
 * @related CaptureSpotControl.tsx (το κουμπί) · CaptureSpotStatusChip.tsx (η ετικέτα της γραμμής) ·
 *   lib/listings/photo-capture-spot-edit (`captureSpotPlacementOf` — ο ΕΝΑΣ κριτής)
 * @module components/listings/capture-spots/CaptureSpotWorkspaceProvider
 *
 * 🏆 **Πρακτική Lightroom / Matterport**: η κατάσταση «έχει θέση;» φαίνεται **πάνω σε κάθε στοιχείο της λίστας**, όχι
 *   μόνο ως σύνολο. Εδώ με **τέσσερις** καταστάσεις αντί για δύο (ορίστηκε · δεν ορίστηκε · η κάτοψη άλλαξε · η κάτοψη
 *   αποσύρθηκε): ένα «ναι/όχι» θα έκρυβε ότι ένα σημείο **δεν** φτάνει στον αγοραστή.
 * 🔑 **Μία κρίση, τρεις αναγνώστες**: η ετικέτα της γραμμής, ο μετρητής του κουμπιού και η ταινία του επεξεργαστή
 *   ρωτούν τον **ίδιο** κριτή (`captureSpotPlacementOf`) πάνω στο **ίδιο** παράθυρο κάτοψης (`floorplanFrameOfList`).
 * 🔴 **ΟΡΙΟ `next/dynamic` (CHECK 3.34 Κ2)**: ο επεξεργαστής φορτώνει **μόνο** όταν ανοίξει — ίδιο σκεπτικό με πριν.
 */

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';

import { displacedCaptureSpotIds } from '@/lib/listings/capture-spot-frame';
import type { CaptureSurvey } from '@/lib/listings/capture-survey';
import { isPlacedCapture } from '@/lib/listings/photo-capture-spot';
import { captureSpotPlacementOf, type CaptureSpotPlacement } from '@/lib/listings/photo-capture-spot-edit';
import type { CustodyKind } from '@/lib/workspace/custody-scope';

import { floorplanFrameOfList } from './capture-spot-material';
import type { CaptureSpotFloorplan, CaptureSpotPhoto } from './capture-spot-types';

const CaptureSpotWorkspaceDialog = dynamic(
  () => import('./CaptureSpotWorkspaceDialog').then((m) => m.CaptureSpotWorkspaceDialog),
  { ssr: false },
);

export interface CaptureSpotWorkspaceProviderProps {
  readonly photos: readonly CaptureSpotPhoto[];
  readonly floorplans: readonly CaptureSpotFloorplan[];
  /** Σημεία λήψης **και** βορράς κατόψεων — μία αποτύπωση, μία αποθήκευση (ADR-897 Φ5.2). */
  readonly declared: CaptureSurvey;
  readonly onSave: (next: CaptureSurvey) => void;
  /** Σε ποιο διαμέρισμα ζουν τα αρχεία — εταιρεία (γραφείο) ή προσωπικό (φάκελος ιδιώτη). */
  readonly custody: CustodyKind;
  readonly disabled?: boolean;
  readonly children: React.ReactNode;
}

/** Γιατί ο επεξεργαστής δεν ανοίγει — λέγεται, δεν κρύβεται. */
export type CaptureSpotBlockedReason = 'needsFloorplan' | 'needsPhotos';

export interface CaptureSpotWorkspace {
  /** `null` ⇒ η φωτογραφία δεν φεύγει (δεν είναι στον χώρο εργασίας) — καμία ετικέτα. */
  readonly placementOf: (photoId: string) => CaptureSpotPlacement | null;
  /** Πόσες φαίνονται στο κοινό με θέση — ο ίδιος κριτής με τις ετικέτες. */
  readonly placed: number;
  readonly total: number;
  readonly blocked: CaptureSpotBlockedReason | null;
  readonly disabled: boolean;
  /** Άνοιγμα του επεξεργαστή· με `photoId` ⇒ εκείνη η φωτογραφία είναι ήδη επιλεγμένη. */
  readonly open: (photoId: string | null) => void;
  /**
   * 📍 ADR-897 §3.10 — πόσες φωτογραφίες στέκονται πάνω σε **αυτό** το σχέδιο: `placed` φαίνονται στο κοινό, `orphaned`
   * περιμένουν να ξαναδημοσιευτεί (το ξετικάρισμα δεν σβήνει θέσεις). Ο ίδιος κριτής με τις ετικέτες των γραμμών.
   */
  readonly spotsOn: (floorplanFileId: string) => FloorplanSpotCount;
}

/** Οι θέσεις λήψης ενός σχεδίου — η ένδειξη «Βάση για θέσεις λήψης» της γραμμής του (ADR-897 §3.10). */
export interface FloorplanSpotCount {
  readonly placed: number;
  readonly orphaned: number;
}

const NO_SPOTS: FloorplanSpotCount = { placed: 0, orphaned: 0 };

/** Μέτρηση ανά σχέδιο, από τις **ίδιες** καταστάσεις που διαβάζουν οι ετικέτες — καμία δεύτερη κρίση. */
function useFloorplanSpotCounts(
  props: CaptureSpotWorkspaceProviderProps,
  placements: ReadonlyMap<string, CaptureSpotPlacement>,
): ReadonlyMap<string, FloorplanSpotCount> {
  const { spots } = props.declared;
  return useMemo(() => {
    const counts = new Map<string, { placed: number; orphaned: number }>();
    for (const [photoId, placement] of placements) {
      const declaration = spots.get(photoId);
      const floorplanFileId = isPlacedCapture(declaration) ? declaration.floorplanFileId : undefined;
      if (floorplanFileId === undefined || (placement !== 'placed' && placement !== 'orphaned')) continue;
      const count = counts.get(floorplanFileId) ?? { placed: 0, orphaned: 0 };
      count[placement] += 1;
      counts.set(floorplanFileId, count);
    }
    return counts;
  }, [spots, placements]);
}

const CaptureSpotWorkspaceContext = createContext<CaptureSpotWorkspace | null>(null);

/** Η κατάσταση κάθε φωτογραφίας — μία φορά ανά αλλαγή δήλωσης, όχι ανά γραμμή. */
function usePlacements(props: CaptureSpotWorkspaceProviderProps): ReadonlyMap<string, CaptureSpotPlacement> {
  const { photos, floorplans, declared } = props;
  return useMemo(() => {
    const floorplanIds = new Set(floorplans.map((floorplan) => floorplan.id));
    const displaced = displacedCaptureSpotIds(declared.spots, floorplanFrameOfList(floorplans));
    return new Map(photos.map((photo) => [
      photo.id,
      captureSpotPlacementOf(declared.spots.get(photo.id), floorplanIds, displaced.has(photo.id)),
    ] as const));
  }, [photos, floorplans, declared.spots]);
}

const blockedOf = (props: CaptureSpotWorkspaceProviderProps): CaptureSpotBlockedReason | null =>
  props.floorplans.length === 0 ? 'needsFloorplan' : props.photos.length === 0 ? 'needsPhotos' : null;

export function CaptureSpotWorkspaceProvider(props: CaptureSpotWorkspaceProviderProps): React.ReactElement {
  // `undefined` ⇒ κλειστός· `null` ⇒ ανοιχτός χωρίς επιλογή (κουμπί)· id ⇒ ανοιχτός από ετικέτα γραμμής.
  const [opened, setOpened] = useState<string | null | undefined>(undefined);
  const placements = usePlacements(props);
  const spotCounts = useFloorplanSpotCounts(props, placements);
  const blocked = blockedOf(props);
  const disabled = props.disabled === true;
  const open = useCallback((photoId: string | null) => {
    if (!disabled && blocked === null) setOpened(photoId);
  }, [disabled, blocked]);

  const value = useMemo<CaptureSpotWorkspace>(() => ({
    placementOf: (photoId) => placements.get(photoId) ?? null,
    placed: [...placements.values()].filter((placement) => placement === 'placed').length,
    // 🚫 ADR-897 §3.14 — «δεν έχει θέση» δεν μετρά ούτε στο X ούτε στο Y: δεν είναι δουλειά που μένει.
    total: [...placements.values()].filter((placement) => placement !== 'exempt').length,
    blocked,
    disabled,
    open,
    spotsOn: (floorplanFileId) => spotCounts.get(floorplanFileId) ?? NO_SPOTS,
  }), [placements, spotCounts, blocked, disabled, open]);

  return (
    <CaptureSpotWorkspaceContext.Provider value={value}>
      {props.children}
      {opened !== undefined && (
        <CaptureSpotWorkspaceDialog open onOpenChange={(next) => { if (!next) setOpened(undefined); }}
          photos={props.photos} floorplans={props.floorplans} declared={props.declared} onSave={props.onSave}
          custody={props.custody} initialPhotoId={opened} />
      )}
    </CaptureSpotWorkspaceContext.Provider>
  );
}

/** Ο χώρος εργασίας της λίστας — `null` έξω από πάροχο (π.χ. γραμμή που δεν έχει σημεία λήψης). */
export function useCaptureSpotWorkspace(): CaptureSpotWorkspace | null {
  return useContext(CaptureSpotWorkspaceContext);
}
