'use client';

/**
 * ADR-957 §3.9 Φ2 — ο codec με τον οποίο **θα** γράψει αυτός ο browser την απόδοση της κίνησης, γνωστός **πριν**
 * πατηθεί η εξαγωγή.
 *
 * Η ερώτηση είναι η ερώτηση της ίδιας της απόδοσης (`renderCodecProbe(fps)`) μέσα από το ΕΝΑ hook «ρώτα μία φορά ανά
 * probe» (`useEncodableVideoCodecForProbe`, που χρησιμοποιεί και ο επεξεργαστής βίντεο): αλλαγή fps ⇒ νέα ερώτηση,
 * μπαγιάτικη απάντηση απορρίπτεται, αποτυχία ανίχνευσης ⇒ `undefined` («δεν κρίθηκε», ποτέ ψευδής σημείωση — την
 * αποτυχία WebCodecs τη δηλώνει η ίδια η απόδοση).
 */

import { useEncodableVideoCodecForProbe } from '@/hooks/media/useEncodableVideoCodec';
import { renderCodecProbe, toAnimationCodec } from './render-codec-probe';
import type { AnimationCodec } from './animation-types';

export function useAnimationRenderCodec(fps: number): AnimationCodec | undefined {
  const codec = useEncodableVideoCodecForProbe(renderCodecProbe(fps));
  return codec === undefined ? undefined : toAnimationCodec(codec);
}
