// ============================================================================
// START FINAL RENDER — path-traced final render + output writer wiring.
// Extracted from ThreeJsSceneManager (ADR-366 Phase 4.5) to keep the manager
// class under the 500-line cap. Pure orchestrator: no class state, no React.
// ADR-957 §3.10 — the output goes to the project through the ONE file pipeline.
// ============================================================================

import type { PathTracerRenderer } from '../render/PathTracerRenderer';
import type { FinalRenderConfig } from '../stores/ViewMode3DStore';
import { writeRenderOutput } from '../render/render-output-writer';
import type { FinalRenderOutcome } from '../render/render-output-notice';
import type { ProjectRenderTarget } from '../animation/render-project-file';

/** Σε ποιο έργο και από ποιον — `null` όταν ο λογαριασμός δεν έχει εταιρεία (ο writer το λέει με όνομα). */
export type FinalRenderTarget = ProjectRenderTarget | null;

export type FinalRenderResult = FinalRenderOutcome;

export function startFinalRender(
  pathTracer: PathTracerRenderer,
  canvas: HTMLCanvasElement,
  config: FinalRenderConfig,
  target: FinalRenderTarget,
  onProgress: (pct: number) => void,
  onComplete: (result: FinalRenderResult) => void,
): void {
  pathTracer.cancel();
  pathTracer.invalidateScene();
  pathTracer.startFinal(config, {
    onProgress,
    onComplete: () => {
      // Ο writer δεν πετά: κάθε αιτία αποτυχίας επιστρέφει ως τιμή.
      void writeRenderOutput(
        canvas,
        {
          format: config.format,
          destDisk: config.destDisk,
          destProject: config.destProject,
          resolutionW: config.resolutionW,
          resolutionH: config.resolutionH,
        },
        target,
      ).then(onComplete);
    },
    // ADR-366 §B.4 — ήταν σιωπηλό `return`: η πρόοδος έμενε για πάντα στο 0/N.
    onFailed: () => onComplete({ kind: 'render-failed' }),
  });
}
