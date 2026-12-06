'use client';

/**
 * ADR-957 §3.20 — the tabs of the editor's properties panel, built from the panels that ALREADY exist (§3.15 export ·
 * §3.16 safe zones + cover · §3.18 subtitles + preflight · §3.19 audio), plus the keyboard reference the old page header carried.
 *
 * 🔑 §3.18 — **ONE registry** (`ENGINE_TABS`): a new tab is ONE line there, plus — if its panel needs state the
 *   others do not — ONE field of `EngineTabContext`. Nothing else learns about it (§3.19 audio = one line + the `audio` field).
 * 🔑 §3.20 (δ) — **the selected tab lives HERE**, above both placements (panel · bottom sheet): resizing across the
 *   breakpoint moves the inspector, never resets the tab the user was on.
 * 🔑 **Leading tabs** belong to the surface that hosts the editor (the company Reel's language + mode): they come first
 *   and the first of them is the default — the engine's tabs know nothing about the Reel.
 *
 * @module components/video-composer/editor/useVideoEditorTabs
 */

import {
  Captions,
  Download,
  Frame,
  Image as ImageIcon,
  Keyboard,
  Layers,
  ListChecks,
  Music,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';

import type { MusicAsset } from '@/config/music-assets';
import type { CaptionTrack } from '@/hooks/media/useCaptionTrack';
import type { PosterFrame } from '@/hooks/media/usePosterFrame';
import type { SafeZones } from '@/hooks/media/useSafeZones';
import type { TimelineExport } from '@/hooks/media/useTimelineExport';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { StaleRecipeEdit, VideoPreflightIssue, VideoTimeline } from '@/lib/media/video-composer';

import { AudioPanel, type AudioPanelProps } from '../AudioPanel';
import { CaptionsPanel } from '../CaptionsPanel';
import { PosterFramePicker } from '../PosterFramePicker';
import { PreflightPanel } from '../PreflightPanel';
import { SafeZonePanel } from '../SafeZonePanel';
import { TimelineExportPanel } from '../TimelineExportPanel';
import { LayerPropertiesPanel } from '../frame-edit/LayerPropertiesPanel';
import type { TimelinePlayerEngine } from '../use-timeline-player-engine';
import type { LayerEditsController } from './use-layer-edits';
import type { VideoEditorTab } from './VideoEditorInspector';

export const LAYER_TAB_ID = 'layer';
export const SAFE_ZONES_TAB_ID = 'safe-zones';
export const POSTER_TAB_ID = 'poster';
export const SUBTITLES_TAB_ID = 'subtitles';
export const AUDIO_TAB_ID = 'audio';
export const PREFLIGHT_TAB_ID = 'preflight';
export const EXPORT_TAB_ID = 'export';
export const KEYBOARD_TAB_ID = 'keyboard';
export const DEFAULT_TAB_ID = SAFE_ZONES_TAB_ID;

/** Everything an engine tab may need — the editor's state, read once per render. */
export interface EngineTabContext {
  readonly timeline: VideoTimeline;
  readonly zones: SafeZones;
  readonly poster: PosterFrame;
  readonly exportJob: TimelineExport;
  readonly coverFileName: string;
  readonly captions: CaptionTrack;
  /** §3.19 — the «Ήχος» panel's controlled state + THE mix. */
  readonly audio: AudioPanelProps;
  /** Δ49 — the tracks of the music lane (registry), so the export panel can carry each creator credit. */
  readonly music: readonly MusicAsset[];
  readonly preflight: readonly VideoPreflightIssue[];
  /** §3.31 — discards a stale recipe edit (one undoable step); absent ⇒ the editor has no recipe. */
  readonly discardStale?: (stale: StaleRecipeEdit) => void;
  /** §3.28 — the «Στρώμα» panel edits the layer selected on the frame, through THE same controller as the overlay. */
  readonly layerEdits: LayerEditsController;
  readonly frame: number;
  readonly fps: number;
  readonly seekFrame: (frame: number) => void;
}

interface EngineTabSpec {
  readonly id: string;
  /** Key in `files-media`. */
  readonly labelKey: string;
  readonly icon: LucideIcon;
  readonly render: (ctx: EngineTabContext) => ReactNode;
}

/** THE registry of the engine's tabs, in display order. One line per tab. */
export const ENGINE_TABS: readonly EngineTabSpec[] = [
  { id: LAYER_TAB_ID, labelKey: 'media.editor.tabs.layer', icon: Layers, render: (c) => <LayerPropertiesPanel timeline={c.timeline} edits={c.layerEdits} /> },
  { id: SAFE_ZONES_TAB_ID, labelKey: 'media.editor.tabs.safeZones', icon: Frame, render: (c) => <SafeZonePanel timeline={c.timeline} zones={c.zones} fps={c.fps} onSeekFrame={c.seekFrame} /> },
  { id: POSTER_TAB_ID, labelKey: 'media.editor.tabs.poster', icon: ImageIcon, render: (c) => <PosterFramePicker poster={c.poster} currentFrame={c.frame} fps={c.fps} onSeekFrame={c.seekFrame} fileName={c.coverFileName} /> },
  { id: SUBTITLES_TAB_ID, labelKey: 'media.editor.tabs.subtitles', icon: Captions, render: (c) => <CaptionsPanel captions={c.captions} /> },
  { id: AUDIO_TAB_ID, labelKey: 'media.editor.tabs.audio', icon: Music, render: (c) => <AudioPanel {...c.audio} /> },
  { id: PREFLIGHT_TAB_ID, labelKey: 'media.editor.tabs.preflight', icon: ListChecks, render: (c) => <PreflightPanel timeline={c.timeline} issues={c.preflight} fps={c.fps} onSeekFrame={c.seekFrame} onDiscardStale={c.discardStale} /> },
  { id: EXPORT_TAB_ID, labelKey: 'media.editor.tabs.export', icon: Download, render: (c) => <TimelineExportPanel job={c.exportJob} music={c.music} /> },
  { id: KEYBOARD_TAB_ID, labelKey: 'media.editor.tabs.keyboard', icon: Keyboard, render: () => <KeyboardReference /> },
];

/** The editor's state for the tabs; the player's position (frame · fps · seek) is added from the engine. */
export type EngineTabState = Omit<EngineTabContext, 'frame' | 'fps' | 'seekFrame'>;

export interface VideoEditorTabsInput {
  readonly state: EngineTabState;
  readonly engine: TimelinePlayerEngine;
  /** The host surface's own tabs, shown first (already translated). Stable identity expected (memoised by the host). */
  readonly leadingTabs?: readonly VideoEditorTab[];
}

export interface VideoEditorTabs {
  readonly tabs: readonly VideoEditorTab[];
  readonly value: string;
  readonly setValue: (id: string) => void;
}

export function useVideoEditorTabs(input: VideoEditorTabsInput): VideoEditorTabs {
  const engineTabs = useEngineTabs(input.state, input.engine);
  const { leadingTabs } = input;
  const [value, setValue] = useState<string>(() => leadingTabs?.[0]?.id ?? DEFAULT_TAB_ID);
  const tabs = leadingTabs ? [...leadingTabs, ...engineTabs] : engineTabs;
  return { tabs, value, setValue };
}

/**
 * Built every render, on purpose: the context changes with every played frame anyway, so a memo would only add a
 * dependency list — a second place a new context field would have to be written.
 */
function useEngineTabs(state: EngineTabState, engine: TimelinePlayerEngine): readonly VideoEditorTab[] {
  const { t } = useTranslation('files-media');
  const ctx: EngineTabContext = {
    ...state, frame: engine.playback.frame, fps: engine.timing.fps, seekFrame: engine.playback.seekFrame,
  };
  return ENGINE_TABS.map((spec) => ({ id: spec.id, label: t(spec.labelKey), icon: spec.icon, content: spec.render(ctx) }));
}

/** What the old page header said — the engine promise and the player keys — plus the workspace keys. */
function KeyboardReference() {
  const { t } = useTranslation('files-media');
  return (
    <section aria-label={t('media.editor.tabs.keyboard')} className="flex flex-col gap-3 text-sm text-muted-foreground">
      <p className="m-0">{t('media.videoPreviewPage.subtitle')}</p>
      <p className="m-0">{t('media.videoPreviewPage.shortcuts')}</p>
      <p className="m-0">{t('media.editor.shortcuts')}</p>
    </section>
  );
}
