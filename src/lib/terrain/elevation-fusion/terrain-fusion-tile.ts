/**
 * ADR-920 §14.12 Β3 — **the elevation mosaic of one tile**: `(z, x, y)` + survey + coarse field → Terrarium pixels.
 *
 * 🔑 **Every pixel is the fused ground at the CENTRE of that pixel** (`fuseElevationInto`, a pure function of the
 * point). MapLibre reads DEM pixels as cell centres (since 6.9.1) and back-fills each tile's border from its
 * neighbour, so two tiles — and two zoom levels at or beyond the archive's deepest — describe one surface.
 *
 * 🔑 **Never empty, always the same size.** A tile without coarse data is 0 m everywhere, not a missing tile (an empty
 * answer drops the terrain to a z ≤ 5 ancestor), and every tile has `tileSizePx²` pixels (MapLibre throws `dem dimension
 * mismatch` otherwise). The size is the caller's: it is the `tileSizePx` of the elevation source (`basemap-catalog.ts`).
 *
 * 🔑 **The cheap road is the common one.** Β0 measured that most requested tiles do not touch the plot (and many are
 * shallow levels): a tile whose box misses the survey's reach never asks the survey anything.
 *
 * 🔑 **The tile takes the lattice road into the survey's frame** (Β3.1): the same `fuseElevationInto`, with the survey's
 * measured lattice of the projection instead of the projection itself. Measured in plain Node, 512²: a tile half in the
 * transition zone fell from 1.139 ms to 57 ms, one that misses the survey from ~75 ms to 13 ms (ADR-920 §14.12 «βήμα
 * Β3.1», with the limits of that measurement). The exact road remains the definition the tile is tested against, pixel
 * by pixel.
 *
 * 🔑 **The survey is asked only where it can answer** (Σ2 · Σ3). `fuseElevationInto` remains the definition of every
 * pixel, but a pixel whose centre lies outside the survey's `geoReach` is, by that definition, the coarse reading and
 * nothing else — so it is written by the row reading of the coarse field (`coarseRowInto`: the same expressions, the
 * same bits) without the judge, the sink or a count per pixel. The general road runs only in the window of pixels whose
 * centre passes the very test the judge makes. A tile that misses the survey has no window at all.
 *
 * 🔑 **At or below the archive's deepest level, a tile that misses the survey IS the archive's tile** (Σ1,
 * {@link fusedTileIsArchiveTile}): the pixel centres coincide, every weight is exactly `0` or `1`, and a Terrarium height
 * survives `Float32` and the write back unchanged (24 bits). The handler then hands the map the archive's own bytes.
 *
 * The output is bytes, not an image: turning them into an `ImageBitmap` is the protocol's business (Β4), in a worker.
 *
 * Pure and deterministic: the same inputs give the same bytes, on the main thread and in a worker alike.
 *
 * @module lib/terrain/elevation-fusion/terrain-fusion-tile
 */

import type { ArchiveTileAddress } from '@/lib/geo/osm/osm-archive-tile';
import { TERRARIUM_BYTES_PER_PIXEL, writeTerrarium } from '@/lib/maps/elevation-terrarium';
import { MAPLIBRE_TILE_SIZE_PX, worldPixelToLngLat } from '@/lib/maps/metric-size';

import { coarseColumnsOf, coarseRowInto, type CoarseColumns, type CoarseElevationField } from './coarse-elevation-field';
import {
  createFusedElevationSink,
  fuseElevationInto,
  type FusedElevationSink,
  type TerrainElevationProvenance,
} from './terrain-fused-elevation';
import type { TerrainFusionSurface } from './terrain-fusion-surface';

export interface FusedElevationTileRequest {
  readonly tile: ArchiveTileAddress;
  /** Pixels per side — the `tileSizePx` of the elevation source. */
  readonly tileSizePx: number;
  /** The coarse field around this tile (`coarsePrimaryFor`), or `null` when the archive has nothing here. */
  readonly coarse: CoarseElevationField | null;
  /** The survey, or `null` when there is none to fuse (the tile is then a resampling of the coarse model). */
  readonly surface: TerrainFusionSurface | null;
}

export interface FusedElevationTile {
  /** `tileSizePx² × 4` bytes, Terrarium, opaque, first row = north. */
  readonly rgba: Uint8ClampedArray<ArrayBuffer>;
  /** How many pixels took their height from each provenance — they sum to `tileSizePx²`. */
  readonly pixels: Readonly<Record<TerrainElevationProvenance, number>>;
}

/** Mercator coordinate (in [0, 1]) of the centre of pixel `i` of a tile at index `tileIndex` of a level `n` tiles wide. */
function centreOf(tileIndex: number, i: number, tileSizePx: number, n: number): number {
  return (tileIndex + (i + 0.5) / tileSizePx) / n;
}

const lngOf = (u: number): number => worldPixelToLngLat(u * MAPLIBRE_TILE_SIZE_PX, 0, 0)[0];
const latOf = (v: number): number => worldPixelToLngLat(0, v * MAPLIBRE_TILE_SIZE_PX, 0)[1];

/** Does the box of the tile touch the reach of the survey on the earth? */
function touchesSurvey(tile: ArchiveTileAddress, surface: TerrainFusionSurface): boolean {
  const n = 2 ** tile.z;
  const { west, east, south, north } = surface.geoReach;
  return lngOf((tile.x + 1) / n) >= west && lngOf(tile.x / n) <= east
    && latOf(tile.y / n) >= south && latOf((tile.y + 1) / n) <= north;
}

/**
 * Is the mosaic of this tile the archive's own tile, height for height (Σ1)? True at or below the archive's deepest
 * level for a tile the survey cannot touch — PROVIDED the output tile has the size of the archive's tiles and the
 * archive HAS the tile (without it the mosaic is the 0 m stand-in, which no archive byte describes).
 */
export function fusedTileIsArchiveTile(
  tile: ArchiveTileAddress,
  surface: TerrainFusionSurface | null,
  archiveMaxZoom: number,
): boolean {
  return tile.z <= archiveMaxZoom && (surface === null || !touchesSurvey(tile, surface));
}

/** The pixels whose centre lies inside the survey's `geoReach` — the only ones the survey is asked about. */
interface SurveyWindow {
  readonly surface: TerrainFusionSurface;
  readonly firstColumn: number;
  readonly lastColumn: number;
  readonly firstRow: number;
  readonly lastRow: number;
  readonly lngs: Float64Array;
  readonly lats: Float64Array;
}

/** First and last index whose value is not outside `[min, max]` — the very comparison of the judge — or `null`. */
function spanWithin(values: Float64Array, min: number, max: number): readonly [number, number] | null {
  let first = -1;
  let last = -1;
  for (let i = 0; i < values.length; i++) {
    if (values[i] < min || values[i] > max) continue;
    if (first < 0) first = i;
    last = i;
  }
  return first < 0 ? null : [first, last];
}

/**
 * The window of a tile whose pixel centres are at Mercator `us` × `vs`, or `null` when no centre is inside the reach.
 * A pixel left out fails the judge's own test on the same numbers, so the general road would call it `outside` too.
 */
function surveyWindowOf(surface: TerrainFusionSurface, us: Float64Array, vs: Float64Array): SurveyWindow | null {
  const { west, east, south, north } = surface.geoReach;
  const lngs = us.map(lngOf);
  const lats = vs.map(latOf);
  const columns = spanWithin(lngs, west, east);
  const rows = spanWithin(lats, south, north);
  if (columns === null || rows === null) return null;
  return { surface, firstColumn: columns[0], lastColumn: columns[1], firstRow: rows[0], lastRow: rows[1], lngs, lats };
}

/** One tile being written: everything allocated once, a quarter of a million pixels with no allocation per pixel. */
interface Mosaic {
  readonly tileSizePx: number;
  readonly us: Float64Array;
  readonly coarse: CoarseElevationField | null;
  readonly columns: CoarseColumns | null;
  /** The coarse heights of the row being written. */
  readonly rowM: Float64Array;
  readonly rgba: Uint8ClampedArray<ArrayBuffer>;
  readonly pixels: Record<TerrainElevationProvenance, number>;
  readonly sink: FusedElevationSink;
  readonly point: { u: number; v: number; lng: number; lat: number };
}

/** Columns `from … to − 1` of a row, where only the coarse ground exists: the coarse reading, or 0 m without one. */
function writeCoarseRun(mosaic: Mosaic, row: number, v: number, from: number, to: number): void {
  if (from >= to) return;
  const { coarse, columns, rowM, rgba, tileSizePx } = mosaic;
  const known = coarse !== null && columns !== null && coarseRowInto(rowM, coarse, columns, v, from, to);
  if (!known) rowM.fill(0, from, to);
  const rowAt = row * tileSizePx;
  for (let column = from; column < to; column++) {
    writeTerrarium(rgba, (rowAt + column) * TERRARIUM_BYTES_PER_PIXEL, rowM[column]);
  }
  mosaic.pixels[known ? 'indicative' : 'none'] += to - from;
}

/** The columns of a row inside the window: the general road, pixel by pixel. */
function writeSurveyRun(mosaic: Mosaic, window: SurveyWindow, row: number, v: number): void {
  const { us, coarse, rgba, pixels, sink, point, tileSizePx } = mosaic;
  point.v = v;
  point.lat = window.lats[row];
  for (let column = window.firstColumn; column <= window.lastColumn; column++) {
    point.u = us[column];
    point.lng = window.lngs[column];
    fuseElevationInto(sink, window.surface, coarse, point, 'lattice');
    writeTerrarium(rgba, (row * tileSizePx + column) * TERRARIUM_BYTES_PER_PIXEL, sink.elevationM);
    pixels[sink.provenance]++;
  }
}

/** The mosaic of one tile. */
export function composeFusedElevationTile(request: FusedElevationTileRequest): FusedElevationTile {
  const { tile, tileSizePx, coarse, surface } = request;
  const n = 2 ** tile.z;
  const us = Float64Array.from({ length: tileSizePx }, (_, column) => centreOf(tile.x, column, tileSizePx, n));
  const vs = Float64Array.from({ length: tileSizePx }, (_, row) => centreOf(tile.y, row, tileSizePx, n));
  const mosaic: Mosaic = {
    tileSizePx,
    us,
    coarse,
    columns: coarse === null ? null : coarseColumnsOf(coarse, us),
    rowM: new Float64Array(tileSizePx),
    rgba: new Uint8ClampedArray(tileSizePx * tileSizePx * TERRARIUM_BYTES_PER_PIXEL),
    pixels: { measured: 0, interpolated: 0, indicative: 0, none: 0 },
    sink: createFusedElevationSink(),
    point: { u: 0, v: 0, lng: 0, lat: 0 },
  };
  const window = surface !== null && touchesSurvey(tile, surface) ? surveyWindowOf(surface, us, vs) : null;
  for (let row = 0; row < tileSizePx; row++) {
    if (window === null || row < window.firstRow || row > window.lastRow) {
      writeCoarseRun(mosaic, row, vs[row], 0, tileSizePx);
      continue;
    }
    writeCoarseRun(mosaic, row, vs[row], 0, window.firstColumn);
    writeSurveyRun(mosaic, window, row, vs[row]);
    writeCoarseRun(mosaic, row, vs[row], window.lastColumn + 1, tileSizePx);
  }
  return { rgba: mosaic.rgba, pixels: mosaic.pixels };
}

