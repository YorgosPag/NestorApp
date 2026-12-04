'use client';

/**
 * ADR-957 §3.20 — the top bar of the video editor: ← back · title · «Export MP4» (or «Cancel» while exporting) · the
 * universal utilities (language · theme · account).
 *
 * 🔑 The utilities are a SLOT, not an import: the studio page passes `<ShellUtilities/>` (CHECK 3.72 owner), the
 *   layout harness of CHECK 3.119 passes a fixed placeholder — a `(bare)` page must not reach the owner, or the
 *   `(bare)` «no utilities» declaration would become false (CHECK 3.72 Κ2).
 * 🔑 Export state stays in ONE place (`useTimelineExport`, owned by the workspace): this button and the export tab's
 *   `TimelineExportPanel` read the same job — no second start/cancel logic.
 *
 * @module components/video-composer/editor/VideoEditorTopBar
 */

import { ArrowLeft, Download, X } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import type { TimelineExport } from '@/hooks/media/useTimelineExport';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { Link } from '@/lib/workspace/navigation';

export interface VideoEditorTopBarProps {
  /** Already translated. */
  readonly title: string;
  /** Where «back» leads (an app route; the workspace boundary resolves it). */
  readonly backHref: string;
  readonly exportJob: TimelineExport;
  /** Opens the export tab so progress / result are visible. */
  readonly onExportRequested: () => void;
  readonly utilities: ReactNode;
}

export function VideoEditorTopBar({ title, backHref, exportJob, onExportRequested, utilities }: VideoEditorTopBarProps) {
  const { t } = useTranslation('files-media');
  const { exporting, start, cancel } = exportJob;
  const onExport = () => {
    onExportRequested();
    start();
  };
  return (
    <header className="flex h-14 min-w-0 items-center gap-3 border-b bg-background px-3" data-editor-region="top-bar">
      <Button asChild variant="ghost" size="sm">
        <Link href={backHref}>
          <ArrowLeft aria-hidden="true" className="mr-2 h-4 w-4" />
          {t('media.editor.back')}
        </Link>
      </Button>
      <h1 className="m-0 min-w-0 flex-1 truncate text-base font-semibold">{title}</h1>
      {exporting ? (
        <Button variant="outline" size="sm" onClick={cancel}>
          <X aria-hidden="true" className="mr-2 h-4 w-4" />
          {t('media.videoExport.cancel')}
        </Button>
      ) : (
        <Button size="sm" onClick={onExport}>
          <Download aria-hidden="true" className="mr-2 h-4 w-4" />
          {t('media.editor.exportMp4')}
        </Button>
      )}
      <nav aria-label={t('media.editor.utilities')} className="flex shrink-0 items-center gap-1">
        {utilities}
      </nav>
    </header>
  );
}
