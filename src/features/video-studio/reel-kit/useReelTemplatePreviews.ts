'use client';

/**
 * @fileoverview **Οι μικρογραφίες των προτύπων Reel**: το ΔΙΚΟ του βίντεο ανά πρότυπο, ένα καρέ της 1ης σκηνής, για
 *   τις κάρτες του επιλογέα (ADR-956 Ε10 · ADR-957 §3.16 — Φ1-Β των προτύπων Reel). Κοινό για εταιρεία και αγγελία.
 * @module features/video-studio/reel-kit/useReelTemplatePreviews
 *
 * 🔑 **Κανένας νέος renderer**: χρονολόγιο από τον ΙΔΙΟ builder του καλούντος (`buildFor`) → `coverCandidateFrames`
 *    (το υποψήφιο της 1ης σκηνής: εκεί φαίνεται η γραμματοσειρά του ονόματος) → `renderCoverFrame` (ο ΕΝΑΣ ζωγράφος)
 *    σε `COVER_THUMB_EDGE` → object URL από το `useObjectUrls` (ο ΕΝΑΣ κύκλος ζωής, ίδιος με το `usePosterFrame`).
 * 🔑 **Πρώτα οι γραμματοσειρές, μετά ο builder** (ίδιο συμβόλαιο με το `useReelTemplateFonts`): ο builder μετρά και
 *    σπάει γραμμές· με γραμματοσειρά που δεν έφτασε θα μετρούσε με την εφεδρική και η μικρογραφία θα έλεγε ψέματα.
 * 🔑 **Ανεξάρτητο από το ΕΠΙΛΕΓΜΕΝΟ πρότυπο**: οι τρεις μικρογραφίες είναι ίδιες όποιο κι αν είναι επιλεγμένο. Ο hook
 *    δεν το δέχεται καν· ο καλών κρατά το `buildFor` σταθερό (useCallback) σε σχήμα · λειτουργία · γλώσσα · ταυτότητα.
 * 🔑 Αλλαγή εισόδων ή αποπροσάρτηση ⇒ `abort` + ανάκληση των URL αυτής της εκτέλεσης. Αποτυχία ενός προτύπου ⇒ μόνο
 *    η κάρτα του μένει χωρίς εικόνα· η επιλογή δεν μπλοκάρει ποτέ.
 */

import { useEffect, useState } from 'react';

import { COVER_THUMB_EDGE, useObjectUrls } from '@/hooks/media/use-object-urls';
import { sleep } from '@/lib/async-utils';
import {
  coverCandidateFrames,
  loadVideoFont,
  renderCoverFrame,
  type TimelineAssets,
  type VideoTimeline,
} from '@/lib/media/video-composer';
import { createModuleLogger } from '@/lib/telemetry';
import { REEL_TEMPLATE_IDS, REEL_TEMPLATES, reelTemplateFonts, type ReelTemplateId } from './reel-templates';

const logger = createModuleLogger('REEL_TEMPLATE_PREVIEWS');

export type ReelTemplatePreview =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly url: string }
  | { readonly status: 'failed' };

export type ReelTemplatePreviews = Readonly<Record<ReelTemplateId, ReelTemplatePreview>>;

export interface ReelTemplatePreviewsInput {
  /** Το χρονολόγιο του προτύπου με τις ΤΡΕΧΟΥΣΕΣ επιλογές· `null` ⇒ δεν χτίζεται (η κάρτα μένει χωρίς εικόνα). */
  readonly buildFor: (template: ReelTemplateId) => VideoTimeline | null;
  /** `null` όσο οι εικόνες φορτώνουν: οι κάρτες περιμένουν, καμία απόδοση. */
  readonly assets: TimelineAssets | null;
  /** Οι χαρακτήρες που θα μετρηθούν (υποσύνολα `unicode-range` για το `loadVideoFont`). */
  readonly text: string;
}

const LOADING: ReelTemplatePreview = { status: 'loading' };
const FAILED: ReelTemplatePreview = { status: 'failed' };
const ALL_LOADING: ReelTemplatePreviews = { classic: LOADING, minimal: LOADING, modern: LOADING };

/** Μία μικρογραφία: γραμματοσειρές → χρονολόγιο → καρέ 1ης σκηνής → WebP. `null` ⇒ δεν χτίζεται. */
async function renderTemplatePreview(
  template: ReelTemplateId,
  input: ReelTemplatePreviewsInput & { readonly assets: TimelineAssets },
  signal: AbortSignal,
): Promise<Blob | null> {
  const fonts = reelTemplateFonts(REEL_TEMPLATES[template]);
  // `loadVideoFont` απορρίπτει ΜΟΝΟ στην ακύρωση· γραμματοσειρά που απέτυχε ⇒ ίδια εφεδρική σε μέτρηση και ζωγραφική.
  await Promise.all(fonts.map((font) => loadVideoFont(font.fontId, font.weights, input.text, signal)));
  await sleep(0); // παραχώρηση στον browser πριν το σύγχρονο paintFrame (SSoT `lib/async-utils`)· τα 3 τρέχουν παράλληλα
  if (signal.aborted) return null;
  const timeline = input.buildFor(template);
  if (timeline === null) return null;
  const frame = coverCandidateFrames(timeline)[0]?.frame ?? 0;
  return renderCoverFrame(timeline, frame, input.assets, COVER_THUMB_EDGE);
}

export function useReelTemplatePreviews({ buildFor, assets, text }: ReelTemplatePreviewsInput): ReelTemplatePreviews {
  const urls = useObjectUrls();
  const [previews, setPreviews] = useState<ReelTemplatePreviews>(ALL_LOADING);

  useEffect(() => {
    setPreviews(ALL_LOADING);
    if (assets === null) return undefined;
    const controller = new AbortController();
    const made: string[] = [];
    const settle = (template: ReelTemplateId, preview: ReelTemplatePreview) =>
      setPreviews((prev) => ({ ...prev, [template]: preview }));
    for (const template of REEL_TEMPLATE_IDS) {
      renderTemplatePreview(template, { buildFor, assets, text }, controller.signal).then(
        (blob) => {
          if (controller.signal.aborted) return;
          if (blob === null) return settle(template, FAILED);
          const url = urls.create(blob);
          made.push(url);
          settle(template, { status: 'ready', url });
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          logger.warn('template preview failed', { template, error });
          settle(template, FAILED);
        },
      );
    }
    return () => {
      controller.abort();
      made.forEach((url) => urls.revoke(url));
    };
  }, [buildFor, assets, text, urls]);

  return previews;
}
