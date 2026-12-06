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
 * - ADR-957 §3.31 — the cover picked by hand KEEPS ITS FRAME: new suggestions (a layer edit · a transition · a rebuilt
 *   source) no longer release it; its thumbnail is painted again from the new timeline (the picture may have changed).
 *   Only the person (`choose`) or a cover that went stale on a rebuilt source (`release`) changes it. The latest
 *   request wins: an older render that resolves late never overwrites a newer pick.
 *
 * @module hooks/media/usePosterFrame
 */

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';

import { sleep } from '@/lib/async-utils';
import { triggerExportDownload } from '@/lib/exports/trigger-export-download';
import {
  coverCandidateFrames,
  rankCoverCandidates,
  renderCoverFrame,
  scoreCoverFrame,
  timelineFrameCount,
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
  /** Drops the frame picked by hand: the best suggestion is the cover again (a cover that went stale, §3.31). */
  readonly release: () => void;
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

type ObjectUrls = ReturnType<typeof useObjectUrls>;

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

/** What a cover is painted from: the timeline, assets and suggestions of the render that asks. */
interface CoverSource {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  readonly suggestions: readonly CoverChoice[];
}

/** `frame` of `source` as a cover: a ready suggestion as is, else its own thumbnail (kept inside the video). */
async function coverChoiceAt(source: CoverSource, frame: number, urls: ObjectUrls): Promise<CoverChoice> {
  const { timeline, assets, suggestions } = source;
  const inside = Math.min(Math.max(0, frame), Math.max(0, timelineFrameCount(timeline) - 1));
  const ready = suggestions.find((s) => s.frame === inside);
  if (ready) return ready;
  const blob = await renderCoverFrame(timeline, inside, assets, COVER_THUMB_EDGE);
  return { frame: inside, dark: scoreCoverFrame(timeline, inside, assets).dark, url: urls.create(blob) };
}

interface PickedCover {
  readonly picked: CoverChoice | null;
  /** The pick on screen as of now — read at event time (an effect's cleanup), never a render's snapshot. */
  readonly current: MutableRefObject<CoverChoice | null>;
  /** The frame the LATEST request asked for (set before its render resolves); `null` ⇒ released. */
  readonly wanted: MutableRefObject<number | null>;
  /** Paints `frame` from `source` and makes it the cover — unless a newer request came first. */
  readonly pick: (source: CoverSource, frame: number) => Promise<void>;
  readonly release: () => void;
}

/** The hand-picked cover, with a ticket that lets only the LATEST request land. */
function usePickedCover(urls: ObjectUrls): PickedCover {
  const [picked, setPicked] = useState<CoverChoice | null>(null);
  const current = useRef<CoverChoice | null>(null);
  const wanted = useRef<number | null>(null);
  const ticket = useRef(0);
  const set = useCallback((next: CoverChoice | null, suggestions: readonly CoverChoice[]) => {
    const old = current.current;
    // The old pick's URL goes unless it is one of the suggestions (those live until the suggestions change).
    if (old && old.url !== next?.url && !suggestions.includes(old)) urls.revoke(old.url);
    current.current = next;
    setPicked(next);
  }, [urls]);
  const pick = useCallback(async (source: CoverSource, frame: number) => {
    const mine = ++ticket.current;
    wanted.current = frame;
    const choice = await coverChoiceAt(source, frame, urls);
    if (mine === ticket.current) return set(choice, source.suggestions);
    if (!source.suggestions.includes(choice)) urls.revoke(choice.url);
  }, [set, urls]);
  const release = useCallback(() => {
    ticket.current += 1;
    wanted.current = null;
    set(null, []);
  }, [set]);
  return { picked, current, wanted, pick, release };
}

export function usePosterFrame(timeline: VideoTimeline, assets: TimelineAssets, initialFrame: number | null = null): PosterFrame {
  const urls = useObjectUrls();
  const [status, setStatus] = useState<CoverSuggestionsStatus>('scoring');
  const [suggestions, setSuggestions] = useState<readonly CoverChoice[]>([]);
  const hand = usePickedCover(urls);
  useCoverSuggestions({ timeline, assets }, urls, { setStatus, setSuggestions, hand });

  const { pick } = hand;
  const choose = useCallback(
    (frame: number) => pick({ timeline, assets, suggestions }, frame),
    [assets, pick, suggestions, timeline],
  );

  useInitialPick(status, initialFrame, choose);
  const cover = hand.picked ?? suggestions[0] ?? null;
  const download = useCallback(
    async (fileName: string) => {
      if (cover === null) return;
      triggerExportDownload({ blob: await renderCoverFrame(timeline, cover.frame, assets), filename: fileName });
    },
    [assets, cover, timeline],
  );

  return { status, suggestions, cover, choose, download, pickedFrame: hand.picked?.frame ?? null, release: hand.release };
}

/** Picks `initialFrame` ONCE, when the first suggestions are settled (so the pick is painted with them at hand). */
function useInitialPick(status: CoverSuggestionsStatus, initialFrame: number | null, choose: (frame: number) => Promise<void>): void {
  const pending = useRef(initialFrame);
  useEffect(() => {
    const frame = pending.current;
    if (status === 'scoring' || frame === null) return;
    pending.current = null;
    void choose(frame);
  }, [status, choose]);
}

interface SuggestionTargets {
  readonly setStatus: (status: CoverSuggestionsStatus) => void;
  readonly setSuggestions: (choices: readonly CoverChoice[]) => void;
  readonly hand: PickedCover;
}

/**
 * (Re)computes the suggestions whenever the timeline or its assets change; a change abandons the run in flight.
 * §3.31 — the cover picked by hand is KEPT and painted again from the new timeline; its thumbnail outlives the old
 * suggestions until that repaint replaces it.
 */
function useCoverSuggestions(
  input: { readonly timeline: VideoTimeline; readonly assets: TimelineAssets },
  urls: ObjectUrls,
  targets: SuggestionTargets,
): void {
  const { timeline, assets } = input;
  const { setStatus, setSuggestions, hand: { current, wanted, pick } } = targets;
  useEffect(() => {
    let stale = false;
    const made: CoverChoice[] = [];
    setStatus('scoring');
    buildSuggestions(timeline, assets, () => stale, (blob) => urls.create(blob))
      .then((choices) => {
        if (choices === null) return;
        made.push(...choices);
        setSuggestions(choices);
        setStatus('ready');
        // The frame the person wants NOW — a pick still rendering (a re-bound cover) is not overtaken by the old one.
        const kept = wanted.current;
        if (kept !== null) void pick({ timeline, assets, suggestions: choices }, kept);
      })
      .catch((error: unknown) => {
        if (stale) return;
        logger.warn('cover suggestions failed', { error });
        setStatus('failed');
      });
    return () => {
      stale = true;
      made.filter((choice) => choice !== current.current).forEach((choice) => urls.revoke(choice.url));
    };
  }, [timeline, assets, urls, setStatus, setSuggestions, current, wanted, pick]);
}
