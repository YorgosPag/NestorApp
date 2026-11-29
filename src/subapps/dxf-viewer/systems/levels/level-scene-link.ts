/**
 * level-scene-link — ο ΕΝΑΣ δρόμος με τον οποίο ένα επίπεδο αποκτά νέο αρχείο σκηνής (ADR-714 §2.9).
 *
 * ## Γιατί υπάρχει
 *
 * Η σύνδεση `level.sceneFileId → αρχείο` και η **αρχειοθέτηση της προηγούμενης έκδοσης**
 * (ISO 19650 · ADR-862 Φ0 Β10) ζούσαν σε δύο διαφορετικά σημεία: τη σύνδεση την έκανε ο loader,
 * την αρχειοθέτηση η εισαγωγή (`useSceneState`), η οποία την έτρεχε **ακόμη κι αν η σύνδεση είχε
 * αποτύχει** — το `link` επέστρεφε `void`. Και μια εισαγωγή που γεννά **νέο** έγγραφο συνδέεται
 * μόνο μετά την πρώτη αποθήκευση (`onSceneSaved`), όπου δεν υπήρχε κανείς να αρχειοθετήσει.
 *
 * ## Ο κανόνας
 *
 * > Το επίπεδο αλλάζει έγγραφο **μόνο** με επιτυχή σύνδεση· η προηγούμενη έκδοση αρχειοθετείται
 * > **μόνο τότε**, ποτέ πριν και ποτέ χωρίς αυτήν. Καμία έκδοση δεν υπεργράφεται.
 *
 * Pure ως προς React: ο φρουρός cross-floor, το PATCH και η αρχειοθέτηση. Τα μηνύματα προς τον
 * χρήστη τα αποφασίζει ο καλών από την ονομασμένη έκβαση.
 *
 * @module subapps/dxf-viewer/systems/levels/level-scene-link
 * @see docs/centralized-systems/reference/adrs/ADR-714-level-scene-write-identity.md
 */

import { DxfFirestoreService } from '../../services/dxf-firestore.service';
import { FileRecordService } from '@/services/file-record.service';
import type { SupersedeOutcome } from '@/services/filesystem/container-transition.client';
import { isCrossFloorSceneLink } from './cross-floor-link';
import type { Level } from './config';

/** Τι έγινε με τη σύνδεση — κάθε «όχι» έχει όνομα. */
export type LevelSceneLinkOutcome = 'already-linked' | 'linked' | 'cross-floor' | 'failed';

/** Ό,τι χρειάζεται η σύνδεση από το επίπεδο (ISP). */
export type LinkableLevel = Pick<Level, 'floorId' | 'sceneFileId'>;

/**
 * Συνδέει το επίπεδο με το αρχείο. Ιδεμποτικό: ήδη συνδεδεμένο ⇒ `'already-linked'` χωρίς δίκτυο.
 *
 * 🛡️ ADR-714 — ο φρουρός cross-floor κρίνει ΠΡΙΝ γράψει· ο διακομιστής τον επαναλαμβάνει (409).
 */
async function linkLevelSceneFile(
  level: LinkableLevel | undefined,
  levelId: string,
  fileId: string,
  fileName: string,
): Promise<LevelSceneLinkOutcome> {
  if (level?.sceneFileId === fileId) return 'already-linked';

  const scope = await DxfFirestoreService.getFileFloorScope(fileId);
  if (isCrossFloorSceneLink(scope, level?.floorId)) {
    console.error(
      `[LevelsSystem] ADR-714 — άρνηση σύνδεσης: το αρχείο ${fileId} ανήκει στον όροφο ` +
      `${scope?.entityId} αλλά το επίπεδο ${levelId} είναι στον όροφο ${level?.floorId}.`,
    );
    return 'cross-floor';
  }

  try {
    const res = await fetch('/api/dxf-levels', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ levelId, sceneFileId: fileId, sceneFileName: fileName }),
    });
    if (!res.ok) {
      console.error('[LevelsSystem] Failed to link scene to level:', res.status, res.statusText);
      return 'failed';
    }
    return 'linked';
  } catch (err) {
    console.error('[LevelsSystem] Failed to link scene to level:', err);
    return 'failed';
  }
}

/**
 * ISO 19650 — η έκδοση που μόλις αντικαταστάθηκε αρχειοθετείται (record), ποτέ δεν σβήνεται.
 * Καλείται **μόνο** μετά από `'linked'`. `null` όταν δεν υπάρχει προηγούμενη έκδοση.
 *
 * 🗂️ ADR-866 2β.3β — εταιρικό: οι στάθμες DXF ζουν στον χώρο του γραφείου.
 */
async function supersedePreviousSceneFile(
  previousFileId: string | null | undefined,
  fileId: string,
): Promise<SupersedeOutcome | null> {
  if (!previousFileId || previousFileId === fileId) return null;
  return FileRecordService.supersedeFileRecord(previousFileId, fileId, 'company');
}

/** Η έκβαση της αλλαγής εγγράφου: η σύνδεση και — μόνο αν έγινε — η αρχειοθέτηση. */
export interface LevelSceneSwitchResult {
  readonly outcome: LevelSceneLinkOutcome;
  readonly superseded: SupersedeOutcome | null;
}

/**
 * Ο κανόνας του αρχείου σε ΜΙΑ κλήση: σύνδεση, και αρχειοθέτηση της προηγούμενης έκδοσης
 * **μόνο** όταν η σύνδεση επέστρεψε `'linked'`. Το `previousFileId` είναι το `sceneFileId` που
 * είχε το επίπεδο ΠΡΙΝ τη σύνδεση (το στιγμιότυπο που διάβασε ο καλών).
 */
export async function switchLevelSceneFile(
  level: LinkableLevel | undefined,
  levelId: string,
  fileId: string,
  fileName: string,
): Promise<LevelSceneSwitchResult> {
  const outcome = await linkLevelSceneFile(level, levelId, fileId, fileName);
  if (outcome !== 'linked') return { outcome, superseded: null };
  return { outcome, superseded: await supersedePreviousSceneFile(level?.sceneFileId, fileId) };
}
