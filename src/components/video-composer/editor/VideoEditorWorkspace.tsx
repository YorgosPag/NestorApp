'use client';

/**
 * ADR-957 §3.20 — the VIDEO EDITOR WORKSPACE: a full-window surface that NEVER scrolls (CHECK 3.119), the way
 * Premiere / DaVinci / CapCut desktop lay out an editor — top bar · stage · transport · properties panel.
 *
 *   ┌──────────────────────────── top bar (← back · title · Export MP4 · utilities) ───────────────────┐
 *   │ player region (keyboard): stage — frame CONTAINED in the cell        │ properties panel (tabs, │
 *   │                           transport — scrubber · filmstrip · controls │ each scrolls inside)    │
 *   └──────────────────────────────────────────────────────────────────────┴─────────────────────────┘
 *
 * 🔑 **One player**: the same engine / stage / transport as the compact `TimelinePreviewPlayer`
 *   (`use-timeline-player-engine` · `PlayerStage fit="fill"` · `PlayerTransport`) — one painter, one clock.
 * 🔑 **No scroll by construction**: `h-dvh` grid, `min-h-0` on every track, the stage fits the frame with container
 *   units, the panel's tabs scroll inside themselves. ⚠️ No `overflow-hidden` on the root: it would make the
 *   document-scroll check of CHECK 3.119 pass while hiding the overflow — the gate also measures every region's box.
 * 🔑 **Panel width per device** (`STORAGE_KEYS.VIDEO_EDITOR_INSPECTOR_COLUMN`, pattern `ViewerInspectorSplit`).
 *
 * @module components/video-composer/editor/VideoEditorWorkspace
 */

import { useRef, useState, type ReactNode, type RefObject } from 'react';

import { ColumnToggleButton, useCollapsibleColumn } from '@/components/ui/collapsible-column';
import {
  THIN_SEPARATOR_CLASS, ResizableHandle, ResizablePanel, ResizablePanelGroup,
} from '@/components/ui/resizable';
import { createColumnLayoutStore } from '@/components/ui/resizable-column-store';
import { useSafeZones } from '@/hooks/media/useSafeZones';
import { usePosterFrame } from '@/hooks/media/usePosterFrame';
import { useTimelineExport } from '@/hooks/media/useTimelineExport';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { TimelineAssets, VideoTimeline } from '@/lib/media/video-composer';
import { STORAGE_KEYS } from '@/lib/storage';
import { cn } from '@/lib/utils';

import { PlayerStage } from '../PlayerStage';
import { PlayerTransport } from '../PlayerTransport';
import { SafeZoneOverlay } from '../SafeZoneOverlay';
import { useTimelinePlayerEngine } from '../use-timeline-player-engine';
import { VideoEditorInspector } from './VideoEditorInspector';
import { VideoEditorTopBar } from './VideoEditorTopBar';
import { DEFAULT_TAB_ID, EXPORT_TAB_ID, useVideoEditorTabs } from './useVideoEditorTabs';
import { useVideoEditorShortcuts } from './useVideoEditorShortcuts';

/** Panel bounds (px): the narrowest still fits the safe-zone list; the widest leaves the 9:16 stage readable at 1366. */
export const VIDEO_EDITOR_INSPECTOR_COLUMN = { widthMin: 300, widthDefault: 360, widthMax: 560 } as const;

const STAGE_PANEL_ID = 'video-editor-stage';
const INSPECTOR_PANEL_ID = 'video-editor-inspector';
const STAGE_MIN_WIDTH = 480;
/** Literal, not a template: Tailwind scans text. The panel's outer div takes no class (see `ViewerInspectorSplit`). */
const HIDES_INSPECTOR = '[&>#video-editor-inspector]:!hidden';
const NARROW_HIDES_INSPECTOR = 'max-md:[&>#video-editor-inspector]:!hidden';

const inspectorStore = createColumnLayoutStore(STORAGE_KEYS.VIDEO_EDITOR_INSPECTOR_COLUMN, VIDEO_EDITOR_INSPECTOR_COLUMN);

export interface VideoEditorWorkspaceProps {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  /** Name of the downloaded MP4 (stable ASCII file name, not UI text). */
  readonly fileName: string;
  /** Name of the downloaded cover (WebP). */
  readonly coverFileName: string;
  /** Already translated. */
  readonly title: string;
  readonly backHref: string;
  /** Language · theme · account — `<ShellUtilities/>` on a real page (see `VideoEditorTopBar`). */
  readonly utilities: ReactNode;
}

export function VideoEditorWorkspace(props: VideoEditorWorkspaceProps) {
  const { timeline, assets, fileName, coverFileName } = props;
  const exportJob = useTimelineExport({ timeline, assets, fileName });
  const zones = useSafeZones(timeline);
  const poster = usePosterFrame(timeline, assets);
  const engine = useTimelinePlayerEngine({ timeline, assets, loop: false, autoPlay: false, suspended: exportJob.exporting });
  const column = useCollapsibleColumn(inspectorStore);
  const playerRegion = useRef<HTMLElement>(null);
  const inspectorRegion = useRef<HTMLElement>(null);
  const shortcuts = useVideoEditorShortcuts({ playerRegion, inspectorRegion, toggleInspector: column.toggle });
  const [tab, setTab] = useState<string>(DEFAULT_TAB_ID);
  const tabs = useVideoEditorTabs({ timeline, zones, poster, exportJob, coverFileName, engine });

  return (
    <div data-video-editor="" onKeyDown={shortcuts.onKeyDown}
      className="grid h-dvh w-full grid-rows-[auto_minmax(0,1fr)] bg-background text-foreground">
      {shortcuts.stageFocus ? <span aria-hidden="true" /> : (
        <VideoEditorTopBar title={props.title} backHref={props.backHref} exportJob={exportJob}
          onExportRequested={() => setTab(EXPORT_TAB_ID)} utilities={props.utilities} />
      )}
      <EditorSplit column={column} hideInspector={shortcuts.stageFocus}
        stage={
          <PlayerRegion regionRef={playerRegion} engine={engine} timeline={timeline} assets={assets}
            suspended={exportJob.exporting}
            overlay={zones.enabled && zones.platform !== null ? (
              <SafeZoneOverlay timeline={timeline} platform={zones.platform} frame={engine.playback.frame} />
            ) : null} />
        }
        inspector={
          <InspectorRegion regionRef={inspectorRegion}>
            <VideoEditorInspector tabs={tabs} value={tab} onValueChange={setTab} />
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
}

/** The player's keyboard region (same keys and roles as the compact player): stage over transport. */
function PlayerRegion({ regionRef, engine, timeline, assets, suspended, overlay }: PlayerRegionProps) {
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

interface EditorSplitProps {
  readonly column: ReturnType<typeof useCollapsibleColumn>;
  readonly hideInspector: boolean;
  readonly stage: ReactNode;
  readonly inspector: ReactNode;
}

/** Stage | properties panel — resizable, collapsible, width remembered per device (pattern `ViewerInspectorSplit`). */
function EditorSplit({ column, hideInspector, stage, inspector }: EditorSplitProps) {
  const { t } = useTranslation('files-media');
  const { initial, collapsed, panel, persistence, onResize, toggle } = column;
  return (
    <ResizablePanelGroup orientation="horizontal" onLayoutChanged={persistence.onLayoutChanged}
      className={cn('min-h-0 min-w-0', NARROW_HIDES_INSPECTOR, hideInspector && HIDES_INSPECTOR)}>
      <ResizablePanel id={STAGE_PANEL_ID} minSize={STAGE_MIN_WIDTH} className="relative flex min-h-0 min-w-0 flex-col">
        {stage}
        {hideInspector ? null : (
          <ColumnToggleButton collapsed={collapsed} onToggle={toggle} controls={INSPECTOR_PANEL_ID}
            label={t(collapsed ? 'media.editor.inspector.show' : 'media.editor.inspector.hide')}
            className="right-3 top-3 z-10 hidden h-8 w-8 md:inline-flex" />
        )}
      </ResizablePanel>
      <ResizableHandle aria-label={t('media.editor.inspector.resize')} className={cn(THIN_SEPARATOR_CLASS, 'hidden md:flex', hideInspector && 'md:hidden')}
        {...persistence.separatorProps} />
      <ResizablePanel id={INSPECTOR_PANEL_ID} panelRef={panel} elementRef={persistence.elementRef}
        defaultSize={initial.collapsed ? 0 : initial.width} minSize={VIDEO_EDITOR_INSPECTOR_COLUMN.widthMin}
        maxSize={VIDEO_EDITOR_INSPECTOR_COLUMN.widthMax} collapsible collapsedSize={0}
        groupResizeBehavior="preserve-pixel-size" onResize={onResize} className="flex min-h-0 min-w-0 flex-col">
        {inspector}
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
