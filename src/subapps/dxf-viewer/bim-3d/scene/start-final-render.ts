// ============================================================================
// START FINAL RENDER — path-traced final render + output writer wiring.
// Extracted from ThreeJsSceneManager (ADR-366 Phase 4.5) to keep the manager
// class under the 500-line cap. Pure orchestrator: no class state, no React.
// ADR-957 §3.10 — the output goes to the project through the ONE file pipeline.
// ADR-366 §B.4 (2026-12-03) — the render runs in its own offscreen
// `FinalRenderSession` at the REQUESTED resolution, never in the live viewport.
// ============================================================================

import type * as THREE from 'three';
import type { PathTracerRenderer } from '../render/PathTracerRenderer';
import type { FinalRenderConfig } from '../stores/ViewMode3DStore';
import { writeRenderOutput } from '../render/render-output-writer';
import type { FinalRenderOutcome } from '../render/render-output-notice';
import { FinalRenderSession } from '../render/final-render-session';
import type { ProjectRenderTarget } from '../animation/render-project-file';

/** Σε ποιο έργο και από ποιον — `null` όταν ο λογαριασμός δεν έχει εταιρεία (ο writer το λέει με όνομα). */
export type FinalRenderTarget = ProjectRenderTarget | null;

export type FinalRenderResult = FinalRenderOutcome;

/** Ό,τι χρειάζεται η συνεδρία από τη ζωντανή σκηνή — διαβάζεται ΜΙΑ φορά, τη στιγμή της εκκίνησης. */
export interface FinalRenderSource {
  readonly previewTracer: PathTracerRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  readonly pathTraceEnvironment: THREE.Texture | null;
}

export interface FinalRenderRequest {
  readonly config: FinalRenderConfig;
  readonly target: FinalRenderTarget;
  /** Ο τίτλος του αρχείου στο έργο (ήδη μεταφρασμένος από τον καλούντα). */
  readonly title: string;
  readonly onProgress: (pct: number) => void;
  readonly onComplete: (result: FinalRenderResult) => void;
}

export function startFinalRender(source: FinalRenderSource, request: FinalRenderRequest): FinalRenderSession {
  const { config, target, title, onProgress, onComplete } = request;
  // Δύο path tracers ταυτόχρονα σε αδύναμη GPU = απώλεια context. Η προεπισκόπηση σταματά (και δεν ξαναρχίζει όσο
  // υπάρχει τελική απόδοση — `scene-idle-handlers`).
  source.previewTracer.cancel();
  return FinalRenderSession.start(
    {
      scene: source.scene,
      camera: source.camera,
      pathTraceEnvironment: source.pathTraceEnvironment,
      width: config.resolutionW,
      height: config.resolutionH,
      samples: config.presetSPP,
    },
    {
      onProgress,
      // Ο writer δεν πετά: κάθε αιτία αποτυχίας επιστρέφει ως τιμή.
      onRendered: (canvas) => writeRenderOutput(
        canvas,
        {
          format: config.format,
          destDisk: config.destDisk,
          destProject: config.destProject,
          resolutionW: config.resolutionW,
          resolutionH: config.resolutionH,
          title,
        },
        target,
      ).then(onComplete),
      onFailed: (reason) => onComplete({ kind: 'render-failed', reason }),
    },
  );
}
