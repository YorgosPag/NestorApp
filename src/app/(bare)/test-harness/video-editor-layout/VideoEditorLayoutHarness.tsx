'use client';

/**
 * CHECK 3.119 harness — the REAL `VideoEditorWorkspace` on the reference reel, in 9:16 or 16:9, with no sign-in
 * (ADR-957 §3.20, pattern of 3.82 / 3.117: a `(bare)` page with sample data, never the emulators).
 *
 * ⚠️ The universal utilities are a fixed PLACEHOLDER, not `<ShellUtilities/>`: a `(bare)` page that reached the
 *   owner would make the `(bare)` «no utilities» declaration of CHECK 3.72 false. The placeholder has the owner's
 *   height (h-9), so the top bar measures the same.
 *
 * @module app/(bare)/test-harness/video-editor-layout/VideoEditorLayoutHarness
 */

import { VideoEditorWorkspace } from '@/components/video-composer/editor/VideoEditorWorkspace';
import I18nProvider from '@/components/providers/I18nProvider';
import { useReferenceReelTimeline } from '@/hooks/media/useReferenceReelTimeline';
import { useTimelineAssets } from '@/hooks/media/useTimelineAssets';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { REFERENCE_REEL_SOURCES } from '@/lib/media/video-composer';

import { READY_ATTRIBUTE, aspectCase } from './video-editor-layout-cases';

export interface VideoEditorLayoutHarnessProps {
  readonly aspect: string | undefined;
}

export default function VideoEditorLayoutHarness({ aspect }: VideoEditorLayoutHarnessProps) {
  return (
    <I18nProvider>
      <HarnessBody aspect={aspect} />
    </I18nProvider>
  );
}

function HarnessBody({ aspect }: VideoEditorLayoutHarnessProps) {
  const { t } = useTranslation('files-media');
  const { profile } = aspectCase(aspect);
  const timeline = useReferenceReelTimeline(profile);
  const { state } = useTimelineAssets(REFERENCE_REEL_SOURCES);
  if (state.status !== 'ready') return <p role="status">{t('media.videoPreviewPage.loading')}</p>;
  return (
    <div {...{ [READY_ATTRIBUTE]: '' }}>
      <VideoEditorWorkspace
        timeline={timeline}
        assets={state.assets}
        fileName="harness.mp4"
        coverFileName="harness-cover.webp"
        title={t('media.videoPreviewPage.title')}
        backHref="/"
        utilities={<span aria-hidden="true" className="inline-block h-9 w-40" />}
      />
    </div>
  );
}
