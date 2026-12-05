'use client';

/**
 * @fileoverview **Οι γραμματοσειρές ενός χρονολογίου, φορτωμένες για την προεπισκόπηση** (ADR-957 §3.26 · §3.27) —
 * `loadTimelineFonts` με ακύρωση, ώστε ο player να μη ζωγραφίζει σιωπηλά την εφεδρική, και ο προέλεγχος να ξέρει ποια
 * δεν ήρθε.
 * @related lib/media/video-composer/video-font-loading (η ΜΙΑ φόρτωση· την ίδια περιμένει η εξαγωγή)
 * @module hooks/media/useTimelineFonts
 *
 * 🔑 **Κλειδί = τα αιτήματα** (γραμματοσειρά · βάρος · χαρακτήρες), όχι η ταυτότητα του χρονολογίου: μια μετακίνηση
 *   πλαισίου δεν ξαναφορτώνει τίποτα· ένα νέο γράμμα ζητά μόνο το υποσύνολο που του λείπει.
 * 🔑 **Ένα αποτέλεσμα ανήκει στο κλειδί του** (όπως το `useTimelineAssets`): κλειδί άλλαξε ⇒ `report: undefined`
 *   («δεν κρίθηκε», ποτέ ψευδές εύρημα) στο ΙΔΙΟ render.
 * 🔑 **`version`** αυξάνει όταν τελειώνει μια φόρτωση: ο ζωγράφος το παίρνει ως κλειδί επαναζωγραφίσματος, γιατί ο
 *   καμβάς δεν ξαναζωγραφίζει μόνος του όταν έρθει μια γραμματοσειρά (`useTimelineFramePainter`).
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  collectTimelineFontRequests,
  loadTimelineFonts,
  type TimelineFontReport,
  type VideoTimeline,
} from '@/lib/media/video-composer';

export interface TimelineFonts {
  /** `undefined` ⇒ δεν κρίθηκε ακόμη (ή καμία καταχωρισμένη γραμματοσειρά). */
  readonly report: TimelineFontReport | undefined;
  /** Αυξάνει σε κάθε ολοκληρωμένη φόρτωση — κλειδί επαναζωγραφίσματος. */
  readonly version: number;
}

interface KeyedReport {
  readonly key: string;
  readonly report: TimelineFontReport;
}

/** Σταθερό κλειδί των αιτημάτων· κενό ⇒ τίποτα να φορτωθεί. */
export function timelineFontsKey(timeline: VideoTimeline): string {
  const requests = collectTimelineFontRequests(timeline);
  return requests.length === 0 ? '' : JSON.stringify(requests.map((r) => [r.fontId, r.fontWeight, r.text]));
}

export function useTimelineFonts(timeline: VideoTimeline): TimelineFonts {
  const key = useMemo(() => timelineFontsKey(timeline), [timeline]);
  // Διαβάζεται τη στιγμή που ξεκινά η φόρτωση: το κλειδί λέει ΤΙ φορτώνεται, το χρονολόγιο ΑΠΟ ΠΟΥ.
  const latest = useRef(timeline);
  latest.current = timeline;
  const [result, setResult] = useState<KeyedReport | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (key === '') return undefined;
    const controller = new AbortController();
    loadTimelineFonts(latest.current, controller.signal).then(
      (report) => {
        setResult({ key, report });
        setVersion((n) => n + 1);
      },
      // Απορρίπτει ΜΟΝΟ με την ακύρωση (το κλειδί άλλαξε ή η οθόνη έφυγε) — τίποτα να αναφερθεί.
      () => undefined,
    );
    return () => controller.abort();
  }, [key]);

  const report = key !== '' && result?.key === key ? result.report : undefined;
  return { report, version };
}
