// Firebase auth chain reaches DimensionRenderer via BaseEntityRenderer → PhaseManager → GripProvider →
// user-settings → firestore. Stub it before any imports execute (same as DimensionRenderer.test.ts).
jest.mock('firebase/auth', () => ({
  __esModule: true,
  getAuth: () => ({ currentUser: null }),
  onAuthStateChanged: (_a: unknown, cb: (u: null) => void) => {
    cb(null);
    return () => {};
  },
  signInAnonymously: jest.fn(),
}));

/**
 * ADR-922 §3.14 — ANCHOR: the canvas `DimensionRenderer` and the server raster draw the SAME dimension.
 *
 * Both consume `dimensionPlotOf` / `dimTextPlotOf`. This test does not trust that wiring: it renders
 * with the REAL `DimensionRenderer` into a context that tracks the full 2D transform matrix
 * (translate · rotate · scale, save/restore), so every `lineTo` / `fillText` lands at its TRUE screen
 * point — including arrowheads stamped in their own unit space. The world plan is projected with the
 * canvas's own `worldToScreen`, the arrowheads through `arrowStampWorldPrimitives` (the y-mirrored
 * placement the server uses). Two answers, one picture — or this fails.
 */

import type { Point2D } from '../../../rendering/types/point2d';
import type { DimensionEntity } from '../../../types/dimension';
import { DimensionRenderer } from '../../../rendering/entities/DimensionRenderer';
import { DimStyleRegistry } from '../dim-style-registry';
import { CoordinateTransforms } from '../../../rendering/core/CoordinateTransforms';
import { computeDimFitForRender, resolveDimensionRender } from '../../../rendering/entities/dimension/dimension-renderer-support';
import { arrowStampWorldPrimitives, dimensionPlotOf, type DimensionPlot } from '../dimension-plot';
import { dimTextPlotOf } from '../dim-text-plot';
import { displayUnitState } from '../../../config/display-unit-state';
import { BUILTIN_DIM_STYLE_SOURCE } from '../dim-style-builtin-source';
import { NESTOR_DEFAULT_TEMPLATE, ISO_129_TEMPLATE } from '../dim-style-templates';

const W = 800;
const H = 600;
const TRANSFORM = { scale: 0.2, offsetX: 40, offsetY: -60 };
const VIEWPORT = { width: W, height: H };

type M = [number, number, number, number, number, number];
const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: M, x: number, y: number): Point2D => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });

interface Recorded { segments: string[]; texts: string[] }

const key = (a: Point2D, b: Point2D): string => {
  const r = (p: Point2D) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`;
  const [s, t] = [r(a), r(b)].sort();
  return `${s}|${t}`;
};

/** A 2D context that tracks the CTM and records every stroked/filled edge and every text, in screen px. */
function recordingCtx(): { ctx: CanvasRenderingContext2D; out: Recorded } {
  const out: Recorded = { segments: [], texts: [] };
  let m: M = [1, 0, 0, 1, 0, 0];
  const stack: M[] = [];
  let path: Point2D[][] = [];
  const canvas = { width: W, height: H, getBoundingClientRect: () => ({ width: W, height: H, top: 0, left: 0, right: W, bottom: H }) };
  const flush = () => {
    for (const sub of path) for (let i = 1; i < sub.length; i++) out.segments.push(key(sub[i - 1], sub[i]));
    path = [];
  };
  const stub = {
    canvas,
    save: () => { stack.push(m); },
    restore: () => { m = stack.pop() ?? m; },
    translate: (x: number, y: number) => { m = mul(m, [1, 0, 0, 1, x, y]); },
    rotate: (a: number) => { m = mul(m, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); },
    scale: (x: number, y: number) => { m = mul(m, [x, 0, 0, y, 0, 0]); },
    beginPath: () => { path = []; },
    moveTo: (x: number, y: number) => { path.push([apply(m, x, y)]); },
    lineTo: (x: number, y: number) => { path[path.length - 1]?.push(apply(m, x, y)); },
    closePath: () => { const sub = path[path.length - 1]; if (sub && sub.length > 1) sub.push(sub[0]); },
    arc: () => { /* arcs are compared separately */ },
    stroke: flush,
    fill: flush,
    fillRect: () => {},
    fillText: (text: string, x: number, y: number) => {
      const p = apply(m, x, y);
      out.texts.push(`${text}@${p.x.toFixed(2)},${p.y.toFixed(2)}`);
    },
    setLineDash: () => {},
    set fillStyle(_v: string) {},
    get fillStyle() { return '#000'; },
    set strokeStyle(_v: string) {},
    get strokeStyle() { return '#000'; },
    set lineWidth(_v: number) {},
    set lineCap(_v: string) {},
    set font(_v: string) {},
    set textAlign(_v: string) {},
    set textBaseline(_v: string) {},
    set globalAlpha(_v: number) {},
    set shadowBlur(_v: number) {},
    set shadowColor(_v: string) {},
  };
  return { ctx: stub as unknown as CanvasRenderingContext2D, out };
}

const toScreen = (p: Point2D): Point2D => CoordinateTransforms.worldToScreen(p, TRANSFORM, VIEWPORT);

/** The world plan projected the way the server paints it (arrowheads y-mirrored, see dimension-plot). */
function planSegments(plot: DimensionPlot): string[] {
  const out: string[] = [];
  const seg = (a: Point2D, b: Point2D) => out.push(key(toScreen(a), toScreen(b)));
  for (const s of plot.lines) seg(s.start, s.end);
  for (const stamp of plot.arrows) {
    for (const p of arrowStampWorldPrimitives(stamp)) {
      if (p.kind === 'line') seg(p.a, p.b);
      if (p.kind === 'polygon') p.points.forEach((q, i) => seg(q, p.points[(i + 1) % p.points.length]));
    }
  }
  for (const s of plot.centerMark) seg(s.start, s.end);
  if (plot.fitLeader) for (let i = 1; i < plot.fitLeader.length; i++) seg(plot.fitLeader[i - 1], plot.fitLeader[i]);
  return out;
}

function planTexts(entity: DimensionEntity, plot: DimensionPlot, registry: DimStyleRegistry): string[] {
  const r = resolveDimensionRender(entity, registry, 'mm', () => undefined, 0);
  const t = r && dimTextPlotOf(r, plot.textAnchor, 'mm', displayUnitState.getUnit());
  if (!t) return [];
  return t.runs.map((run) => {
    const yy = run.y + t.tadOffset;
    const world = { x: t.anchor.x + yy * Math.sin(t.rotation), y: t.anchor.y - yy * Math.cos(t.rotation) };
    const s = toScreen(world);
    return `${run.text}@${s.x.toFixed(2)},${s.y.toFixed(2)}`;
  });
}

function both(entity: DimensionEntity): { canvas: Recorded; segments: string[]; texts: string[] } {
  const registry = new DimStyleRegistry();
  const { ctx, out } = recordingCtx();
  const renderer = new DimensionRenderer(ctx);
  renderer.setTransform(TRANSFORM);
  renderer.setStyleRegistry(registry);
  renderer.render(entity);
  const r = resolveDimensionRender(entity, registry, 'mm', () => undefined, 0);
  if (!r) throw new Error('unresolved fixture');
  const fit = computeDimFitForRender(recordingCtx().ctx, TRANSFORM, 'mm', undefined, r);
  const plot = dimensionPlotOf(r, 'mm', fit);
  return { canvas: out, segments: planSegments(plot), texts: planTexts(entity, plot, registry) };
}

const sorted = (xs: readonly string[]) => [...xs].sort();

// Real geometry of «2ος Όροφος» (ADR-922 §3.14 fixtures) + the classic variants.
const FIXTURES: Record<string, DimensionEntity> = {
  'linear rotated 180° · closedFilled override (topography floor)': {
    id: 'd1', type: 'dimension', dimensionType: 'linear', styleId: NESTOR_DEFAULT_TEMPLATE.id, rotation: 180,
    defPoints: [{ x: 2479.98, y: 1433.9 }, { x: 430.69, y: 1433.9 }, { x: 2479.98, y: 1509.05 }],
    userText: '<>', overrides: { dimblk: 'closedFilled' }, layerId: 'l',
  } as DimensionEntity,
  'aligned vertical (pdf floor)': {
    id: 'd2', type: 'dimension', dimensionType: 'aligned', styleId: NESTOR_DEFAULT_TEMPLATE.id,
    defPoints: [{ x: 2481.04, y: 1049.44 }, { x: 2481.04, y: -3070.56 }, { x: 3369.3, y: -1015.5 }], layerId: 'l',
  } as DimensionEntity,
  'aligned too narrow for its text (DIMATFIT moves text/arrows out)': {
    id: 'd3', type: 'dimension', dimensionType: 'aligned', styleId: ISO_129_TEMPLATE.id,
    defPoints: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 20, y: 300 }], layerId: 'l',
  } as DimensionEntity,
  'linear with suppressed ext line 1 + arrow 2': {
    id: 'd4', type: 'dimension', dimensionType: 'linear', styleId: ISO_129_TEMPLATE.id, rotation: 0,
    defPoints: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 1500, y: 800 }],
    overrides: { suppressExtLine1: true, suppressArrow2: true }, layerId: 'l',
  } as DimensionEntity,
  'radius': {
    id: 'd5', type: 'dimension', dimensionType: 'radius', styleId: ISO_129_TEMPLATE.id,
    defPoints: [{ x: 0, y: 0 }, { x: 1500, y: 0 }], layerId: 'l',
  } as DimensionEntity,
};

describe('dimensionPlotOf ≡ DimensionRenderer (ADR-922 §3.14 — one picture, two painters)', () => {
  it.each(Object.entries(FIXTURES))('%s — every stroked edge of the canvas is an edge of the plan, and back', (_name, entity) => {
    const { canvas, segments } = both(entity);
    expect(canvas.segments.length).toBeGreaterThan(0);
    expect(sorted(segments)).toEqual(sorted(canvas.segments));
  });

  it.each(Object.entries(FIXTURES))('%s — every text run lands where the canvas fills it', (_name, entity) => {
    const { canvas, texts } = both(entity);
    expect(texts.length).toBeGreaterThan(0);
    expect(sorted(texts)).toEqual(sorted(canvas.texts));
  });

  it('the server style source answers exactly what a fresh browser registry answers', () => {
    const registry = new DimStyleRegistry();
    for (const id of [NESTOR_DEFAULT_TEMPLATE.id, ISO_129_TEMPLATE.id, 'dimstyle_unknown']) {
      expect(BUILTIN_DIM_STYLE_SOURCE.getStyle(id)).toEqual(registry.getStyle(id));
    }
    expect(BUILTIN_DIM_STYLE_SOURCE.getActiveStyle()).toEqual(registry.getActiveStyle());
  });
});
