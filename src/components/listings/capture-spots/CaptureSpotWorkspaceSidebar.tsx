'use client';

/**
 * @fileoverview **Η ΠΛΑΪΝΗ ΣΤΗΛΗ ΤΟΥ ΧΩΡΟΥ ΕΡΓΑΣΙΑΣ** — βορράς, κάλυψη, προεπισκόπηση, επιθεωρητής, λίστα (ADR-897 Φ3 · §3.14).
 * @related CaptureSpotWorkspaceDialog.tsx (ο γονέας) · CaptureSpotInspector.tsx · capture-spot-hints.ts (οι προτάσεις)
 * @module components/listings/capture-spots/CaptureSpotWorkspaceSidebar
 *
 * 🔢 **«X από Y έχουν θέση»** — το Y **δεν** μετρά όσες δηλώθηκαν «δεν έχει θέση» (§3.14): σχέδια και έγγραφα δεν είναι
 *   δουλειά που μένει. Ο ίδιος κριτής (`groupCaptureSpots` → `captureSpotPlacementOf`) με τη λίστα και τις ετικέτες.
 * ✂️ Εξήχθη από τον διάλογο όταν ήρθαν οι προτάσεις «από ψηλά» (N.7.1: αρχείο ≤ 500, συνάρτηση ≤ 40).
 */

import { useCallback } from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { groupCaptureSpots, type PlacementSeed } from '@/lib/listings/photo-capture-spot-edit';
import type { CustodyKind } from '@/lib/workspace/custody-scope';
import type { CaptureFactsSuggestion } from '@/services/filesystem/capture-facts.client';

import {
  compassHintOf,
  overheadHintOf,
  placementSeedOf,
  type FloorplanScaleFacts,
} from './capture-spot-hints';
import type { CaptureSpotPhoto } from './capture-spot-types';
import { CaptureSpotInspector } from './CaptureSpotInspector';
import { CaptureSpotPhotoList } from './CaptureSpotPhotoList';
import { CaptureSpotPhotoPreview } from './CaptureSpotPhotoPreview';
import { FloorplanNorthPanel } from './FloorplanNorthPanel';
import type { CaptureSpotDraft } from './use-capture-spot-draft';
import { useNorthEstimate } from './use-north-estimate';

const K = 'property-market:photoCaptureSpots';

export interface CaptureSpotWorkspaceSidebarProps {
  readonly photos: readonly CaptureSpotPhoto[];
  readonly floorplanIds: readonly string[];
  readonly draft: CaptureSpotDraft;
  readonly facts: CaptureFactsSuggestion | null;
  readonly custody: CustodyKind;
  readonly numbers: ReadonlyMap<string, number>;
  /** 📏 Η κλίμακα της κάτοψης που φαίνεται — για το μέγεθος της πρότασης «από ψηλά». */
  readonly scale: FloorplanScaleFacts | null;
}

/** Ο επιθεωρητής της επιλεγμένης, με τις προτάσεις των μεταδεδομένων της. */
function SelectedInspector({ name, draft, facts, scale }: {
  readonly name: string;
  readonly draft: CaptureSpotDraft;
  readonly facts: CaptureFactsSuggestion | null;
  readonly scale: FloorplanScaleFacts | null;
}) {
  const seedOf = useCallback((kind: PlacementSeed['kind']) => placementSeedOf({ kind }, facts), [facts]);
  const spot = draft.selectedSpot;
  const hintFloorplan = spot?.floorplanFileId ?? draft.activeFloorplanId;
  return (
    <CaptureSpotInspector name={name} declaration={draft.selectedDeclaration} pendingSeed={draft.pendingSeed} seedOf={seedOf}
      compass={compassHintOf(facts, spot, draft.survey)}
      overhead={overheadHintOf(facts, spot, draft.survey, draft.activeFloorplanId, scale)}
      northKnown={hintFloorplan !== null && draft.survey.north.has(hintFloorplan)}
      onChange={draft.setSelected} onPendingSeed={draft.setPendingSeed} />
  );
}

export function CaptureSpotWorkspaceSidebar({ photos, floorplanIds, draft, facts, custody, numbers, scale }: CaptureSpotWorkspaceSidebarProps) {
  const { t } = useTranslation(['property-market']);
  const estimate = useNorthEstimate(draft.activeFloorplanId, draft.spots, custody);
  const groups = groupCaptureSpots(
    photos.map((photo) => photo.id), draft.spots, floorplanIds, draft.activeFloorplanId, draft.displaced,
  );
  // 🚫 §3.14 — «δεν έχει θέση» βγαίνει και από το X και από το Y.
  const total = photos.length - groups.exempt.length;
  const placed = total - groups.unplaced.length - groups.orphaned.length;
  const selected = photos.find((photo) => photo.id === draft.selectedPhotoId) ?? null;
  return (
    <aside className="flex min-h-0 flex-col gap-4 overflow-auto">
      {draft.activeFloorplanId !== null && (
        <FloorplanNorthPanel northRad={draft.activeNorthRad} onNorth={draft.setActiveNorth}
          estimate={estimate.state} onEstimate={estimate.run} />
      )}
      <p className="m-0 text-sm font-medium" aria-live="polite">{t(`${K}.coverage`, { placed, total })}</p>
      {selected === null
        ? <p className="m-0 text-sm text-muted-foreground">{t(`${K}.selectHint`)}</p>
        : (
          <>
            {/* 🖼️ ADR-897 §3.8 — η λήψη μεγάλη, πριν την τοποθέτηση: αναγνώριση, όχι μαντεψιά από κομμένο όνομα. */}
            <CaptureSpotPhotoPreview photo={selected} />
            <SelectedInspector name={selected.name} draft={draft} facts={facts} scale={scale} />
          </>
        )}
      <CaptureSpotPhotoList photos={photos} groups={groups} numbers={numbers} selectedPhotoId={draft.selectedPhotoId}
        onSelect={draft.select} />
    </aside>
  );
}
