'use client';

/**
 * ADR-957 §3.20 — the top bar of the video editor: exit · title · «Export MP4» (or «Cancel» while exporting) · the
 * universal utilities (language · theme · account).
 *
 * 🔑 **Exit is a discriminated union** (§3.20 (δ)): a PAGE leaves by a link (`/admin/video-preview` → «← Back»), a
 *   SURFACE over a page closes (the company Reel → «✕ Close»). One prop, no `backHref` + `onClose` pair that could
 *   both be set or both be missing.
 *
 * 🔑 The utilities are a SLOT, not an import: the studio page passes `<ShellUtilities/>` (CHECK 3.72 owner), the
 *   layout harness of CHECK 3.119 passes a fixed placeholder — a `(bare)` page must not reach the owner, or the
 *   `(bare)` «no utilities» declaration would become false (CHECK 3.72 Κ2).
 * 🔑 Export state stays in ONE place (`useTimelineExport`, owned by the workspace): this button and the export tab's
 *   `TimelineExportPanel` read the same job — no second start/cancel logic.
 * 🔑 §3.19 — while the sound is still being mixed the button is DISABLED with its reason as VISIBLE text
 *   (`aria-describedby`, never `title=`: CHECK 3.23); `useTimelineExport` refuses with `audio-pending` as the net.
 *
 * @module components/video-composer/editor/VideoEditorTopBar
 */

import { ArrowLeft, Download, X } from 'lucide-react';
import { useId, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import type { TimelineExport } from '@/hooks/media/useTimelineExport';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { Link } from '@/lib/workspace/navigation';

/** How the editor is left: a page links back (an app route; the workspace boundary resolves it), a surface closes. */
export type VideoEditorExit =
  | { readonly kind: 'link'; readonly href: string }
  | { readonly kind: 'close'; readonly onClose: () => void };

export interface VideoEditorTopBarProps {
  /** Already translated. */
  readonly title: string;
  readonly exit: VideoEditorExit;
  readonly exportJob: TimelineExport;
  /** Opens the export tab so progress / result are visible. */
  readonly onExportRequested: () => void;
  /** Omitted on a surface over an app page: the page beneath already offers them (CHECK 3.72 judges pages). */
  readonly utilities?: ReactNode;
  /** Already translated. Present ⇒ «Export» is disabled and this text says why (e.g. the audio is still mixing). */
  readonly exportBlockedReason?: string;
}

export function VideoEditorTopBar(props: VideoEditorTopBarProps) {
  const { title, exit, exportJob, onExportRequested, utilities, exportBlockedReason } = props;
  const { t } = useTranslation('files-media');
  const reasonId = useId();
  const { exporting, start, cancel } = exportJob;
  const onExport = () => {
    onExportRequested();
    start();
  };
  return (
    <header className="flex h-14 min-w-0 items-center gap-3 border-b bg-background px-3" data-editor-region="top-bar">
      <VideoEditorExitButton exit={exit} />
      <h1 className="m-0 min-w-0 flex-1 truncate text-base font-semibold">{title}</h1>
      {exporting ? (
        <Button variant="outline" size="sm" onClick={cancel}>
          <X aria-hidden="true" className="mr-2 h-4 w-4" />
          {t('media.videoExport.cancel')}
        </Button>
      ) : (
        <>
          {exportBlockedReason === undefined ? null : (
            <p id={reasonId} role="status" className="m-0 shrink-0 text-xs text-muted-foreground">{exportBlockedReason}</p>
          )}
          <Button size="sm" onClick={onExport} disabled={exportBlockedReason !== undefined}
            aria-describedby={exportBlockedReason === undefined ? undefined : reasonId}>
            <Download aria-hidden="true" className="mr-2 h-4 w-4" />
            {t('media.editor.exportMp4')}
          </Button>
        </>
      )}
      {utilities === undefined ? null : (
        <nav aria-label={t('media.editor.utilities')} className="flex shrink-0 items-center gap-1">
          {utilities}
        </nav>
      )}
    </header>
  );
}

/** The editor's way out (close a surface · back to a page) — also used by a host's own not-ready frame. */
export function VideoEditorExitButton({ exit }: { readonly exit: VideoEditorExit }) {
  return exit.kind === 'close' ? <CloseExit onClose={exit.onClose} /> : <LinkExit href={exit.href} />;
}

function CloseExit({ onClose }: { readonly onClose: () => void }) {
  const { t } = useTranslation('common');
  return (
    <Button variant="ghost" size="sm" onClick={onClose}>
      <X aria-hidden="true" className="mr-2 h-4 w-4" />
      {t('buttons.close')}
    </Button>
  );
}

function LinkExit({ href }: { readonly href: string }) {
  const { t } = useTranslation('files-media');
  return (
    <Button asChild variant="ghost" size="sm">
      <Link href={href}>
        <ArrowLeft aria-hidden="true" className="mr-2 h-4 w-4" />
        {t('media.editor.back')}
      </Link>
    </Button>
  );
}
