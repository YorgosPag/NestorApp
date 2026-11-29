'use client';

/**
 * @fileoverview **ΤΙ ΚΑΝΕΙ ΤΟ ΤΙΚ ΣΕ ΕΝΑ ΣΧΕΔΙΟ** — «Βάση για θέσεις λήψης · N», ή γιατί οι θέσεις του δεν φαίνονται
 *   (ADR-897 §3.10).
 * @related CaptureSpotWorkspaceProvider.tsx (`spotsOn` — ο ίδιος κριτής με τις ετικέτες) · CaptureSpotStatusChip.tsx
 * @module components/listings/capture-spots/CaptureSpotFloorplanBadge
 *
 * 🔑 Μετρημένο 2026-11-30: ο κάτοχος **δεν** καταλάβαινε ότι η «Δημοσίευση» μιας κάτοψης την κάνει βάση για τις θέσεις
 *   λήψης. Η ένδειξη λέει τη συνέπεια του τικ **πάνω στη γραμμή του**, όχι σε βοήθεια που κανείς δεν ανοίγει.
 * 🔑 **Καμία επιβεβαίωση στο ξετικάρισμα**: οι θέσεις **δεν** σβήνονται (γίνονται `orphaned` και ξαναζωντανεύουν με το
 *   τικ). Πράξη που αναιρείται δεν ρωτά — λέει τη συνέπεια (εδώ: «N θέσεις δεν φαίνονται»).
 * ⚠️ Κάθε κλειδί **ρητό**: ο αναλυτής του route slice (CHECK 3.34) πρέπει να το δει.
 */

import React from 'react';
import { MapPinned } from 'lucide-react';

import { useTranslation } from '@/i18n/hooks/useTranslation';

import { useCaptureSpotWorkspace } from './CaptureSpotWorkspaceProvider';

const K = 'property-market:photoCaptureSpots.floorplanBadge';

interface CaptureSpotFloorplanBadgeProps {
  readonly floorplanFileId: string;
  /** Το τικ «Δημοσίευση» της γραμμής — μόνο ένα δημοσιευμένο σχέδιο είναι βάση. */
  readonly published: boolean;
}

/** Χωρίς πάροχο, ή μη δημοσιευμένο σχέδιο χωρίς θέσεις ⇒ τίποτα (η εξήγηση της ενότητας αρκεί). */
export function CaptureSpotFloorplanBadge({
  floorplanFileId,
  published,
}: CaptureSpotFloorplanBadgeProps): React.ReactElement | null {
  const { t } = useTranslation(['property-market']);
  const workspace = useCaptureSpotWorkspace();
  if (workspace === null) return null;
  const { placed, orphaned } = workspace.spotsOn(floorplanFileId);

  if (published) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <MapPinned aria-hidden="true" className="h-3.5 w-3.5" />
        {t(`${K}.base`, { placed })}
      </span>
    );
  }
  if (orphaned === 0) return null;
  return (
    <span aria-live="polite" className="inline-flex items-center gap-1 text-xs text-destructive">
      <MapPinned aria-hidden="true" className="h-3.5 w-3.5" />
      {t(`${K}.awaiting`, { orphaned })}
    </span>
  );
}
