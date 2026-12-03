import * as THREE from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import { loadPathTracerScene } from './path-tracer-scene';

const PREVIEW_MAX_SAMPLES = 256;

/**
 * Wraps three-gpu-pathtracer for idle-triggered **preview** path tracing in the live viewport (silent, no UI).
 *
 * Lifecycle:
 *   idle ≥800ms → start() → renderSample() per RAF frame until maxSamples
 *   camera moves → cancel() → RAF falls back to ssaoModulator.render()
 *
 * ADR-366 §B.4 (2026-12-03) — the FINAL render no longer lives here: it runs in its own offscreen
 * `FinalRenderSession` (own renderer, own camera copy, own loop). Sharing this object made a camera move
 * call `cancel()` on a final render and orphan its progress bar; that path no longer exists.
 */
export class PathTracerRenderer {
  private readonly pathTracer: WebGLPathTracer;
  private readonly scene: THREE.Scene;
  private readonly getCamera: () => THREE.Camera;
  /** The equirect env source for path tracing (`EnvmapGenerator.pathTraceEnvironment`). */
  private readonly getEnvironment: () => THREE.Texture | null;
  private _isActive = false;
  private sceneNeedsUpdate = true;

  get isActive(): boolean { return this._isActive; }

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

  start(): void {
    const camera = this.getCamera();
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    // Note: callers (ThreeJsSceneManager.onIdle) guard for BIM mesh existence before
    // calling start(). scene.traverse() here would give false-positives from SectionBox
    // sphere handles (always in scene, visible=false). Guard is in the caller.
    try {
      if (this.sceneNeedsUpdate) {
        loadPathTracerScene(this.pathTracer, this.scene, camera, this.getEnvironment());
        this.sceneNeedsUpdate = false;
      }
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
      return;
    }
    this.pathTracer.renderSample();
    if (this.pathTracer.samples >= PREVIEW_MAX_SAMPLES) this._isActive = false;
  }

  dispose(): void {
    this._isActive = false;
    try { this.pathTracer.dispose(); } catch { /* ignore dispose errors */ }
  }
}
