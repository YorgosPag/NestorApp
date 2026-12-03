/**
 * ADR-366 §B.4 — **η τελική απόδοση ως ξεχωριστή συνεδρία** («Picture Viewer» του Cinema 4D · «Render» του Revit):
 * δικός της renderer εκτός οθόνης, δικό της αντίγραφο κάμερας, δικός της βρόχος. Το viewport δεν αγγίζεται.
 *
 * 🔴 Ως 2026-12-03 η τελική απόδοση έτρεχε μέσα στον ζωντανό renderer του viewport, και από αυτό έβγαιναν τέσσερα
 * σφάλματα:
 *   1. **Λάθος ανάλυση**: ζητήθηκε 1920×1080 και σώθηκε το μέγεθος του καμβά (1555×697). Το `resolutionW/H` έφτανε
 *      μόνο στο όνομα του αρχείου.
 *   2. **Διαφανής «επιτυχία»**: χάθηκε το WebGL context (`Context Lost`), ο μετρητής δειγμάτων συνέχισε στη JS, και
 *      μια εικόνα με όλα τα pixels `0,0,0,0` ανέβηκε στο έργο ως πετυχημένη.
 *   3. **Ορφανή πρόοδος**: η κίνηση της κάμερας καλούσε `cancel()` και όχι `cancelFinal()` ⇒ η μπάρα έμενε για πάντα.
 *   4. **Tiles σταθερά 3×3**, όποια κι αν ήταν η ανάλυση.
 *
 * Τώρα: η ανάλυση είναι ο buffer **αυτού** του renderer (και επαληθεύεται, γιατί ο browser σμικρύνει σιωπηλά). Η
 * απώλεια context **ακούγεται** (`webglcontextlost`) και ξαναελέγχεται πριν από την εξαγωγή. Η κάμερα του viewport
 * είναι ελεύθερη, αφού η συνεδρία αποδίδει το δικό της αντίγραφο. Τα tiles βγαίνουν από το μέγεθος της εικόνας.
 */

import * as THREE from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import { createModuleLogger } from '@/lib/telemetry';
import { createOffscreenCaptureRenderer } from '../scene/scene-setup';
import { cloneCameraForCapture } from '../scene/capture-camera';
import { loadPathTracerScene } from './path-tracer-scene';

const logger = createModuleLogger('final-render-session');

/**
 * Μέγιστη πλευρά tile σε pixels. Κάθε `renderSample()` στέλνει **ένα** tile στη GPU. Ο Windows TDR σκοτώνει το context
 * όταν μία υποβολή ξεπεράσει ~2″, οπότε ένα φραγμένο εμβαδό ανά υποβολή κρατά και τον αδύναμο GPU κάτω από το όριο.
 * Αντίστοιχο του tile size του Cycles/V-Ray στη GPU.
 */
export const FINAL_RENDER_TILE_EDGE_PX = 512;

/** Γιατί δεν βγήκε εικόνα — με όνομα, ώστε η οθόνη να λέει τι να δοκιμάσει ο άνθρωπος. */
export type FinalRenderFailure =
  | 'camera-unsupported'
  | 'resolution-unsupported'
  | 'scene-load-failed'
  | 'gpu-context-lost'
  | 'render-error';

export interface FinalRenderSessionSpec {
  readonly scene: THREE.Scene;
  /** Η ζωντανή κάμερα· η συνεδρία αποδίδει **αντίγραφο**, άρα ο χρήστης μπορεί να κινείται. */
  readonly camera: THREE.Camera;
  /** Η equirect πηγή του περιβάλλοντος (`EnvmapGenerator.pathTraceEnvironment`). */
  readonly pathTraceEnvironment: THREE.Texture | null;
  readonly width: number;
  readonly height: number;
  readonly samples: number;
}

export interface FinalRenderSessionCallbacks {
  readonly onProgress: (pct: number) => void;
  /** Ο καμβάς κρατά την τελική εικόνα (`preserveDrawingBuffer`). Η συνεδρία καθαρίζει **μόλις** το promise κλείσει. */
  readonly onRendered: (canvas: HTMLCanvasElement) => Promise<void>;
  readonly onFailed: (reason: FinalRenderFailure) => void;
}

/** Πλέγμα tiles ώστε καμία πλευρά tile να μην ξεπερνά το {@link FINAL_RENDER_TILE_EDGE_PX}. */
export function finalRenderTileGrid(width: number, height: number): { readonly x: number; readonly y: number } {
  return {
    x: Math.max(1, Math.ceil(width / FINAL_RENDER_TILE_EDGE_PX)),
    y: Math.max(1, Math.ceil(height / FINAL_RENDER_TILE_EDGE_PX)),
  };
}

/** Βγήκε ο buffer **ακριβώς** όσο ζητήθηκε; Ο browser σμικρύνει σιωπηλά πάνω από τα όρια της GPU. */
function rendererHoldsResolution(renderer: THREE.WebGLRenderer, width: number, height: number): boolean {
  if (Math.max(width, height) > renderer.capabilities.maxTextureSize) return false;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  return size.x === width && size.y === height;
}

export class FinalRenderSession {
  private finished = false;
  private frame = 0;
  private renderer: THREE.WebGLRenderer | null = null;
  private pathTracer: WebGLPathTracer | null = null;

  private constructor(
    private readonly spec: FinalRenderSessionSpec,
    private readonly callbacks: FinalRenderSessionCallbacks,
  ) {}

  /** Ξεκινά αμέσως. Δεν πετά ποτέ: κάθε αιτία αποτυχίας φτάνει στο `onFailed`. */
  static start(spec: FinalRenderSessionSpec, callbacks: FinalRenderSessionCallbacks): FinalRenderSession {
    const session = new FinalRenderSession(spec, callbacks);
    session.boot();
    return session;
  }

  /** Ακύρωση από τον άνθρωπο — σιωπηλή (ο ίδιος την ζήτησε), ταυτοδύναμη. */
  cancel(): void {
    if (this.finished) return;
    this.finished = true;
    this.teardown();
  }

  private boot(): void {
    const { width, height } = this.spec;
    const camera = cloneCameraForCapture(this.spec.camera, width, height);
    if (!(camera instanceof THREE.PerspectiveCamera)) return this.fail('camera-unsupported');

    const renderer = createOffscreenCaptureRenderer(width, height);
    this.renderer = renderer;
    renderer.domElement.addEventListener('webglcontextlost', this.onContextLost, false);
    if (!rendererHoldsResolution(renderer, width, height)) return this.fail('resolution-unsupported');

    const pathTracer = new WebGLPathTracer(renderer);
    this.pathTracer = pathTracer;
    // Εκτός οθόνης δεν υπάρχει μετάβαση raster→path-trace να ομαλοποιηθεί: κάθε δείγμα πάει κατευθείαν στον καμβά.
    pathTracer.renderDelay = 0;
    pathTracer.fadeDuration = 0;
    pathTracer.minSamples = 1;
    pathTracer.renderScale = 1;
    const grid = finalRenderTileGrid(width, height);
    pathTracer.tiles.set(grid.x, grid.y);
    try {
      loadPathTracerScene(pathTracer, this.spec.scene, camera, this.spec.pathTraceEnvironment);
    } catch (err) {
      return this.fail('scene-load-failed', err);
    }
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly onContextLost = (): void => this.fail('gpu-context-lost');

  private readonly tick = (): void => {
    const pathTracer = this.pathTracer;
    if (this.finished || !pathTracer) return;
    try {
      pathTracer.renderSample();
    } catch (err) {
      return this.fail('render-error', err);
    }
    if (this.contextLost()) return this.fail('gpu-context-lost');
    const samples = pathTracer.samples;
    this.callbacks.onProgress(Math.min(100, Math.round((samples / this.spec.samples) * 100)));
    if (samples >= this.spec.samples) return this.complete();
    this.frame = requestAnimationFrame(this.tick);
  };

  private contextLost(): boolean {
    return this.renderer?.getContext().isContextLost() ?? true;
  }

  private complete(): void {
    const canvas = this.renderer?.domElement;
    // Belt-and-suspenders: το event μπορεί να μην έχει ακόμη παραδοθεί — ποτέ εξαγωγή από χαμένο context.
    if (!canvas || this.contextLost()) return this.fail('gpu-context-lost');
    this.finished = true;
    if (this.frame) cancelAnimationFrame(this.frame);
    void this.callbacks.onRendered(canvas)
      .catch((err: unknown) => logger.error('Final render output step threw', { error: String(err) }))
      .finally(() => this.teardown());
  }

  private fail(reason: FinalRenderFailure, err?: unknown): void {
    if (this.finished) return;
    this.finished = true;
    logger.error('Final render failed', { reason, error: err === undefined ? undefined : String(err) });
    this.teardown();
    this.callbacks.onFailed(reason);
  }

  /** Ελευθερώνει τη GPU **αμέσως** — ένας ξεχασμένος context μετρά στο όριο των ~16 του browser. */
  private teardown(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    const renderer = this.renderer;
    if (!renderer) return;
    renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost, false);
    // three-gpu-pathtracer 0.0.21: το `dispose()` αγγίζει το ανύπαρκτο `_renderQuad` και πετά· οι πόροι του
    // ελευθερώνονται ούτως ή άλλως με το `forceContextLoss` παρακάτω.
    try { this.pathTracer?.dispose(); } catch { /* γνωστό σφάλμα της βιβλιοθήκης — βλ. παραπάνω */ }
    const alreadyLost = renderer.getContext().isContextLost();
    renderer.dispose();
    if (!alreadyLost) renderer.forceContextLoss();
    this.pathTracer = null;
    this.renderer = null;
  }
}
