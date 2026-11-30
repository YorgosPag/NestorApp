'use client';

/**
 * =============================================================================
 * ⏳ ΜΕΤΑΒΑΤΙΚΟ — η παλιά κλίμακα του υποβάθρου ορόφου (ADR-340 §3.13 Β, Φάση 3 → διαγράφεται στη Φάση 5)
 * =============================================================================
 *
 * Η κλίμακα ενός σχεδίου ζει πλέον **μόνο** στο αρχείο (`FileRecord.measurementScale`). Το
 * `floorplan_backgrounds.scale` δεν γράφεται πια· μένει σε δεδομένα που δεν έχει περάσει ακόμη το script μετάβασης
 * (Φάση 4). Μέχρι τότε η συλλογή το δείχνει ως **εφεδρεία `legacy`** — και ΜΟΝΟ για το αρχείο που ΕΙΝΑΙ το υπόβαθρο
 * (`fileId`). Ποτέ για άλλο αρχείο του ορόφου, ποτέ για αρχείο μονάδας (σφάλμα Γ: η καρτέλα μονάδας κληρονομούσε την
 * κλίμακα του ορόφου), ποτέ για DXF.
 *
 * Το ίδιο hook δίνει και το `fileId` του υποβάθρου (το `StepUpload` δηλώνει εκεί την κλίμακα του αρχείου που μόλις ανέβηκε).
 *
 * Ανάγνωση μόνο. Ενοικιαστής μέσω `firestoreQueryService` (αυτόματο `companyId`).
 *
 * @module hooks/useFloorLegacyScale
 */

import { useEffect, useState } from 'react';
import { where } from 'firebase/firestore';

import { createModuleLogger } from '@/lib/telemetry';
import { firestoreQueryService } from '@/services/firestore/firestore-query.service';
import type { BackgroundScale } from '@/types/floorplan-overlays';

const logger = createModuleLogger('useFloorLegacyScale');

/** Η παλιά κλίμακα, **δεμένη** με το αρχείο στο οποίο ανήκει. */
export interface FloorLegacyScale {
  /** Το αρχείο του υποβάθρου — η εφεδρεία ισχύει ΜΟΝΟ για αυτό. */
  readonly fileId: string;
  /** Pixel της εικόνας ανά μέτρο· `null` ⇒ καμία παλιά κλίμακα. */
  readonly unitsPerMeter: number | null;
}

interface RawBackgroundDoc {
  id: string;
  fileId?: string;
  scale?: Partial<BackgroundScale>;
  createdAt?: number;
}

/** Σταθερή επιλογή όταν (σπάνια) υπάρχουν πολλά: το παλαιότερο `createdAt`, ισοπαλία κατά `id`. */
function pickActive(docs: ReadonlyArray<RawBackgroundDoc>): RawBackgroundDoc | null {
  if (docs.length <= 1) return docs[0] ?? null;
  return [...docs].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id))[0];
}

/** Μόνο η κλίμακα pixel της συλλογής ήταν μέτρο της εικόνας· κάθε άλλη μονάδα δεν είναι εφεδρεία για raster. */
function legacyUnitsPerMeter(doc: RawBackgroundDoc): number | null {
  const s = doc.scale;
  return s && s.sourceUnit === 'pixel' && typeof s.unitsPerMeter === 'number' && s.unitsPerMeter > 0 ? s.unitsPerMeter : null;
}

function legacyOf(doc: RawBackgroundDoc | null): FloorLegacyScale | null {
  if (doc === null || typeof doc.fileId !== 'string' || doc.fileId.length === 0) return null;
  return { fileId: doc.fileId, unitsPerMeter: legacyUnitsPerMeter(doc) };
}

interface Snapshot {
  readonly floorId: string;
  readonly value: FloorLegacyScale | null;
}

/** `floorId === null` ⇒ `null` (καμία συνδρομή). Απάντηση για ΑΛΛΟΝ όροφο δεν επιστρέφεται ποτέ. */
export function useFloorLegacyScale(floorId: string | null): FloorLegacyScale | null {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    if (!floorId) return;
    return firestoreQueryService.subscribe<RawBackgroundDoc>(
      'FLOORPLAN_BACKGROUNDS',
      (result) => setSnapshot({ floorId, value: legacyOf(pickActive(result.documents)) }),
      (error) => {
        logger.error('Floor legacy scale subscription error', { error, data: { floorId } });
        setSnapshot({ floorId, value: null });
      },
      { constraints: [where('floorId', '==', floorId)] },
    );
  }, [floorId]);

  return snapshot !== null && snapshot.floorId === floorId ? snapshot.value : null;
}
