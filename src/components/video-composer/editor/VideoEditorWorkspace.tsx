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

import { useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';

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
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  collectTimelineMusicIds,
  DEFAULT_AUDIO_SETTINGS,
  withAudioSettings,
  type TimelineAssets,
  type TimelineAudioSettings,
  type VideoTimeline,
} from '@/lib/media/video-composer';

import { PlayerStage } from '../PlayerStage';
import { PlayerTransport } from '../PlayerTransport';
import { SafeZoneOverlay } from '../SafeZoneOverlay';
import { useTimelinePlayerEngine } from '../use-timeline-player-engine';
import { TimelineLanes } from '../lanes/TimelineLanes';
import { SceneLane } from '../transitions/SceneLane';
import { useSceneTransitions } from '../transitions/use-scene-transitions';
import { VideoEditorInspector, type VideoEditorTab } from './VideoEditorInspector';
import { VideoEditorSplit, useInspectorHost } from './VideoEditorSplit';
import { VideoEditorTopBar, type VideoEditorExit } from './VideoEditorTopBar';
import { EXPORT_TAB_ID, useVideoEditorTabs, type EngineTabState } from './useVideoEditorTabs';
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
 * §3.19 — the editor's sound: the panel's settings → THE timeline with audio (`withAudioSettings`) → ONE mix that the
 * meter shows, the preview plays (`useMixPlayback`, after the first gesture) and the export encodes (`audioAssets`).
 */
function useEditorAudio(source: VideoTimeline) {
  const [settings, setSettings] = useState<TimelineAudioSettings>(DEFAULT_AUDIO_SETTINGS);
  const timeline = useMemo(() => withAudioSettings(source, settings), [source, settings]);
  const mix = useTimelineAudioMix(timeline);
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
    panel: { settings, onChange: setSettings, mix },
  };
}

/**
 * The editor's state: transitions · sound · export · safe zones · cover · captions · preflight, and the player. ONE timeline — the
 * source with the editor's transitions (§3.21 Κ1β) and the panel's audio — feeds all of them. The player paints `captions.displayTimeline` (captions hidden ⇒
 * preview only, §3.18); export and cover always use the full timeline.
 */
function useVideoEditorState(props: VideoEditorWorkspaceProps) {
  const { assets, fileName, coverFileName } = props;
  const transitions = useSceneTransitions(props.timeline);
  const audio = useEditorAudio(transitions.timeline);
  const { timeline } = audio;
  const exportJob = useTimelineExport({
    timeline, assets, audioAssets: audio.audioAssets, audioPending: audio.pending, fileName,
  });
  const zones = useSafeZones(timeline);
  const poster = usePosterFrame(timeline, assets);
  const captions = useCaptionTrack(timeline, fileName);
  const codec = useEncodableVideoCodec(timeline);
  const contrast = useTextContrastProbe(timeline, assets);
  const preflight = useVideoPreflight(timeline, zones.platforms, audio.report, codec, contrast);
  const engine = useTimelinePlayerEngine({
    timeline: captions.displayTimeline, assets, loop: false, autoPlay: props.autoPlay ?? false,
    suspended: exportJob.exporting,
  });
  useMixPlayback({ buffer: exportJob.exporting ? null : audio.buffer, playback: engine.playback, fps: engine.timing.fps });
  const state: EngineTabState = {
    timeline, zones, poster, exportJob, coverFileName, captions, preflight, audio: audio.panel, music: audio.tracks,
  };
  return { state, engine, transitions, audioPending: audio.pending };
}

export function VideoEditorWorkspace(props: VideoEditorWorkspaceProps) {
  const { assets } = props;
  const { state, engine, transitions, audioPending } = useVideoEditorState(props);
  const { timeline, exportJob, zones } = state;
  const { t } = useTranslation('files-media');
  const inspectorHost = useInspectorHost();
  const playerRegion = useRef<HTMLElement>(null);
  const inspectorRegion = useRef<HTMLElement>(null);
  const shortcuts = useVideoEditorShortcuts({ playerRegion, inspectorRegion, toggleInspector: inspectorHost.toggle });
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
          <PlayerRegion regionRef={playerRegion} engine={engine} timeline={timeline} assets={assets}
            suspended={exportJob.exporting}
            lanes={
              <TimelineLanes label={t('media.transitions.lanes')}>
                <SceneLane timeline={timeline} frame={engine.playback.frame} onSeekFrame={engine.playback.seekFrame}
                  onTransitionChange={transitions.setTransition} onApplyToAll={transitions.applyToAll} />
              </TimelineLanes>
            }
            overlay={zones.enabled && zones.platform !== null ? (
              <SafeZoneOverlay timeline={timeline} platform={zones.platform} frame={engine.playback.frame} />
            ) : null} />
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
