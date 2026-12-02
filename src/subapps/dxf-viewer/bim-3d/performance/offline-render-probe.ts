/**
 * offline-render-probe — ADR-366 §C.7 · ADR-957 §3.6
 *
 * «Is an offline (video) render running right now?»
 *
 * While the MP4 encoder drives the 3D canvas frame by frame, the viewport FPS
 * says nothing about interactive performance: it is the encoder's pace. The
 * 3D PerformanceCollector asks this probe on every tick and suspends ALL its
 * consumers while it answers true — the low-FPS prompt (false alarm), the
 * baseline + regression detector (poisoned samples) and the anonymous
 * telemetry batcher. Same semantics as Blender / Cinema 4D, where viewport
 * statistics are suspended during a final render, and as the hidden-tab rule
 * of `auto-submit-fps-threshold`.
 *
 * The truth is owned by the render queue (`RenderQueueStore.activeJobId`);
 * the queue wires the probe at module load, so the performance module never
 * imports the animation module (same pattern as `setTelemetryOptInProbe`).
 * Default = false: if the queue was never loaded, nothing can be rendering.
 */

type BooleanProbe = () => boolean;

const IDLE_PROBE: BooleanProbe = () => false;

let offlineRenderProbe: BooleanProbe = IDLE_PROBE;

/** Wired by RenderQueueStore at module load. `null` restores the idle default (tests). */
export function setOfflineRenderProbe(probe: BooleanProbe | null): void {
  offlineRenderProbe = probe ?? IDLE_PROBE;
}

export function isOfflineRenderActive(): boolean {
  return offlineRenderProbe();
}
