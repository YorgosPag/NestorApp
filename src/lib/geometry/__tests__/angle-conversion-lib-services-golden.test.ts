/**
 * ΧΡΥΣΗ ΙΣΟΔΥΝΑΜΙΑ — εκστρατεία «μετατροπή μοιρών ↔ ακτινίων», παρτίδα 1 (`src/lib` + `src/services`,
 * μορφές Α+Β+Γ: τοπική σταθερά `π/180`·`180/π` ή `x * (π/180)`), `HANDOFFS/2026-12-06_angle-conversion-ssot_plan.md`.
 *
 * Το `angle-conversion-lib-services.golden.json` καταγράφεται **ΠΡΙΝ** τα αρχεία γράψουν `degToRad`/`radToDeg`
 * (ή `DEGREES_TO_RADIANS`/`RADIANS_TO_DEGREES` όπου η σταθερά είναι μέρος τύπου). Μετά την αλλαγή πρέπει να
 * βγαίνουν **ίδια bits** (με το `−0` ως `+0`, απόφαση ed (δ)). Κάθε αριθμός, σε κάθε βάθος, γράφεται ως τα 16
 * δεκαεξαδικά ψηφία του double· οι συμβολοσειρές (π.χ. SVG `d`) συγκρίνονται αυτούσιες.
 *
 * Η ομάδα **σκάλα winder** (`gate-stair-checker`) ζει στο `dxf-viewer/bim/geometry/stairs/__tests__/angle-conversion-gate-stair-golden.test.ts`:
 * χρειάζεται σύμβολα που δεν είναι δημόσια επιφάνεια του subapp (CHECK 3.62). Ίδια καταγραφή, μεταφερμένη αυτούσια.
 *
 * Καταγραφή (μία φορά, στον ΣΗΜΕΡΙΝΟ κώδικα): `GOLDEN_RECORD=1 npx jest <αυτό το αρχείο>`.
 * ⛔ ΜΗΝ ξαναγράψεις το JSON για να περάσει.
 */

import { createHash } from 'node:crypto';
import { join } from 'node:path';

import { deepFloat64Bits, goldenFixture, type DeepBits } from '@/test-utils/golden-bits';
import { geographicToGrid, gridToGeographic, meridianConvergenceDeg } from '@/lib/geo/egsa87-projection';
import { ggrs87ToWgs84, wgs84ToGgrs87 } from '@/lib/geo/ggrs87-datum';
import { areaBoundingBox, expandBoundingBox } from '@/lib/geo/geo-area';
import { fromLocalMetres, toLocalMetres } from '@/lib/geo/geo-local-frame';
import { projectXAxisInWorld, trueNorthInProject } from '@/lib/geo/project-geo-frame';
import { directionAzimuthDeg } from '@/lib/geometry/polygon-azimuth';
import { bulgeToPolyline } from '@/lib/geometry/polyline-bulge';
import { solarPositionAtSolarHour } from '@/lib/solar/solar-position';
import { terrainInspectIndexOf } from '@/lib/terrain/inspect/terrain-inspect-index';
import { readTerrainAt } from '@/lib/terrain/inspect/terrain-point-reading';
import type { ListingTerrainSnapshot } from '@/lib/terrain/publication/listing-terrain-types';
import { ensureCadFontsRegistered } from '@/services/dxf-raster/cad-fonts/cad-font-files';
import { nextCadFontBytesOf } from '@/services/dxf-raster/cad-fonts/next-cad-font-files';
import { sceneEntityInkOf, sceneInkBoundsOf, sceneInkEnvironmentOf, type InkPiece, type SceneEntityLike } from '@/services/dxf-raster/scene-entity-ink';
import { svgElementOf, type SvgPen } from '@/services/dxf-raster/svg-ink-elements';
import { paperPenOf } from '@/services/dxf-raster/server-paper-pen';

const ANGLES_DEG = [0, 90, 180, -90, 7, 45, 33.3, -179.9, 1e-9, 23.94, 359.5] as const;
const LAT_LON: readonly (readonly [number, number])[] = [
  [37.9838, 23.7275], [40.6401, 22.9444], [35.3387, 25.1442], [38, 24], [41.7, 19.5], [34.8, 28.2],
];
const GRIDS: readonly (readonly [number, number])[] = [[476_000, 4_203_000], [500_000, 4_000_000], [612_345.678, 4_501_234.5]];

function geo(): Record<string, DeepBits> {
  return {
    egsa: deepFloat64Bits({
      toGrid: LAT_LON.map(([lat, lon]) => geographicToGrid(lat, lon)),
      toGeo: GRIDS.map(([e, n]) => gridToGeographic(e, n)),
      convergence: GRIDS.map(([e, n]) => meridianConvergenceDeg(e, n)),
    }),
    ggrs87: deepFloat64Bits({
      toWgs: LAT_LON.map(([lat, lon]) => [ggrs87ToWgs84(lat, lon), ggrs87ToWgs84(lat, lon, 120.5)]),
      toGgrs: LAT_LON.map(([lat, lon]) => [wgs84ToGgrs87(lat, lon), wgs84ToGgrs87(lat, lon, 120.5)]),
    }),
    geoArea: deepFloat64Bits({
      circle: LAT_LON.map(([lat, lng]) => [0.3, 5, 50].map((radiusKm) => areaBoundingBox({ center: { lat, lng }, radiusKm }))),
      expand: [0.5, 12, 80].map((km) => expandBoundingBox({ north: 38.1, south: 37.9, east: 23.9, west: 23.6 }, km)),
    }),
    localFrame: deepFloat64Bits(LAT_LON.map(([lat, lng]) => {
      const origin = { lat, lng };
      const pts = [{ lat: lat + 0.001, lng: lng - 0.002 }, { lat: lat - 0.03, lng: lng + 0.07 }];
      return { to: toLocalMetres(pts, origin), from: [fromLocalMetres({ x: 123.4, y: -56.7 }, origin), fromLocalMetres({ x: -9000, y: 4000 }, origin)] };
    })),
    projectFrame: deepFloat64Bits(ANGLES_DEG.map((d) => [projectXAxisInWorld(d), trueNorthInProject(d)])),
  };
}

function geometry(): Record<string, DeepBits> {
  const vectors = [[1, 0], [0, 1], [-1, 0], [0, -1], [3, 4], [-2.5, 7.1], [1e-9, -1], [-1e6, 3],
    ...Array.from({ length: 40 }, (_, k) => [Math.cos(k * 0.731 + 0.1) * (k + 1.3), Math.sin(k * 1.377 - 0.4) * (k + 0.7)])];
  return {
    azimuth: deepFloat64Bits(vectors.map(([dx, dy]) => directionAzimuthDeg(dx, dy))),
    bulge: deepFloat64Bits([0.2, -0.5, 1, -1.7, 3, ...[150, 210, 300].flatMap((deg) => [Math.tan((deg * Math.PI) / 720), -Math.tan((deg * Math.PI) / 720)])].flatMap((b) => [0.7, 3, 12].map((seg) => bulgeToPolyline({ x: 0, y: 0 }, { x: 10, y: 2 }, b, seg)))),
    solar: deepFloat64Bits([1, 81, 172, 300].flatMap((doy) => [6.5, 12, 17.25].flatMap((h) => [37.98, -33.9, 64.1, ...Array.from({ length: 24 }, (_, k) => -61.3 + k * 5.17)].map((lat) => solarPositionAtSolarHour(doy, h, lat))))),
  };
}

const HALF = 6;

function rampSnapshot(): ListingTerrainSnapshot {
  const n = 2 * HALF + 1;
  const positions: number[] = [];
  const z = (x: number, y: number) => 100 + 0.137 * x - 0.061 * y + 0.01 * x * y;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) positions.push(i - HALF, j - HALF, z(i - HALF, j - HALF));
  const triangles: number[] = [];
  for (let j = 0; j + 1 < n; j++) {
    for (let i = 0; i + 1 < n; i++) {
      const a = j * n + i; const b = a + 1; const c = a + n + 1; const d = a + n;
      triangles.push(a, b, c, a, c, d);
    }
  }
  const zs = positions.filter((_, k) => k % 3 === 2);
  return {
    version: 2,
    mesh: { positions, triangles, slopeClass: new Array(triangles.length / 3).fill(1) },
    contours: [],
    contourIntervalM: 0.5,
    contourMajorEvery: 5,
    slopeBandsPct: [5, 15, 25],
    boundary: null,
    stats: {
      planAreaM2: (n - 1) ** 2, minElevationM: Math.min(...zs), maxElevationM: Math.max(...zs), reliefM: Math.max(...zs) - Math.min(...zs),
      meanSlopePct: 0, maxSlopePct: 0, downslopeAzimuthDeg: null,
    },
    envelope: null,
    envelopeOmission: null,
    plotOutline: null,
    plotOutlineOmission: null,
    georeference: null,
    georeferenceOmission: null,
  };
}

function terrain(): DeepBits {
  const index = terrainInspectIndexOf(rampSnapshot());
  return deepFloat64Bits([[0.3, 0.2], [-4.4, 2.1], [5.5, -5.9], [1, 1]].map(([x, y]) => readTerrainAt(index, x, y)));
}

const DIMENSIONS: SceneEntityLike[] = [
  { type: 'dimension', id: 'dim_a', dimensionType: 'aligned', styleId: 'dimstyle_nestor_default', defPoints: [{ x: 0, y: 0 }, { x: 3000, y: 1700 }, { x: 1300, y: 2100 }] },
  { type: 'dimension', id: 'dim_b', dimensionType: 'aligned', styleId: 'dimstyle_nestor_default', defPoints: [{ x: 0, y: 0 }, { x: -2000, y: 300 }, { x: -1000, y: 900 }] },
  { type: 'dimension', id: 'dim_c', dimensionType: 'angular3P', styleId: 'dimstyle_nestor_default', defPoints: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 1500, y: 2800 }, { x: 2200, y: 1100 }] },
  { type: 'dimension', id: 'dim_d', dimensionType: 'angular3P', styleId: 'dimstyle_nestor_default', defPoints: [{ x: 100, y: 50 }, { x: -3000, y: 700 }, { x: 900, y: -2500 }, { x: -800, y: -900 }] },
];
const SHAPES: SceneEntityLike[] = [
  { type: 'arc', center: { x: 12, y: -7 }, radius: 50, startAngle: 33.3, endAngle: 271 },
  { type: 'ellipse', center: { x: 0, y: 0 }, majorAxis: 80, minorAxis: 30, rotation: 30 },
  { type: 'ellipse', center: { x: 5, y: 9 }, majorAxis: 40, minorAxis: 39, rotation: -117.3 },
];

function sceneInk(): DeepBits {
  const all = [...DIMENSIONS, ...SHAPES];
  const env = sceneInkEnvironmentOf(all);
  return deepFloat64Bits(all.map((e, i) => {
    const ink = sceneEntityInkOf(e, i, env);
    return { ink, bounds: ink ? sceneInkBoundsOf(ink) : null };
  }));
}

/**
 * Η γωνία του κειμένου (rad→deg, `scene-entity-ink` `rotationDeg`) αλλάζει bit μόνο στο ~25% των γωνιών και φτάνει
 * στο μελάνι στο ~85% αυτών (μέτρηση dd 2026-12-06: 2000 γωνίες, 504 με άλλο bit, 428 με άλλο μελάνι). Γι' αυτό 64
 * διαστάσεις υπό γωνία· η καθεμία καταγράφεται ως sha256 των bits της (ακριβής σύγκριση, μικρό JSON).
 */
function rotatedDimensionText(): DeepBits {
  const dims: SceneEntityLike[] = Array.from({ length: 64 }, (_, k) => {
    const a = -3.11 + k * 0.0977;
    return {
      type: 'dimension', id: `dim_r${k}`, dimensionType: 'aligned', styleId: 'dimstyle_nestor_default',
      defPoints: [{ x: 10 * k, y: -7 * k }, { x: 10 * k + 2500 * Math.cos(a), y: -7 * k + 2500 * Math.sin(a) }, { x: 10 * k - 600 * Math.sin(a), y: -7 * k + 600 * Math.cos(a) }],
    };
  });
  const env = sceneInkEnvironmentOf(dims);
  return dims.map((e, i) => createHash('sha256').update(JSON.stringify(deepFloat64Bits(sceneEntityInkOf(e, i, env)))).digest('hex'));
}

function svgArcs(): DeepBits {
  const pen: SvgPen = { tx: (x) => x, ty: (y) => -y, fmt: (n) => n, scale: 1.7, strokeWidth: 0.5, background: '#ffffff', ...paperPenOf(1, 'mm', 50, 0.5) };
  const arcs: [number, number][] = [[0, 90], [33.3, 271], [-179.9, 7], [45, 44.9995], [359.5, 1e-9], [23.94, 23.94]];
  return arcs.map(([startDeg, endDeg]) => {
    const piece: InkPiece = { kind: 'stroke', prim: { kind: 'arc', center: { x: 3.25, y: -1.5 }, radius: 17.3, startDeg, endDeg } };
    return svgElementOf(piece, '#333333', pen);
  });
}

const BATCHES: Record<string, () => DeepBits> = {
  'lib/geo': () => geo(),
  'lib/geometry+solar': () => geometry(),
  'lib/terrain/terrain-point-reading': terrain,
  'services/scene-entity-ink': sceneInk,
  'services/scene-entity-ink[rotated text, sha256]': rotatedDimensionText,
  'services/svg-ink-elements[arc]': svgArcs,
};

type Golden = Record<string, DeepBits>;

describe('angle-conversion golden (παρτίδα 1: lib + services) — ΙΔΙΑ bits με την καταγραφή', () => {
  let golden: Golden;

  beforeAll(async () => {
    await ensureCadFontsRegistered(nextCadFontBytesOf);
    golden = goldenFixture<Golden>(join(__dirname, 'angle-conversion-lib-services.golden.json'), () =>
      Object.fromEntries(Object.entries(BATCHES).map(([name, run]) => [name, run()])),
    );
  });

  it('καλύπτει ακριβώς τις ομάδες', () => {
    expect(Object.keys(golden).sort()).toEqual(Object.keys(BATCHES).sort());
  });

  it('η καταγραφή είναι ουσιαστική (όχι κενά/null)', () => {
    expect(JSON.stringify(golden['services/scene-entity-ink'])).toMatch(/arc/);
  });

  it.each(Object.keys(BATCHES))('%s', (name) => {
    expect(BATCHES[name]()).toEqual(golden[name]);
  });
});
