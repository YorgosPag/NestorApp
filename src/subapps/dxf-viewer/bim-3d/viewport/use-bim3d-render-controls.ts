import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { ThreeJsSceneManager } from '../scene/ThreeJsSceneManager';
import type { FinalRenderResult, FinalRenderTarget } from '../scene/start-final-render';
import { useViewMode3DStore, type FinalRenderConfig } from '../stores/ViewMode3DStore';
import { renderOutputNotice } from '../render/render-output-notice';
import type { FirebaseAuthUser } from '@/auth/types/auth.types';
import { useNotifications } from '@/providers/NotificationProvider';

interface RenderControlsArgs {
  managerRef: React.MutableRefObject<ThreeJsSceneManager | null>;
  user: FirebaseAuthUser | null;
  projectId: string | null;
}

interface RenderControls {
  handleRenderConfirm: (config: FinalRenderConfig) => void;
  handleRenderCancel: () => void;
  handleCalibrateSample: () => void;
}

/**
 * ADR-957 §3.10 — σε ποιο έργο, από ποιον. Χωρίς εταιρεία ⇒ `null` (ο writer το λέει `company-missing`).
 * Ήταν `companyId ?? ''`: ένας κενός κάτοχος που θα έφτανε ως τους κανόνες για να αποτύχει εκεί, χωρίς όνομα.
 */
function renderTargetOf(user: FirebaseAuthUser, projectId: string): FinalRenderTarget {
  if (!user.companyId) return null;
  return {
    companyId: user.companyId,
    projectId,
    uploader: { userId: user.uid, displayName: user.displayName ?? undefined },
  };
}

/**
 * ADR-366 §B.4 / §B.6 — final-render control callbacks for BimViewport3D.
 *
 * Extracted from BimViewport3D.tsx (Google file-size SSoT, N.7.1): keeps the
 * viewport component a thin ADR-040 leaf while the render-pipeline wiring lives
 * here. No store subscriptions — pure imperative bridge to ThreeJsSceneManager.
 * ADR-957 §3.10 — το αποτέλεσμα γίνεται ΜΗΝΥΜΑ (ήταν `console.warn`).
 */
export function useBim3DRenderControls({ managerRef, user, projectId }: RenderControlsArgs): RenderControls {
  const { t, i18n } = useTranslation('bim3d');
  const notifications = useNotifications();

  const announce = useCallback((result: FinalRenderResult) => {
    const notice = renderOutputNotice(result, i18n.language);
    if (notice === null) return;
    const message = t(notice.key, notice.params);
    if (notice.level === 'success') notifications.success(message);
    else notifications.error(message);
  }, [t, i18n.language, notifications]);

  const handleRenderConfirm = useCallback((config: FinalRenderConfig) => {
    const manager = managerRef.current;
    if (!manager || !user || !projectId) return;
    const store = useViewMode3DStore.getState();
    store.startFinalRender(config);
    manager.startFinalRender({
      config,
      target: renderTargetOf(user, projectId),
      // ADR-366 §B.4 — ο τίτλος του αρχείου στο έργο (ήταν «Φωτογραφίες purposes.photo»).
      title: t('render.output.title', { width: config.resolutionW, height: config.resolutionH }),
      onProgress: (pct) => store.updateFinalRenderProgress(pct),
      onComplete: (result) => {
        store.completeFinalRender();
        announce(result);
      },
    });
  }, [managerRef, user, projectId, announce, t]);

  const handleRenderCancel = useCallback(() => {
    managerRef.current?.cancelFinalRender();
    useViewMode3DStore.getState().completeFinalRender();
  }, [managerRef]);

  const handleCalibrateSample = useCallback(() => {
    // No-op: GPU calibration uses its own timed loop inside render-cost-estimator.
    // PathTracerRenderer.renderSample() is only called from the RAF loop.
    // We use performance.now() inside calibrateGpu with a lightweight JS loop.
  }, []);

  return { handleRenderConfirm, handleRenderCancel, handleCalibrateSample };
}
