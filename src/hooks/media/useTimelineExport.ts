'use client';

/**
 * @fileoverview **Η εξαγωγή ενός χρονολογίου σε MP4** — μία δουλειά τη φορά, με πρόοδο και ακύρωση (ADR-957 §3.15).
 *
 * 🔑 **Μία μηχανή**: καλεί το `composeTimelineVideo` — τον ίδιο ζωγράφο (`renderTimelineFrame`) με την προεπισκόπηση.
 *   Το hook δεν κωδικοποιεί, δεν ζωγραφίζει· μόνο οργανώνει τη ζωή της δουλειάς.
 * 🔑 **Ιδεμποτία**: δεύτερο `start` όσο τρέχει μια εξαγωγή αγνοείται (ποτέ δύο κωδικοποιητές μαζί).
 * 🔑 **Ακύρωση = κατάσταση, όχι σφάλμα**: το `AbortError` του κοινού κωδικοποιητή γίνεται `cancelled`.
 * 🔑 **Το unmount ακυρώνει**: έξοδος από τη σελίδα ⇒ ο κωδικοποιητής σταματά, δεν μένει να καίει CPU.
 * 🔑 **Πρόοδος ανά ποσοστό**: ένα render ανά αλλαγή ακέραιου ποσοστού, όχι ανά καρέ.
 * 🔑 **Σφάλματα με κωδικό**: ο χρήστης βλέπει μετάφραση του `code`, ποτέ ωμό μήνυμα browser (ADR-957 §3.3).
 * 🔑 **Ήχος σε εκκρεμότητα (§3.19)**: όσο η μίξη ακόμη ετοιμάζεται (`audioPending`), το `start` ΔΕΝ ξεκινά — γίνεται
 *   `audio-pending`. Ποτέ βίντεο χωρίς τη μουσική που διάλεξε ο χρήστης, ποτέ το παραπλανητικό `missing-asset`.
 *   Δίχτυ ασφαλείας: ο κύριος δρόμος είναι το κουμπί, απενεργοποιημένο με ορατή αιτία όσο φορτώνει η μίξη.
 *
 * @module hooks/media/useTimelineExport
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { triggerExportDownload } from '@/lib/exports/trigger-export-download';
import {
  composeTimelineVideo,
  isTimelineCompositionError,
  type TimelineAssets,
  type TimelineAudioAssets,
  type TimelineCompositionErrorCode,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import { isVideoEncodingError, type VideoEncodingErrorCode } from '@/lib/media/video-encoding';
import { createModuleLogger } from '@/lib/telemetry';

const logger = createModuleLogger('TIMELINE_EXPORT');

export type TimelineExportErrorCode = TimelineCompositionErrorCode | VideoEncodingErrorCode | 'audio-pending' | 'unknown';

export type TimelineExportState =
  | { readonly status: 'idle' }
  | { readonly status: 'exporting'; readonly percent: number }
  | { readonly status: 'done'; readonly sizeBytes: number }
  | { readonly status: 'cancelled' }
  | { readonly status: 'error'; readonly code: TimelineExportErrorCode };

export interface TimelineExportInput {
  readonly timeline: VideoTimeline;
  readonly assets: TimelineAssets;
  /** ADR-957 §3.19 — decoded audio of `timeline.audio`; absent ⇒ the timeline must be silent. */
  readonly audioAssets?: TimelineAudioAssets;
  /** §3.19 — η μίξη του `timeline.audio` ετοιμάζεται ακόμη ⇒ καμία εξαγωγή (`audio-pending`). */
  readonly audioPending?: boolean;
  /** Όνομα του αρχείου που κατεβαίνει, με την κατάληξη (`.mp4`). */
  readonly fileName: string;
}

export interface TimelineExport {
  readonly state: TimelineExportState;
  readonly exporting: boolean;
  readonly start: () => void;
  readonly cancel: () => void;
}

const IDLE: TimelineExportState = { status: 'idle' };

export function useTimelineExport(input: TimelineExportInput): TimelineExport {
  const { timeline, assets, audioAssets, audioPending = false, fileName } = input;
  const [state, setState] = useState<TimelineExportState>(IDLE);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const start = useCallback(() => {
    if (controllerRef.current !== null) return;
    if (audioPending) {
      setState({ status: 'error', code: 'audio-pending' });
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ status: 'exporting', percent: 0 });
    void runExport({ timeline, assets, audioAssets, fileName }, controller.signal, setState).finally(() => {
      if (controllerRef.current === controller) controllerRef.current = null;
    });
  }, [timeline, assets, audioAssets, audioPending, fileName]);

  const cancel = useCallback(() => controllerRef.current?.abort(), []);

  return { state, exporting: state.status === 'exporting', start, cancel };
}

type StateSetter = (next: TimelineExportState) => void;

/** Μία εξαγωγή από την αρχή ως το τέλος: σύνθεση → λήψη → τελική κατάσταση. Δεν πετά ποτέ. */
async function runExport(input: TimelineExportInput, signal: AbortSignal, setState: StateSetter): Promise<void> {
  try {
    const { blob } = await composeTimelineVideo({
      timeline: input.timeline,
      assets: input.assets,
      audioAssets: input.audioAssets,
      signal,
      onProgress: percentReporter(setState),
    });
    if (signal.aborted) {
      setState({ status: 'cancelled' });
      return;
    }
    triggerExportDownload({ blob, filename: input.fileName });
    setState({ status: 'done', sizeBytes: blob.size });
  } catch (error) {
    if (isAbortError(error) || signal.aborted) {
      setState({ status: 'cancelled' });
      return;
    }
    const code = exportErrorCode(error);
    logger.error('Timeline export failed', { code, error: error instanceof Error ? error.message : String(error) });
    setState({ status: 'error', code });
  }
}

/** `onProgress` ανά καρέ → ενημέρωση κατάστασης μόνο όταν αλλάζει το ακέραιο ποσοστό. */
function percentReporter(setState: StateSetter): (completed: number, total: number) => void {
  let last = 0;
  return (completed, total) => {
    const percent = total > 0 ? Math.floor((completed * 100) / total) : 0;
    if (percent === last) return;
    last = percent;
    setState({ status: 'exporting', percent });
  };
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** Ο κωδικός που μεταφράζει το UI· άγνωστο σφάλμα ⇒ `unknown` (ποτέ το ωμό μήνυμα). */
export function exportErrorCode(error: unknown): TimelineExportErrorCode {
  if (isTimelineCompositionError(error)) return error.code;
  if (isVideoEncodingError(error)) return error.code;
  return 'unknown';
}
