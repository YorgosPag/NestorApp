/**
 * ADR-714 §2.9 — επιβεβαίωση πριν μια εισαγωγή **αντικαταστήσει** το σχέδιο του ανοιχτού επιπέδου.
 *
 * Belt-and-suspenders πάνω από τη δομική εγγύηση (εισαγωγή = νέο έγγραφο, η παλιά έκδοση
 * αρχειοθετείται): η ενέργεια «άνοιξε αυτό το αρχείο εδώ» αλλάζει ό,τι βλέπει ο άνθρωπος στο
 * επίπεδο, άρα τη ρωτάμε **με αριθμούς** — όπως ήδη κάνει ο οδηγός κάτοψης για τον όροφο.
 * Ρωτά μόνο όταν το επίπεδο έχει DXF γεωμετρία· άδειο επίπεδο δεν έχει τίποτα να χάσει.
 *
 * Χτισμένο πάνω στο SSoT `createConfirmStore` (Promise-handshake).
 *
 * @see ../../stores/createConfirmStore.ts
 * @see ../../ui/dialogs/LevelReplaceConfirmDialog.tsx — ο consumer (self-subscribing portal)
 * @see docs/centralized-systems/reference/adrs/ADR-714-level-scene-write-identity.md
 */

import { createConfirmStore } from '../../stores/createConfirmStore';

/** Απόκριση χρήστη: αντικατάσταση (νέα έκδοση) / ακύρωση. */
export type LevelReplaceAction = 'replace' | 'cancel';

export interface LevelReplaceState {
  readonly open: boolean;
  /** Το όνομα του επιπέδου που θα αλλάξει σχέδιο. */
  readonly levelName: string;
  /** Οι DXF οντότητες **σχεδίου** του επιπέδου, χωρίς παράγωγα τοπογραφίας (`countDrawingDxfEntities`). */
  readonly entityCount: number;
  /** Το αρχείο που πρόκειται να ανοίξει. */
  readonly fileName: string;
}

const CLOSED: LevelReplaceState = { open: false, levelName: '', entityCount: 0, fileName: '' };

const _store = createConfirmStore<LevelReplaceState, LevelReplaceAction>(CLOSED);

/** Ανοίγει τον διάλογο· η εισαγωγή αναστέλλεται μέχρι την απάντηση. */
export const requestLevelReplaceConfirm = (
  details: Omit<LevelReplaceState, 'open'>,
): Promise<LevelReplaceAction> => _store.request({ open: true, ...details });

/** Καλείται από τον διάλογο στο κλικ του χρήστη. */
export const resolveLevelReplace = (action: LevelReplaceAction): void => _store.resolve(action);

/** useSyncExternalStore-compatible subscribe. */
export const subscribeLevelReplace = (cb: () => void): () => void => _store.subscribe(cb);

/** useSyncExternalStore-compatible snapshot getter. */
export const getLevelReplaceState = (): LevelReplaceState => _store.getSnapshot();
