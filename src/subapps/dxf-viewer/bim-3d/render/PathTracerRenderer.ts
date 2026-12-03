import * as THREE from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import type { FinalRenderConfig } from '../stores/ViewMode3DStore';

const PREVIEW_MAX_SAMPLES = 256;

/** ADR-366 §B.4 — the final render's callbacks: progress, success, and failure (never silent). */
export interface FinalRenderCallbacks {
  readonly onProgress: (pct: number) => void;
  readonly onComplete: () => void;
  /** The path tracer could not start (or threw mid-render) — the render is over, nothing to save. */
  readonly onFailed: () => void;
}

/**
 * Wraps three-gpu-pathtracer for idle-triggered preview path tracing.
 * Phase 5C: preview only (silent, no UI). Phase 6 adds the final-render dialog.
 *
 * Lifecycle:
 *   idle ≥800ms → start() → renderSample() per RAF frame until maxSamples
 *   camera moves → cancel() → RAF falls back to ssaoModulator.render()
 */
export class PathTracerRenderer {
  private readonly pathTracer: WebGLPathTracer;
  private readonly scene: THREE.Scene;
  private readonly getCamera: () => THREE.Camera;
  /** The equirect env source for path tracing (`EnvmapGenerator.pathTraceEnvironment`). */
  private readonly getEnvironment: () => THREE.Texture | null;
  private _isActive = false;
  private _isFinalMode = false;
  private _finalMaxSamples = 256;
  private _final: FinalRenderCallbacks | null = null;
  private sceneNeedsUpdate = true;

  get isActive(): boolean { return this._isActive; }
  get isFinalMode(): boolean { return this._isFinalMode; }

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    getCamera: () => THREE.Camera,
    getEnvironment: () => THREE.Texture | null,
  ) {
    this.scene = scene;
    this.getCamera = getCamera;
    this.getEnvironment = getEnvironment;
    this.pathTracer = new WebGLPathTracer(renderer);
    this.pathTracer.renderScale = 1;
    this.pathTracer.minSamples = 1;
  }

  /** Call after scene geometry changes so BVH rebuilds on next start(). */
  invalidateScene(): void {
    this.sceneNeedsUpdate = true;
  }

  /**
   * The ONE `setScene` path. three-gpu-pathtracer importance-samples `scene.environment` from CPU
   * pixels, but the scene holds a GPU-only PMREM (rasteriser IBL) ⇒ it threw `reading '0'` and every
   * path-trace aborted. Hand it the equirect SOURCE for the call, then restore the PMREM.
   */
  private loadScene(camera: THREE.PerspectiveCamera): void {
    const rasterEnvironment = this.scene.environment;
    this.scene.environment = this.getEnvironment();
    try {
      this.pathTracer.setScene(this.scene, camera);
      this.sceneNeedsUpdate = false;
    } finally {
      this.scene.environment = rasterEnvironment;
    }
  }

  start(): void {
    const camera = this.getCamera();
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    // Note: callers (ThreeJsSceneManager.onIdle) guard for BIM mesh existence before
    // calling start(). scene.traverse() here would give false-positives from SectionBox
    // sphere handles (always in scene, visible=false). Guard is in the caller.
    try {
      if (this.sceneNeedsUpdate) this.loadScene(camera);
      // setCamera also resets samples so accumulation restarts at new view
      else this.pathTracer.setCamera(camera);
    } catch (err) {
      // Preview is an optional refinement — the raster frame stays; say why, never swallow.
      console.error('[3D] path-trace preview could not start:', err);
      return;
    }
    this._isActive = true;
  }

  cancel(): void {
    this._isActive = false;
  }

  renderSample(): void {
    if (!this._isActive) return;
    // Abort if user switched to ortho while path tracer was active
    if (!(this.getCamera() instanceof THREE.PerspectiveCamera)) {
      this._isActive = false;
      this._isFinalMode = false;
      return;
    }
    if (!this._isFinalMode) {
      this.pathTracer.renderSample();
      if (this.pathTracer.samples >= PREVIEW_MAX_SAMPLES) this._isActive = false;
      return;
    }
    try {
      this.pathTracer.renderSample();
    } catch (err) {
      this.failFinal(err);
      return;
    }
    this.reportFinalProgress(this.pathTracer.samples);
  }

  private reportFinalProgress(samples: number): void {
    const final = this._final;
    final?.onProgress(Math.min(100, Math.round((samples / this._finalMaxSamples) * 100)));
    if (samples < this._finalMaxSamples) return;
    this.endFinal();
    final?.onComplete();
  }

  /**
   * Starts the final render. Never fails silently: a path tracer that cannot load the scene
   * (or a non-perspective view) ends the render through `onFailed`.
   */
  startFinal(config: FinalRenderConfig, callbacks: FinalRenderCallbacks): void {
    const camera = this.getCamera();
    this._finalMaxSamples = config.presetSPP;
    this._final = callbacks;
    this._isFinalMode = true;
    if (!(camera instanceof THREE.PerspectiveCamera)) {
      this.failFinal(new Error('final render requires a perspective camera'));
      return;
    }
    try {
      this.loadScene(camera);
    } catch (err) {
      this.failFinal(err);
      return;
    }
    this._isActive = true;
  }

  private failFinal(err: unknown): void {
    console.error('[3D] final path-trace failed:', err);
    const final = this._final;
    this.endFinal();
    final?.onFailed();
  }

  private endFinal(): void {
    this._isFinalMode = false;
    this._isActive = false;
    this._final = null;
  }

  cancelFinal(): void {
    this.endFinal();
  }

  dispose(): void {
    this._isActive = false;
    try { this.pathTracer.dispose(); } catch { /* ignore dispose errors */ }
  }
}
