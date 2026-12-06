'use client';

/**
 * ADR-957 §3.16 · ADR-956 §4.2 — the cover of a timeline preview: three suggestions (YouTube Shorts) plus «this
 * frame» from the player itself, frame-exact.
 *
 * - Suggestions: `coverCandidateFrames` (structure: frames at rest) → `scoreCoverFrame` (pixels: dark · sharpness)
 *   → `rankCoverCandidates`. The best one is the cover until the human picks another.
 * - Thumbnails are small WebPs painted by THE renderer; the full cover is rendered only when downloaded.
 * - Scoring yields to the browser between frames and is abandoned when the timeline or assets change (no stale
 *   suggestions); every object URL this hook creates is revoked when replaced or on unmount.
 * - ADR-957 §3.31 (Κ5 Φ2): `initialFrame` (a stored recipe's cover, read on mount only) is picked as soon as the first
 *   suggestions are settled; `pickedFrame` is the frame picked by hand (what the recipe stores) — `null` while the
 *   cover is the best suggestion.
 *
 * @module hooks/media/usePosterFrame
 */

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import { sleep } from '@/lib/async-utils';
import { triggerExportDownload } from '@/lib/exports/trigger-export-download';
import {
  coverCandidateFrames,
  rankCoverCandidates,
  renderCoverFrame,
  scoreCoverFrame,
  type ScoredCoverCandidate,
  type TimelineAssets,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import { createModuleLogger } from '@/lib/telemetry';

const logger = createModuleLogger('POSTER_FRAME');

/** Long edge of a picker thumbnail (CSS shows it at ~120 px; ×2 for high-density screens, with margin). */
const COVER_THUMB_EDGE = 320;

export interface CoverChoice {
  readonly frame: number;
  readonly url: string;
  readonly dark: boolean;
}

export type CoverSuggestionsStatus = 'scoring' | 'ready' | 'failed';

export interface PosterFrame {
  readonly status: CoverSuggestionsStatus;
  readonly suggestions: readonly CoverChoice[];
  /** The cover; `null` until the first suggestion (or a pick) is ready. */
  readonly cover: CoverChoice | null;
  /** Make `frame` the cover (a suggestion, or the frame on screen). */
  readonly choose: (frame: number) => Promise<void>;
  /** Download the cover at full size as `fileName` (WebP). */
  readonly download: (fileName: string) => Promise<void>;
  /** The frame picked by hand; `null` ⇒ the cover is the best suggestion. */
  readonly pickedFrame: number | null;
}

/** Remembers every object URL it hands out, so they are all revoked when no longer shown. */
function useObjectUrls() {
  const live = useRef(new Set<string>());
  useEffect(() => {
    const urls = live.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);
  const create = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob);
    live.current.add(url);
    return url;
  }, []);
  const revoke = useCallback((url: string | undefined) => {
    if (url === undefined || !live.current.delete(url)) return;
    URL.revokeObjectURL(url);
  }, []);
  // Stable identity: the suggestions effect depends on it and must not re-run on every render.
  return useMemo(() => ({ create, revoke }), [create, revoke]);
}

async function buildSuggestions(
  timeline: VideoTimeline,
  assets: TimelineAssets,
  isStale: () => boolean,
  toUrl: (blob: Blob) => string,
): Promise<readonly CoverChoice[] | null> {
  const scored: ScoredCoverCandidate[] = [];
  for (const candidate of coverCandidateFrames(timeline)) {
    await sleep(0); // παραχώρηση στον browser ανάμεσα στα καρέ (SSoT `lib/async-utils`)
    if (isStale()) return null;
    scored.push({ ...candidate, ...scoreCoverFrame(timeline, candidate.frame, assets) });
  }
  const choices: CoverChoice[] = [];
  for (const best of rankCoverCandidates(scored)) {
    const blob = await renderCoverFrame(timeline, best.frame, assets, COVER_THUMB_EDGE);
    if (isStale()) return null;
    choices.push({ frame: best.frame, dark: best.dark, url: toUrl(blob) });
  }
  return choices;
}

export function usePosterFrame(timeline: VideoTimeline, assets: TimelineAssets, initialFrame: number | null = null): PosterFrame {
  const urls = useObjectUrls();
  const [status, setStatus] = useState<CoverSuggestionsStatus>('scoring');
  const [suggestions, setSuggestions] = useState<readonly CoverChoice[]>([]);
  const [picked, setPicked] = useState<CoverChoice | null>(null);
  useCoverSuggestions(timeline, assets, urls, { setStatus, setSuggestions, setPicked });

  const choose = useCallback(
    async (frame: number) => {
      const ready = suggestions.find((s) => s.frame === frame);
      if (ready) return setPicked((old) => replaceChoice(old, ready, suggestions, urls.revoke));
      const blob = await renderCoverFrame(timeline, frame, assets, COVER_THUMB_EDGE);
      const own: CoverChoice = { frame, dark: scoreCoverFrame(timeline, frame, assets).dark, url: urls.create(blob) };
      setPicked((old) => replaceChoice(old, own, suggestions, urls.revoke));
    },
    [assets, suggestions, timeline, urls],
  );

  useInitialPick(status, initialFrame, choose);
  const cover = picked ?? suggestions[0] ?? null;
  const download = useCallback(
    async (fileName: string) => {
      if (cover === null) return;
      triggerExportDownload({ blob: await renderCoverFrame(timeline, cover.frame, assets), filename: fileName });
    },
    [assets, cover, timeline],
  );

  return { status, suggestions, cover, choose, download, pickedFrame: picked?.frame ?? null };
}

/** Picks `initialFrame` ONCE, when the first suggestions are settled (a pick before them would be released by them). */
function useInitialPick(status: CoverSuggestionsStatus, initialFrame: number | null, choose: (frame: number) => Promise<void>): void {
  const pending = useRef(initialFrame);
  useEffect(() => {
    const frame = pending.current;
    if (status === 'scoring' || frame === null) return;
    pending.current = null;
    void choose(frame);
  }, [status, choose]);
}

/** The old pick's URL is revoked unless it is one of the suggestions (those live until the suggestions change). */
function replaceChoice(
  old: CoverChoice | null,
  next: CoverChoice,
  suggestions: readonly CoverChoice[],
  revoke: (url: string | undefined) => void,
): CoverChoice {
  if (old && old.url !== next.url && !suggestions.includes(old)) revoke(old.url);
  return next;
}

interface SuggestionSetters {
  readonly setStatus: (status: CoverSuggestionsStatus) => void;
  readonly setSuggestions: (choices: readonly CoverChoice[]) => void;
  readonly setPicked: Dispatch<SetStateAction<CoverChoice | null>>;
}

/** (Re)computes the suggestions whenever the timeline or its assets change; a change abandons the run in flight. */
function useCoverSuggestions(
  timeline: VideoTimeline,
  assets: TimelineAssets,
  urls: ReturnType<typeof useObjectUrls>,
  set: SuggestionSetters,
): void {
  const { setStatus, setSuggestions, setPicked } = set;
  useEffect(() => {
    let stale = false;
    const made: CoverChoice[] = [];
    setStatus('scoring');
    buildSuggestions(timeline, assets, () => stale, (blob) => urls.create(blob))
      .then((choices) => {
        if (choices === null) return;
        made.push(...choices);
        setSuggestions(choices);
        // New suggestions ⇒ the best one is the cover again; a frame picked by hand is released.
        setPicked((old) => {
          if (old) urls.revoke(old.url);
          return null;
        });
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (stale) return;
        logger.warn('cover suggestions failed', { error });
        setStatus('failed');
      });
    return () => {
      stale = true;
      made.forEach((choice) => urls.revoke(choice.url));
    };
  }, [timeline, assets, urls, setStatus, setSuggestions, setPicked]);
}
