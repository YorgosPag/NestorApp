'use client';

/**
 * CHECK 3.119 harness — the REAL `VideoEditorWorkspace` on the reference reel, in 9:16 or 16:9, with no sign-in
 * (ADR-957 §3.20, pattern of 3.82 / 3.117: a `(bare)` page with sample data, never the emulators).
 *
 * §3.20 (δ) — two hosts of the one workspace (`?surface=`):
 *   page — as `/admin/video-preview`: exit = link, utilities slot.
 *   reel — as the company Reel: inside a `FullscreenOverlay`, exit = close, ONE leading tab (stands in for the Reel's
 *          language + mode — the gate measures the frame, not the Reel's options), no utilities.
 *
 * ⚠️ The universal utilities are a fixed PLACEHOLDER, not `<ShellUtilities/>`: a `(bare)` page that reached the
 *   owner would make the `(bare)` «no utilities» declaration of CHECK 3.72 false. The placeholder has the owner's
 *   height (h-9), so the top bar measures the same.
 *
 * @module app/(bare)/test-harness/video-editor-layout/VideoEditorLayoutHarness
 */

import { SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';

import I18nProvider from '@/components/providers/I18nProvider';
import type { VideoEditorTab } from '@/components/video-composer/editor/VideoEditorInspector';
import { VideoEditorWorkspace, type VideoEditorWorkspaceProps } from '@/components/video-composer/editor/VideoEditorWorkspace';
import { FullscreenOverlay } from '@/core/containers/FullscreenOverlay';
import { useReferenceReelTimeline } from '@/hooks/media/useReferenceReelTimeline';
import { useTimelineAssets } from '@/hooks/media/useTimelineAssets';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { REFERENCE_REEL_SOURCES } from '@/lib/media/video-composer';

import { READY_ATTRIBUTE, REEL_LEADING_TAB_ID, aspectCase, surfaceCase } from './video-editor-layout-cases';

export interface VideoEditorLayoutHarnessProps {
  readonly aspect: string | undefined;
  readonly surface: string | undefined;
}

export default function VideoEditorLayoutHarness(props: VideoEditorLayoutHarnessProps) {
  return (
    <I18nProvider>
      <HarnessBody {...props} />
    </I18nProvider>
  );
}

/** What both hosts hand the workspace: the reference reel, its assets, the file names, the title. */
type SharedWorkspaceProps = Pick<
  VideoEditorWorkspaceProps, 'timeline' | 'assets' | 'fileName' | 'coverFileName' | 'title'
>;

function HarnessBody({ aspect, surface }: VideoEditorLayoutHarnessProps) {
  const { t } = useTranslation('files-media');
  const { profile } = aspectCase(aspect);
  const timeline = useReferenceReelTimeline(profile);
  const { state } = useTimelineAssets(REFERENCE_REEL_SOURCES);
  if (state.status !== 'ready') return <p role="status">{t('media.videoPreviewPage.loading')}</p>;
  const shared: SharedWorkspaceProps = {
    timeline,
    assets: state.assets,
    fileName: 'harness.mp4',
    coverFileName: 'harness-cover.webp',
    title: t('media.videoPreviewPage.title'),
  };
  return (
    <div {...{ [READY_ATTRIBUTE]: '' }}>
      {surfaceCase(surface) === 'reel' ? <ReelHost shared={shared} /> : <PageHost shared={shared} />}
    </div>
  );
}

function PageHost({ shared }: { readonly shared: SharedWorkspaceProps }) {
  return (
    <VideoEditorWorkspace
      {...shared}
      exit={{ kind: 'link', href: '/' }}
      utilities={<span aria-hidden="true" className="inline-block h-9 w-40" />}
    />
  );
}

/** As the company Reel: a full-window surface that closes; children only while open. */
function ReelHost({ shared }: { readonly shared: SharedWorkspaceProps }) {
  const { t } = useTranslation('video-studio');
  const [open, setOpen] = useState(true);
  const leadingTabs = useMemo<readonly VideoEditorTab[]>(() => [{
    id: REEL_LEADING_TAB_ID,
    label: t('companyReel.options.legend'),
    icon: SlidersHorizontal,
    content: <p className="p-4 text-sm text-muted-foreground">{t('companyReel.options.legend')}</p>,
  }], [t]);
  return (
    <FullscreenOverlay isFullscreen={open} onToggle={() => setOpen(false)} ariaLabel={t('companyReel.title')}>
      {open ? (
        <VideoEditorWorkspace {...shared} exit={{ kind: 'close', onClose: () => setOpen(false) }} leadingTabs={leadingTabs} />
      ) : null}
    </FullscreenOverlay>
  );
}
