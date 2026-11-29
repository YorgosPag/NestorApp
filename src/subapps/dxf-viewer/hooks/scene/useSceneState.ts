/**
 * useSceneState
 * Manages scene and level state, including DXF import
 */

'use client';

import { useEffect, useCallback } from 'react';
import type { SceneModel, AnySceneEntity } from '../../types/scene';
import { useLevels, useCurrentLevelScene } from '../../systems/levels';
// ADR-635 Φ C.17 — η ΜΙΑ πόρτα εισαγωγής σκηνής σε όροφο (reconcile layer ids → write →
// per-entity first-saves → block capture → file link → auto-fit). Κοινή για .tek ΚΑΙ DXF.
import { commitImportedScene } from '../../systems/levels/commit-imported-scene';
import type { DxfSaveContext } from '../../services/dxf-firestore.service';
// ✅ ΦΑΣΗ 7: useDxfImport μεταφέρθηκε στο hooks/ folder
import { useDxfImport } from '../useDxfImport';
// ADR-526 — Tekton .tek import (καθρέφτης του DXF import path)
import { importTekFile, isTekFileName } from '../../io/tek/tek-import';
import { useNotifications } from '../../../../providers/NotificationProvider';
import { useTranslation } from '@/i18n/hooks/useTranslation';
// ✅ ENTERPRISE: Centralized copy-to-clipboard hook
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
// 🛡️ ADR-714 §2.9 — εισαγωγή = ΝΕΟ έγγραφο (ποτέ το αρχείο του επιπέδου)· η αρχειοθέτηση της
// προηγούμενης έκδοσης ζει πλέον στη σύνδεση (`level-scene-link.ts`), μετά από επιτυχές link.
import { openImportDocumentTarget, type ImportDocumentPort } from '../../systems/levels/level-file-less-target';
import type { DrawingBearingLevel } from '../../systems/levels/level-drawing-birth';
import type { Level } from '../../systems/levels/config';
import { generateFileId } from '@/services/enterprise-id-convenience';
import { useAuth } from '@/auth/hooks/useAuth';
// 🏢 ADR-118: Centralized Zero Point Pattern
import { EMPTY_BOUNDS } from '../../config/geometry-constants';
// 🏢 ADR-358 Phase 9D-3: id-first reader SSoT + DXF default-layer constant
import { getLayer } from '../../stores/LayerStore';
import { DXF_DEFAULT_LAYER } from '../../config/layer-config';
import { dlog, dwarn, derr } from '../../debug';

const DEBUG_SCENE_STATE = false;

export function useSceneState() {
  const notifications = useNotifications();
  const { t } = useTranslation('dxf-viewer');
  // ✅ ENTERPRISE: 2 separate copy instances for error notification actions
  const { copy: copyErrorMessage } = useCopyToClipboard();
  const { copy: copyImportError } = useCopyToClipboard();
  const { user } = useAuth();
  // Levels and scene management
  const levelsSystem = useLevels();
  const { currentLevelId, getLevelScene, setLevelScene, addLevel, levels, setCurrentLevel } = levelsSystem;
  const { importDxfFile, error: importError } = useDxfImport();

  // Derived current scene — ADR-557 SSoT (was an inline `getLevelScene(currentLevelId)`; the
  // 2026-01-31 "remove useMemo, direct call" fix now lives in `useCurrentLevelScene`, so every
  // render-time consumer shares ONE live-scene derivation instead of hand-copying it).
  const currentScene = useCurrentLevelScene();

  // 🔍 DEBUG (2026-01-31): Log currentScene for circle debugging — guarded (fires on every render)
  if (DEBUG_SCENE_STATE) dlog('SceneState', '📊 [useSceneState] currentScene computed', {
    currentLevelId,
    hasScene: !!currentScene,
    entityCount: currentScene?.entities?.length || 0
  });

  // Create empty scene if needed - WITHOUT default layer "0"
  useEffect(() => {
    if (!currentLevelId) return;
    const scene = getLevelScene(currentLevelId);
    if (!scene) {
      // 🔺 FIXED: Don't create default layer "0" until DXF is loaded
      // 🏢 ADR-118: Use centralized EMPTY_BOUNDS for empty scene
      const emptyScene = {
        entities: [],
        layersById: {},
        bounds: { ...EMPTY_BOUNDS },
        units: 'mm' as const
      };

      setLevelScene(currentLevelId, emptyScene);
    }
  }, [currentLevelId, getLevelScene, setLevelScene]);

  // Entity creation handler
  const onEntityCreated = useCallback((entity: AnySceneEntity) => {
    if (currentLevelId && currentScene) {
      // ADR-358 Phase 9D-5a — id-only WRITE: ensure entity carries a stable `layerId`.
      // Legacy `entity.layer` name assignment dropped; downstream readers resolve display
      // name via `resolveEntityLayerName(entity)` (LayerStore id-first lookup).
      if (!entity.layerId) {
        const defaultLayer = getLayer(DXF_DEFAULT_LAYER);
        if (defaultLayer) {
          entity.layerId = defaultLayer.id;
        }
      }

      const newScene = { ...currentScene, entities: [...currentScene.entities, entity] };
      setLevelScene(currentLevelId, newScene);
    }
  }, [currentLevelId, currentScene, setLevelScene]);

  const handleSceneChange = useCallback((scene: SceneModel) => {
    if (currentLevelId) {
      setLevelScene(currentLevelId, scene);
    }
  }, [currentLevelId, setLevelScene]);

  /**
   * 🛡️ ADR-714 §2.9 — η ταυτότητα εγγράφου μιας εισαγωγής, ανοιχτή ως στόχος του auto-save.
   *
   * - Φέρει FileRecord (οδηγός · «Enhanced Import») ⇒ αυτό, δηλωμένο για το επίπεδο-στόχο (ADR-913).
   * - Δεν φέρει ⇒ **νέο** έγγραφο (enterprise id, N.6) μέσω του στόχου γέννησης· ποτέ το αρχείο
   *   του επιπέδου. `null` όταν δεν ορίζεται κάτοχος — ο καλών αρνείται (fail-closed).
   */
  const openImportDocument = useCallback((
    file: File,
    targetLevelId: string,
    targetLevel: Level | undefined,
    saveContext: DxfSaveContext | undefined,
    fileRecordId: string | undefined,
  ): string | null => {
    const existingFileId = fileRecordId ?? saveContext?.fileRecordId;
    if (existingFileId) {
      // CAS «πηγή σκηνής»: από εδώ η σκηνή του επιπέδου προέρχεται από ΑΥΤΟ το έγγραφο.
      levelsSystem.declareLevelSceneSource?.(targetLevelId, existingFileId);
      levelsSystem.setCurrentFileName?.(file.name);
      // ADR-913 — δηλώνεται ΚΑΙ το επίπεδο-στόχος: όσο το link εκκρεμεί, ο loader δεν
      // ανοίγει άλλον στόχο πάνω από τον στόχο αυτής της εισαγωγής.
      levelsSystem.setFileRecordId?.(existingFileId, targetLevelId);
      // 🏢 ADR-240: Inject save context from Wizard (entityType/floorId/purpose)
      levelsSystem.setSaveContext?.(saveContext ?? null);
      return existingFileId;
    }
    const port: ImportDocumentPort = {
      markFileTargetUnborn: (id, ctx) => levelsSystem.markFileTargetUnborn?.(id, ctx),
      setSaveContext: (ctx) => levelsSystem.setSaveContext?.(ctx),
      setCurrentFileName: (name) => levelsSystem.setCurrentFileName?.(name),
      setFileRecordId: (id, forLevelId) => levelsSystem.setFileRecordId?.(id, forLevelId),
    };
    // Το `levels` closure μπορεί να μην έχει ακόμη επίπεδο που μόλις γεννήθηκε: τότε η δέσμευση
    // προκύπτει από τη δήλωση της ίδιας της εισαγωγής.
    const level: DrawingBearingLevel = targetLevel ?? {
      id: targetLevelId,
      name: file.name,
      floorId: saveContext?.floorId,
      buildingId: saveContext?.buildingId,
      projectId: saveContext?.projectId,
    };
    const companyId = targetLevel?.companyId ?? saveContext?.companyId ?? user?.companyId;
    const opened = openImportDocumentTarget(port, level, companyId, { fileId: generateFileId(), fileName: file.name });
    if (opened) levelsSystem.declareLevelSceneSource?.(targetLevelId, opened);
    return opened;
  }, [levelsSystem, user?.companyId]);

  // File import handler
  const handleFileImport = useCallback(async (file: File, fileRecordId?: string, saveContext?: DxfSaveContext, targetLevelIdOverride?: string) => {
    // ADR-420 — when the wizard resolves the level owning the selected floor it
    // passes it explicitly; honour that over the (possibly stale) active level so
    // the imported scene is written to the correct floor, never another one.
    let targetLevelId = targetLevelIdOverride ?? currentLevelId;
    
    // If no level is selected, use the first available level or create one
    if (!targetLevelId) {
      dwarn('SceneState', 'No level selected for import. Checking available levels...');
      
      // First check if we have any levels available
      const availableLevels = levels;
      if (availableLevels && availableLevels.length > 0) {
        targetLevelId = availableLevels[0].id;

        // Auto-select this level
        setCurrentLevel?.(targetLevelId);
      } else {
        dwarn('SceneState', 'No levels available. Creating default level...');
        try {
          // Try to create a default level if none exists
          const levelId = await addLevel?.('Ισόγειο', true);
          if (levelId) {
            targetLevelId = levelId;

          } else {
            // If we can't create a level, use fallback
            targetLevelId = 'default';
            dwarn('SceneState', '⚠️ Using fallback level ID: default');
          }
        } catch (error) {
          derr('SceneState', '❌ Failed to create default level:', error);
          targetLevelId = 'default';
          dwarn('SceneState', '⚠️ Using fallback level ID: default');
        }
      }
    }

    try {
      const targetLevel = levels.find((l) => l.id === targetLevelId);
      // 🛡️ ADR-714 §2.9 — Η ΤΑΥΤΟΤΗΤΑ ΕΓΓΡΑΦΟΥ ΤΗΣ ΕΙΣΑΓΩΓΗΣ, ΠΑΝΤΑ ΡΗΤΗ.
      // Πριν, εισαγωγή χωρίς FileRecord κληρονομούσε σιωπηλά το αρχείο του επιπέδου και το
      // auto-save το υπεργράφε (περιστατικό 2026-11-29: «1ος Όροφος» 57 οντότητες → 7).
      const documentFileId = openImportDocument(file, targetLevelId, targetLevel, saveContext, fileRecordId);
      if (!documentFileId) {
        notifications.error(t('callbacks.importNoDocumentOwner'), { duration: 8000 });
        return;
      }
      // Υπαρκτό FileRecord (οδηγός · «Enhanced Import») ⇒ σύνδεση ΤΩΡΑ, ώστε η σκηνή να επιβιώσει
      // σε hard-refresh (ADR-526 Φ5a). Νέο έγγραφο ⇒ τη σύνδεση την κάνει η πρώτη αποθήκευση
      // (`onSceneSaved`), γιατί η `PATCH /api/dxf-levels` απαιτεί υπαρκτό αρχείο. Και στις δύο
      // περιπτώσεις η προηγούμενη έκδοση αρχειοθετείται μόνο ΜΕΤΑ από επιτυχές link.
      const resolvedFileRecordId = fileRecordId ?? saveContext?.fileRecordId;
      const linkSceneFileToLevel = (): void => {
        if (resolvedFileRecordId) void levelsSystem.linkSceneToLevel?.(targetLevelId, resolvedFileRecordId, file.name);
      };

      // 🛡️ ADR-635 Φ C.16 — ο ΣΤΟΧΟΣ αυτής της εισαγωγής, δηλωμένος ΡΗΤΑ, ώστε τα
      // per-entity first-saves να γράψουν στον σωστό όροφο ανεξάρτητα από το τι είναι
      // «ενεργό» όταν τρέξουν οι listeners. Υπολογίζεται ΕΔΩ, ΠΡΙΝ από κάθε `await`:
      // μετά το await, ο ενεργός όροφος μπορεί να έχει προσπεράσει (React re-render +
      // effect), ενώ ο στόχος μας δεν αλλάζει. Ένας υπολογισμός για ΚΑΙ τα δύο branches
      // (.tek + DXF) — N.18, όχι δίδυμα.
      //
      // Προτεραιότητα `saveContext` πρώτα (αντίθετα από το `DxfViewerTopBar`, που τιμά
      // το durable `Level.floorId`): εδώ το `saveContext` είναι ΟΡΙΣΜΑ αυτής της κλήσης —
      // η δήλωση του wizard για ΑΥΤΗ την εισαγωγή, άρα το φρεσκότερο. Το `levels` closure
      // μπορεί να ΜΗΝ περιέχει ακόμα ένα level που μόλις έφτιαξε το
      // `findOrCreateLevelForFloor` (level-panel-hooks) — γι' αυτό είναι fallback.
      // ADR-714 §2.9 — `floorplanId` = το έγγραφο ΑΥΤΗΣ της εισαγωγής, ποτέ το παλιό `sceneFileId`.
      const importTargetScope = {
        levelId: targetLevelId,
        floorId: saveContext?.floorId ?? targetLevel?.floorId ?? null,
        floorplanId: documentFileId,
      };

      // 🛡️ ADR-635 Φ C.17 — Η ΜΙΑ πόρτα εισαγωγής (setLevelScene → emit → capture → link →
      // fit), ΜΑΖΙ με το layer-identity reconcile που εμποδίζει τα per-entity persisted
      // entities να ορφανιάσουν σε κάθε re-import (117 γραμμοσκιάσεις, 2026-07-20).
      // Η σειρά των βημάτων είναι συμβόλαιο — ζει στο module, κλειδωμένη με test.
      const commitImported = (imported: SceneModel): void => commitImportedScene(imported, {
        targetLevelId,
        scope: importTargetScope,
        getLevelScene,
        setLevelScene,
        linkSceneFileToLevel,
      });


      // ADR-526 — Tekton .tek → ίδιο pipeline (level-resolution έγινε ήδη παραπάνω).
      // Φορτώνει τη σκηνή· οι σκάλες (BIM) κάνουν first-save μέσω StairPersistenceHost,
      // ενώ τα 2Δ primitives (Φ5a: line/arc/circle) ζουν ΜΟΝΟ στο scene blob (DXF-style).
      if (isTekFileName(file.name)) {
        const result = await importTekFile(file, targetLevelId);
        if (!result.success || !result.scene) {
          notifications.error(result.error ?? t('callbacks.tekImportFailed'), { duration: 6000 });
          return;
        }
        if (result.warnings.length > 0) {
          notifications.warning(result.warnings.join('\n'), { duration: 5000 });
        }
        commitImported(result.scene);
        return;
      }

      // ADR-716 Φ5 — Η επιλογή του wizard ήταν ΕΔΩ όλη την ώρα (`saveContext.userDrawingUnits`,
      // ADR-368) και δεν έφτανε ποτέ στην κλίμακα. Τώρα οδηγεί το σκαλί 0 «explicit» της σκάλας
      // τεκμηρίων ⇒ η γεωμετρία ψήνεται σε mm με τη ΣΩΣΤΗ πηγαία μονάδα, μία φορά, μόνιμα.
      const scene = await importDxfFile(file, saveContext?.userDrawingUnits);
      if (scene) {
        commitImported(scene);
      } else {
        derr('SceneState', '❌ DXF import returned null scene');
        // N.11 — καμία καρφωτή συμβολοσειρά· ΚΑΙ το «check the file format» έφυγε επίτηδες:
        // ήταν λάθος συμβουλή στις δύο από τις τρεις αιτίες αποτυχίας (ADR-635 Φ C.23). Τη
        // διάγνωση την κουβαλά πλέον το ίδιο το `importError`.
        const errorMessage = importError
          ? t('callbacks.dxfImportFailedWithReason', { reason: importError })
          : t('callbacks.dxfImportFailed');
        notifications.error(errorMessage, {
          duration: 6000,
          actions: [{
            label: t('callbacks.copy'),
            onClick: async () => {
              const success = await copyErrorMessage(errorMessage);
              if (success) notifications.success(t('callbacks.copiedToClipboard'), { duration: 2000 });
            }
          }]
        });
      }
    } catch (error) {
      derr('SceneState', '⛔ Error importing DXF file:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const fullMessage = `Error importing DXF file: ${errorMessage}`;
      notifications.error(fullMessage, {
        duration: 6000,
        actions: [{
          label: t('callbacks.copy'),
          onClick: async () => {
            const success = await copyImportError(fullMessage);
            if (success) notifications.success(t('callbacks.copiedToClipboard'), { duration: 2000 });
          }
        }]
      });
    }
  }, [currentLevelId, importDxfFile, setLevelScene, addLevel, levels, setCurrentLevel, levelsSystem, openImportDocument, copyErrorMessage, copyImportError, notifications, importError, t]);

  return {
    currentScene,
    currentLevelId,
    onEntityCreated,
    handleSceneChange,
    handleFileImport
  };
}