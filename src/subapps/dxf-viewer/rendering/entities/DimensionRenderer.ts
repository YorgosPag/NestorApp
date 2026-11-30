/**
 * ADR-362 Phase C1 — Persistent dimension renderer (main canvas).
 *
 * Pure leaf — consumes the `DimGeometry` discriminated union from Phase B and
 * draws: extension lines, dim line(s) / arc / leader polyline, two arrowheads
 * (per DIMSTYLE block lookup), and the primary text. ADR-040 micro-leaf
 * compliant — no store subscriptions, no scene reads beyond the entity model.
 *
 * Geometry + resolved DIMSTYLE + lookup-map (for baseline/continued parent
 * resolution) are pre-computed by the caller (`DxfRenderer.toEntityModel`)
 * and forwarded via `EntityRendererComposite.setDimensionLookup()` once per
 * frame. The renderer never instantiates the registry or scans the scene
 * itself — keeps it deterministic + cheap to test.
 *
 * Out of scope for Phase C1 (reserved hooks in code):
 *   - Center mark (Phase L1)
 *   - DIMBREAK / DIMSPACE gaps (Phase K)
 *   - Tolerance / limits / alt-unit stacking (Phase G2/G3)
 *   - Snap + grips (Phase I)
 *   - Associativity observers (Phase J)
 */

import { BaseEntityRenderer } from './BaseEntityRenderer';
import type { EntityModel, GripInfo, RenderOptions } from '../types/Types';
import type { Point2D } from '../types/Types';
// ADR-362 Round 5 — scene-units awareness so paper-mm DIMSTYLE values
// (dimtxt, dimasz, dimgap, dimexe, dimexo) convert to world units before the
// view-scale multiplier. Without this, meters/cm scenes draw dims at the
// world-unit size of the paper-mm number (e.g. 2.5 m text in a meters DXF).
import { type SceneUnits } from '../../utils/scene-units';
import { type LineweightMm } from '../../types/entities';
// ADR-562 Φ2 — per-part lineweight + linetype → canvas stroke via the shared SSoT
// (reuses lineweightToPx + ADR-510 Unified Linetype dash catalog).
import { resolveDimStroke } from './dimension/dim-stroke-resolver';
import type { DimensionLookup, DimLineSegment } from '../../systems/dimensions/dim-geometry-builder';
import {
  getDimStyleRegistry,
  type DimStyleRegistry,
} from '../../systems/dimensions/dim-style-registry';
import { getArrowheadBlock } from '../../systems/dimensions/dim-arrowhead-blocks';
import { renderArrowhead } from './dimension/dim-arrowhead-renderer';
import { renderDimensionText } from './dimension/dim-text-renderer';
// ADR-922 §3.14 — the ONE world-space plan of a dimension (shared with the server raster).
import {
  dimensionPlotOf,
  type DimensionPlot,
  type DimPlotArc,
  type DimPlotPart,
} from '../../systems/dimensions/dimension-plot';
import { resolveDimColorTC } from './dimension/dim-color-resolver';
import { CoordinateTransforms } from '../core/CoordinateTransforms';
import { renderCenterMark } from '../../systems/dimensions/center-mark-renderer';
// SRP split (ADR-362) — pure `this`-free logic (resolution, grips, hit-test,
// geometry-offset scaling, text-fit) lives in the support module so this file
// stays under the 500-line limit + focused on canvas drawing.
import {
  computeDimensionGrips,
  dimensionEntityHitTest,
  resolveDimensionRender,
  computeDimFitForRender,
  type ResolvedDimensionRender,
} from './dimension/dimension-renderer-support';
import { HOVER_HIGHLIGHT } from '../../config/color-config';

export class DimensionRenderer extends BaseEntityRenderer {
  private dimensionLookup: DimensionLookup = () => undefined;
  private styleRegistry: DimStyleRegistry = getDimStyleRegistry();
  private layerColour: string | undefined;
  /** Canvas background for DIMTFILL='backgroundColor' mask (Phase K3). */
  private canvasBackground: string | undefined;
  /**
   * ADR-362 Round 5 — active scene unit system (defaults to `'mm'` for back-compat
   * with legacy mm-baked DXFs + unit tests that never seed it). Updated per-frame
   * by `setSceneUnits()` via the composite orchestrator.
   */
  private sceneUnits: SceneUnits = 'mm';
  /**
   * ADR-362 — longest side of the scene bounds (scene/model units), injected
   * per-frame by the composite orchestrator. Drives the readability clamp that
   * caps imported-DIMSCALE text height. `0` (default / unit tests) disables it.
   */
  private sceneSpan = 0;
  private _isHovered = false;
  private _inGlowPass = false;

  /**
   * Inject the per-frame parent lookup (built once by `DxfRenderer.render()`
   * from `scene.entities` filtered by `type === 'dimension'`). Defaults to a
   * no-op callback so unit tests can render non-chained dims without setup.
   */
  setDimensionLookup(lookup: DimensionLookup): void {
    this.dimensionLookup = lookup;
  }

  /** Test seam — replace the registry (default: session singleton). */
  setStyleRegistry(registry: DimStyleRegistry): void {
    this.styleRegistry = registry;
  }

  /** Optional layer-colour pass-through for ByLayer/ByBlock DIMSTYLE resolution. */
  setLayerColour(colour: string | undefined): void {
    this.layerColour = colour;
  }

  /** Canvas background for DIMTFILL 'backgroundColor' mask (Phase K3). */
  setCanvasBackground(bg: string): void {
    this.canvasBackground = bg;
  }

  /**
   * ADR-362 Round 5 — set the active scene unit system. Drives paper-mm →
   * world-unit conversion via the annotation-scale SSoT (`paperHeightToModel`)
   * in geometry offsets / arrowheads / `dim-text-renderer`. Default = `'mm'`.
   */
  setSceneUnits(units: SceneUnits): void {
    this.sceneUnits = units;
  }

  /**
   * ADR-362 — inject the scene's longest span (scene/model units) so the
   * dimension text readability clamp can cap a mismatched imported DIMSCALE.
   * Mirrors `setSceneUnits`; forwarded per-frame by the composite orchestrator.
   */
  setSceneSpan(span: number): void {
    this.sceneSpan = Number.isFinite(span) && span > 0 ? span : 0;
  }

  render(entity: EntityModel, options: RenderOptions = {}): void {
    this._isHovered = options.hovered ?? false;
    const resolved = resolveDimensionRender(
      entity, this.styleRegistry, this.sceneUnits, this.dimensionLookup, this.sceneSpan,
    );
    if (!resolved) return;

    // ADR-362 Phase M — decide text-fit ONCE (needs the render-time measured text
    // width) so the glow pass, arrows, dim line/arc, text + leader all agree.
    const lf = computeDimFitForRender(this.ctx, this.transform, this.sceneUnits, this.layerColour, resolved);
    // ADR-922 §3.14 — WHAT is drawn (ext lines after suppress · DIMBREAK gaps · leader-arrow insets ·
    // DIMATFIT stubs · arrow stamps · fit leader · text anchor) is the ONE world-space plan, shared
    // with the server raster. This renderer only projects it and applies the per-part stroke.
    const plot = dimensionPlotOf(resolved, this.sceneUnits, lf);

    // Glow pre-pass — SSoT: same HOVER_HIGHLIGHT.ENTITY config as BaseEntityRenderer
    if (this._isHovered) {
      this._inGlowPass = true;
      this.ctx.save();
      this.ctx.strokeStyle = HOVER_HIGHLIGHT.ENTITY.glowColor;
      this.ctx.globalAlpha = HOVER_HIGHLIGHT.ENTITY.glowOpacity;
      this.ctx.shadowBlur = 0;
      this.ctx.shadowColor = 'transparent';
      this.drawPlotLines(resolved, plot);
      this.drawArrowheads(resolved, plot);
      this.ctx.restore();
      this._inGlowPass = false;
    }

    this.ctx.save();
    this.drawPlotLines(resolved, plot);
    this.drawArrowheads(resolved, plot);
    this.drawCenterMark(resolved, plot);
    this.drawFitLeader(resolved, plot);
    this.drawPrimaryText(resolved, plot);
    this.ctx.restore();

    if (options.grips) {
      this.renderGrips(entity, options);
    }
  }

  getGrips(entity: EntityModel): GripInfo[] {
    return computeDimensionGrips(entity);
  }

  hitTest(entity: EntityModel, point: Point2D, tolerance: number): boolean {
    return dimensionEntityHitTest(entity, point, tolerance);
  }

  // ── Plan painters (ADR-922 §3.14 — geometry from `dimensionPlotOf`) ──────────

  /** Extension lines, dim line / leader / stubs, then the angular arc — each with its part's stroke. */
  private drawPlotLines(r: ResolvedDimensionRender, plot: DimensionPlot): void {
    let part: DimPlotPart | null = null;
    for (const seg of plot.lines) {
      if (seg.part !== part) { part = seg.part; this.applyPartStyle(r, part); }
      this.strokeSegment(seg);
    }
    if (plot.arcs.length === 0) return;
    if (part !== 'dim') this.applyPartStyle(r, 'dim');
    for (const arc of plot.arcs) this.strokeArc(arc);
  }

  /** ADR-562 Φ2 — ext lines: dimlwe + dimltex1 (one stroke for both); dim line / leader: dimlwd + dimltype. */
  private applyPartStyle(r: ResolvedDimensionRender, part: DimPlotPart): void {
    if (part === 'ext') {
      this.applyLineStyle(r.style.dimclre, r.style.dimlwe, r.style.dimltex1, r.style.dimclreTrueColor, r.style.dimltexscale);
      return;
    }
    this.applyLineStyle(r.style.dimclrd, r.style.dimlwd, r.style.dimltype, r.style.dimclrdTrueColor, r.style.dimltscale);
  }

  private drawArrowheads(r: ResolvedDimensionRender, plot: DimensionPlot): void {
    // ADR-562 Φ2 — arrows use the separate arrowColor channel when set, else
    // inherit the dim-line color (`arrowColor ?? dimclrd`, exceeds AutoCAD).
    // ADR-562 Φ7 — mirror the ACI inheritance for true-color: the separate arrow
    // channel wins; else (arrow channel unset) inherit the dim-line true-color.
    const arrowTc =
      r.style.arrowTrueColor ?? (r.style.arrowColor == null ? r.style.dimclrdTrueColor : null);
    const colour = resolveDimColorTC(
      arrowTc, r.style.arrowColor ?? r.style.dimclrd, this.layerColour,
    );
    // Block pair, per-side suppress gate, leader-arrow inward direction and the DIMATFIT flip are
    // all decided in the plan; here only world → screen (one block unit = unitWorld × view scale).
    for (const stamp of plot.arrows) {
      renderArrowhead(this.ctx, getArrowheadBlock(stamp.blockName), {
        screenAnchor: this.toScreen(stamp.anchor),
        direction: stamp.direction,
        side: stamp.side,
        unitPx: stamp.unitWorld * this.transform.scale,
        strokeColor: colour,
        fillColor: colour,
      });
    }
  }

  /**
   * ADR-362 Phase M — leader connecting the moved-out text back to the dim line
   * (DIMTMOVE=1), drawn with the same dim-line stroke SSoT.
   */
  private drawFitLeader(r: ResolvedDimensionRender, plot: DimensionPlot): void {
    const path = plot.fitLeader;
    if (!path) return;
    this.applyPartStyle(r, 'dim');
    for (let i = 1; i < path.length; i++) {
      this.strokeSegment({ start: path[i - 1], end: path[i] });
    }
  }

  private drawPrimaryText(r: ResolvedDimensionRender, plot: DimensionPlot): void {
    // ADR-362 hotfix Round 4 (2026-05-19) — use CSS viewport (getBoundingClientRect)
    // not backing-store. See `toScreen` for the full reasoning.
    const rect = this.ctx.canvas.getBoundingClientRect();
    renderDimensionText(this.ctx, {
      entity: r.entity,
      geometry: r.geometry,
      style: r.style,
      transform: this.transform,
      viewport: {
        width: rect.width || this.ctx.canvas.width,
        height: rect.height || this.ctx.canvas.height,
      },
      layerColour: this.layerColour,
      canvasBackground: this.canvasBackground,
      sceneUnits: this.sceneUnits,
      hovered: this._isHovered,
      // ADR-362 Phase M — DIMATFIT may have moved the text outside (the plan's anchor).
      textAnchorOverride: plot.textAnchor,
    });
  }

  // ── Canvas helpers ───────────────────────────────────────────────────────

  private applyLineStyle(
    aci: number,
    lineweight: LineweightMm,
    linetype: string,
    trueColor?: number | null,
    ltScale?: number,
  ): void {
    // ADR-562 Φ2 — resolved per-part width + dash (was hardcoded 1px solid).
    // ADR-362 — per-style DIMLTSCALE density (Path A) rides the celtscale slot.
    const stroke = resolveDimStroke(lineweight, linetype, this.transform.scale, ltScale);
    if (this._inGlowPass) {
      // Hover halo: keep the wider stroke but a CONTINUOUS line (a dashed halo
      // reads as broken) — unchanged from the pre-ADR-562 glow behaviour.
      this.ctx.lineWidth = stroke.lineWidthPx + HOVER_HIGHLIGHT.ENTITY.glowExtraWidth;
      this.ctx.setLineDash([]);
    } else {
      // ADR-562 Φ7 — true-color companion wins, else ACI (ByLayer fallback).
      this.ctx.strokeStyle = resolveDimColorTC(trueColor, aci, this.layerColour);
      this.ctx.lineWidth = stroke.lineWidthPx;
      this.ctx.setLineDash(stroke.dashPx);
    }
    this.ctx.lineCap = 'butt';
  }

  private strokeSegment(seg: DimLineSegment): void {
    const a = this.toScreen(seg.start);
    const b = this.toScreen(seg.end);
    this.ctx.beginPath();
    this.ctx.moveTo(a.x, a.y);
    this.ctx.lineTo(b.x, b.y);
    this.ctx.stroke();
  }

  private strokeArc(arc: DimPlotArc): void {
    const centre = this.toScreen(arc.center);
    const radiusPx = arc.radius * this.transform.scale;
    // Canvas Y is flipped vs world — negate angles so arc sweeps the right way;
    // `arc(..., counterclockwise)` is screen-space, so the world CCW sweep maps to `true`.
    this.ctx.beginPath();
    this.ctx.arc(centre.x, centre.y, radiusPx, -arc.startRad, -arc.endRad, arc.endRad - arc.startRad > 0);
    this.ctx.stroke();
  }

  private drawCenterMark(r: ResolvedDimensionRender, plot: DimensionPlot): void {
    if (plot.centerMark.length === 0) return;
    renderCenterMark(this.ctx, { crossLines: plot.centerMark, extLines: [] }, r.style.dimclrd, this.transform, this.layerColour);
  }

  private toScreen(p: Point2D): Point2D {
    // ADR-362 hotfix Round 4 (2026-05-19) — use CSS viewport (getBoundingClientRect)
    // not backing-store (ctx.canvas.width/height). With DPR ≠ 1 (e.g., browser zoom
    // ≠ 100% or HiDPI display) the two differ, and all other entity renderers go
    // through BaseEntityRenderer.getViewport() which uses CSS pixels. Mixing CSS
    // pixels for clicks (mouse-handler-up uses getBoundingClientRect snapshot) with
    // backing-store pixels here makes dim line + text land at the wrong Y at render
    // time — root cause of "dim jumps up" under non-100% browser zoom.
    const rect = this.ctx.canvas.getBoundingClientRect();
    return CoordinateTransforms.worldToScreen(p, this.transform, {
      width: rect.width || this.ctx.canvas.width,
      height: rect.height || this.ctx.canvas.height,
    });
  }
}
