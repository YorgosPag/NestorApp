'use client';

/**
 * ADR-462 §6 — η σύνοψη σχεδίου ΚΑΘΕ επιπέδου, από ΜΙΑ πηγή.
 *
 * Για κάθε **διακριτό** `sceneFileId` ανοίγει μία ζωντανή συνδρομή στο έγγραφο `files/{id}` (όπως
 * το Google Drive δείχνει μέγεθος/ημερομηνία χωρίς να ανοίξει το αρχείο): μετά από κάθε αποθήκευση
 * το `processedData.sceneStats.entityCount` αλλάζει και η κάρτα ενημερώνεται μόνη της. Από το
 * έγγραφο διαβάζονται ΜΟΝΟ τα πεδία της σύνοψης (`toFileMetadata`)· η απόφαση ανήκει στον καθαρό
 * `resolveLevelDrawingSummary`.
 *
 * Ανάγνωση ενός εγγράφου με το id του (όχι λίστα) — ίδια πόρτα με τον loader της σκηνής
 * (`getFileMetadataImpl` → `firestoreQueryService.getById('FILES', …)`).
 *
 * @see ../level-drawing-summary.ts
 */

import { useEffect, useMemo, useState } from 'react';
import { firestoreQueryService } from '@/services/firestore/firestore-query.service';
import { isRecord } from '@/lib/type-guards';
import type { SceneModel } from '../../../types/scene';
import type { Level } from '../config';
import { isFileRecordRetired } from '../../../services/dxf-firestore.types';
import {
  levelDrawingThumbnailOf,
  resolveLevelDrawingSummary,
  type LevelFileMetadata,
} from '../level-drawing-summary';
import type { LevelDrawingSummary } from '@/domain/cards/level/level-drawing-summary.types';

const PENDING: LevelFileMetadata = { status: 'pending' };

/**
 * Ωμό έγγραφο → τι ξέρουμε (καθαρό). `null` = δεν υπάρχει έγγραφο.
 *
 * ⚠️ Ανεκτικός αναγνώστης **τριών** πεδίων (`isDeleted`, `lifecycleState`,
 * `processedData.sceneStats.entityCount`), ΟΧΙ ο πλήρης `normalizeFileRecord`: εκείνος απαιτεί
 * `storagePath`, που τα σχέδια γέννησης του ADR-913 **δεν έχουν** (ζουν στο `processedDataPath`) —
 * μετρημένο ζωντανά, το SP (`file_7e79e04c`) έβγαινε «Συνδεδεμένο σχέδιο» αντί για 7. Ο loader
 * διαβάζει το ίδιο έγγραφο με την ίδια ανοχή. Κανένας ισχυρισμός «αυτό είναι FileRecord» (CHECK 3.74).
 */
function toFileMetadata(raw: Record<string, unknown> | null): LevelFileMetadata {
  if (raw === null) return { status: 'missing' };
  if (isFileRecordRetired(raw)) return { status: 'retired' };
  const processed = isRecord(raw.processedData) ? raw.processedData : null;
  const stats = processed && isRecord(processed.sceneStats) ? processed.sceneStats : null;
  const entityCount = stats?.entityCount;
  const thumbnailUrl = typeof raw.thumbnailUrl === 'string' && raw.thumbnailUrl.length > 0 ? raw.thumbnailUrl : null;
  return {
    status: 'ready',
    entityCount: typeof entityCount === 'number' && Number.isFinite(entityCount) ? entityCount : null,
    ...(thumbnailUrl ? { thumbnailUrl } : {}),
  };
}

/** Μία ζωντανή συνδρομή ανά διακριτό αρχείο· επιστρέφει `fileId → μεταδεδομένα`. */
function useFileMetadataById(fileIds: readonly string[]): ReadonlyMap<string, LevelFileMetadata> {
  const [byId, setById] = useState<ReadonlyMap<string, LevelFileMetadata>>(new Map());
  const idsKey = fileIds.join('|');

  useEffect(() => {
    const ids = idsKey ? idsKey.split('|') : [];
    // Κράτα ό,τι ήδη ξέρουμε για τα ids που μένουν (καμία αναλαμπή skeleton σε αλλαγή λίστας).
    setById((prev) => new Map(ids.flatMap((id) => {
      const known = prev.get(id);
      return known ? [[id, known] as const] : [];
    })));
    const put = (id: string, value: LevelFileMetadata) =>
      setById((prev) => (prev.get(id) === value ? prev : new Map(prev).set(id, value)));
    const unsubscribers = ids.map((id) =>
      firestoreQueryService.subscribeDoc<Record<string, unknown>>(
        'FILES',
        id,
        (raw) => put(id, toFileMetadata(raw)),
        () => put(id, { status: 'error' }),
      ),
    );
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [idsKey]);

  return byId;
}

export interface UseLevelDrawingSummariesInput {
  readonly levels: readonly Level[];
  readonly currentLevelId: string | null;
  /** Η ζωντανή σκηνή του ενεργού επιπέδου (υπερισχύει της αποθηκευμένης στη μνήμη). */
  readonly activeScene: SceneModel | null | undefined;
  /** Φορτώνει ακόμη η σκηνή του ενεργού επιπέδου. */
  readonly sceneLoading: boolean;
  readonly getLevelScene: (levelId: string) => SceneModel | null;
}

/** Ανά επίπεδο: η σύνοψη πλήθους **και**, χωριστά, η μικρογραφία του αρχείου — από την ΙΔΙΑ συνδρομή. */
export interface LevelDrawingSummaries {
  readonly summaries: Readonly<Record<string, LevelDrawingSummary>>;
  readonly thumbnails: Readonly<Record<string, string | null>>;
}

/** `levelId → σύνοψη σχεδίου` (+ μικρογραφία) για όλα τα επίπεδα. */
export function useLevelDrawingSummaries(input: UseLevelDrawingSummariesInput): LevelDrawingSummaries {
  const { levels, currentLevelId, activeScene, sceneLoading, getLevelScene } = input;

  const fileIds = useMemo(
    () => [...new Set(levels.flatMap((l) => (l.sceneFileId ? [l.sceneFileId] : [])))].sort(),
    [levels],
  );
  const metadataById = useFileMetadataById(fileIds);

  return useMemo(() => {
    const summaries: Record<string, LevelDrawingSummary> = {};
    const thumbnails: Record<string, string | null> = {};
    for (const level of levels) {
      const isActive = level.id === currentLevelId;
      const hasFile = Boolean(level.sceneFileId);
      const file = (level.sceneFileId && metadataById.get(level.sceneFileId)) || PENDING;
      summaries[level.id] = resolveLevelDrawingSummary({
        scene: isActive ? (activeScene ?? getLevelScene(level.id)) : getLevelScene(level.id),
        sceneLoading: isActive && sceneLoading,
        hasFile,
        file,
      });
      thumbnails[level.id] = levelDrawingThumbnailOf({ hasFile, file });
    }
    return { summaries, thumbnails };
  }, [levels, currentLevelId, activeScene, sceneLoading, getLevelScene, metadataById]);
}
