import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import type { LightPreset } from './lighting-presets';
import type { BackgroundMode } from '../../config/bim-visual-style';
import { resolveDxfCanvasBackgroundHex, resolveDxfCanvasGradientStops } from '../../config/color-config';
import { buildStudioBackgroundTexture } from './studio-background-texture';
import { clamp01 } from '../../utils/scalar-math';

const ENV_WIDTH = 512;
const ENV_HEIGHT = 256;
const BLEND_ZONE = 0.2;

export class EnvmapGenerator {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private currentEnvmap: THREE.Texture | null = null;
  /**
   * ADR-366 §B.4 — the equirect SOURCE (CPU pixels in `image.data`) the current PMREM was built from.
   * The rasteriser lights with the PMREM; the path tracer CANNOT (it importance-samples the env from CPU
   * pixels, and a PMREM lives only on the GPU ⇒ `setScene` threw and every path-trace silently aborted).
   */
  private equirectSource: THREE.Texture | null = null;
  private currentBackground: THREE.Texture | null = null;
  private hdriActive = false;
  /** ADR-446 §2 — visible-background mode. `scene.background` is resolved from this. */
  private backgroundMode: BackgroundMode = 'environment';
  /** ADR-446 §2.1 — cached studio gradient backdrop + the base+stops key it was built for. */
  private studioBackground: THREE.DataTexture | null = null;
  private studioBackgroundKey = '';

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileCubemapShader();
  }

  updateForPreset(preset: LightPreset): void {
    this.applyGradientFallback(preset);
  }

  /**
   * ADR-446 §2 — switch the VISIBLE background between the lighting environment and
   * a flat dark colour, WITHOUT touching `scene.environment` (so PBR faces keep
   * their IBL lighting/reflections in either mode). Sole writer of `scene.background`
   * alongside the section-stencil save/restore.
   */
  setBackgroundMode(mode: BackgroundMode): void {
    this.backgroundMode = mode;
    this.applyBackground();
  }

  /** Resolve `scene.background` from the current mode + last env-derived source. */
  private applyBackground(): void {
    if (this.backgroundMode === 'dark') {
      // FULL SSoT — the SAME `--canvas-background-dxf` token the 2D canvas uses (solid «σαν 2Δ»).
      this.scene.background = new THREE.Color(resolveDxfCanvasBackgroundHex());
      return;
    }
    // environment: the loaded HDRI backdrop if any, else the Cinema 4D-style studio gradient
    // built AROUND the SAME 2D-canvas base colour (ADR-446 §2.1) — screen-fixed, IBL untouched.
    this.scene.background = this.hdriActive && this.currentBackground
      ? this.currentBackground
      : this.ensureStudioBackground();
  }

  /**
   * Lazy + theme-aware studio gradient backdrop. Rebuilt when the 2D base colour OR the
   * explicit per-theme gradient stops change (so switching to/from Cinema 4D repaints). The
   * exact stops (Cinema 4D `#5B5B5B`→`#868686`) drive a pure 2-stop linear gradient; absent
   * stops fall back to the symmetric base±delta look. ADR-446 §2.1.
   */
  private ensureStudioBackground(): THREE.Texture {
    const baseHex = resolveDxfCanvasBackgroundHex();
    const stops = resolveDxfCanvasGradientStops();
    const key = `${baseHex}|${stops?.top ?? ''}|${stops?.bottom ?? ''}`;
    if (!this.studioBackground || this.studioBackgroundKey !== key) {
      this.studioBackground?.dispose();
      this.studioBackground = buildStudioBackgroundTexture(baseHex, stops);
      this.studioBackgroundKey = key;
    }
    return this.studioBackground;
  }

  /**
   * ADR-366 §B.4 — the environment the PATH TRACER must be given in place of `scene.environment`
   * (the equirect source of the current PMREM). `null` ⇒ no environment yet (unlit by IBL).
   */
  get pathTraceEnvironment(): THREE.Texture | null {
    return this.equirectSource;
  }

  applyGradientFallback(preset: LightPreset): void {
    if (this.hdriActive) return;
    this.installEnvironment(this.buildGradientEquirect(preset));
    this.applyBackground();
  }

  /**
   * ADR-687 — set `scene.environment` from an arbitrary equirect source (e.g. the procedural
   * HDR studio env of the Material Editor preview) WITHOUT touching the visible background or
   * the HDRI/gradient state. Ownership of the equirect passes here (disposed when replaced).
   */
  applyEquirectEnvironment(equirect: THREE.Texture): void {
    this.installEnvironment(equirect);
  }

  /**
   * The ONE writer of `scene.environment`: PMREM for the rasteriser + its equirect source kept for
   * the path tracer ({@link pathTraceEnvironment}). The previous pair is disposed — except a source
   * that is still the visible HDRI backdrop (`currentBackground`, owned by {@link loadHdri}).
   */
  private installEnvironment(equirect: THREE.Texture): void {
    const prevEnv = this.currentEnvmap;
    const prevSource = this.equirectSource;
    this.currentEnvmap = this.pmremGenerator.fromEquirectangular(equirect).texture;
    this.equirectSource = equirect;
    this.scene.environment = this.currentEnvmap;
    prevEnv?.dispose();
    if (prevSource && prevSource !== this.currentBackground) prevSource.dispose();
  }

  async loadHdri(url: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const loader = new RGBELoader();
      loader.load(
        url,
        (hdrTexture) => {
          hdrTexture.mapping = THREE.EquirectangularReflectionMapping;
          const prevBg = this.currentBackground;
          this.currentBackground = hdrTexture;
          this.hdriActive = true;
          // The HDR is BOTH the visible backdrop and the path-trace env source (one texture, CPU data kept).
          this.installEnvironment(hdrTexture);
          this.applyBackground();
          prevBg?.dispose();
          resolve();
        },
        undefined,
        (error) => reject(error),
      );
    });
  }

  private buildGradientEquirect(preset: LightPreset): THREE.DataTexture {
    const skyColor = new THREE.Color(preset.skyColor);
    const groundColor = new THREE.Color(preset.groundColor);
    const data = new Uint8Array(ENV_WIDTH * ENV_HEIGHT * 4);
    const blendPx = Math.floor(BLEND_ZONE * ENV_HEIGHT);
    const horizonRow = Math.floor(ENV_HEIGHT / 2);

    for (let row = 0; row < ENV_HEIGHT; row++) {
      const distToHorizon = Math.abs(row - horizonRow);
      const blendT = clamp01((distToHorizon - blendPx * 0.5) / (blendPx * 0.5));
      // `DataTexture` έχει `flipY=false` + `EquirectangularReflectionMapping`: η κατεύθυνση
      // +Y (ζενίθ) αντιστοιχεί στο v≈1 → στις ΤΕΛΕΥΤΑΙΕΣ γραμμές (row→ENV_HEIGHT). Άρα το
      // πάνω ημισφαίριο = `row >= horizonRow`. (Πριν ήταν `row < horizonRow` → ανεστραμμένο:
      // ο ουρανός έμπαινε κάτω και το μπεζ έδαφος πάνω → ΟΛΕΣ οι οριζόντιες top επιφάνειες
      // φωτίζονταν μπεζ από το IBL όταν τις έβλεπες από πάνω. Giorgio fix 2026-06-19.)
      const isSky = row >= horizonRow;
      const base = isSky ? skyColor : groundColor;
      const other = isSky ? groundColor : skyColor;
      const r = base.r + (other.r - base.r) * (1 - blendT);
      const g = base.g + (other.g - base.g) * (1 - blendT);
      const b = base.b + (other.b - base.b) * (1 - blendT);

      for (let col = 0; col < ENV_WIDTH; col++) {
        const i = (row * ENV_WIDTH + col) * 4;
        data[i]     = Math.round(r * 255);
        data[i + 1] = Math.round(g * 255);
        data[i + 2] = Math.round(b * 255);
        data[i + 3] = 255;
      }
    }

    const dataTexture = new THREE.DataTexture(data, ENV_WIDTH, ENV_HEIGHT, THREE.RGBAFormat);
    dataTexture.mapping = THREE.EquirectangularReflectionMapping;
    dataTexture.needsUpdate = true;
    return dataTexture;
  }

  dispose(): void {
    this.currentEnvmap?.dispose();
    this.currentEnvmap = null;
    if (this.equirectSource !== this.currentBackground) this.equirectSource?.dispose();
    this.equirectSource = null;
    this.currentBackground?.dispose();
    this.currentBackground = null;
    this.studioBackground?.dispose();
    this.studioBackground = null;
    this.pmremGenerator.dispose();
  }
}
