'use client';
/**
 * @fileoverview **Τα assets ενός χρονολογίου, φορτωμένα για όσο ζει η οθόνη** — `loadTimelineAssets` με ακύρωση στην
 * αποπροσάρτηση και `releaseTimelineAssets` (κλείσιμο των `ImageBitmap`) όταν φεύγει (ADR-957 Μ4).
 * @related lib/media/video-composer/load-timeline-assets (η ΜΙΑ φόρτωση) · components/video-composer/TimelinePreviewPlayer
 * @module hooks/media/useTimelineAssets
 *
 * 🔑 **Καμία διαρροή**: αποτυχία ⇒ ο loader έχει ήδη κλείσει ό,τι φόρτωσε· αποπροσάρτηση στη μέση ⇒ `abort`· επιτυχία ⇒
 *   τα bitmaps κλείνουν στο cleanup. Ένα `reload` ξεκινά νέα φόρτωση και απελευθερώνει την προηγούμενη.
 * 🔑 **Ένα αποτέλεσμα ανήκει στο κλειδί του** (`sources` + προσπάθεια), όπως τα δεδομένα στο κλειδί ερωτήματος
 *   (TanStack Query · SWR). Το κλειδί άλλαξε ⇒ `loading` **στο ΙΔΙΟ render**, πριν τρέξει οποιοδήποτε effect. Αλλιώς ο
 *   οικοδεσπότης ζευγάρωνε το ΠΑΛΙΟ `ready` με το ΝΕΟ χρονολόγιο ⇒ `missing-asset: photo-0` (Reel αγγελίας, σφάλμα
 *   παραγωγής) — και στο `reload` έδινε για ένα render bitmaps που κλείνουν στο ίδιο commit.
 * 🔑 **Ένα αποτέλεσμα ανήκει και στην ΕΚΤΕΛΕΣΗ του effect που το έδωσε** (`run`). Το effect μπορεί να ξανατρέξει με
 *   ΙΔΙΟ κλειδί: Fast Refresh, ή `<Activity>` (σβήνει τα effects και κρατά το state). Το cleanup έχει ήδη κλείσει τα
 *   bitmaps, οπότε ένα `ready` εκείνης της εκτέλεσης θα έδινε στον ζωγράφο πηγή **detached** (`drawImage`). Το cleanup
 *   προχωρά τον μετρητή ⇒ το αποτέλεσμα ΠΑΥΕΙ να είναι τρέχον στο ΙΔΙΟ render, πριν η νέα εκτέλεση φορτώσει.
 * ⚠️ Το `sources` πρέπει να είναι σταθερό (σταθερά ή `useMemo`) — αλλιώς φορτώνει σε κάθε render.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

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

/** Το κλειδί μιας φόρτωσης: οι πηγές (κατά ταυτότητα) και η προσπάθεια (`reload`). */
interface LoadKey {
  readonly sources: TimelineAssetSources;
  readonly attempt: number;
}

/** Ένα αποτέλεσμα μαζί με το κλειδί της φόρτωσης και την εκτέλεση του effect που το έδωσε. */
interface KeyedResult extends LoadKey {
  /** Η εκτέλεση του effect· το cleanup της την ακυρώνει (ο μετρητής προχωρά). */
  readonly run: number;
  readonly state: TimelineAssetsState;
}

export function useTimelineAssets(sources: TimelineAssetSources): UseTimelineAssets {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<KeyedResult | null>(null);
  /** Η τρέχουσα εκτέλεση του effect· αλλάζει ΜΟΝΟ στο commit (effect · cleanup), άρα η ανάγνωση στο render είναι σταθερή. */
  const runRef = useRef(0);

  useEffect(() => {
    const run = ++runRef.current;
    const controller = new AbortController();
    let loaded: TimelineAssets | null = null;
    const settle = (state: TimelineAssetsState) => setResult({ sources, attempt, run, state });
    loadTimelineAssets(sources, controller.signal).then(
      (assets) => {
        if (controller.signal.aborted) return releaseTimelineAssets(assets);
        loaded = assets;
        settle({ status: 'ready', assets });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        settle({ status: 'error', code: isTimelineCompositionError(error) ? error.code : null });
      },
    );
    return () => {
      runRef.current += 1;
      controller.abort();
      if (loaded !== null) releaseTimelineAssets(loaded);
    };
  }, [sources, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const current =
    result !== null && result.sources === sources && result.attempt === attempt && result.run === runRef.current;
  return { state: current ? result.state : LOADING, reload };
}
