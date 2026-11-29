/**
 * @fileoverview **Αναβάθμιση μορφής στο άνοιγμα** (ADR-714 · ADR-650 §M10g) — Revit «upgrade on open» / Figma
 * file-format migration: ένα σχέδιο αποθηκευμένο στην **παλιά** μορφή (με ψημένα παράγωγα τοπογραφίας μέσα στο blob)
 * ξαναγράφεται **μία** φορά στη σημερινή, από τον ΙΔΙΟ executor με κάθε αποθήκευση.
 * @module subapps/dxf-viewer/systems/levels/level-scene-format-upgrade
 *
 * 🔑 Γιατί ΟΧΙ script που ξαναγράφει το blob: ο executor (`execute-scene-save`) είναι ο ΕΝΑΣ γραφέας με όλους τους
 * φρουρούς — CAS πηγής σκηνής (ADR-714 §2.9), wipe guard, cross-floor. Η αναβάθμιση απλώς **ζητά** εγγραφή με
 * προέλευση `format-upgrade` (`scene-write-origin`)· ό,τι βγάζει τα παράγωγα από το blob είναι η ίδια προβολή
 * αποθήκευσης (`withoutDerivedTopoProducts`).
 *
 * Ιδεμπότητα: (α) καμία εγγραφή αν το blob είναι ήδη καθαρό· (β) μία αίτηση ανά (αρχείο, revision) ανά συνεδρία.
 * Κανένα undo entry: το `setLevelScene` δεν αγγίζει το ιστορικό εντολών.
 */

import type { SceneModel } from '../../types/scene';
import type { SceneWriteOrigin } from '../../hooks/scene/scene-write-origin';
import { isDerivedTopoProduct } from '../topography/contour-entity-ids';

/** Ό,τι χρειάζεται από τον scene manager. */
export interface FormatUpgradeHost {
  getLevelScene(levelId: string): SceneModel | null;
  setLevelScene(levelId: string, scene: SceneModel, origin?: SceneWriteOrigin): void;
}

/** Το αρχείο όπως φορτώθηκε από τον δίσκο. */
export interface LoadedSceneFile {
  readonly id: string;
  readonly version: number;
  readonly scene: SceneModel;
}

/** Είναι το **αποθηκευμένο** blob στην παλιά μορφή (ψημένα παράγωγα τοπογραφίας μέσα του); */
export function blobNeedsFormatUpgrade(scene: SceneModel): boolean {
  return scene.entities.some((entity) => isDerivedTopoProduct(entity, scene.layersById));
}

const claimed = new Set<string>();

/** Μία αίτηση ανά (αρχείο, revision) ανά συνεδρία — `false` αν έχει ήδη ζητηθεί. */
export function claimFormatUpgrade(fileId: string, revision: number): boolean {
  const key = `${fileId}@${revision}`;
  if (claimed.has(key)) return false;
  claimed.add(key);
  return true;
}

/** Μόνο για tests. */
export function resetFormatUpgradeClaimsForTests(): void {
  claimed.clear();
}

/**
 * Ζητά τη μία εγγραφή αναβάθμισης — μετά την απελευθέρωση του φρουρού φόρτωσης, για το επίπεδο **που φορτώθηκε**.
 * @returns `true` αν ζητήθηκε εγγραφή.
 */
export function requestFormatUpgrade(host: FormatUpgradeHost, levelId: string, file: LoadedSceneFile): boolean {
  if (!blobNeedsFormatUpgrade(file.scene)) return false;
  const scene = host.getLevelScene(levelId);
  if (!scene || !claimFormatUpgrade(file.id, file.version)) return false;
  host.setLevelScene(levelId, scene, 'format-upgrade');
  return true;
}
