/**
 * ADR-957 Μ4 — the ONE loader of timeline assets: every image a timeline paints, downloaded and DECODED before the
 * first frame, because `renderTimelineFrame` is synchronous and deterministic (it never waits on the network).
 *
 * Shared by every caller that renders a timeline — the preview player, the export, the key-frame measurement
 * harness — so «how an asset becomes pixels» is answered once.
 *
 * 🔑 **All or nothing, nothing leaked**: if one image fails, the bitmaps already decoded are closed and ONE typed
 *   error names the asset (`asset-unavailable`) — the caller translates the code (ADR-957 §3.3).
 * 🔑 **Release is explicit** (`releaseTimelineAssets`): an `ImageBitmap` holds decoded pixels outside the JS heap
 *   until `close()`; a 1080×1920 photo is ~8 MB, so a preview that unmounts gives them back.
 *
 * @module lib/media/video-composer/load-timeline-assets
 */

import { TimelineCompositionError } from './timeline-errors';
import type { TimelineAssets, TimelineImage } from './timeline-types';

/** `assetId → URL` of every image to load (normally the ids of `collectTimelineAssetIds`). */
export type TimelineAssetSources = Readonly<Record<string, string>>;

/**
 * The ONE download of a timeline asset (SSoT): `fetch` → `read` the body, with ONE error contract —
 * HTTP failure, network failure or unreadable body ⇒ `TimelineCompositionError('asset-unavailable', assetId)`;
 * cancellation ⇒ `signal.reason` (never `asset-unavailable`).
 *
 * Consumers: `loadTimelineImage` here (`r => r.blob()`) and `loadTimelineAudio` (`audio/load-timeline-audio.ts`,
 * `r => r.arrayBuffer()`, ADR-957 §3.19). Decoding stays with each caller.
 */
export async function fetchTimelineAssetBody<T>(
  assetId: string,
  url: string,
  signal: AbortSignal | undefined,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  try {
    const response = await fetch(url, { credentials: 'same-origin', signal });
    if (!response.ok) throw new TimelineCompositionError('asset-unavailable', assetId);
    return await read(response);
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    throw error instanceof TimelineCompositionError ? error : new TimelineCompositionError('asset-unavailable', assetId);
  }
}

async function loadTimelineImage(assetId: string, url: string, signal: AbortSignal | undefined): Promise<TimelineImage> {
  const blob = await fetchTimelineAssetBody(assetId, url, signal, (response) => response.blob());
  try {
    const bitmap = await createImageBitmap(blob);
    return { source: bitmap, width: bitmap.width, height: bitmap.height };
  } catch {
    throw new TimelineCompositionError('asset-unavailable', assetId);
  }
}

function closeImage(image: TimelineImage): void {
  if (typeof ImageBitmap !== 'undefined' && image.source instanceof ImageBitmap) image.source.close();
}

/** Downloads and decodes every source in parallel. Rejects with the first failure, after closing what did load. */
export async function loadTimelineAssets(sources: TimelineAssetSources, signal?: AbortSignal): Promise<TimelineAssets> {
  const ids = Object.keys(sources);
  const settled = await Promise.allSettled(ids.map((id) => loadTimelineImage(id, sources[id], signal)));
  const loaded = new Map<string, TimelineImage>();
  let failure: unknown = null;
  settled.forEach((result, i) => {
    if (result.status === 'fulfilled') loaded.set(ids[i], result.value);
    else failure ??= result.reason;
  });
  if (failure !== null || signal?.aborted) {
    releaseTimelineAssets(loaded);
    throw signal?.aborted ? signal.reason : failure;
  }
  return loaded;
}

/** Frees the decoded pixels of every bitmap asset. The map must not be rendered from afterwards. */
export function releaseTimelineAssets(assets: TimelineAssets): void {
  for (const image of assets.values()) closeImage(image);
}
