'use client';

/**
 * ADR-957 §3.20 (δ) — WHERE the video editor's properties panel is shown, and the ONE owner of «is it shown?».
 *
 *   wide   → `PanelSplit`: stage | resizable, collapsible panel, width remembered per device (pattern `ViewerInspectorSplit`)
 *   narrow → stage + a bottom `Sheet` (CapCut / Instagram mobile editors), opened by a button or `\`
 *
 * 🔑 **Exactly one placement** (`video-editor-placement`): the inspector subtree is mounted in the panel OR in the
 *   sheet, never CSS-hidden in one and shown in the other — one tab bar, one Alt+2 target, one export panel.
 * 🔑 Breakpoint SSoT = `useIsMobile` (`MOBILE_BREAKPOINT` 768 = Tailwind `md`), the app's one split point.
 * 🔑 Esc with the sheet open closes the SHEET only: Radix owns that key (`withRadixEscapeOwner` in `SheetContent`) and
 *   the escape stack lets the inner layer win; the sheet's `ModalKeyboardScope` keeps the workspace keys below it
 *   quiet, and `video-editor-shortcuts` refuses keys bubbling up through the portal.
 *
 * @module components/video-composer/editor/VideoEditorSplit
 */

import { useCallback, useState, type ReactNode } from 'react';

import { PanelBottomOpen } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ColumnToggleButton, useCollapsibleColumn } from '@/components/ui/collapsible-column';
import {
  THIN_SEPARATOR_CLASS, ResizableHandle, ResizablePanel, ResizablePanelGroup,
} from '@/components/ui/resizable';
import { createColumnLayoutStore } from '@/components/ui/resizable-column-store';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/useMobile';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { STORAGE_KEYS } from '@/lib/storage';
import { cn } from '@/lib/utils';

import { inspectorPlacement, type InspectorPlacement } from './video-editor-placement';

/** Panel bounds (px): the narrowest still fits the safe-zone list; the widest leaves the 9:16 stage readable at 1366. */
export const VIDEO_EDITOR_INSPECTOR_COLUMN = { widthMin: 300, widthDefault: 360, widthMax: 560 } as const;

const STAGE_PANEL_ID = 'video-editor-stage';
const INSPECTOR_PANEL_ID = 'video-editor-inspector';
const STAGE_MIN_WIDTH = 480;
/** Literal, not a template: Tailwind scans text. The panel's outer div takes no class (see `ViewerInspectorSplit`). */
const HIDES_INSPECTOR = '[&>#video-editor-inspector]:!hidden';

const inspectorStore = createColumnLayoutStore(STORAGE_KEYS.VIDEO_EDITOR_INSPECTOR_COLUMN, VIDEO_EDITOR_INSPECTOR_COLUMN);

export interface InspectorHost {
  readonly placement: InspectorPlacement;
  readonly column: ReturnType<typeof useCollapsibleColumn>;
  readonly sheetOpen: boolean;
  readonly setSheetOpen: (open: boolean) => void;
  /** `\` — panel: collapse / expand · sheet: open / close. */
  readonly toggle: () => void;
  /** Make the inspector visible (the export tab was asked for). */
  readonly reveal: () => void;
}

export function useInspectorHost(): InspectorHost {
  const placement = inspectorPlacement(useIsMobile());
  const column = useCollapsibleColumn(inspectorStore);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { toggle: toggleColumn, collapsed } = column;
  const toggle = useCallback(
    () => (placement === 'sheet' ? setSheetOpen((open) => !open) : toggleColumn()),
    [placement, toggleColumn],
  );
  const reveal = useCallback(() => {
    if (placement === 'sheet') setSheetOpen(true);
    else if (collapsed) toggleColumn();
  }, [placement, collapsed, toggleColumn]);
  return { placement, column, sheetOpen, setSheetOpen, toggle, reveal };
}

export interface VideoEditorSplitProps {
  readonly host: InspectorHost;
  /** Stage focus (F): the inspector is out of the way in either placement. */
  readonly hideInspector: boolean;
  readonly stage: ReactNode;
  readonly inspector: ReactNode;
}

/** The inspector in exactly ONE place: beside the stage (wide) or in a bottom sheet over it (narrow). */
export function VideoEditorSplit({ host, hideInspector, stage, inspector }: VideoEditorSplitProps) {
  if (host.placement === 'panel') {
    return <PanelSplit column={host.column} hideInspector={hideInspector} stage={stage} inspector={inspector} />;
  }
  return (
    <section className="relative flex min-h-0 min-w-0 flex-col">
      {stage}
      {hideInspector ? null : <SheetOpenButton onOpen={() => host.setSheetOpen(true)} />}
      <InspectorSheet open={host.sheetOpen && !hideInspector} onOpenChange={host.setSheetOpen}>{inspector}</InspectorSheet>
    </section>
  );
}

function SheetOpenButton({ onOpen }: { readonly onOpen: () => void }) {
  const { t } = useTranslation('files-media');
  return (
    <Button variant="secondary" size="sm" onClick={onOpen} className="absolute right-3 top-3 z-10"
      data-editor-control="open-inspector-sheet">
      <PanelBottomOpen aria-hidden="true" className="mr-2 h-4 w-4" />
      {t('media.editor.inspector.show')}
    </Button>
  );
}

interface InspectorSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly children: ReactNode;
}

function InspectorSheet({ open, onOpenChange, children }: InspectorSheetProps) {
  const { t } = useTranslation('files-media');
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" aria-describedby={undefined} className="flex h-[70dvh] flex-col gap-0 p-0">
        <SheetTitle className="sr-only">{t('media.editor.inspector.label')}</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  );
}

interface PanelSplitProps {
  readonly column: ReturnType<typeof useCollapsibleColumn>;
  readonly hideInspector: boolean;
  readonly stage: ReactNode;
  readonly inspector: ReactNode;
}

function PanelSplit({ column, hideInspector, stage, inspector }: PanelSplitProps) {
  const { t } = useTranslation('files-media');
  const { initial, collapsed, panel, persistence, onResize, toggle } = column;
  return (
    <ResizablePanelGroup orientation="horizontal" onLayoutChanged={persistence.onLayoutChanged}
      className={cn('min-h-0 min-w-0', hideInspector && HIDES_INSPECTOR)}>
      <ResizablePanel id={STAGE_PANEL_ID} minSize={STAGE_MIN_WIDTH} className="relative flex min-h-0 min-w-0 flex-col">
        {stage}
        {hideInspector ? null : (
          <ColumnToggleButton collapsed={collapsed} onToggle={toggle} controls={INSPECTOR_PANEL_ID}
            label={t(collapsed ? 'media.editor.inspector.show' : 'media.editor.inspector.hide')}
            className="right-3 top-3 z-10 h-8 w-8" />
        )}
      </ResizablePanel>
      <ResizableHandle aria-label={t('media.editor.inspector.resize')}
        className={cn(THIN_SEPARATOR_CLASS, hideInspector && 'hidden')} {...persistence.separatorProps} />
      <ResizablePanel id={INSPECTOR_PANEL_ID} panelRef={panel} elementRef={persistence.elementRef}
        defaultSize={initial.collapsed ? 0 : initial.width} minSize={VIDEO_EDITOR_INSPECTOR_COLUMN.widthMin}
        maxSize={VIDEO_EDITOR_INSPECTOR_COLUMN.widthMax} collapsible collapsedSize={0}
        groupResizeBehavior="preserve-pixel-size" onResize={onResize} className="flex min-h-0 min-w-0 flex-col">
        {inspector}
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
