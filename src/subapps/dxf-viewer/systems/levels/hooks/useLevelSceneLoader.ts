'use client';
import * as React from 'react';
import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { useTranslation } from '@/i18n';
import { useAutoSaveSceneManager } from '../../../hooks/scene/useAutoSaveSceneManager';
import { countDrawingDxfEntities, type SceneSaveTicket } from '../../../hooks/scene/scene-save-ticket';
import type { SceneSaveBlockReason } from '../../../hooks/scene/execute-scene-save';
import { onSuperAdminActiveCompanyChange } from '@/services/firestore/super-admin-active-company';
import { isCrossFloorSceneLink } from '../cross-floor-link';
import { buildLoadedLevelSaveContext } from '../level-loaded-save-context';
import { settleMissingLevelScene } from '../level-missing-scene';
import { loadSceneFromStorageWithReason } from '../../../services/dxf-scene-storage-load';
import { openFileLessLevelTarget, pendingImportTargetDecision } from '../level-file-less-target';
import { switchLevelSceneFile } from '../level-scene-link';
import { levelDrawingFileId } from '../level-drawing-birth';
import { useSupersessionNotice } from '@/hooks/files/useSupersessionNotice';
import { createSceneLoadGuard } from '../scene-load-guard';
import { requestFormatUpgrade } from '../level-scene-format-upgrade';
import { useAuth } from '@/auth/hooks/useAuth';
import {
  reconcileLoadedSceneBim,
  reconcileLoadedSceneBimPreserving,
  ensureUniqueEntityIds,
} from '../scene-bim-load-policy';
import {
  detectMissingPerEntityDocIds,
  emitBackfillFirstSaves,
} from '../backfill-missing-per-entity-docs';
import type { Level } from '../config';

// 🔺 FIXED: Helper για ΠΡΑΓΜΑΤΙΚΑ κενή σκηνή χωρίς default layer
const createEmptyScene = () => ({
  entities: [],
  layersById: {},
  bounds: { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } },
  units: 'mm' as const,
});

type SceneManager = ReturnType<typeof useAutoSaveSceneManager>;

interface UseLevelSceneLoaderParams {
  currentLevelId: string | null;
  levels: Level[];
  sceneManager: SceneManager;
  enableFirestore: boolean;
  firestoreCollection: string;
}

interface UseLevelSceneLoaderResult {
  sceneLoading: boolean;
  linkSceneToLevel: (levelId: string, fileId: string, fileName: string) => Promise<void>;
}

/**
 * 🏢 ENTERPRISE: Scene auto-load + persistence for level switches (CAD-industry standard)
 *
 * Responsibilities:
 *  - On currentLevelId change: load the persisted DXF scene from Firestore/Storage
 *    (or create an empty scene if the level has no DXF yet).
 *  - Race-condition safe: cancels pending loads when the user switches levels rapidly
 *    (AbortController pattern).
 *  - Persist level→DXF association in Firestore when auto-save completes (linkSceneToLevel).
 *  - Wires the `onSceneSaved` callback from the scene manager so that newly saved
 *    scenes are auto-linked to their parent level.
 *
 * This replaces the old "create empty scene" approach with persistent scene loading.
 */
export function useLevelSceneLoader({
  currentLevelId,
  levels,
  sceneManager,
  enableFirestore,
  firestoreCollection,
}: UseLevelSceneLoaderParams): UseLevelSceneLoaderResult {
  const [sceneLoading, setSceneLoading] = useState(false);
  const { t } = useTranslation('dxf-viewer');
  // ADR-913 — κάτοχος του στόχου γέννησης όταν το έγγραφο του επιπέδου δεν φέρει companyId.
  const { user } = useAuth();
  const noticeSupersession = useSupersessionNotice();

  // 🏢 ENTERPRISE: AbortController ref for cancelling pending scene loads on rapid level switch
  const sceneLoadAbortRef = React.useRef<AbortController | null>(null);
  // ADR-913 §3.6 — ένας φρουρός φόρτωσης με μίσθωση (σταθερός setter: useCallback [] στον manager).
  const { setIsLoadingFromFirestore } = sceneManager;
  const sceneLoadGuard = React.useMemo(() => createSceneLoadGuard(setIsLoadingFromFirestore), [setIsLoadingFromFirestore]);
  // Track which levels have had their scenes loaded to prevent duplicate loads
  const loadedSceneLevelsRef = React.useRef<Set<string>>(new Set());

  /**
   * 🛡️ ADR-714 — σπάει έναν λάθος (cross-floor) σύνδεσμο επιπέδου→αρχείου.
   *
   * Καλείται ΜΟΝΟ αφού το `isCrossFloorSceneLink` έχει ήδη αποφανθεί ότι το αρχείο
   * ανήκει σε άλλον όροφο. Γράφει `sceneFileId: null` ώστε το επίπεδο να επανέλθει στην
   * καθαρή κατάσταση «δεν έχει κάτοψη» και ο χρήστης να μπορεί να εισάγει ξανά το DXF.
   * Δεν αγγίζει κανένα Storage blob — μόνο τον σύνδεσμο.
   */
  const unlinkCrossFloorScene = useCallback(
    async (levelId: string, levelName: string | undefined): Promise<void> => {
      if (!enableFirestore) return;
      try {
        const res = await fetch('/api/dxf-levels', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ levelId, sceneFileId: null, sceneFileName: null }),
        });
        if (!res.ok) {
          console.error('[LevelsSystem] Failed to unlink cross-floor scene:', res.status, res.statusText);
          return;
        }
        toast.warning(t('scene.crossFloorLinkCleared', { floor: levelName ?? levelId }));
      } catch (err) {
        console.error('[LevelsSystem] Failed to unlink cross-floor scene:', err);
      }
    },
    [enableFirestore, t],
  );

  // 🏢 ENTERPRISE: Auto-load DXF scene from Storage when level changes (CAD-industry standard)
  // This replaces the old "create empty scene" approach with persistent scene loading
  useEffect(() => {
    if (!currentLevelId) return;

    // Find the level to check for sceneFileId
    const level = levels.find(l => l.id === currentLevelId);
    const sceneFileId = level?.sceneFileId;

    // ADR-399 — reset the DXF auto-save target so edits on THIS level can never
    // persist into a PREVIOUSLY-loaded level's file. Root cause of cross-floor
    // contamination: the auto-save `fileRecordId` / `currentFileName` were sticky
    // across level switches, so drawing on a file-less (or wrongly-linked) floor
    // saved into — and re-linked — the previous floor's DXF file, making every
    // floor render the same scene. Nulling `currentFileName` also disables the
    // auto-save gate (it requires a filename), so a file-less level never writes a
    // DXF scene. BIM entities keep persisting through their own floorId-keyed
    // persistence, unaffected.
    const resetDxfAutoSaveTarget = () => {
      sceneManager.setFileRecordId?.(null);
      sceneManager.setSaveContext?.(null);
      sceneManager.setCurrentFileName?.(null);
    };

    // 🛡️ FIX (Α) — anti-vanish BIM load (incident 2026-06-17 «η κολώνα εμφανίζεται
    // και εξαφανίζεται»). Every load-time "empty scene" write MUST go through the
    // BIM-preservation SSoT (`reconcileLoadedSceneBim`), never a bare
    // `createEmptyScene()`. Otherwise a late, async "scene not found" / orphaned-file
    // result clobbers BIM that a per-entity subscription (`useXPersistence`, keyed by
    // floorId) already merged into the in-memory scene — the columns flash, then the
    // empty write wipes them. The reconcile keeps the loaded scene's DXF-only entities
    // (here: none) + the existing in-memory BIM. No-op when nothing is in memory yet.
    const setEmptyScenePreservingBim = () => {
      sceneManager.setLevelScene(
        currentLevelId,
        reconcileLoadedSceneBim(createEmptyScene(), sceneManager.getLevelScene(currentLevelId)),
        'load',
      );
    };

    // 🛡️ ROOT-CAUSE FIX (incident 2026-06-08 — repeated cross-floor data loss):
    // Re-point the auto-save target at the CURRENT level's file on EVERY level change,
    // BEFORE the fast-path / already-loaded early-returns below. Previously the target
    // (`fileRecordId` / `currentFileName`) was set ONLY inside the fresh-load path, so
    // switching to an already-in-memory level left the target STUCK on the PREVIOUS
    // level's file → subsequent edits auto-saved into the wrong floor's DXF, and that
    // floor's level got re-linked to it (two levels ending up sharing one sceneFileId —
    // observed on this project: revision climbing while the scene blob went empty).
    // The fast path fires only for same-floor levels that loaded with entities;
    // cross-floor / empty levels fall through to the full load path where
    // `isCrossFloorSceneLink` still guards. File-less levels clear the target so they
    // never write a DXF scene (BIM persists independently via floorId).
    // 🛡️ ADR-469 v1.2 — orphaned-target latch (SSoT in useAutoSaveSceneManager).
    // Once a previous load discovered this `sceneFileId` is orphaned (its files/cadFiles
    // doc is gone), it is latched. EVERY subsequent re-run of this effect (fires on each
    // `levels` onSnapshot) must then treat the level as file-less: it must NOT re-open the
    // DXF auto-save target — otherwise a local edit would schedule a save that throws
    // ADR-293 (`canonicalScenePath is required`). The throw's root cause was exactly this:
    // the sync set below re-pointed the target after the async reset had cleared it.
    const isOrphaned = !!sceneFileId && (sceneManager.isFileTargetOrphaned?.(sceneFileId) ?? false);

    // 🛡️ ADR-714 — δήλωσε σε ποιον όροφο ανήκει αυτό το επίπεδο ΠΡΙΝ από οποιοδήποτε
    // save μπορεί να προγραμματιστεί. Το auto-save παγώνει αυτόν τον `floorId` μέσα στο
    // ticket του, ώστε η επίλυση του αρχείου-προορισμού να είναι floor-scoped και ο
    // φρουρός cross-floor να έχει με τι να συγκρίνει.
    sceneManager.setLevelFloorScope?.(currentLevelId, level?.floorId ?? null);

    // 🛡️ ADR-714 §2.9 — εισαγωγή που περιμένει τη σύνδεσή της κρατά τον ΔΙΚΟ της στόχο. Χωρίς
    // αυτό, κάθε snapshot του `levels` ξανάστρεφε το auto-save στο ΠΑΛΙΟ `sceneFileId` και η νέα
    // εισαγωγή γραφόταν πάνω στο σχέδιο που αντικαθιστά (περιστατικό 2026-11-29).
    const importDecision = pendingImportTargetDecision(sceneManager, currentLevelId, sceneFileId ?? null);
    if (importDecision) {
      if (importDecision === 'reset') resetDxfAutoSaveTarget();
    } else if (sceneFileId && !isOrphaned) {
      sceneManager.clearPendingLevelFileTarget?.(currentLevelId);
      // ADR-714 §2.9 — η σκηνή αυτού του επιπέδου προέρχεται από ΑΥΤΟ το έγγραφο (CAS).
      sceneManager.declareLevelSceneSource?.(currentLevelId, sceneFileId);
      sceneManager.setFileRecordId?.(sceneFileId);
      sceneManager.setCurrentFileName?.(level?.sceneFileName ?? null);
    } else if (
      // ADR-913 — επίπεδο ΧΩΡΙΣ αρχείο: ανοίγει τον ΔΙΚΟ του στόχο γέννησης αντί να μείνει
      // χωρίς αποθήκη (ποτέ κληρονομημένο από το προηγούμενο επίπεδο — ADR-399 ακέραιο).
      // Η απόφαση ζει στο `level-file-less-target.ts`· ορφανό `sceneFileId` μένει κλειστό.
      isOrphaned
      || openFileLessLevelTarget(sceneManager, level, level?.companyId ?? user?.companyId) === 'reset'
    ) {
      resetDxfAutoSaveTarget();
    } else {
      // ADR-714 §2.9 — η πηγή του επιπέδου είναι πλέον το ΔΙΚΟ του αρχείο γέννησης (π.χ. μετά από
      // θεραπεία cross-floor): αλλιώς ο CAS θα έκρινε με το παλιό, αποσυνδεδεμένο αρχείο.
      sceneManager.declareLevelSceneSource?.(currentLevelId, levelDrawingFileId(currentLevelId));
    }

    // Check if scene is already in memory (fast path — instant render). The auto-save
    // target was already re-pointed above, so this early return no longer leaks the
    // previous level's save target.
    //
    // 🛡️ ADR-714 — ΣΩΣΤΗ ΕΡΩΤΗΣΗ: «έχει DXF;», ΟΧΙ «έχει κάτι;».
    //
    // Η in-memory σκηνή ενός ορόφου μπορεί κάλλιστα να είναι **μόνο-BIM**: το
    // `reconcileLoadedSceneBim` πετά το BIM του snapshot ως παράγωγο cache και τα per-entity
    // Firestore subscriptions (floorId-keyed) το ξαναγεμίζουν ΑΣΥΓΧΡΟΝΑ. Αν αυτά προλάβουν το
    // load, το παλιό `entities.length > 0` έβλεπε «γεμάτη σκηνή» → early return → **το DXF δεν
    // κατέβαινε ΠΟΤΕ από το Storage**. Μετά, το auto-save έγραφε αυτή τη μόνο-BIM σκηνή πάνω
    // από το αρχείο: ακριβώς η εγγραφή που μηδενίζει τη γεωμετρία και την οποία μπλοκάρει ο
    // `isDxfWipe`. Ο φρουρός ήταν το ΣΥΜΠΤΩΜΑ — εδώ ήταν η αιτία.
    //
    // Ίδιο μοτίβο με το ADR-469 («έχει κάτι;» → «έχει BIM;»), κατοπτρικά. Ίδιο SSoT με τον
    // φρουρό (`countDxfEntities`) — αν αλλάξει ο ορισμός του «DXF», load και guard κινούνται
    // μαζί· δύο ορισμοί θα ξανάνοιγαν το ίδιο κενό.
    //
    // ADR-650 §M10g — «DXF **σχεδίου**» (`countDrawingDxfEntities`): οι ισοϋψείς που ο reconciler
    // μπορεί να έχει ήδη γράψει σε κενή σκηνή ΔΕΝ είναι σχέδιο. Αν μετρούσαν, το load θα πίστευε
    // «έχει DXF» και δεν θα κατέβαζε ποτέ το αρχείο — και η αποθήκευση (που τα αφαιρεί) θα έγραφε 0.
    //
    // Δεν δημιουργεί re-fetch loop: το `loadedSceneLevelsRef` παρακάτω κρατά την προσπάθεια
    // one-shot ακόμη κι όταν το αρχείο όντως δεν έχει DXF οντότητες.
    const existingScene = sceneManager.getLevelScene(currentLevelId);
    if (existingScene && countDrawingDxfEntities(existingScene) > 0) return;

    if (!sceneFileId || isOrphaned) {
      // No DXF linked (or a known-orphaned/file-less floor) — create empty scene (target
      // already reset above). Short-circuiting on `isOrphaned` avoids a wasteful repeat
      // scene fetch on every `levels` snapshot for a floor we already know has no
      // backing file. BIM persists independently via floorId-keyed per-entity collections.
      if (!existingScene) {
        setEmptyScenePreservingBim();
      }
      return;
    }

    // Prevent duplicate loads for the same level
    if (loadedSceneLevelsRef.current.has(currentLevelId)) {
      if (!existingScene) {
        setEmptyScenePreservingBim();
      }
      return;
    }

    // Cancel any pending load from previous level switch
    sceneLoadAbortRef.current?.abort();
    const abortController = new AbortController();
    sceneLoadAbortRef.current = abortController;

    setSceneLoading(true);
    // Loading guard: prevents auto-save from firing during scene load. Η φόρτωση ΚΡΑΤΑ τη
    // δική της απελευθέρωση (ADR-913 §3.6) — δες το cleanup στο τέλος του effect.
    const releaseLoad = sceneLoadGuard.begin();

    const loadScene = async () => {
      // ADR-714 · ADR-650 §M10g — αναβάθμιση μορφής στο άνοιγμα, ΜΕΤΑ την απελευθέρωση του φρουρού φόρτωσης.
      let upgradeOnOpen: (() => void) | null = null;
      try {
        // ADR-913 §2 — η φόρτωση λέει και ΓΙΑΤΙ δεν βρήκε σκηνή (άδειο αρχείο ≠ ορφανό αρχείο).
        const sceneLoad = await loadSceneFromStorageWithReason(sceneFileId);

        // Check if this load was cancelled (user switched to another level)
        if (abortController.signal.aborted) return;
        const fileRecord = sceneLoad.kind === 'loaded' ? sceneLoad.record : null;

        // 🚨 ADR-399 — cross-floor link guard. A level must only load a scene file
        // that belongs to its OWN floor. A stale / cross-linked `sceneFileId` (left
        // by the sticky auto-save target bug above, or a mis-link) would otherwise
        // load another floor's DXF into this level — making every floor render the
        // same scene — and a subsequent auto-save would overwrite that other floor's
        // file. Detect the mismatch, keep this level empty, and reset the save
        // target. See `isCrossFloorSceneLink` for the conservative predicate.
        if (isCrossFloorSceneLink(fileRecord, level?.floorId)) {
          console.warn(
            `[LevelsSystem] sceneFileId ${sceneFileId} belongs to floor ${fileRecord?.entityId} ` +
            `but level ${currentLevelId} is floor ${level?.floorId} — skipping cross-floor load.`,
          );
          resetDxfAutoSaveTarget();
          setEmptyScenePreservingBim();
          // 🛡️ ADR-714 — ΘΕΡΑΠΕΙΑ, όχι απλή αποφυγή. Μέχρι τώρα ο guard άφηνε τη λάθος
          // εγγραφή στη βάση, οπότε ο όροφος έμενε μόνιμα «άδειος με προειδοποίηση» και
          // κάθε επόμενη συνεδρία ξαναέτρεχε το ίδιο αποτυχημένο load. Σπάμε τον λάθος
          // σύνδεσμο ώστε το επίπεδο να επανέλθει σε καθαρή κατάσταση «χωρίς κάτοψη».
          // ΚΑΜΙΑ σκηνή δεν διαγράφεται — μόνο ο σύνδεσμος. Το BIM του ορόφου επιβιώνει
          // μέσω των floorId-keyed per-entity collections.
          void unlinkCrossFloorScene(currentLevelId, level?.name);
          return;
        }

        if (fileRecord?.scene && Array.isArray(fileRecord.scene.entities) && fileRecord.scene.layersById != null) {
          // 🏢 ADR-390 Phase 4 — active-floor SSoT load. The `.scene.json` snapshot is
          // a DERIVED cache (scene-write-origin.ts); its embedded BIM entities can be
          // STALE vs the authoritative per-entity Firestore docs (e.g. a column saved
          // `attached` in the snapshot while its `floorplan_columns` doc is reverted to
          // `storey-ceiling` → snapshot rendered a sloped top). Drop the snapshot BIM;
          // the per-entity subscriptions (useXPersistence) repopulate it from the DB
          // (SSoT). Preserve any BIM already merged in-memory (a subscription that
          // raced ahead of the load) so it is never clobbered/lost. The snapshot is
          // unchanged on save → multi-floor 3D (ADR-399) keeps reading other floors'
          // BIM from their snapshots.
          // 🛡️ ADR-635 Φ C.18 — server-wizard import (Door B) never first-saves its
          // per-entity entities (hatches), so on reload reconcile would drop them with
          // no doc to repopulate (117 hatches vanished, incident 2026-07-20). Detect the
          // no-doc ids up-front (read-only batch existence check), KEEP those visible via
          // the preserving reconcile, and emit their first-save below. Entities that DO
          // have docs stay out of `missing` → dropped as usual → refilled from the SSoT.
          const missingDocIds = await detectMissingPerEntityDocIds(fileRecord.scene);
          if (abortController.signal.aborted) return;
          // ADR-578 — heal legacy duplicate entity ids (Revit «Audit»-on-open)
          // before applying. Same-reference no-op for clean scenes.
          const reconciled = ensureUniqueEntityIds(
            reconcileLoadedSceneBimPreserving(
              fileRecord.scene,
              sceneManager.getLevelScene(currentLevelId),
              missingDocIds,
            ),
          );
          sceneManager.setLevelScene(currentLevelId, reconciled, 'load');
          // 🛡️ ADR-714 — κατέγραψε πόση DXF γεωμετρία ΕΧΕΙ ΗΔΗ ο προορισμός. Χωρίς αυτό
          // ο φρουρός `isDxfWipe` δεν έχει με τι να συγκρίνει και μια εγγραφή που
          // μηδενίζει τη γεωμετρία περνά αθόρυβα. Μετράμε το ΦΟΡΤΩΜΕΝΟ snapshot, όχι το
          // `reconciled` — το τελευταίο έχει ήδη αφαιρέσει BIM (δεν αλλάζει τους DXF
          // αριθμούς, αλλά το snapshot είναι η αλήθεια του δίσκου). ADR-650 §M10g — στην ΙΔΙΑ
          // προβολή με την εγγραφή (χωρίς παράγωγα τοπογραφίας): παλιό blob με ψημένες ισοϋψείς
          // αλλιώς θα έδινε baseline > 0 απέναντι σε εγγραφή 0 ⇒ ψευδές «dxf-wipe».
          sceneManager.setPersistedDxfBaseline?.(sceneFileId, countDrawingDxfEntities(fileRecord.scene));
          // 🛡️ ADR-635 Φ C.18 — first-save the no-doc entities with an EXPLICIT target
          // scope (Φ C.16), so the write lands on THIS floor independently of the
          // persistence host's render timing. `isCrossFloorSceneLink` (above) already
          // guaranteed `fileRecord` belongs to `level.floorId`, so the scope is trusted.
          emitBackfillFirstSaves(fileRecord.scene, missingDocIds, {
            levelId: currentLevelId,
            floorId: level?.floorId ?? (fileRecord.entityType === 'floor' ? fileRecord.entityId : null),
            floorplanId: sceneFileId,
          });
          // Set the filename for auto-save context
          if (fileRecord.fileName && sceneManager.setCurrentFileName) {
            sceneManager.setCurrentFileName(fileRecord.fileName);
          }
          // 🏢 ADR-293: Inject FileRecord ID + canonicalScenePath so auto-save
          // writes to the SAME storage path as the loaded scene (no lookup,
          // no race, no "canonicalScenePath is required" throw on line completion).
          sceneManager.setFileRecordId?.(sceneFileId);
          // ADR-358 Phase 9 — restore the FULL save context (not just the
          // canonical scene path) so the floor link bridge surfaces the
          // floor metadata on session resume + the stair builder seeds
          // `multiStoryConfig` from the bound floor. Without this the
          // resume path overwrote the Wizard-injected context with a
          // path-only object and `saveContext.floorId` flipped to
          // `undefined` immediately after the import.
          // Χτίζεται από τον pure SSoT (`level-loaded-save-context.ts`) — δηλώνει και ΡΗΤΑ
          // σε ποιο αρχείο ανήκει (ADR-913), ώστε το ticket να μη δεχτεί ποτέ ξένο context.
          const loadedContext = buildLoadedLevelSaveContext(fileRecord, sceneFileId);
          if (loadedContext) sceneManager.setSaveContext?.(loadedContext);
          loadedSceneLevelsRef.current.add(currentLevelId);
          upgradeOnOpen = () => requestFormatUpgrade(sceneManager, currentLevelId, { ...fileRecord, id: sceneFileId });
        } else {
          // 🛡️ ADR-469 v1.2 latch ΜΟΝΟ για αρχείο που λείπει/δεν διαβάζεται· υπαρκτό ΑΔΕΙΟ αρχείο του ορόφου
          // κρατά τον στόχο ανοιχτό με baseline 0 (ADR-913 §2). Η απόφαση: `level-missing-scene.ts`.
          settleMissingLevelScene(sceneLoad, sceneManager, {
            sceneFileId,
            levelFloorId: level?.floorId,
            levelFileName: level?.sceneFileName,
            resetTarget: resetDxfAutoSaveTarget,
            setEmptyScene: setEmptyScenePreservingBim,
            markLevelLoaded: () => loadedSceneLevelsRef.current.add(currentLevelId),
          });
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          console.error('[LevelsSystem] Failed to load scene:', err);
          resetDxfAutoSaveTarget();
          setEmptyScenePreservingBim();
        }
      } finally {
        if (!abortController.signal.aborted) {
          // Release loading guard after next frame to prevent auto-save race condition
          requestAnimationFrame(() => {
            releaseLoad();
            if (!abortController.signal.aborted) upgradeOnOpen?.();
          });
          setSceneLoading(false);
        }
      }
    };

    loadScene();

    // 🛡️ ADR-913 §3.6 — όποιος ακυρώνει τη φόρτωση την απελευθερώνει ο ίδιος. Το `finally`
    // μιας ακυρωμένης φόρτωσης δεν σβήνει τίποτα, και το επόμενο επίπεδο μπορεί να μην έχει
    // αρχείο (καμία νέα φόρτωση): ο φρουρός έμενε αναμμένος και το πρόχειρο δεν αποθηκευόταν.
    return () => {
      abortController.abort();
      releaseLoad();
      setSceneLoading(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLevelId, levels]); // levels dependency needed to detect sceneFileId changes from onSnapshot

  // 🏢 ENTERPRISE: Persist level→DXF association via API route (Admin SDK).
  // Firestore rules do NOT allow client-side updates on dxf_viewer_levels.
  // Uses /api/dxf-levels PATCH — same route as updateLevelContext.
  // 🛡️ ADR-714 §2.9 — σύνδεση και αρχειοθέτηση της προηγούμενης έκδοσης σε ΕΝΑ σημείο
  // (`level-scene-link.ts`): η παλιά έκδοση αρχειοθετείται ΜΟΝΟ μετά από επιτυχή σύνδεση.
  const linkSceneToLevel = useCallback(
    async (levelId: string, fileId: string, fileName: string): Promise<void> => {
      if (!enableFirestore) return;
      const level = levels.find(l => l.id === levelId);
      const { outcome, superseded } = await switchLevelSceneFile(level, levelId, fileId, fileName);
      if (outcome === 'cross-floor') toast.error(t('scene.crossFloorSaveBlocked'));
      if (superseded) noticeSupersession(superseded);
    },
    [enableFirestore, levels, t, noticeSupersession]
  );

  // 🏢 ENTERPRISE: Wire onSceneSaved callback — auto-save notifies us when scene is persisted
  // Dependency: setOnSceneSaved (stable ref from useCallback) — NOT the full sceneManager object
  // which changes identity every render due to object spread in useAutoSaveSceneManager
  //
  // 🛡️ ADR-714 — linkάρουμε το επίπεδο ΤΟΥ TICKET, όχι το «τρέχον».
  //
  // Πριν, το callback διάβαζε το `currentLevelId` του closure και είχε το `currentLevelId`
  // στο dependency array, οπότε ΚΑΘΕ εναλλαγή ορόφου το αντικαθιστούσε. Ένα debounced save
  // που ξεκίνησε στον όροφο Α και ολοκληρωνόταν μετά την εναλλαγή καλούσε το ΝΕΟ callback
  // → `linkSceneToLevel(όροφος Β, αρχείο του Α)`. Εκεί ακριβώς γράφτηκε το
  // `lvl_2a7ff5cc.sceneFileId = file_751f0286` (περιστατικό 2026-07-26).
  //
  // Το `ticket.levelId` είναι αμετάβλητο, άρα το callback δεν χρειάζεται πια να ξέρει
  // ποιος όροφος είναι ενεργός — και δεν εξαρτάται από αυτόν.
  const { setOnSceneSaved } = sceneManager;
  useEffect(() => {
    setOnSceneSaved((ticket: SceneSaveTicket, fileId: string) => {
      linkSceneToLevel(ticket.levelId, fileId, ticket.fileName);
    });
    return () => {
      setOnSceneSaved(null);
    };
  }, [linkSceneToLevel, setOnSceneSaved]);

  // 🛡️ ADR-714 — ορατή ανάδραση όταν ένας φρουρός δεδομένων ματαιώνει μια εγγραφή.
  // Σιωπηλή ματαίωση θα ήταν χειρότερη από το bug: ο χρήστης θα νόμιζε ότι σώθηκε.
  const { setOnSaveBlocked } = sceneManager;
  useEffect(() => {
    setOnSaveBlocked?.((reason: SceneSaveBlockReason) => {
      // Ρητές κλήσεις `t('…')` ανά λόγο — τα κλειδιά μένουν ορατά στον έλεγχο i18n (CHECK 3.8).
      if (reason === 'cross-floor-target') toast.error(t('scene.crossFloorSaveBlocked'));
      else if (reason === 'retired-target') toast.error(t('scene.birthTargetRetired'));
      else if (reason === 'scene-source-mismatch') toast.error(t('scene.sceneSourceMismatchBlocked'));
      else toast.error(t('scene.dxfWipeBlocked'));
    });
    return () => {
      setOnSaveBlocked?.(null);
    };
  }, [setOnSaveBlocked, t]);

  // 🏢 ADR-354 Entry Point #4: super admin company switcher → DXF scene cache invalidation.
  // Cached scenes + dedupe set belong to the previous tenant and must be evicted before
  // useLevelsFirestoreSync delivers the new tenant's levels. Aborts pending load first
  // so an in-flight fetch can't repopulate the just-cleared cache.
  //
  // 🚨 DATA SAFETY (ADR-354 Phase B Part 1 hotfix): a plain clearAllScenes is NOT enough.
  // When the new tenant's level bootstrap fires setLevelScene with an empty scene, the
  // auto-save machinery still holds the previous tenant's fileRecordId + canonicalScenePath
  // + currentFileName and would persist the empty scene to that path — destroying the
  // previous tenant's DXF. resetSceneSession atomically: engages the load guard, cancels
  // the pending debounced save, clears scenes + fileRecordId + saveContext + filename +
  // per-file caches, and releases the guard on the next animation frame.
  // Depend on the stable `resetSceneSession` ref (useCallback [] in
  // useAutoSaveSceneManager) — NOT the full `sceneManager` object, which changes
  // identity on every edit and would needlessly re-subscribe this listener each
  // time (same rationale as the setOnSceneSaved wiring above).
  const { resetSceneSession } = sceneManager;
  useEffect(() => {
    const unsub = onSuperAdminActiveCompanyChange(() => {
      sceneLoadAbortRef.current?.abort();
      loadedSceneLevelsRef.current.clear();
      resetSceneSession();
    });
    return unsub;
  }, [resetSceneSession]);

  return { sceneLoading, linkSceneToLevel };
}
