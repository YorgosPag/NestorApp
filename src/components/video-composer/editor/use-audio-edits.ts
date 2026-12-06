'use client';

/**
 * ADR-957 §3.19 · §3.27 — the editor's audio as ONE reducer (`applyAudioEdit`): every change is a `TimelineAudioEdit`,
 * the state is the recipe itself (plain JSON), and every gesture is ONE step of the editor's ONE history
 * (`use-editor-history`, `audioStep`) — Ctrl+Z undoes a level change exactly like a moved text box.
 *
 * 🔑 Two ways in, one doctrine (the same as `NumericField.onCommit`, ADR-706):
 *   · `onEdit` — a discrete change (pick a track · ducking · remove · a fade handle released) ⇒ applied + ONE step.
 *   · `onPreview` … `onCommit` — a continuous gesture (dragging a clip on the lane · a slider): every move is applied
 *     LIVE (the lane, the meter and the mix follow it), and the gesture becomes ONE step on release, from the recipe
 *     before the first move to the recipe after the last. A gesture that changed nothing records nothing.
 * 🔑 The recipe, the lane context and the playhead are read at EVENT time (refs / getter), never from a stale render.
 * 🔑 Undo/redo restore the recipe (handler `audio`), never record — and close a gesture left open.
 * 🔑 The selected clip is UI only — never part of the recipe or of the history.
 *
 * @module components/video-composer/editor/use-audio-edits
 */

import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';

import { findMusicAsset } from '@/config/music-assets';
import {
  applyAudioEdit,
  audioStep,
  EMPTY_TIMELINE_AUDIO,
  nextMusicClipId,
  timelineDurationSec,
  timelineGeometry,
  type MusicLaneContext,
  type TimelineAudio,
  type TimelineAudioEdit,
  type VideoTimeline,
} from '@/lib/media/video-composer';

import { useEditorStepHandler, type EditorHistoryController } from './use-editor-history';

/**
 * §3.19 — the music lane's limits for THIS source: its length, each registered track's length (the registry knows it
 * BEFORE any decode) and one frame as the shortest clip.
 */
export function laneContextOf(source: VideoTimeline): MusicLaneContext {
  return {
    durationSec: timelineDurationSec(source),
    sourceDurationSec: (assetId) => findMusicAsset(assetId)?.durationSec ?? 0,
    minClipSec: 1 / timelineGeometry(source).fps,
  };
}

/** The recipe, read and written at event time: the ref is the truth between an event and the next render. */
function useAudioRecipe() {
  const [audio, setAudio] = useState<TimelineAudio>(EMPTY_TIMELINE_AUDIO);
  const current = useRef(audio);
  const write = useCallback((next: TimelineAudio) => {
    current.current = next;
    setAudio(next);
  }, []);
  return { audio, current, write };
}

/** The three ways an edit reaches the recipe — discrete, previewed, committed — and the `audio` handler of the history. */
function useAudioSteps(recipe: ReturnType<typeof useAudioRecipe>, laneCtx: RefObject<MusicLaneContext>, history: EditorHistoryController) {
  const { current, write } = recipe;
  /** The recipe before the first move of the gesture in progress; `null` ⇒ no gesture open. */
  const gestureBefore = useRef<TimelineAudio | null>(null);
  const { record } = history;
  /** Applies `edit` live; the recipe before it, or `null` when it changed nothing. */
  const applyLive = useCallback((edit: TimelineAudioEdit): TimelineAudio | null => {
    const before = current.current;
    const after = applyAudioEdit(before, edit, laneCtx.current);
    if (after === before) return null;
    write(after);
    return before;
  }, [current, laneCtx, write]);
  const onEdit = useCallback((edit: TimelineAudioEdit) => {
    const before = applyLive(edit);
    if (before) record(audioStep(before, current.current));
  }, [applyLive, current, record]);
  const onPreview = useCallback((edit: TimelineAudioEdit) => {
    const before = applyLive(edit);
    if (before) gestureBefore.current ??= before;
  }, [applyLive]);
  const onCommit = useCallback(() => {
    const before = gestureBefore.current;
    gestureBefore.current = null;
    if (before) record(audioStep(before, current.current));
  }, [current, record]);
  useEditorStepHandler(history, 'audio', (stored) => {
    gestureBefore.current = null;
    write(stored.audio);
  });
  return { onEdit, onPreview, onCommit };
}

export function useAudioEdits(source: VideoTimeline, playheadSec: RefObject<() => number>, history: EditorHistoryController) {
  const recipe = useAudioRecipe();
  const { audio, current } = recipe;
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const ctx = useMemo(() => laneContextOf(source), [source]);
  const laneCtx = useRef(ctx);
  laneCtx.current = ctx;
  const { onEdit, onPreview, onCommit } = useAudioSteps(recipe, laneCtx, history);

  /** Adds the track at the playhead and selects it; `false` ⇒ no room on the lane there (nothing changed). */
  const onAddMusic = useCallback((assetId: string): boolean => {
    const edit: TimelineAudioEdit = { kind: 'add-music', id: nextMusicClipId(current.current), assetId, atSec: playheadSec.current() };
    if (applyAudioEdit(current.current, edit, laneCtx.current) === current.current) return false;
    onEdit(edit);
    setSelectedClipId(edit.id);
    return true;
  }, [current, onEdit, playheadSec]);
  const selectedClip = audio.musicClips?.find((clip) => clip.id === selectedClipId);
  return { audio, selectedClip, selectedClipId, ctx, onEdit, onPreview, onCommit, onAddMusic, onSelectClip: setSelectedClipId };
}
