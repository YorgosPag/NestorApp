'use client';

/**
 * ADR-957 §3.15 — η **εξαγωγή MP4** δίπλα στην προεπισκόπηση: κουμπί, πρόοδος, ακύρωση, αποτέλεσμα.
 *
 * Το panel είναι καθαρή παρουσίαση της δουλειάς (`useTimelineExport`), που την κατέχει ο γονέας — ώστε ο ίδιος
 * γονέας να κρατά τον player σε παύση όσο εξάγει (`TimelinePreviewPlayer suspended`), από **μία** πηγή.
 *
 * ♿ Η πρόοδος ακούγεται από `role="status"` (ευγενικό live region) σε βήματα ακέραιου ποσοστού· το τέλος, η
 * ακύρωση και το σφάλμα επίσης. Το σφάλμα δείχνει μετάφραση του `code`, ποτέ ωμό μήνυμα.
 *
 * @module components/video-composer/TimelineExportPanel
 */

import { AlertTriangle, Download, X } from 'lucide-react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import type { MusicAsset } from '@/config/music-assets';
import type { TimelineExport, TimelineExportErrorCode, TimelineExportState } from '@/hooks/media/useTimelineExport';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatFileSize } from '@/utils/file-validation';

import { MusicCreditNote } from './MusicCreditNote';

const NS = 'files-media';

/** Ρητά κλειδιά ανά κωδικό (όχι σύνθεση string): το `Record` αναγκάζει μετάφραση για κάθε νέο κωδικό. */
const EXPORT_ERROR_KEYS: Readonly<Record<TimelineExportErrorCode, string>> = {
  'empty-timeline': 'media.videoExport.errors.emptyTimeline',
  'invalid-duration': 'media.videoExport.errors.invalidDuration',
  'missing-asset': 'media.videoExport.errors.missingAsset',
  'asset-unavailable': 'media.videoExport.errors.assetUnavailable',
  'canvas-unavailable': 'media.videoExport.errors.canvasUnavailable',
  'webcodecs-unavailable': 'media.videoExport.errors.webcodecsUnavailable',
  'no-encodable-codec': 'media.videoExport.errors.noEncodableCodec',
  'encoder-stalled': 'media.videoExport.errors.encoderStalled',
  'encoder-failed': 'media.videoExport.errors.encoderFailed',
  'audio-pending': 'media.videoExport.errors.audioPending',
  unknown: 'media.videoExport.errors.unknown',
};

export interface TimelineExportPanelProps {
  readonly job: TimelineExport;
  /**
   * Δ49 — every track of the music lane, once each, in lane order; each credit (when its licence requires one) goes
   * WITH the file, as text. Empty ⇒ no music.
   */
  readonly music: readonly MusicAsset[];
}

export function TimelineExportPanel({ job, music }: TimelineExportPanelProps) {
  const { t } = useTranslation(NS);
  const { state, exporting, start, cancel } = job;

  return (
    <section
      aria-labelledby="timeline-export-title"
      aria-busy={exporting}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="timeline-export-title" className="m-0 text-base font-semibold">
          {t('media.videoExport.title')}
        </h2>
        {exporting ? (
          <Button variant="outline" onClick={cancel}>
            <X aria-hidden="true" className="mr-2 h-4 w-4" />
            {t('media.videoExport.cancel')}
          </Button>
        ) : (
          <Button onClick={start}>
            <Download aria-hidden="true" className="mr-2 h-4 w-4" />
            {t('media.videoExport.start')}
          </Button>
        )}
      </header>
      <ExportStatus state={state} />
      {music.map((track) => <MusicCreditNote key={track.id} track={track} />)}
    </section>
  );
}

/** Ό,τι λέει η δουλειά τώρα — μία γραμμή ανά κατάσταση· το `idle` λέει τι θα συμβεί. */
function ExportStatus({ state }: { readonly state: TimelineExportState }) {
  const { t, i18n } = useTranslation(NS);
  switch (state.status) {
    case 'idle':
      return <p className="m-0 text-sm text-muted-foreground">{t('media.videoExport.hint')}</p>;
    case 'exporting':
      return (
        <>
          <Progress value={state.percent} aria-label={t('media.videoExport.progressLabel')} />
          <p role="status" className="m-0 text-sm text-muted-foreground">
            {t('media.videoExport.progress', { percent: state.percent })}
          </p>
        </>
      );
    case 'done':
      return (
        <p role="status" className="m-0 text-sm">
          {t('media.videoExport.done', { size: formatFileSize(state.sizeBytes, i18n.language) })}
        </p>
      );
    case 'cancelled':
      return (
        <p role="status" className="m-0 text-sm text-muted-foreground">
          {t('media.videoExport.cancelled')}
        </p>
      );
    case 'error':
      return (
        <Alert variant="destructive">
          <AlertTriangle aria-hidden="true" className="h-4 w-4" />
          <AlertDescription>{t(EXPORT_ERROR_KEYS[state.code])}</AlertDescription>
        </Alert>
      );
  }
}
