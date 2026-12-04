'use client';
/**
 * @fileoverview **Η αναπαραγωγή ενός χρονολογίου** — play/pause/seek/βήμα/J-K-L πάνω στο καθαρό ρολόι
 * `playbackFrameAt` (ADR-957, `lib/media/video-composer/playback-clock`).
 * @related components/video-composer/TimelinePreviewPlayer (ο καταναλωτής) · Remotion `use-playback.ts` (το πρότυπο)
 * @module hooks/media/useTimelinePlayback
 *
 * 🔑 **Καρέ = συνάρτηση του χρόνου που πέρασε, όχι του πλήθους των `requestAnimationFrame`**: σε αργή συσκευή η
 *   προεπισκόπηση ΠΗΔΑ καρέ αντί να επιβραδύνεται — διαρκεί όσο το MP4 που θα κατέβει.
 * 🔑 **Νέα κατάσταση React μόνο όταν αλλάζει καρέ**: η οθόνη ανανεώνεται 60–120 φορές το δευτερόλεπτο, το χρονολόγιο
 *   έχει 30 καρέ — ο καταναλωτής ζωγραφίζει 30 φορές, όχι 120 (πνεύμα ADR-040).
 * 🔑 **Κρυμμένη καρτέλα ⇒ παύση** (`visibilitychange`): ο browser παγώνει το rAF ούτως ή άλλως· η ρητή παύση κάνει την
 *   επιστροφή προβλέψιμη (ο άνθρωπος βρίσκει το καρέ που άφησε, όχι άλμα). Κάθε play/seek/αλλαγή ταχύτητας ξαναγκυρώνει.
 * 🔑 **Ρολόι = `performance.now()`** — η ίδια χρονική βάση με το όρισμα του rAF (DOMHighResTimeStamp).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';

import {
  anchorPlayback,
  clampPlaybackFrame,
  playbackFrameAt,
  playbackStartFrame,
  shuttleRate,
  type PlaybackAnchor,
  type PlaybackRate,
  type PlaybackTiming,
} from '@/lib/media/video-composer';

export interface TimelinePlayback {
  /** Το καρέ στην οθόνη (0 … frameCount − 1). */
  readonly frame: number;
  /** `null` = σταματημένο· αλλιώς η προσημασμένη ταχύτητα (1 = κανονική μπροστά). */
  readonly rate: PlaybackRate | null;
  readonly play: () => void;
  readonly pause: () => void;
  /** Αναπαραγωγή ↔ παύση (Space · K-ως-εναλλαγή όπως στο YouTube). */
  readonly toggle: () => void;
  /** J (`-1`) / L (`+1`): ξεκίνα προς τα εκεί, ή διπλασίασε αν ήδη παίζει προς τα εκεί. */
  readonly shuttle: (direction: 1 | -1) => void;
  /** Πήγαινε στο καρέ (κόβεται στα όρια). Παίζοντας, η αναπαραγωγή συνεχίζει από εκεί. */
  readonly seekFrame: (frame: number) => void;
  /** Μετακίνηση κατά `delta` καρέ από το τρέχον (αρνητικό = πίσω). */
  readonly stepFrames: (delta: number) => void;
}

export function useTimelinePlayback(timing: PlaybackTiming): TimelinePlayback {
  const [frame, setFrame] = useState(0);
  const [rate, setRate] = useState<PlaybackRate | null>(null);
  const frameRef = useRef(0);
  const rateRef = useRef<PlaybackRate | null>(null);
  const anchorRef = useRef<PlaybackAnchor | null>(null);
  const timingRef = useRef(timing);

  useLayoutEffect(() => {
    timingRef.current = timing;
    rateRef.current = rate;
  }, [timing, rate]);

  const commitFrame = useCallback((next: number) => {
    if (next === frameRef.current) return;
    frameRef.current = next;
    setFrame(next);
  }, []);

  const seekFrame = useCallback((target: number) => {
    const next = clampPlaybackFrame(target, timingRef.current);
    commitFrame(next);
    const anchor = anchorRef.current;
    if (anchor !== null) anchorRef.current = anchorPlayback(next, performance.now(), anchor.rate);
  }, [commitFrame]);

  const stepFrames = useCallback((delta: number) => seekFrame(frameRef.current + delta), [seekFrame]);

  const start = useCallback((next: PlaybackRate) => {
    commitFrame(playbackStartFrame(frameRef.current, timingRef.current, next));
    // Re-anchor NOW: a pause + play in the same batch leaves `rate` unchanged ⇒ the clock effect does not re-run.
    anchorRef.current = anchorPlayback(frameRef.current, performance.now(), next);
    setRate(next);
  }, [commitFrame]);

  const play = useCallback(() => start(1), [start]);
  // ADR-957 §3.15 — the clock stops HERE, synchronously: a frame already requested before React commits
  // `rate = null` finds no anchor and moves nothing.
  const pause = useCallback(() => {
    anchorRef.current = null;
    setRate(null);
  }, []);
  const toggle = useCallback(() => (rateRef.current === null ? start(1) : pause()), [start, pause]);
  const shuttle = useCallback((direction: 1 | -1) => start(shuttleRate(rateRef.current, direction)), [start]);

  useRunningClock(rate, { frameRef, anchorRef, timingRef }, commitFrame, pause);
  usePauseWhenHidden(pause);

  // Χρονολόγιο που κόνταινε: το καρέ μένει υπαρκτό.
  useEffect(() => {
    commitFrame(clampPlaybackFrame(frameRef.current, timing));
  }, [timing, commitFrame]);

  // Σταθερή ταυτότητα ανά (καρέ, ταχύτητα): οι καταναλωτές τη βάζουν σε εξαρτήσεις `useCallback`.
  return useMemo(
    () => ({ frame, rate, play, pause, toggle, shuttle, seekFrame, stepFrames }),
    [frame, rate, play, pause, toggle, shuttle, seekFrame, stepFrames],
  );
}

interface ClockRefs {
  readonly frameRef: RefObject<number>;
  readonly anchorRef: RefObject<PlaybackAnchor | null>;
  readonly timingRef: RefObject<PlaybackTiming>;
}

/**
 * Ο βρόχος rAF όσο υπάρχει ταχύτητα: αγκύρωση στο τρέχον καρέ με αυτή την ταχύτητα, ένα commit ανά αλλαγή καρέ,
 * στάση στο άκρο (χωρίς loop). Αλλαγή ταχύτητας ⇒ νέο effect ⇒ νέα άγκυρα από το καρέ της οθόνης.
 */
function useRunningClock(
  rate: PlaybackRate | null,
  refs: ClockRefs,
  commitFrame: (frame: number) => void,
  stop: () => void,
): void {
  const { frameRef, anchorRef, timingRef } = refs;
  useEffect(() => {
    if (rate === null) return;
    anchorRef.current = anchorPlayback(frameRef.current, performance.now(), rate);
    let handle = 0;
    const tick = (now: number) => {
      const anchor = anchorRef.current;
      // Paused, not yet committed: move nothing, but stay alive — a `start` in the same batch re-anchors.
      if (anchor === null) {
        handle = requestAnimationFrame(tick);
        return;
      }
      const result = playbackFrameAt(anchor, now, timingRef.current);
      commitFrame(result.frame);
      if (result.ended) stop();
      else handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(handle);
      anchorRef.current = null;
    };
  }, [rate, frameRef, anchorRef, timingRef, commitFrame, stop]);
}

function usePauseWhenHidden(pause: () => void): void {
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') pause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [pause]);
}
