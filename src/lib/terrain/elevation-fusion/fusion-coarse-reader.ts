/**
 * ADR-920 §14.12 Β4 — **the reader of the coarse elevation archive**: «this tile of the archive», once — as the bytes
 * the archive stores, or as the heights decoded from them (Σ1: one mechanism, two readings, `createCoarseArchiveReaders`).
 *
 *   in memory            ─▶ the value, at once
 *   being read           ─▶ the SAME promise, joined
 *   neither              ─▶ one load (fetch + decode), under a deadline
 *
 * 🔑 **One load per tile, however many ask.** Neighbouring output tiles need the same coarse tiles; the second asker
 * joins the load of the first.
 *
 * 🔑 **Cancellation counts the waiters** (the `AsyncCache` of maplibre-contour): when one of several askers cancels, the
 * load goes on for the others; it is aborted only when the LAST one leaves. A caller's `signal` therefore never kills
 * a download another tile is waiting for.
 *
 * 🔑 **Only a success is remembered.** A failed, timed-out or abandoned load leaves nothing behind — the next ask reads
 * the network again. «The archive has no tile here» IS a success (`value: null`) and is remembered as such.
 *
 * 🔑 **Bounded by bytes** (`bounded-lru.ts`): a decoded tile of 512² is a megabyte.
 *
 * Pure of I/O: the load itself (`CoarseTileLoad`) is injected — the worker and the main-thread safety net pass the same
 * one (`fusion-tile-runtime.ts`), a test passes a table.
 *
 * @module lib/terrain/elevation-fusion/fusion-coarse-reader
 */

import { createDeadline, linkedAbortSignal, TimeoutError } from '@/lib/async-utils';
import { createBoundedLru } from '@/lib/cache/bounded-lru';
import type { ArchiveTileAddress } from '@/lib/geo/osm/osm-archive-tile';

/** The coarse archive as data — it crosses into the worker. Built from the catalogue, never written here. */
export interface CoarseArchiveRef {
  /** `https://…` (without the `pmtiles://` scheme). */
  readonly url: string;
  /** The deepest level of the archive. */
  readonly maxZoom: number;
  /** Pixels per side of its tiles. */
  readonly tileSizePx: number;
}

/** Heights in metres, row by row from the north — or `null` when the archive has no tile at that address. */
export type CoarseTileHeights = Float32Array | null;

/** Fetch + decode of one tile. Rejects on a network or decoding failure; resolves `null` for «no such tile». */
export type CoarseTileLoad<T> = (archive: CoarseArchiveRef, address: ArchiveTileAddress, signal: AbortSignal) => Promise<T | null>;

/** Where a reading came from: this reader's memory, a load this ask started, or a load another ask had started. */
export type CoarseReadingOrigin = 'memory' | 'network' | 'shared';

export interface CoarseTileReading<T> {
  readonly address: ArchiveTileAddress;
  /** `null` = the archive has no tile at that address. */
  readonly value: T | null;
  readonly origin: CoarseReadingOrigin;
}

export interface FusionCoarseReader<T> {
  /** Rejects with an `AbortError` when `signal` aborts first, with a `TimeoutError` when the deadline passes. */
  readonly read: (archive: CoarseArchiveRef, address: ArchiveTileAddress, signal: AbortSignal) => Promise<CoarseTileReading<T>>;
}

export interface FusionCoarseReaderOptions<T> {
  readonly load: CoarseTileLoad<T>;
  readonly maxBytes: number;
  readonly timeoutMs: number;
  /** Bytes one remembered value holds. */
  readonly weigh: (value: T) => number;
  /** Throws when a loaded value cannot be a tile of this archive — it is then a failed load, never remembered. */
  readonly check?: (value: T, archive: CoarseArchiveRef) => void;
}

/** The error MapLibre recognises as «the request was cancelled» (`isAbortError`: an `Error` named `AbortError`). */
export function fusionAbortError(): Error {
  const error = new Error('terrain-fusion: request aborted');
  error.name = 'AbortError';
  return error;
}

/** Weight of a remembered «no tile here»: it holds no heights, but it must still be evictable. */
const ABSENT_WEIGHT_BYTES = 64;

interface Flight<T> {
  readonly promise: Promise<T | null>;
  readonly abandon: () => void;
  waiting: number;
}

export function createFusionCoarseReader<T>(options: FusionCoarseReaderOptions<T>): FusionCoarseReader<T> {
  const { load, timeoutMs, weigh, check } = options;
  const settled = createBoundedLru<{ readonly value: T | null }>({
    maxWeight: options.maxBytes,
    weigh: ({ value }) => (value === null ? ABSENT_WEIGHT_BYTES : weigh(value)),
  });
  const flights = new Map<string, Flight<T>>();

  const start = (key: string, archive: CoarseArchiveRef, address: ArchiveTileAddress): Flight<T> => {
    const deadline = createDeadline(timeoutMs);
    const abandoned = new AbortController();
    const promise = load(archive, address, linkedAbortSignal(deadline.signal, abandoned.signal))
      .then((value) => {
        if (value !== null) check?.(value, archive);
        settled.set(key, { value });
        return value;
      }, (error: unknown) => {
        throw deadline.signal.aborted && !abandoned.signal.aborted ? new TimeoutError(timeoutMs) : error;
      })
      .finally(() => {
        deadline.dispose();
        if (flights.get(key) === flight) flights.delete(key);
      });
    // A load every waiter has left rejects with nobody listening; that is not an unhandled error.
    promise.catch(() => undefined);
    const flight: Flight<T> = { promise, abandon: () => abandoned.abort(), waiting: 0 };
    flights.set(key, flight);
    return flight;
  };

  const join = (flight: Flight<T>, key: string, signal: AbortSignal): Promise<T | null> =>
    new Promise((resolve, reject) => {
      flight.waiting++;
      const onAbort = (): void => {
        if (--flight.waiting <= 0 && flights.get(key) === flight) {
          flights.delete(key);
          flight.abandon();
        }
        reject(fusionAbortError());
      };
      signal.addEventListener('abort', onAbort, { once: true });
      const settle = (): void => signal.removeEventListener('abort', onAbort);
      flight.promise.then((value) => { settle(); resolve(value); }, (error: unknown) => { settle(); reject(error); });
    });

  return {
    read: async (archive, address, signal) => {
      if (signal.aborted) throw fusionAbortError();
      const key = `${archive.url}#${address.z}/${address.x}/${address.y}`;
      const known = settled.get(key);
      if (known !== undefined) return { address, value: known.value, origin: 'memory' };
      const flying = flights.get(key);
      const flight = flying ?? start(key, archive, address);
      return { address, value: await join(flight, key, signal), origin: flying === undefined ? 'network' : 'shared' };
    },
  };
}

// ── the two readings of one archive ─────────────────────────────────────────────────────────────────────────────────

/**
 * One archive, read two ways (ADR-920 §14.12 Σ1) — and fetched ONCE per tile: the heights are decoded from the bytes
 * the `encoded` reader holds, so a tile handed to the map as it is and later needed as heights (a deeper mosaic under
 * it) costs one request, not two.
 */
export interface CoarseArchiveReaders {
  /** The archive's own bytes of a tile: an encoded image, exactly as stored. Never hand them out — give a copy. */
  readonly encoded: FusionCoarseReader<ArrayBuffer>;
  /** The heights of a tile in metres, row by row from the north. */
  readonly heights: FusionCoarseReader<Float32Array>;
}

export interface CoarseArchiveReadersOptions {
  /** The bytes of one tile from the archive. Rejects on a network failure; resolves `null` for «no such tile». */
  readonly fetch: CoarseTileLoad<ArrayBuffer>;
  /** Encoded image → heights. Must not keep or detach `encoded`. */
  readonly decode: (encoded: ArrayBuffer) => Promise<Float32Array>;
  readonly encodedMaxBytes: number;
  readonly heightsMaxBytes: number;
  readonly timeoutMs: number;
}

export function createCoarseArchiveReaders(options: CoarseArchiveReadersOptions): CoarseArchiveReaders {
  const { fetch, decode, timeoutMs } = options;
  const encoded = createFusionCoarseReader<ArrayBuffer>({
    load: fetch,
    maxBytes: options.encodedMaxBytes,
    timeoutMs,
    weigh: (bytes) => bytes.byteLength,
  });
  const heights = createFusionCoarseReader<Float32Array>({
    load: async (archive, address, signal) => {
      const { value } = await encoded.read(archive, address, signal);
      return value === null ? null : decode(value);
    },
    maxBytes: options.heightsMaxBytes,
    timeoutMs,
    weigh: (tile) => tile.byteLength,
    check: (tile, archive) => {
      if (tile.length !== archive.tileSizePx * archive.tileSizePx) {
        throw new Error(`terrain-fusion: coarse tile of ${tile.length} heights, expected ${archive.tileSizePx}²`);
      }
    },
  });
  return { encoded, heights };
}

