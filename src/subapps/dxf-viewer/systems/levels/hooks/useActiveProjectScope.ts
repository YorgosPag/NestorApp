'use client';

/**
 * **ADR-957 §3.4** — το ΕΝΑ σπίτι της ερώτησης *«σε ποιο έργο δουλεύουμε;»* μέσα στον viewer.
 * Δίδυμο του {@link useActiveBuildingId}: η λύση ζει στην καθαρή
 * {@link resolveActiveProjectScope}, εδώ μόνο η σύνδεση με το `LevelsSystem`.
 *
 * ## Γιατί όχι ο διάλογος ή το breadcrumb
 * - `ProjectHierarchyContext` = η κατάσταση του **διαλόγου** επιλογής (wizard εισαγωγής). Είναι κενή μέχρι
 *   ο χρήστης να ανοίξει τον διάλογο ⇒ κάθε εξαγωγή 3D αποτύγχανε με «δεν βρέθηκε έργο».
 * - `NavigationContext` = breadcrumb, **DISPLAY-ONLY** κατά το συμβόλαιο του τύπου του.
 * Το έργο το κουβαλά το **ανοιχτό έγγραφο** (κάθε level έχει `projectId`). Το CHECK 3.7
 * (`viewer-project-scope`) μπλοκάρει νέα ανάγνωση του `selectedProject?.id` του διαλόγου.
 *
 * Εκτός `LevelsSystem` (ADR-371 read-only) επιστρέφει `{ projectId: null, source: 'none' }` — ο καταναλωτής
 * περνά τότε το δικό του prop.
 *
 * @module subapps/dxf-viewer/systems/levels/hooks/useActiveProjectScope
 */

import { useMemo } from 'react';
import { useLevelsOptional } from '../useLevels';
import { resolveActiveProjectScope, type ActiveProjectScope } from '../level-floor-resolution';

export function useActiveProjectScope(): ActiveProjectScope {
  const levels = useLevelsOptional();
  const saveProjectId = levels?.saveContext?.projectId;
  const levelList = levels?.levels;
  const currentLevelId = levels?.currentLevelId;

  return useMemo(
    () => resolveActiveProjectScope({
      saveContext: saveProjectId ? { projectId: saveProjectId } : null,
      levels: levelList,
      currentLevelId,
    }),
    [saveProjectId, levelList, currentLevelId],
  );
}
