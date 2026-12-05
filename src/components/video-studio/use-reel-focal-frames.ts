'use client';

/**
 * **Τα πλαίσια όπου κόβεται φωτογραφία του Reel** — για την προεπισκόπηση του σημείου εστίασης (ADR-957 §3.25 Β3).
 * @module components/video-studio/use-reel-focal-frames
 *
 * 🔑 **Κανένας νέος πίνακας σχημάτων**: τα σχήματα είναι το `REEL_ASPECT_CHOICES` (§3.24), η γεωμετρία το
 *    `VIDEO_OUTPUT_PROFILES`, η λεζάντα η ίδια με τον επιλογέα σχήματος (`video-studio:reelAspect.choices.*`), το
 *    κατώφλι το `VIDEO_ADAPTIVE_FIT` του ζωγράφου. Νέο σχήμα στο Reel ⇒ εμφανίζεται εδώ χωρίς άλλη αλλαγή — εκτός
 *    από τις δύο **literal** κλάσεις παρακάτω, που ο τύπος `Record<ReelAspect, …>` απαιτεί (ο Tailwind διαβάζει, δεν
 *    εκτελεί).
 */

import { useMemo } from 'react';

import type { FocalPointPreviewFrame } from '@/components/listings/focal-point/focal-point-policy';
import { VIDEO_ADAPTIVE_FIT, VIDEO_OUTPUT_PROFILES } from '@/config/media-constants';
import { REEL_ASPECT_CHOICES, type ReelAspect } from '@/features/video-studio/reel-kit/reel-aspect';
import { useTranslation } from '@/i18n/hooks/useTranslation';

/** Literal αναλογία ανά σχήμα — ίδια με τη γεωμετρία του προφίλ. */
const ASPECT_CLASS: Readonly<Record<ReelAspect, string>> = {
  reel: 'aspect-[9/16]',
  long: 'aspect-video',
  square: 'aspect-square',
};

/** Literal πλάτος ανά σχήμα — ένα κάθετο σε όλο το πλάτος της στήλης θα γέμιζε τον διάλογο. */
const WIDTH_CLASS: Readonly<Record<ReelAspect, string>> = {
  reel: 'w-28',
  long: 'w-full',
  square: 'w-40',
};

export function useReelFocalFrames(): readonly FocalPointPreviewFrame[] {
  const { t } = useTranslation('video-studio');
  return useMemo(() => REEL_ASPECT_CHOICES.map((aspect) => {
    const { width, height } = VIDEO_OUTPUT_PROFILES[aspect];
    return {
      id: aspect,
      aspect: { w: width, h: height },
      aspectClass: ASPECT_CLASS[aspect],
      widthClass: WIDTH_CLASS[aspect],
      label: t(`reelAspect.choices.${aspect}.label`),
      adaptiveMinKept: VIDEO_ADAPTIVE_FIT.minCoverKeptFraction,
    };
  }), [t]);
}
