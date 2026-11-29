/**
 * ADR-462 §6 — «πόσο σχέδιο έχει αυτό το επίπεδο;» από ΜΙΑ απόφαση.
 *
 * Πρότυπο Google Drive / Figma: η λίστα δείχνει **μεταδεδομένα του server** για ό,τι δεν είναι
 * ανοιχτό, το **ζωντανό** πλήθος για ό,τι είναι, και **skeleton** όσο δεν ξέρει — ποτέ «κενό» για
 * επίπεδο με αρχείο πριν το πει ο server. Παλιά η κάρτα μετρούσε μόνο φορτωμένη σκηνή, οπότε κάθε
 * αφόρτωτο επίπεδο έλεγε «Κενό επίπεδο» ενώ είχε σχέδιο.
 *
 * Καθαρό (μηδέν React/store): το hook `useLevelDrawingSummaries` μαζεύει τις εισόδους.
 *
 * @see ../../utils/scene-entity-count.ts — `countDrawingEntities` (ζωντανό πλήθος, χωρίς παράγωγα τοπογραφίας)
 * @see ../../services/dxf-firestore.types.ts — `isFileRecordRetired` (ο ίδιος κριτής με τον loader)
 */

import type { SceneModel } from '../../types/scene';
// Ο τύπος ζει στο domain της κάρτας, τον καταναλωτή (ADR-796 · CHECK 3.62) — εδώ μόνο η κρίση.
import type { LevelDrawingSummary } from '@/domain/cards/level/level-drawing-summary.types';
import { countDrawingEntities } from '../../utils/scene-entity-count';

/** Τι ξέρουμε για το έγγραφο `files/{sceneFileId}` ενός επιπέδου. */
export type LevelFileMetadata =
  | { readonly status: 'pending' }
  /** Το έγγραφο δεν υπάρχει (ορφανός δεσμός — ο loader το αντιμετωπίζει ως επίπεδο χωρίς σχέδιο). */
  | { readonly status: 'missing' }
  /** Αποσυρμένο αρχείο (κάδος / μη ενεργό) — ο loader δεν το ανοίγει. */
  | { readonly status: 'retired' }
  /** `entityCount: null` ⇒ το έγγραφο δεν φέρει `processedData.sceneStats`. */
  | {
      readonly status: 'ready';
      readonly entityCount: number | null;
      /** ADR-922 §3.10 — η μικρογραφία του server (`thumbnailUrl`)· απούσα ⇒ η κάρτα δεν δείχνει εικόνα. */
      readonly thumbnailUrl?: string;
    }
  /** Η ανάγνωση απέτυχε (δίκτυο / δικαιώματα) — δεν ξέρουμε, άρα ΔΕΝ λέμε «κενό». */
  | { readonly status: 'error' };


export interface LevelDrawingSummaryInput {
  /** Η σκηνή του επιπέδου στη μνήμη (ζωντανή για το ενεργό), αν υπάρχει. */
  readonly scene: SceneModel | null | undefined;
  /** Ενεργό επίπεδο του οποίου η σκηνή φορτώνει ακόμη — η μνήμη του δεν είναι αλήθεια ακόμη. */
  readonly sceneLoading: boolean;
  /** Το επίπεδο δείχνει σε αρχείο (`sceneFileId`). */
  readonly hasFile: boolean;
  /** Τα μεταδεδομένα του αρχείου· αδιάφορο όταν `hasFile === false`. */
  readonly file: LevelFileMetadata;
}

const LOADING: LevelDrawingSummary = { kind: 'loading' };
const LINKED: LevelDrawingSummary = { kind: 'linked' };
const EMPTY: LevelDrawingSummary = { kind: 'empty' };

/** Η κατάσταση από τα μεταδεδομένα του server (επίπεδο με αρχείο, χωρίς ζωντανό σχέδιο). */
function fromFileMetadata(file: LevelFileMetadata): LevelDrawingSummary {
  switch (file.status) {
    case 'pending': return LOADING;
    case 'missing':
    case 'retired': return EMPTY;
    case 'error': return LINKED;
    case 'ready':
      if (file.entityCount === null) return LINKED;
      return file.entityCount > 0 ? { kind: 'count', count: file.entityCount, source: 'stored' } : EMPTY;
  }
}

/**
 * Η ΜΙΑ απόφαση της κάρτας:
 *  1. ζωντανό σχέδιο στη μνήμη (> 0, και όχι ενεργό που φορτώνει) → ζωντανό πλήθος·
 *  2. αλλιώς, επίπεδο με αρχείο → ό,τι λέει ο server (skeleton όσο περιμένουμε)·
 *  3. αλλιώς → «Κενό επίπεδο».
 *
 * Ζωντανό **0** σε επίπεδο με αρχείο ΔΕΝ είναι απόδειξη κενού (σκηνή-placeholder πριν τη φόρτωση,
 * ή άδειασμα που δεν γράφτηκε ακόμη) — αποφασίζει ο server, που ενημερώνεται ζωντανά μετά την εγγραφή.
 */
/**
 * ADR-922 §3.10 — η μικρογραφία του σχεδίου ενός επιπέδου, **ξεχωριστά** από τη σύνοψη πλήθους: η εικόνα
 * έρχεται μόνο από τον server (το αρχείο), ποτέ από τη ζωντανή σκηνή. `null` ⇒ καμία εικόνα.
 */
export function levelDrawingThumbnailOf(input: Pick<LevelDrawingSummaryInput, 'hasFile' | 'file'>): string | null {
  if (!input.hasFile || input.file.status !== 'ready') return null;
  return input.file.thumbnailUrl ?? null;
}

export function resolveLevelDrawingSummary(input: LevelDrawingSummaryInput): LevelDrawingSummary {
  const liveCount = input.scene && !input.sceneLoading ? countDrawingEntities(input.scene) : 0;
  if (liveCount > 0) return { kind: 'count', count: liveCount, source: 'live' };
  if (input.hasFile) return fromFileMetadata(input.file);
  return input.sceneLoading ? LOADING : EMPTY;
}
