'use client';

/**
 * ADR-957 §3.20 — the VIDEO EDITOR WORKSPACE: a full-window surface that NEVER scrolls (CHECK 3.119), the way
 * Premiere / DaVinci / CapCut desktop lay out an editor — top bar · stage · transport · properties panel.
 *
 *   ┌──────────────────────────── top bar (exit · title · Export MP4 · utilities) ─────────────────────┐
 *   │ player region (keyboard): stage — frame CONTAINED in the cell        │ properties panel (tabs, │
 *   │                           transport — scrubber · filmstrip · controls │ each scrolls inside)    │
 *   └──────────────────────────────────────────────────────────────────────┴─────────────────────────┘
 *
 * 🔑 **One player**: the same engine / stage / transport as the compact `TimelinePreviewPlayer`
 *   (`use-timeline-player-engine` · `PlayerStage fit="fill"` · `PlayerTransport`) — one painter, one clock.
 * 🔑 **No scroll by construction**: `h-dvh` grid, `min-h-0` on every track, the stage fits the frame with container
 *   units, the panel's tabs scroll inside themselves. ⚠️ No `overflow-hidden` on the root: it would make the
 *   document-scroll check of CHECK 3.119 pass while hiding the overflow — the gate also measures every region's box.
 * 🔑 §3.20 (δ) — **one placement of the properties panel** (`VideoEditorSplit`): a resizable panel on wide screens, a
 *   bottom Sheet on narrow ones. The selected tab lives in `useVideoEditorTabs`, above both, so crossing the
 *   breakpoint keeps it.
 * 🔑 §3.20 (δ) — **two hosts, one workspace**: the `/admin/video-preview` page (exit = link, utilities slot) and the
 *   company Reel over the contact page (exit = close, its language + mode as leading tabs).
 *
 * @module components/video-composer/editor/VideoEditorWorkspace
 */

import { useCallback, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';

import { findMusicAsset, type RegisteredMusic } from '@/config/music-assets';
import { useCaptionTrack } from '@/hooks/media/useCaptionTrack';
import { useEncodableVideoCodec } from '@/hooks/media/useEncodableVideoCodec';
import { useMixPlayback } from '@/hooks/media/useMixPlayback';
import { useSafeZones } from '@/hooks/media/useSafeZones';
import { useTextContrastProbe } from '@/hooks/media/useTextContrastProbe';
import { useVideoPreflight } from '@/hooks/media/useVideoPreflight';
import { usePosterFrame } from '@/hooks/media/usePosterFrame';
import { audioReportOf, useTimelineAudioMix } from '@/hooks/media/useTimelineAudioMix';
import { useTimelineExport } from '@/hooks/media/useTimelineExport';
import { useTimelineFonts } from '@/hooks/media/useTimelineFonts';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  applyAudioEdit,
  collectTimelineMusicIds,
  EMPTY_TIMELINE_AUDIO,
  frameTimeSec,
  nextMusicClipId,
  timelineDurationSec,
  timelineGeometry,
  withLayerTextHidden,
  withTimelineAudio,
  type LayerOnScreen,
  type MusicLaneContext,
  type TimelineAssets,
  type TimelineAudio,
  type TimelineAudioEdit,
  type TimelineLayer,
  type VideoTimeline,
} from '@/lib/media/video-composer';

import { PlayerStage } from '../PlayerStage';
import { PlayerTransport } from '../PlayerTransport';
import { LayerEditOverlay } from '../frame-edit/LayerEditOverlay';
import { SafeZoneOverlay } from '../SafeZoneOverlay';
import { timelineLayerName } from '../timeline-layer-name';
import { useTimelinePlayerEngine } from '../use-timeline-player-engine';
import { AudioLane } from '../audio/AudioLane';
import { TimelineLanes } from '../lanes/TimelineLanes';
import { SceneLane } from '../transitions/SceneLane';
import { useSceneTransitions } from '../transitions/use-scene-transitions';
import { VideoEditorInspector, type VideoEditorTab } from './VideoEditorInspector';
import { VideoEditorSplit, useInspectorHost } from './VideoEditorSplit';
import { VideoEditorTopBar, type VideoEditorExit } from './VideoEditorTopBar';
import { EXPORT_TAB_ID, useVideoEditorTabs, type EngineTabState } from './useVideoEditorTabs';
import { useEditedTimeline, useLayerEdits, type LayerEditsController } from './use-layer-edits';
import { useVideoEditorShortcuts } from './useVideoEditorShortcuts';

export interface VideoEditorWorkspaceProps {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  /** Name of the downloaded MP4 (stable ASCII file name, not UI text). */
  readonly fileName: string;
  /** Name of the downloaded cover (WebP). */
  readonly coverFileName: string;
  /** Already translated. */
  readonly title: string;
  readonly exit: VideoEditorExit;
  /** Language · theme · account — `<ShellUtilities/>` on a real page; omitted on a surface (see `VideoEditorTopBar`). */
  readonly utilities?: ReactNode;
  /** The host surface's own tabs, first in the properties panel (memoised by the host). */
  readonly leadingTabs?: readonly VideoEditorTab[];
  readonly autoPlay?: boolean;
}

/**
 * §3.19 — the music lane's limits for THIS source: its length, each registered track's length (the registry knows it
 * BEFORE any decode) and one frame as the shortest clip.
 */
function laneContextOf(source: VideoTimeline): MusicLaneContext {
  return {
    durationSec: timelineDurationSec(source),
    sourceDurationSec: (assetId) => findMusicAsset(assetId)?.durationSec ?? 0,
    minClipSec: 1 / timelineGeometry(source).fps,
  };
}

/**
 * §3.19 — the editor's audio as ONE reducer (`applyAudioEdit`): every change is a `TimelineAudioEdit`, the state is the
 * recipe itself (plain JSON). The selected clip is UI only — never part of the recipe or of the history.
 * 🔑 The lane context and the playhead are read at EVENT time (refs / getter), never from a stale render.
 */
function useAudioEdits(source: VideoTimeline, playheadSec: RefObject<() => number>) {
  const [audio, setAudio] = useState<TimelineAudio>(EMPTY_TIMELINE_AUDIO);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const ctx = useMemo(() => laneContextOf(source), [source]);
  const latest = useRef({ audio, ctx });
  latest.current = { audio, ctx };
  const onEdit = useCallback((edit: TimelineAudioEdit) => {
    setAudio((current) => applyAudioEdit(current, edit, latest.current.ctx));
  }, []);
  /** Adds the track at the playhead and selects it; `false` ⇒ no room on the lane there (nothing changed). */
  const onAddMusic = useCallback((assetId: string): boolean => {
    const { audio: current, ctx: laneCtx } = latest.current;
    const edit: TimelineAudioEdit = { kind: 'add-music', id: nextMusicClipId(current), assetId, atSec: playheadSec.current() };
    if (applyAudioEdit(current, edit, laneCtx) === current) return false;
    onEdit(edit);
    setSelectedClipId(edit.id);
    return true;
  }, [onEdit, playheadSec]);
  const selectedClip = audio.musicClips?.find((clip) => clip.id === selectedClipId);
  return { audio, selectedClip, selectedClipId, ctx, onEdit, onAddMusic, onSelectClip: setSelectedClipId };
}

/**
 * §3.19 — the editor's sound: the edited audio → THE timeline with audio (`withTimelineAudio`) → ONE mix that the
 * meter shows, the preview plays (`useMixPlayback`, after the first gesture) and the export encodes (`audioAssets`).
 */
function useEditorAudio(source: VideoTimeline, playheadSec: RefObject<() => number>) {
  const { audio: edited, selectedClipId, ctx, ...edits } = useAudioEdits(source, playheadSec);
  const timeline = useMemo(() => withTimelineAudio(source, edited), [source, edited]);
  const mix = useTimelineAudioMix(timeline);
  // §3.19 Σ3 — the music lane reads the SAME recipe, lane context, selection and decoded tracks as the panel and the mix.
  const decoded = mix.status === 'ready' || mix.status === 'loading' ? mix.decoded : undefined;
  const lane = { audio: edited, ctx, decoded, selectedClipId, onSelectClip: edits.onSelectClip, onEdit: edits.onEdit };
  const report = useMemo(() => audioReportOf(mix), [mix]);
  const ready = mix.status === 'ready' ? mix : null;
  // Δ49 — the credits come from THE timeline that is mixed and exported, never from the panel: they cannot diverge.
  const tracks = useMemo(
    () => collectTimelineMusicIds(timeline.audio).map(findMusicAsset).filter((asset): asset is RegisteredMusic => asset !== undefined),
    [timeline.audio],
  );
  return {
    timeline, report, pending: mix.status === 'loading', tracks,
    audioAssets: ready?.audioAssets, buffer: ready?.mix.buffer ?? null,
    panel: { audio: edited, ...edits, mix }, lane,
  };
}

/**
 * The editor's state: layer edits · transitions · sound · export · safe zones · cover · captions · preflight, and the player.
 * ONE timeline — the source with the person's layer edits (§3.27), the editor's transitions (§3.21 Κ1β) and the panel's
 * audio — feeds all of them. The player paints `captions.displayTimeline` (captions hidden ⇒ preview only, §3.18) without
 * the text being typed on the frame (§3.27); export and cover always use the full timeline.
 * What is only PICTURE (cover · text contrast · captions ⇒ the painted timeline · the stage with its filmstrip) reads
 * `picture` = the same timeline WITHOUT the sound (`transitions.timeline`): a level/fade change does not re-run 0.4–0.9 s
 * of frame analysis, nor rebuild the engine's timeline (§3.19, measured; captions: `useCaptionTrack-audio-free`).
 */
function useVideoEditorState(props: VideoEditorWorkspaceProps) {
  const { assets, fileName, coverFileName } = props;
  const layerEdits = useLayerEdits();
  const transitions = useSceneTransitions(useEditedTimeline(props.timeline, layerEdits.state.doc));
  // The engine is built below, from the audio's timeline ⇒ the audio reads the playhead through a getter, at event time.
  const playheadSec = useRef<() => number>(() => 0);
  const audio = useEditorAudio(transitions.timeline, playheadSec);
  const { timeline } = audio;
  const picture = transitions.timeline;
  const exportJob = useTimelineExport({
    timeline, assets, audioAssets: audio.audioAssets, audioPending: audio.pending, fileName,
  });
  const zones = useSafeZones(timeline);
  const poster = usePosterFrame(picture, assets);
  const captions = useCaptionTrack(picture, fileName);
  const codec = useEncodableVideoCodec(timeline);
  const contrast = useTextContrastProbe(picture, assets);
  const fonts = useTimelineFonts(timeline);
  const preflight = useVideoPreflight(timeline, zones.platforms, audio.report, codec, contrast, fonts.report);
  const { typingKey } = layerEdits.state;
  const painted = useMemo(() => withLayerTextHidden(captions.displayTimeline, typingKey), [captions.displayTimeline, typingKey]);
  const engine = useTimelinePlayerEngine({
    timeline: painted, assets, loop: false, autoPlay: props.autoPlay ?? false,
    suspended: exportJob.exporting, repaintKey: fonts.version,
  });
  playheadSec.current = () => frameTimeSec(timeline, engine.playback.frame);
  useMixPlayback({ buffer: exportJob.exporting ? null : audio.buffer, playback: engine.playback, fps: engine.timing.fps });
  const state: EngineTabState = {
    timeline, zones, poster, exportJob, coverFileName, captions, preflight, audio: audio.panel, music: audio.tracks,
    layerEdits,
  };
  return {
    state, engine, transitions, audioPending: audio.pending, musicLane: audio.lane, layerEdits,
    displayTimeline: captions.displayTimeline, picture,
  };
}

interface FrameOverlaysProps {
  readonly timeline: VideoTimeline;
  readonly engine: ReturnType<typeof useTimelinePlayerEngine>;
  readonly zones: EngineTabState['zones'];
  readonly layerEdits: LayerEditsController;
}

/** Over the canvas: the platform UI zones under, the frame editor (§3.27) on top. */
function FrameOverlays({ timeline, engine, zones, layerEdits }: FrameOverlaysProps) {
  const { t } = useTranslation('files-media');
  const { playback } = engine;
  const kindName = (kind: TimelineLayer['kind']) => t(`media.safeZones.layerKinds.${kind}`);
  const layerName = (on: LayerOnScreen) =>
    timelineLayerName(timeline, { chapterIndex: on.chapterIndex, sceneIndex: on.sceneIndex, layerId: on.layer.id }, kindName);
  return (
    <>
      {zones.enabled && zones.platform !== null ? (
        <SafeZoneOverlay timeline={timeline} platform={zones.platform} frame={playback.frame} />
      ) : null}
      <LayerEditOverlay timeline={timeline} timeSec={frameTimeSec(timeline, playback.frame)}
        playing={playback.rate !== null} onPause={playback.pause} platforms={zones.platforms}
        edits={layerEdits} layerName={layerName} />
    </>
  );
}

export function VideoEditorWorkspace(props: VideoEditorWorkspaceProps) {
  const { assets } = props;
  const { state, engine, transitions, audioPending, musicLane, layerEdits, displayTimeline, picture } = useVideoEditorState(props);
  const { timeline, exportJob, zones } = state;
  const { t } = useTranslation('files-media');
  const inspectorHost = useInspectorHost();
  const playerRegion = useRef<HTMLElement>(null);
  const inspectorRegion = useRef<HTMLElement>(null);
  const shortcuts = useVideoEditorShortcuts({
    playerRegion, inspectorRegion, toggleInspector: inspectorHost.toggle, undo: layerEdits.undo, redo: layerEdits.redo,
  });
  const tabs = useVideoEditorTabs({ state, engine, leadingTabs: props.leadingTabs });
  const onExportRequested = () => {
    tabs.setValue(EXPORT_TAB_ID);
    inspectorHost.reveal();
  };

  return (
    <div data-video-editor="" onKeyDown={shortcuts.onKeyDown}
      className="grid h-dvh w-full grid-rows-[auto_minmax(0,1fr)] bg-background text-foreground">
      {shortcuts.stageFocus ? <span aria-hidden="true" /> : (
        <VideoEditorTopBar title={props.title} exit={props.exit} exportJob={exportJob}
          onExportRequested={onExportRequested} utilities={props.utilities}
          exportBlockedReason={audioPending ? t('media.editor.audioPreparing') : undefined} />
      )}
      <VideoEditorSplit host={inspectorHost} hideInspector={shortcuts.stageFocus}
        stage={
          <PlayerRegion regionRef={playerRegion} engine={engine} timeline={picture} assets={assets}
            suspended={exportJob.exporting}
            lanes={
              <TimelineLanes label={t('media.transitions.lanes')}
                playheadSec={frameTimeSec(timeline, engine.playback.frame)} durationSec={musicLane.ctx.durationSec}>
                <SceneLane timeline={timeline} frame={engine.playback.frame} onSeekFrame={engine.playback.seekFrame}
                  onTransitionChange={transitions.setTransition} onApplyToAll={transitions.applyToAll} />
                <AudioLane {...musicLane} fps={engine.timing.fps} />
              </TimelineLanes>
            }
            overlay={<FrameOverlays timeline={displayTimeline} engine={engine} zones={zones} layerEdits={layerEdits} />} />
        }
        inspector={
          <InspectorRegion regionRef={inspectorRegion}>
            <VideoEditorInspector tabs={tabs.tabs} value={tabs.value} onValueChange={tabs.setValue} />
          </InspectorRegion>
        } />
    </div>
  );
}

interface PlayerRegionProps {
  readonly regionRef: RefObject<HTMLElement | null>;
  readonly engine: ReturnType<typeof useTimelinePlayerEngine>;
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  readonly suspended: boolean;
  readonly overlay: ReactNode;
  /** §3.21 — the accessible lanes under the transport (scenes and their transitions), outside the keyboard region. */
  readonly lanes: ReactNode;
}

/** The player's keyboard region (same keys and roles as the compact player): stage over transport. */
function PlayerRegion({ regionRef, engine, timeline, assets, suspended, overlay, lanes }: PlayerRegionProps) {
  const { t } = useTranslation('files-media');
  const { canvasRef, timing, playback, resolution, onKeyDown } = engine;
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col">
      <section ref={regionRef} aria-label={t('media.timelinePlayer.region')}
        aria-roledescription={t('media.timelinePlayer.roleDescription')} aria-busy={suspended}
        tabIndex={0} onKeyDown={onKeyDown}
        className="flex min-h-0 flex-1 flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <div className="min-h-0 flex-1" data-editor-region="stage">
          <PlayerStage canvasRef={canvasRef} timeline={timeline} overlay={overlay} fit="fill" />
        </div>
        <div className="flex shrink-0 flex-col gap-3 border-t p-3" data-editor-region="transport">
          <PlayerTransport timeline={timeline} assets={assets} timing={timing} playback={playback}
            suspended={suspended} resolution={resolution} />
        </div>
      </section>
      {/* Outside the player's keyboard region: keys inside a lane or its popover (a portal — React bubbles through it)
          must never reach the player's J/K/L. */}
      <div className="shrink-0 border-t px-3 py-2" data-editor-region="lanes">{lanes}</div>
    </main>
  );
}

interface InspectorRegionProps {
  readonly regionRef: RefObject<HTMLElement | null>;
  readonly children: ReactNode;
}

function InspectorRegion({ regionRef, children }: InspectorRegionProps) {
  const { t } = useTranslation('files-media');
  return (
    <aside ref={regionRef} tabIndex={-1} aria-label={t('media.editor.inspector.label')} data-editor-region="inspector"
      className="flex h-full min-h-0 min-w-0 flex-col border-l focus-visible:outline-none">
      {children}
    </aside>
  );
}
