'use client';

/**
 * @fileoverview **Η ΘΕΣΗ ΛΗΨΗΣ ΣΕ ΚΑΘΕ ΓΡΑΜΜΗ ΦΩΤΟΓΡΑΦΙΑΣ** — ορίστηκε ή όχι, και αν όχι, γιατί (ADR-897 §3.9).
 * @related CaptureSpotWorkspaceProvider.tsx · focal-point/PhotoFocalPointControl.tsx (το ίδιο σχήμα «όνομα · κατάσταση»)
 * @module components/listings/capture-spots/CaptureSpotStatusChip
 *
 * 🏆 Ο άνθρωπος βλέπει **ποια** φωτογραφία λείπει χωρίς να ανοίξει τίποτα, και με **ένα κλικ** ο επεξεργαστής ανοίγει
 *   με εκείνη ήδη επιλεγμένη (και στην κάτοψή της, αν έχει).
 * 🔑 Ίδιο οπτικό λεξιλόγιο με «Εστίαση · Αυτόματη» και «Λεζάντα · Ορισμένη» — κανένα νέο.
 * ♿ Η κατάσταση λέγεται με **λέξη**, όχι μόνο με χρώμα (CHECK 3.41)· οι δύο καταστάσεις που **κρύβουν** το σημείο από
 *   το κοινό έχουν επιπλέον το χρώμα της προειδοποίησης.
 * ⚠️ Κάθε κλειδί **ρητό** (ποτέ `t(πίνακας[κλειδί])`): ο αναλυτής του route slice (CHECK 3.34) πρέπει να το δει.
 */

import React from 'react';
import { MapPinned } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { CaptureSpotPlacement } from '@/lib/listings/photo-capture-spot-edit';
import { cn } from '@/lib/utils';

import { useCaptureSpotWorkspace } from './CaptureSpotWorkspaceProvider';

const K = 'property-market:photoCaptureSpots';

function useStateLabel(placement: CaptureSpotPlacement): string {
  const { t } = useTranslation(['property-market']);
  return t(
    placement === 'placed'
      ? `${K}.row.statePlaced`
      : placement === 'displaced'
        ? `${K}.row.stateDisplaced`
        : placement === 'orphaned'
          ? `${K}.row.stateOrphaned`
          : placement === 'exempt'
            ? `${K}.row.stateExempt`
            : `${K}.row.stateUnplaced`,
  );
}

interface CaptureSpotStatusChipProps {
  readonly photoId: string;
  /** Το όνομα της φωτογραφίας — για το προσβάσιμο όνομα του κουμπιού. */
  readonly name: string;
}

function StatusChip({ placement, name, onOpen, disabled }: {
  placement: CaptureSpotPlacement; name: string; onOpen: () => void; disabled: boolean;
}) {
  const { t } = useTranslation(['property-market']);
  const state = useStateLabel(placement);
  const hidden = placement === 'displaced' || placement === 'orphaned';
  return (
    <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onOpen}
      aria-label={t(`${K}.row.triggerAria`, { name, state })}>
      <MapPinned aria-hidden="true" />
      {t(`${K}.row.trigger`)}
      <span className={cn('text-xs', hidden ? 'text-destructive' : 'text-muted-foreground')}>{state}</span>
    </Button>
  );
}

/** Χωρίς πάροχο ή για φωτογραφία που δεν φεύγει ⇒ τίποτα: θέση λήψης έχει νόημα μόνο για ό,τι βλέπει ο κόσμος. */
export function CaptureSpotStatusChip({ photoId, name }: CaptureSpotStatusChipProps): React.ReactElement | null {
  const workspace = useCaptureSpotWorkspace();
  const placement = workspace?.placementOf(photoId) ?? null;
  if (workspace === null || placement === null) return null;
  return (
    <StatusChip placement={placement} name={name} onOpen={() => workspace.open(photoId)}
      disabled={workspace.disabled || workspace.blocked !== null} />
  );
}
