declare module 'three-gpu-pathtracer' {
  import type { WebGLRenderer, Scene, PerspectiveCamera, Vector2 } from 'three';

  export class WebGLPathTracer {
    samples: number;
    /** Πλέγμα tiles ανά δείγμα (getter προς `PathTracingRenderer.tiles`, προεπιλογή 3×3) — `tiles.set(x, y)`. */
    readonly tiles: Vector2;
    renderScale: number;
    minSamples: number;
    renderDelay: number;
    fadeDuration: number;
    enablePathTracing: boolean;
    pausePathTracing: boolean;
    rasterizeScene: boolean;
    renderToCanvas: boolean;

    constructor(renderer: WebGLRenderer);
    setScene(scene: Scene, camera: PerspectiveCamera): void;
    setCamera(camera: PerspectiveCamera): void;
    renderSample(): void;
    reset(): void;
    dispose(): void;
  }
}
