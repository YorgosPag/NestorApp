/**
 * ADR-922 §3.14 — the server raster paints what the canvas paints.
 *
 * (1) COVERAGE: one row per canvas type (`SERVER_RASTER_COVERAGE`); every `painted` row is answered
 *     by the ink judge with real ink, every `excluded` row is refused (and counted per type).
 * (2) THE REAL SCENES of «2ος Όροφος» (geometry only — ids, names of people/companies and plan-recognition
 *     metadata stripped): before §3.14, 9 of 15 entities (6 `lwpolyline` contours · `topo-surface` ·
 *     2 `dimension`) and the numbers of both dimensions of the second file were silently skipped.
 *
 * Real faces (`public/fonts/`), real serializer, real framing — a stub would only test the stub.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { RENDERABLE_ENTITY_TYPES } from '../../../subapps/dxf-viewer/rendering/contract/renderable-entity-type';
import { processedSceneFromJson } from '../../../lib/dxf/processed-scene';
import { ensureCadFontsRegistered } from '../cad-fonts/cad-font-files';
import { nextCadFontBytesOf } from '../cad-fonts/next-cad-font-files';
import { SERVER_RASTER_COVERAGE } from '../server-raster-coverage';
import { sceneEntityInkOf, sceneInkBoundsOf, sceneInkEnvironmentOf, type SceneEntityLike } from '../scene-entity-ink';
import { serializeDxfSceneToSvg } from '../svg-from-dxf-scene';
import { thumbnailSceneOf } from '../dxf-thumbnail-recipe';

beforeAll(async () => {
  await ensureCadFontsRegistered(nextCadFontBytesOf);
});

/** A minimal, well-formed instance of every PAINTED type. */
const PAINTED_SAMPLES: Record<string, SceneEntityLike> = {
  line: { type: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 0 } },
  polyline: { type: 'polyline', vertices: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }], closed: true },
  lwpolyline: { type: 'lwpolyline', vertices: [{ x: 0, y: 0 }, { x: 100, y: 0 }], bulges: [0.5] },
  circle: { type: 'circle', center: { x: 0, y: 0 }, radius: 50 },
  arc: { type: 'arc', center: { x: 0, y: 0 }, radius: 50, startAngle: 0, endAngle: 90 },
  ellipse: { type: 'ellipse', center: { x: 0, y: 0 }, majorAxis: 80, minorAxis: 30, rotation: 30 },
  spline: { type: 'spline', controlPoints: [{ x: 0, y: 0 }, { x: 50, y: 80 }, { x: 100, y: 0 }] },
  rectangle: { type: 'rectangle', corner1: { x: 0, y: 0 }, corner2: { x: 100, y: 60 } },
  rect: { type: 'rect', x: 0, y: 0, width: 100, height: 60 },
  'topo-surface': { type: 'topo-surface', surfaceId: 's', footprint: [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 80 }]] },
  text: { type: 'text', position: { x: 0, y: 0 }, text: 'A1', height: 250 },
  mtext: { type: 'mtext', position: { x: 0, y: 0 }, text: 'B2', height: 250 },
  dimension: {
    type: 'dimension', id: 'dim_s', dimensionType: 'aligned', styleId: 'dimstyle_nestor_default',
    defPoints: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 1500, y: 600 }],
  },
};

describe('SERVER_RASTER_COVERAGE — one row per canvas type, and the ink judge obeys it', () => {
  it('declares EXACTLY the canvas renderable types (none missing, none invented)', () => {
    expect(Object.keys(SERVER_RASTER_COVERAGE).sort()).toEqual([...RENDERABLE_ENTITY_TYPES].sort());
  });

  it('every excluded row carries a reason', () => {
    for (const row of Object.values(SERVER_RASTER_COVERAGE)) {
      if (row.status === 'excluded') expect(row.reason.length).toBeGreaterThan(20);
    }
  });

  const painted = Object.entries(SERVER_RASTER_COVERAGE).filter(([, row]) => row.status === 'painted').map(([t]) => t);

  it('has a sample for every painted type (a new painted row needs one here)', () => {
    expect(Object.keys(PAINTED_SAMPLES).sort()).toEqual([...painted].sort());
  });

  it.each(painted)('%s — painted: real ink with a real box', (type) => {
    const sample = PAINTED_SAMPLES[type];
    const env = sceneInkEnvironmentOf([sample]);
    const ink = sceneEntityInkOf(sample, 0, env);
    expect(ink).not.toBeNull();
    expect(ink?.pieces.length).toBeGreaterThan(0);
    expect(ink && sceneInkBoundsOf(ink)).not.toBeNull();
  });

  it.each(Object.entries(SERVER_RASTER_COVERAGE).filter(([, r]) => r.status === 'excluded').map(([t]) => t))(
    '%s — excluded: refused even with line-like geometry, and counted per type',
    (type) => {
      const fake: SceneEntityLike = { type, start: { x: 0, y: 0 }, end: { x: 10, y: 0 }, vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }] };
      expect(sceneEntityInkOf(fake, 0, sceneInkEnvironmentOf([fake]))).toBeNull();
      const out = serializeDxfSceneToSvg({ entities: [PAINTED_SAMPLES.line, fake], bounds: { min: { x: 0, y: -50 }, max: { x: 100, y: 50 } } });
      expect(out.skippedByType).toEqual({ [type]: 1 });
    },
  );
});

function fixture(name: string) {
  const scene = processedSceneFromJson(JSON.parse(readFileSync(join(__dirname, 'fixtures', name), 'utf8')));
  if (!scene) throw new Error(`fixture ${name} did not parse`);
  return scene;
}

describe('«2ος Όροφος» — topography floor (contours · surface · dimensions · contour label)', () => {
  const scene = () => fixture('floor2-topography-scene.json');

  it('paints ALL 15 entities — nothing skipped', () => {
    const { scene: framed } = thumbnailSceneOf(scene());
    const out = serializeDxfSceneToSvg(framed);
    expect(out.skippedByType).toEqual({});
    expect(out.skippedEntities).toBe(0);
    expect(out.renderedEntities).toBe(15);
  });

  it('frames the contours AND the building: the frame spans both, nothing stray is dropped', () => {
    const { framing } = thumbnailSceneOf(scene());
    expect(framing.inkedEntities).toBe(15);
    expect(framing.excludedOutliers).toBe(0);
    const b = framing.bounds;
    expect(b).not.toBeNull();
    // the building (≈ 0…3400) and the topo surface footprint (≈ 402 000…521 000) are both inside
    expect(b!.min.x).toBeLessThan(500);
    expect(b!.max.x).toBeGreaterThan(520_000);
    expect(b!.max.y).toBeGreaterThan(384_000);
  });

  it('every dimension carries its measured number as glyphs', () => {
    const s = scene();
    const env = sceneInkEnvironmentOf(s.entities);
    const dims = s.entities.map((e, i) => [e, i] as const).filter(([e]) => e.type === 'dimension');
    expect(dims).toHaveLength(2);
    for (const [e, i] of dims) {
      const ink = sceneEntityInkOf(e, i, env);
      expect(ink?.pieces.some((p) => p.kind === 'glyphs' && p.commands.length > 0)).toBe(true);
      expect(ink?.pieces.some((p) => p.kind === 'fill-polygon')).toBe(true); // closedFilled arrowheads
    }
  });
});

describe('«2ος Όροφος» — PDF floor (30 lines + 2 aligned dimensions)', () => {
  it('paints all 32 — the two dimensions with their numbers', () => {
    const { scene: framed } = thumbnailSceneOf(fixture('floor2-pdf-dimensions-scene.json'));
    const out = serializeDxfSceneToSvg(framed);
    expect(out.skippedByType).toEqual({});
    expect(out.renderedEntities).toBe(32);
    expect(out.missingGlyphs).toBe(0);
    // glyph fills: one per dimension label at least
    expect((out.svg.match(/stroke="none"\/>/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});

describe('svg-ink-elements — the y-flipped arc', () => {
  it('a world-CCW quarter (0°→90°) is written with sweep-flag 0, running through the upper right on screen', () => {
    const out = serializeDxfSceneToSvg(
      { entities: [{ type: 'arc', center: { x: 0, y: 0 }, radius: 10, startAngle: 0, endAngle: 90 }], bounds: { min: { x: -10, y: -10 }, max: { x: 10, y: 10 } } },
      { width: 200, height: 200, paddingRatio: 0 },
    );
    // 20 world units → 200 px ⇒ 10 px/unit: radius 100 px, centre (100,100), end (0,10) → (100,0).
    expect(out.svg).toMatch(/A 100 100 0 0 0 100 0/);
    expect(out.svg).toMatch(/M 200 100/);
  });
});
