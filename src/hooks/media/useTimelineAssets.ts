'use client';
/**
 * @fileoverview **Τα assets ενός χρονολογίου, φορτωμένα για όσο ζει η οθόνη** — `loadTimelineAssets` με ακύρωση στην
 * αποπροσάρτηση και `releaseTimelineAssets` (κλείσιμο των `ImageBitmap`) όταν φεύγει (ADR-957 Μ4).
 * @related lib/media/video-composer/load-timeline-assets (η ΜΙΑ φόρτωση) · components/video-composer/TimelinePreviewPlayer
 * @module hooks/media/useTimelineAssets
 *
 * 🔑 **Καμία διαρροή**: αποτυχία ⇒ ο loader έχει ήδη κλείσει ό,τι φόρτωσε· αποπροσάρτηση στη μέση ⇒ `abort`· επιτυχία ⇒
 *   τα bitmaps κλείνουν στο cleanup. Ένα `reload` ξεκινά νέα φόρτωση και απελευθερώνει την προηγούμενη.
 * ⚠️ Το `sources` πρέπει να είναι σταθερό (σταθερά ή `useMemo`) — αλλιώς φορτώνει σε κάθε render.
 */
import { useCallback, useEffect, useState } from 'react';

import {
  isTimelineCompositionError,
  loadTimelineAssets,
  releaseTimelineAssets,
  type TimelineAssets,
  type TimelineAssetSources,
  type TimelineCompositionErrorCode,
} from '@/lib/media/video-composer';

export type TimelineAssetsState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly assets: TimelineAssets }
  /** `code` = ο τυπωμένος λόγος του composer· `null` = απρόβλεπτο σφάλμα (δίκτυο, browser). */
  | { readonly status: 'error'; readonly code: TimelineCompositionErrorCode | null };

export interface UseTimelineAssets {
  readonly state: TimelineAssetsState;
  readonly reload: () => void;
}

const LOADING: TimelineAssetsState = { status: 'loading' };

export function useTimelineAssets(sources: TimelineAssetSources): UseTimelineAssets {
  const [state, setState] = useState<TimelineAssetsState>(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let loaded: TimelineAssets | null = null;
    setState(LOADING);
    loadTimelineAssets(sources, controller.signal).then(
      (assets) => {
        if (controller.signal.aborted) return releaseTimelineAssets(assets);
        loaded = assets;
        setState({ status: 'ready', assets });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: 'error', code: isTimelineCompositionError(error) ? error.code : null });
      },
    );
    return () => {
      controller.abort();
      if (loaded !== null) releaseTimelineAssets(loaded);
    };
  }, [sources, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, reload };
}
