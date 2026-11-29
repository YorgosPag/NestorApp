/**
 * current-layer-choice — η ΜΙΑ πόρτα εγγραφής της επιλογής «τρέχον layer» (ADR-358 §5.5.bis Q8).
 *
 * Γράφει ΜΟΝΟ τη στιγμή της ανθρώπινης επιλογής (popover, ribbon, διαχειριστής layers) —
 * ποτέ ως αντίδραση σε αλλαγή του `LayerStore`.
 *
 * ΓΙΑΤΙ (μετρημένο 2026-11-29): η εγγραφή ζούσε σε effect πάνω στο `LayerStore.currentLayerId`.
 * Σε κάθε εναλλαγή επιπέδου το store αλλάζει ΧΩΡΙΣ άνθρωπο, δύο φορές:
 *   1. `setLayers` της νέας σκηνής μηδενίζει το current → γραφόταν `null` για το επίπεδο
 *      ⇒ **σβηνόταν η μνήμη του** (localStorage + Firestore `currentByLevel: {}`);
 *   2. η αποκατάσταση (hydration) ξαναγραφόταν ως «αλλαγή».
 * Κάθε τέτοια εγγραφή περνά από το `dxfViewer.dxfSettings`, άρα ο πάροχος ρυθμίσεων έγραφε
 * IndexedDB και η ένδειξη «Ρυθμίσεις · Αυτόματη αποθήκευση · Τελευταία: τώρα» εμφανιζόταν
 * χωρίς να έχει αλλάξει τίποτα ο άνθρωπος (`user_preferences.updatedAt` = στιγμή εναλλαγής).
 */

import { useMemo } from 'react';
import { useLevelsOptional } from '../../../systems/levels/useLevels';
import { getCurrentLayerId, getRecentLayerIds } from '../../../stores/LayerStore';
import { userSettingsRepository } from '@/services/user-settings';
import {
  writeCurrentLayerLocal,
  writeRecentLayersLocal,
  mergeCurrentLayerIntoSlice,
  mergeRecentIntoSlice,
  type LayerPickerFirestoreSlice,
} from './layer-picker-persistence';

export const LAYER_PICKER_SLICE_KEY = 'layerPicker' as const;
export const LAYER_PICKER_SLICE_PATH = 'dxfViewer.dxfSettings' as const;

/** Σε ποιο (έργο, επίπεδο) ανήκει η επιλογή. */
export interface CurrentLayerScope {
  readonly projectId: string;
  readonly levelId: string;
}

/** Το (έργο, επίπεδο) του ενεργού επιπέδου — `null` εκτός LevelsSystem ή χωρίς έργο. */
export function useCurrentLayerScope(): CurrentLayerScope | null {
  const levels = useLevelsOptional();
  const levelId = levels?.currentLevelId ?? null;
  const projectId = levelId
    ? levels?.levels.find((l) => l.id === levelId)?.projectId ?? null
    : null;
  // Σταθερή ταυτότητα ανά (έργο, επίπεδο): οι callbacks που το κλείνουν δεν ξαναφτιάχνονται ανά render.
  return useMemo(
    () => (projectId && levelId ? { projectId, levelId } : null),
    [projectId, levelId],
  );
}

/**
 * Γράφει την τωρινή κατάσταση του `LayerStore` (current + recent) ως ΕΠΙΛΟΓΗ του ανθρώπου
 * για το `scope`: localStorage αμέσως, Firestore (debounced από το repository) σε ΜΙΑ κλήση.
 * Καλείται ΜΟΝΟ από ανθρώπινη ενέργεια, αμέσως μετά τη μεταβολή του store.
 */
export function persistCurrentLayerChoice(scope: CurrentLayerScope | null): void {
  if (!scope) return;
  const { projectId, levelId } = scope;
  const current = getCurrentLayerId();
  const recent = getRecentLayerIds();
  writeCurrentLayerLocal(projectId, levelId, current);
  writeRecentLayersLocal(projectId, recent);

  if (!userSettingsRepository.isReady()) return;
  const existing =
    (userSettingsRepository.getSlice(LAYER_PICKER_SLICE_PATH) as
      | { layerPicker?: LayerPickerFirestoreSlice }
      | undefined) ?? {};
  const withCurrent = mergeCurrentLayerIntoSlice(existing.layerPicker ?? {}, projectId, levelId, current);
  const merged = mergeRecentIntoSlice(withCurrent, projectId, recent);
  userSettingsRepository.updateSlice(LAYER_PICKER_SLICE_PATH, {
    ...existing,
    [LAYER_PICKER_SLICE_KEY]: merged,
  } as never);
}
