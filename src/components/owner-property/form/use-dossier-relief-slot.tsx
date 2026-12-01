'use client';

/**
 * 🏔️ **«Δημιούργησε ανάγλυφο από αυτό»** στη γραμμή του τοπογραφικού DXF του φακέλου (ADR-866 §2.15 Φ3 · ADR-920 §14.14).
 *
 * 🔑 **Ένα αρχείο → παράγωγο ΜΟΝΟ με ρητή εντολή** (Matterport · Land.id): το πάτημα **στέλνει** το αρχείο στη θέση
 *   «Ανάγλυφο», όπου ο άνθρωπος βλέπει την ίδια προεπισκόπηση και κάνει την ίδια δήλωση. Τίποτα δεν δημοσιεύεται από εδώ.
 * 🔑 **Μόνο όταν ισχύει**, με τρεις ήδη υπάρχοντες κριτές — κανένας νέος:
 *   1. τοπογραφικό (`dossierDrawingKindOf`, τον υπολογίζει ο γονέας)·
 *   2. **υψόμετρα μετρημένα** από τον διακομιστή με τον ίδιο αναγνώστη της θέσης (`publishRasterSurveySpotHeightsOf` > 0·
 *      `null` = «δεν ξέρουμε ακόμη» ⇒ **κανένα** κουμπί, ποτέ υπόσχεση που ίσως δεν ισχύει)·
 *   3. υπάρχει θέση «Ανάγλυφο» για τον φάκελο (`useHasTerrainReceiver` — την αποδίδει ο καταχωρητής θέσεων μόνο όπου ισχύει).
 * 🔒 Τα bytes από τον **φρουρούμενο** proxy του κατόχου (`guardedMediaSubject` + `fileDisplayUrlOf`), ποτέ `downloadUrl`.
 * ⚠️ `type="button"`: η γραμμή ζει μέσα στη φόρμα της ενότητας — χωρίς αυτό το πάτημα θα υπέβαλλε τη φόρμα.
 */

import React from 'react';

import { guardedMediaSubject } from '@/components/listings/media-thumbnail/listing-media-subject';
import {
  requestTerrainFromDossierFile,
  useHasTerrainReceiver,
} from '@/components/terrain/survey-import/terrain-source-request';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { fileDisplayUrlOf } from '@/lib/files/file-display-url';
import type { ListingDrawingKind } from '@/lib/listings/listing-drawing-kind';
import { publishRasterSurveySpotHeightsOf } from '@/services/floorplans/publish-raster';
import type { FileRecord } from '@/types/file-record';

const K = 'property-market:offer.media.dossier';

type DossierReliefSlot = (file: FileRecord, drawingKind: ListingDrawingKind) => React.ReactNode;

/** Ο φρουρούμενος δρόμος των bytes — `null` όταν η εγγραφή δεν ονομάζει αντικείμενο (τότε δεν προσφέρεται τίποτα). */
function guardedBytesUrlOf(file: FileRecord): string | null {
  const resolved = fileDisplayUrlOf(guardedMediaSubject(file));
  return resolved.kind === 'url' ? resolved.url : null;
}

function ReliefFromDrawingButton({ dossierId, file, heights }: {
  readonly dossierId: string;
  readonly file: FileRecord;
  readonly heights: number;
}): React.ReactElement | null {
  const { t } = useTranslation(['property-market']);
  const url = guardedBytesUrlOf(file);
  if (url === null) return null;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => requestTerrainFromDossierFile(dossierId, { fileId: file.id, fileName: file.displayName, url })}
        className="rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground"
      >
        {t(`${K}.reliefFromDrawing`)}
      </button>
      <span className="text-xs text-muted-foreground">{t(`${K}.reliefFromDrawingHint`, { count: heights })}</span>
    </span>
  );
}

export function useDossierReliefSlot(dossierId: string): DossierReliefSlot {
  const hasReceiver = useHasTerrainReceiver(dossierId);
  return (file, drawingKind) => {
    if (!hasReceiver || drawingKind !== 'plot-plan') return null;
    const heights = publishRasterSurveySpotHeightsOf(file);
    if (heights === null || heights === 0) return null;
    return <ReliefFromDrawingButton dossierId={dossierId} file={file} heights={heights} />;
  };
}
