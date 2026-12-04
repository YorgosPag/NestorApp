'use client';

/**
 * ADR-957 §3.20 — the tabs of the editor's properties panel, built from the panels that ALREADY exist (§3.15 export ·
 * §3.16 safe zones + cover), moved in unchanged, plus the keyboard reference the old page header carried. §3.18 (subtitles · preflight) and §3.19 (audio) add their entry HERE.
 *
 * 🔑 §3.20 (δ) — **the selected tab lives HERE**, above both placements (panel · bottom sheet): resizing across the
 *   breakpoint moves the inspector, never resets the tab the user was on.
 * 🔑 **Leading tabs** belong to the surface that hosts the editor (the company Reel's language + mode): they come first
 *   and the first of them is the default — the engine's tabs know nothing about the Reel.
 *
 * @module components/video-composer/editor/useVideoEditorTabs
 */

import { Download, Frame, Image as ImageIcon, Keyboard, type LucideIcon } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import type { PosterFrame } from '@/hooks/media/usePosterFrame';
import type { SafeZones } from '@/hooks/media/useSafeZones';
import type { TimelineExport } from '@/hooks/media/useTimelineExport';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { VideoTimeline } from '@/lib/media/video-composer';

import { PosterFramePicker } from '../PosterFramePicker';
import { SafeZonePanel } from '../SafeZonePanel';
import { TimelineExportPanel } from '../TimelineExportPanel';
import type { TimelinePlayerEngine } from '../use-timeline-player-engine';
import type { VideoEditorTab } from './VideoEditorInspector';

export const SAFE_ZONES_TAB_ID = 'safe-zones';
export const POSTER_TAB_ID = 'poster';
export const EXPORT_TAB_ID = 'export';
export const KEYBOARD_TAB_ID = 'keyboard';
export const DEFAULT_TAB_ID = SAFE_ZONES_TAB_ID;

export interface VideoEditorTabsInput {
  readonly timeline: VideoTimeline;
  readonly zones: SafeZones;
  readonly poster: PosterFrame;
  readonly exportJob: TimelineExport;
  readonly coverFileName: string;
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
  const engineTabs = useEngineTabs(input);
  const { leadingTabs } = input;
  const [value, setValue] = useState<string>(() => leadingTabs?.[0]?.id ?? DEFAULT_TAB_ID);
  const tabs = useMemo(() => (leadingTabs ? [...leadingTabs, ...engineTabs] : engineTabs), [leadingTabs, engineTabs]);
  return { tabs, value, setValue };
}

function useEngineTabs(input: VideoEditorTabsInput): readonly VideoEditorTab[] {
  const { t } = useTranslation('files-media');
  const { timeline, zones, poster, exportJob, coverFileName, engine } = input;
  const { frame, seekFrame } = engine.playback;
  const { fps } = engine.timing;
  return useMemo(
    () => [
      tab(SAFE_ZONES_TAB_ID, t('media.editor.tabs.safeZones'), Frame,
        <SafeZonePanel timeline={timeline} zones={zones} fps={fps} onSeekFrame={seekFrame} />),
      tab(POSTER_TAB_ID, t('media.editor.tabs.poster'), ImageIcon,
        <PosterFramePicker poster={poster} currentFrame={frame} fps={fps} onSeekFrame={seekFrame} fileName={coverFileName} />),
      tab(EXPORT_TAB_ID, t('media.editor.tabs.export'), Download, <TimelineExportPanel job={exportJob} />),
      tab(KEYBOARD_TAB_ID, t('media.editor.tabs.keyboard'), Keyboard, <KeyboardReference />),
    ],
    [t, timeline, zones, poster, exportJob, coverFileName, frame, fps, seekFrame],
  );
}

function tab(id: string, label: string, icon: LucideIcon, content: ReactNode): VideoEditorTab {
  return { id, label, icon, content };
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
