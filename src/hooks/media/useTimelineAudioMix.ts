'use client';

/**
 * ADR-957 §3.19 — the timeline's music, decoded once per track and mixed by THE mixer (`mixTimelineAudio`).
 *
 * One hook feeds three readers: the player plays `mix.buffer`, the panel shows `mix.loudness`, and the export
 * encodes from `audioAssets` through the SAME mixer — so what is heard and measured is what is published.
 *
 * - No music ⇒ nothing is fetched or decoded, and no audio context exists (`status: 'none'`).
 * - The track is decoded when its id changes; the mix is re-rendered DEBOUNCED when only levels/fades change.
 * - Every run owns an AbortController: a newer setting, a new track or unmount aborts the older run, and only the
 *   latest result is ever stored (last wins).
 * - Only registry tracks resolve (`musicAssetUrl`): an id that is not in the registry is an error, never a fetch.
 *
 * @module hooks/media/useTimelineAudioMix
 */

import { useEffect, useMemo, useState } from 'react';

import { musicAssetUrl } from '@/config/music-assets';
import {
  collectTimelineAudioIds,
  loadTimelineAudio,
  mixTimelineAudio,
  timelineDurationSec,
  type RenderedAudioMix,
  type TimelineAudioAssets,
  type TimelineAudioReport,
  type TimelineAudioSources,
  type VideoTimeline,
} from '@/lib/media/video-composer';

/** Settle time before a level/fade change is re-mixed (a slider drag emits dozens of values). */
const MIX_DEBOUNCE_MS = 300;

/**
 * `decoded` = the tracks' buffers as soon as they are decoded — present while a level/fade change is being re-mixed,
 * so the lane's waveform (built from these SAME buffers) does not blink on every slider move.
 */
export type TimelineAudioMixState =
  | { readonly status: 'none' }
  | { readonly status: 'loading'; readonly decoded?: TimelineAudioAssets }
  | {
      readonly status: 'ready';
      readonly audioAssets: TimelineAudioAssets;
      readonly mix: RenderedAudioMix;
      readonly decoded: TimelineAudioAssets;
    }
  | { readonly status: 'error' };

const NONE: TimelineAudioMixState = { status: 'none' };
const LOADING: TimelineAudioMixState = { status: 'loading' };
const ERROR: TimelineAudioMixState = { status: 'error' };

/** `id → URL` for every audio id of the timeline, or `null` when one is not a registry track. */
function registrySources(ids: readonly string[]): TimelineAudioSources | null {
  const entries = ids.map((id) => [id, musicAssetUrl(id)] as const);
  if (entries.some(([, url]) => url === undefined)) return null;
  return Object.fromEntries(entries) as TimelineAudioSources;
}

/**
 * The sound as the ONE preflight judges it in the editor: the mix measured here IS the buffer the export encodes.
 * Still mixing / failed ⇒ `undefined` (audio not judged yet). `dropped` (no AAC) is known only at export time.
 */
export function audioReportOf(state: TimelineAudioMixState): TimelineAudioReport | undefined {
  if (state.status === 'none') return { status: 'none' };
  if (state.status !== 'ready') return undefined;
  const { loudness, normalizationGainDb, limiterReductionDb, limitedBy } = state.mix;
  return { status: 'included', loudness, normalizationGainDb, limiterReductionDb, limitedBy };
}

const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === 'AbortError';

/** Decoded buffers of the timeline's tracks — refetched only when the SET of ids changes. */
function useDecodedAudio(idsKey: string): TimelineAudioAssets | 'none' | 'loading' | 'error' {
  const [decoded, setDecoded] = useState<{ key: string; assets: TimelineAudioAssets } | 'error' | null>(null);
  useEffect(() => {
    if (idsKey === '') return undefined;
    const sources = registrySources(idsKey.split('\n'));
    if (sources === null) {
      setDecoded('error');
      return undefined;
    }
    const controller = new AbortController();
    setDecoded(null);
    loadTimelineAudio(sources, controller.signal).then(
      (assets) => { if (!controller.signal.aborted) setDecoded({ key: idsKey, assets }); },
      (error: unknown) => { if (!controller.signal.aborted && !isAbort(error)) setDecoded('error'); },
    );
    return () => controller.abort();
  }, [idsKey]);
  if (idsKey === '') return 'none';
  if (decoded === 'error') return 'error';
  return decoded !== null && decoded.key === idsKey ? decoded.assets : 'loading';
}

export function useTimelineAudioMix(timeline: VideoTimeline): TimelineAudioMixState {
  const { audio } = timeline;
  const idsKey = useMemo(() => collectTimelineAudioIds(audio).join('\n'), [audio]);
  const durationSec = useMemo(() => timelineDurationSec(timeline), [timeline]);
  const decoded = useDecodedAudio(idsKey);
  const [mixed, setMixed] = useState<{ assets: TimelineAudioAssets; mix: RenderedAudioMix } | 'error' | null>(null);

  useEffect(() => {
    if (typeof decoded === 'string') return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      mixTimelineAudio({ audio, assets: decoded, durationSec, signal: controller.signal }).then(
        (mix) => { if (!controller.signal.aborted) setMixed(mix === null ? null : { assets: decoded, mix }); },
        (error: unknown) => { if (!controller.signal.aborted && !isAbort(error)) setMixed('error'); },
      );
    }, MIX_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [audio, decoded, durationSec]);

  if (decoded === 'none') return NONE;
  if (decoded === 'error' || mixed === 'error') return ERROR;
  if (decoded === 'loading') return LOADING;
  if (mixed === null || mixed.assets !== decoded) return { status: 'loading', decoded };
  return { status: 'ready', audioAssets: decoded, mix: mixed.mix, decoded };
}
