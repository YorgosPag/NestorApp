'use client';

/**
 * @fileoverview **Το πρόχειρο του επεξεργαστή σημείων λήψης** — επιλογή, ενεργή κάτοψη, σημεία, βορράς (ADR-897 Φ3 · Φ5.2).
 * @related CaptureSpotWorkspaceDialog.tsx · lib/listings/photo-capture-spot-edit · lib/listings/capture-survey
 * @module components/listings/capture-spots/use-capture-spot-draft
 *
 * 🔑 **ΕΝΑ ΠΡΟΧΕΙΡΟ, ΜΙΑ ΑΠΟΘΗΚΕΥΣΗ** — όχι γραφή ανά σύρσιμο. Η δήλωση του γραφείου κλειδώνει όσο γράφεται
 *   (`usePropertyDeclarationPatch.saving`), άρα δύο γρήγορα συρσίματα θα έχαναν το δεύτερο **σιωπηλά**. Εδώ ο άνθρωπος
 *   τοποθετεί 20 φωτογραφίες, στρίβει τον βορρά δύο κατόψεων και πατά «Αποθήκευση» **μία** φορά ⇒ **ένα** PATCH με
 *   **όλα** τα πεδία (`CaptureSurvey`), μία επαναπροβολή, κανένας αγώνας (N.7.2 #2). «Ακύρωση» = τίποτα δεν άλλαξε.
 * ⚠️ Το πρόχειρο **γεννιέται σε κάθε άνοιγμα** (ο διάλογος αποσυνδέει το περιεχόμενό του όταν κλείνει).
 * 📍 ADR-897 §3.7 — γεννιέται **επαναπροβεβλημένο** στις τρέχουσες εικόνες (`reprojectDeclaredCaptureSpots`). Η βάση του
 *   `dirty` είναι η επαναπροβεβλημένη δήλωση: σκέτο άνοιγμα **δεν** ζητά αποθήκευση, γιατί το ράφι επαναπροβάλλει μόνο του.
 *   Όποια αποθήκευση γίνει, γράφει τις νέες συντεταγμένες με το νέο παράθυρο (αυτοθεραπεία).
 */

import { type Dispatch, type SetStateAction, useCallback, useMemo, useState } from 'react';

import { normalizeAngleRad } from '@/lib/geometry/angle';
import { sameCaptureSurvey, type CaptureSurvey } from '@/lib/listings/capture-survey';
import { withDeclaredFileEntry } from '@/lib/listings/declared-file-map';
import {
  displacedCaptureSpotIds,
  reprojectDeclaredCaptureSpots,
  type FloorplanFrameOf,
} from '@/lib/listings/capture-spot-frame';
import { withDeclaredCaptureSpot, type PhotoCaptureSpot } from '@/lib/listings/photo-capture-spot';

export interface CaptureSpotDraft {
  /** Ολόκληρη η αποτύπωση — αυτό σώζεται, με μία πράξη. */
  readonly survey: CaptureSurvey;
  readonly spots: CaptureSurvey['spots'];
  readonly selectedPhotoId: string | null;
  readonly activeFloorplanId: string | null;
  /** Ο βορράς της **ενεργής** κάτοψης — `null` ⇒ δεν δηλώθηκε. */
  readonly activeNorthRad: number | null;
  /** Διαφέρει από τη δήλωση με την οποία άνοιξε ο διάλογος. */
  readonly dirty: boolean;
  readonly select: (photoId: string | null) => void;
  readonly activate: (floorplanId: string) => void;
  /** Αλλαγή του σημείου της **επιλεγμένης** φωτογραφίας· `null` ⇒ αφαίρεση θέσης. */
  readonly setSelected: (next: PhotoCaptureSpot | null) => void;
  /** Ο βορράς της **ενεργής** κάτοψης· `null` ⇒ αφαίρεση. */
  readonly setActiveNorth: (northRad: number | null) => void;
  readonly selectedSpot: PhotoCaptureSpot | null;
  /** 📍 ADR-897 §3.7 — φωτογραφίες με θέση που **δεν** υπάρχει στην τρέχουσα εικόνα της κάτοψής τους. */
  readonly displaced: ReadonlySet<string>;
}

/**
 * Η κάτοψη όπου ανοίγει ο επεξεργαστής: της **αρχικά επιλεγμένης** φωτογραφίας, αν στέκεται σε δηλωμένη (§3.9)·
 * αλλιώς η πρώτη που έχει ήδη σημεία — εκεί είναι η δουλειά του ανθρώπου· αλλιώς η πρώτη δηλωμένη.
 */
function initialFloorplan(
  spots: CaptureSurvey['spots'],
  floorplanIds: readonly string[],
  initialPhotoId: string | null,
): string | null {
  const at = initialPhotoId === null ? undefined : spots.get(initialPhotoId)?.floorplanFileId;
  if (at !== undefined && floorplanIds.includes(at)) return at;
  const used = new Set([...spots.values()].map((spot) => spot.floorplanFileId));
  return floorplanIds.find((id) => used.has(id)) ?? floorplanIds[0] ?? null;
}

type SetSurvey = Dispatch<SetStateAction<CaptureSurvey>>;

/** Ο βορράς της **ενεργής** κάτοψης στο πρόχειρο· `null` ⇒ αφαίρεση. */
function useActiveNorthSetter(activeFloorplanId: string | null, setSurvey: SetSurvey) {
  return useCallback((northRad: number | null) => {
    if (activeFloorplanId === null) return;
    setSurvey((current) => ({
      ...current,
      north: withDeclaredFileEntry(current.north, activeFloorplanId, northRad === null ? null : normalizeAngleRad(northRad)),
    }));
  }, [activeFloorplanId, setSurvey]);
}

/** Το σημείο της **επιλεγμένης** φωτογραφίας στο πρόχειρο· `null` ⇒ αφαίρεση θέσης. */
function useSelectedSpotSetter(selectedPhotoId: string | null, setSurvey: SetSurvey) {
  return useCallback((next: PhotoCaptureSpot | null) => {
    if (selectedPhotoId === null) return;
    setSurvey((current) => ({ ...current, spots: withDeclaredCaptureSpot(current.spots, selectedPhotoId, next) }));
  }, [selectedPhotoId, setSurvey]);
}

export function useCaptureSpotDraft(
  stored: CaptureSurvey,
  floorplanIds: readonly string[],
  frameOf: FloorplanFrameOf,
  /** 📍 ADR-897 §3.9 — ο επεξεργαστής ανοίχτηκε από την ετικέτα **μιας** γραμμής: εκείνη είναι ήδη επιλεγμένη. */
  initialPhotoId: string | null = null,
): CaptureSpotDraft {
  // 🔑 Μία φορά ανά άνοιγμα: η βάση σύγκρισης ΚΑΙ το αρχικό πρόχειρο είναι η ΙΔΙΑ επαναπροβεβλημένη δήλωση.
  const [declared] = useState<CaptureSurvey>(() => ({ ...stored, spots: reprojectDeclaredCaptureSpots(stored.spots, frameOf) }));
  const [survey, setSurvey] = useState(declared);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(initialPhotoId);
  const [activeFloorplanId, setActiveFloorplanId] = useState(
    () => initialFloorplan(declared.spots, floorplanIds, initialPhotoId),
  );

  const select = useCallback((photoId: string | null) => {
    setSelectedPhotoId(photoId);
    // 🔑 Επιλογή φωτογραφίας τοποθετημένης σε **άλλη** κάτοψη ⇒ η οθόνη πάει εκεί (πρότυπο CubiCasa).
    const at = photoId === null ? undefined : survey.spots.get(photoId)?.floorplanFileId;
    if (at !== undefined && floorplanIds.includes(at)) setActiveFloorplanId(at);
  }, [survey.spots, floorplanIds]);

  const setSelected = useSelectedSpotSetter(selectedPhotoId, setSurvey);
  const setActiveNorth = useActiveNorthSetter(activeFloorplanId, setSurvey);

  const dirty = useMemo(() => !sameCaptureSurvey(survey, declared), [survey, declared]);
  const displaced = useMemo(() => displacedCaptureSpotIds(survey.spots, frameOf), [survey.spots, frameOf]);

  return {
    survey,
    spots: survey.spots,
    selectedPhotoId,
    activeFloorplanId,
    activeNorthRad: activeFloorplanId === null ? null : survey.north.get(activeFloorplanId) ?? null,
    dirty,
    select,
    activate: setActiveFloorplanId,
    setSelected,
    setActiveNorth,
    selectedSpot: selectedPhotoId === null ? null : survey.spots.get(selectedPhotoId) ?? null,
    displaced,
  };
}
