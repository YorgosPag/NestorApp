// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/subapps/dxf-viewer/config/bim-visual-style.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:b127386a7347d80a67ae21f898b3f2d518f71b0b5808a9e5b55ddd993825b454

/**
 * ADR-446 — 3D Visual Style SSoT (Revit-grade «Visual Style»).
 *
 * A 3D BIM view's appearance is modelled as TWO independent axes — exactly like
 * Revit's «Graphic Display Options» (Model Display → Style + Show Edges):
 *
 *   FACES (όγκοι): none (wireframe) / consistent (επίπεδο unlit χρώμα) /
 *                  shaded (lit) / realistic (textured PBR) / hidden-line
 *                  (αδιαφανείς λευκές όψεις-occluder).
 *   EDGES (ακμές): none / visible (μόνο ορατές — occluded by faces) /
 *                  all (x-ray — φαίνονται και οι πίσω ακμές).
 *
 * The user picks a {@link VisualStylePreset} (Revit's named visual styles); each
 * preset resolves to a fixed `{faceMode, edgeMode}` pair. The preset is persisted
 * per-view on `BimRenderSettings.visualStyle` (the SSoT — see
 * `bim-render-settings-types.ts`), and the two render pipelines read the resolved
 * axes event-time:
 *   - FACES  → `MaterialCatalog3D` (the SOLE face-material factory).
 *   - EDGES  → `bim-three-edges.ts::attachEdgesProjection` (the SOLE edge-attach).
 *
 * This file is PURE data/types (no logic) — exempt from the 500-line/40-line
 * limits (N.7.1). It owns the preset↔axes mapping; nothing else duplicates it.
 */

/**
 * Revit named visual styles. `*-edges` variants add the model edge overlay on top
 * of the same face mode (Revit «Show Edges» checkbox folded into the preset list,
 * so a single dropdown covers every combination Giorgio asked for).
 */
export type VisualStylePreset =
  | 'wireframe'
  | 'hidden-line'
  | 'shaded'
  | 'shaded-edges'
  | 'consistent'
  | 'consistent-edges'
  | 'realistic'
  | 'realistic-edges';

/** All presets in ribbon-dropdown display order (Revit View Control Bar order). */
export const VISUAL_STYLE_PRESETS: readonly VisualStylePreset[] = [
  'wireframe',
  'hidden-line',
  'shaded',
  'shaded-edges',
  'consistent',
  'consistent-edges',
  'realistic',
  'realistic-edges',
] as const;

/**
 * Face render mode (όγκοι):
 *   - `none`        → faces hidden (material.visible=false) — pure wireframe.
 *   - `consistent`  → unlit flat colour (Revit «Consistent Colors») — orientation-
 *                     independent, no lighting.
 *   - `shaded`      → lit flat colour (Revit «Shaded») — MeshStandardMaterial.
 *   - `realistic`   → textured PBR (Revit «Realistic») — albedo/normal/roughness/ao.
 *   - `hidden-line` → opaque WHITE occluder faces (Revit «Hidden Line») — faces are
 *                     invisible-white but write depth so the back edges are hidden.
 */
export type FaceMode = 'none' | 'consistent' | 'shaded' | 'realistic' | 'hidden-line';

/**
 * Edge overlay mode (ακμές):
 *   - `none`    → no edge overlay built.
 *   - `visible` → only-visible edges (depthTest ON — occluded by their own/other
 *                 faces; Revit «Shaded with Edges» look).
 *   - `all`     → every edge, x-ray (depthTest OFF — back edges show through faces;
 *                 used by Wireframe where there are no occluding faces).
 */
export type EdgeMode = 'none' | 'visible' | 'all';

/** The two resolved render axes for a preset. */
export interface VisualStyleAxes {
  faceMode: FaceMode;
  edgeMode: EdgeMode;
}

/**
 * ADR-446 §2 — visible-background mode. ORTHOGONAL to the FACES/EDGES preset axes
 * (any preset can pair with either background), so it is its own per-view field on
 * `BimRenderSettings` rather than folded into `VisualStylePreset`:
 *   - `environment` → the lighting environment shows (gradient sky colour / HDRI). Default.
 *   - `dark` → flat 2D-canvas colour (`--canvas-background-dxf`) — the «σαν 2Δ» view.
 *     `scene.environment` is untouched, so PBR faces stay lit; the model edges drop
 *     their uniform silhouette and keep the 2D per-category colours (FULL SSoT).
 */
export type BackgroundMode = 'environment' | 'dark';

/** Default visible-background mode (photoreal environment, the pre-§2 behaviour). */
export const DEFAULT_BACKGROUND_MODE: BackgroundMode = 'environment';

/**
 * ADR-687 Φ9 — live-viewport glass rendering quality. ORTHOGONAL to the FACES/EDGES
 * preset AND to `backgroundMode` (any combination), so its own per-view field on
 * `BimRenderSettings`. Affects ONLY the live 3D viewport — the material-editor preview
 * sphere, the swatches AND the 3Δ export stay ALWAYS accurate (Revit/ArchiCAD/C4D:
 * viewport draft-quality never bleeds into an export):
 *   - `light` → transmission (screen-space refraction) is swapped for cheap `opacity`
 *     alpha-blend, so a glass material renders as a plain `MeshStandardMaterial` with
 *     NO extra render pass per frame (Revit «realistic» viewport does not refract).
 *     Default — smooth rotation on a weak GPU.
 *   - `accurate` → full `MeshPhysicalMaterial.transmission`/refraction (photoreal, but
 *     an extra framebuffer copy per frame → heavier rotation).
 */
export type GlassQuality = 'light' | 'accurate';

/** ADR-687 Φ9 — default glass quality = `light` (performance-first, Giorgio 2026-07-24). */
export const DEFAULT_GLASS_QUALITY: GlassQuality = 'light';

/** ADR-687 Φ9 — all glass-quality options in ribbon-dropdown display order. */
export const GLASS_QUALITY_OPTIONS: readonly GlassQuality[] = ['light', 'accurate'] as const;

/** ADR-687 Φ9 — type guard for persisted/UI glass-quality input. */
export function isGlassQuality(v: unknown): v is GlassQuality {
  return v === 'light' || v === 'accurate';
}

/**
 * ADR-689 Φ3 — ποιες ακμές δείχνει το GPU wireframe των ΠΛΕΓΜΑΤΩΝ (εισαγόμενα, έπιπλα, εξαρτήματα
 * Η/Μ — ό,τι περνά από `meshToObject3D`). ORTHOGONAL στον `visualStyle`/`backgroundMode`, οπότε δικό
 * του per-view πεδίο στο `BimRenderSettings`. Ενεργό μόνο στα face modes `none` (Συρμάτινο) και
 * `hidden-line` (Κρυφή Γραμμή):
 *   - `feature` → μόνο οι ΠΡΑΓΜΑΤΙΚΕΣ ακμές: μια ακμή δείχνεται όταν είναι σύνορο ή όταν η δίεδρη
 *     γωνία με το γειτονικό τρίγωνο ξεπερνά το {@link MESH_WIRE_FEATURE_ANGLE_DEG}. Κρύβει τις
 *     εσωτερικές διαγώνιες τριγωνοποίησης — η ματιά των Revit / ArchiCAD / Cinema 4D. Προεπιλογή.
 *   - `full` → κάθε τριγωνάκι (η ματιά του AutoCAD Wireframe· η συμπεριφορά της Φ2).
 */
export type MeshWireMode = 'feature' | 'full';

/** ADR-689 Φ3 — προεπιλογή = χαρακτηριστικές ακμές (Giorgio 2026-07-24). */
export const DEFAULT_MESH_WIRE_MODE: MeshWireMode = 'feature';

/** ADR-689 Φ3 — όλες οι επιλογές σε σειρά εμφάνισης στο ribbon dropdown. */
export const MESH_WIRE_MODES: readonly MeshWireMode[] = ['feature', 'full'] as const;

/** ADR-689 Φ3 — type guard για persisted/UI input. */
export function isMeshWireMode(v: unknown): v is MeshWireMode {
  return v === 'feature' || v === 'full';
}

/**
 * ADR-689 Φ3 — κατώφλι δίεδρης γωνίας (μοίρες) για τις «χαρακτηριστικές» ακμές. **Ίδια τιμή** με το
 * `EdgesGeometry(geo, 30)` του `bim-3d-edge-overlay-builder` (Revit silhouette), ώστε ένα πλέγμα και
 * ένα δομικό στερεό να συμφωνούν στο τι θεωρείται ακμή.
 */
export const MESH_WIRE_FEATURE_ANGLE_DEG = 30;

/**
 * ADR-689 Φ3 — πάχος γραμμής ακμών σε CSS pixels (πριν το DPR). Το 1.0 είναι η καθαρή, ευκρινής
 * γραμμή που κρατούν Revit / AutoCAD / Cinema 4D· σε High-DPI πολλαπλασιάζεται με το
 * `devicePixelRatio` ώστε να μένει οπτικά ίδια.
 */
export const DEFAULT_MESH_WIRE_WIDTH_PX = 1;

/** ADR-689 Φ3 — όρια του ρυθμιστικού πάχους (κάτω από 0.5px η γραμμή σβήνει, πάνω από 4px «λασπώνει»). */
export const MESH_WIRE_WIDTH_MIN_PX = 0.5;
export const MESH_WIRE_WIDTH_MAX_PX = 4;

/** ADR-689 Φ3 — προτεινόμενες τιμές στο dropdown του αριθμητικού πεδίου. */
export const MESH_WIRE_WIDTH_PRESETS_PX: readonly number[] = [0.5, 1, 1.5, 2, 3] as const;

/** ADR-689 Φ3 — περιορίζει μια τιμή πάχους στο έγκυρο εύρος (μη-πεπερασμένη → προεπιλογή). */
export function clampMeshWireWidthPx(v: number): number {
  if (!Number.isFinite(v)) return DEFAULT_MESH_WIRE_WIDTH_PX;
  return Math.max(MESH_WIRE_WIDTH_MIN_PX, Math.min(MESH_WIRE_WIDTH_MAX_PX, v));
}

/**
 * Default visual style = «Shaded with Edges» (Σκιασμένο με Ακμές): lit flat-colour
 * faces + the always-built visible model edge overlay (ADR-375). Giorgio's chosen
 * default (2026-06-13) — every NEW view opens shaded-with-edges; views that already
 * persisted a `visualStyle` keep their explicit pick.
 */
export const DEFAULT_VISUAL_STYLE: VisualStylePreset = 'shaded-edges';

/** Preset → fixed `{faceMode, edgeMode}` axes (the SSoT mapping). */
export const VISUAL_STYLE_AXES: Record<VisualStylePreset, VisualStyleAxes> = {
  'wireframe': { faceMode: 'none', edgeMode: 'all' },
  'hidden-line': { faceMode: 'hidden-line', edgeMode: 'visible' },
  'shaded': { faceMode: 'shaded', edgeMode: 'none' },
  'shaded-edges': { faceMode: 'shaded', edgeMode: 'visible' },
  'consistent': { faceMode: 'consistent', edgeMode: 'none' },
  'consistent-edges': { faceMode: 'consistent', edgeMode: 'visible' },
  'realistic': { faceMode: 'realistic', edgeMode: 'none' },
  'realistic-edges': { faceMode: 'realistic', edgeMode: 'visible' },
};

/** Resolve the render axes for a preset (falls back to the default on bad input). */
export function resolveVisualStyleAxes(preset: VisualStylePreset | null | undefined): VisualStyleAxes {
  return VISUAL_STYLE_AXES[preset ?? DEFAULT_VISUAL_STYLE] ?? VISUAL_STYLE_AXES[DEFAULT_VISUAL_STYLE];
}

/** Type guard — is `v` a known visual-style preset? (validates persisted/UI input). */
export function isVisualStylePreset(v: unknown): v is VisualStylePreset {
  return typeof v === 'string' && v in VISUAL_STYLE_AXES;
}
