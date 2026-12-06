'use client';

/**
 * ADR-957 §3.9 (Μ10 · Φ2) — **η ΜΙΑ γραμμή σημείωσης συμβατότητας codec**, σε δύο στιγμές:
 *  - `rendered`: κάτω από μια ολοκληρωμένη δουλειά της ουράς (ο codec που **γράφτηκε**)·
 *  - `upcoming`: στην καρτέλα Animation, πριν από την εξαγωγή (ο codec που **θα** γραφτεί σε αυτόν τον browser).
 *
 * Και οι δύο ρωτούν την ίδια απάντηση (`codecCompatibilityNotice`) και ζωγραφίζουν το ίδιο σχήμα: τόνος
 * προειδοποίησης, εικονίδιο **και** κείμενο (όχι μόνο χρώμα), σύντομη ετικέτα + πλήρης εξήγηση με το επόμενο βήμα
 * στο tooltip και στο `sr-only`. Αλλάζει μόνο η εξήγηση (παρελθόν / μέλλον).
 */

import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { codecCompatibilityNotice, type CodecCompatibilityNotice } from './render-codec-notice';
import { useAnimationRenderCodec } from './useAnimationRenderCodec';
import type { AnimationCodec } from './animation-types';

/** Πότε μιλά η σημείωση: για αρχείο που γράφτηκε ή για εξαγωγή που έρχεται. */
export type CodecNoteMoment = 'rendered' | 'upcoming';

/** Τα κλειδιά κάθε σημείωσης — ρητά, ώστε οι πύλες i18n να τα βλέπουν (κανένα κλειδί από συνένωση). */
const CODEC_NOTICE_KEYS: Record<
  CodecCompatibilityNotice,
  { readonly label: string; readonly detail: Readonly<Record<CodecNoteMoment, string>> }
> = {
  'vp9-limited': {
    label: 'animation.queue.codecNotice.vp9Limited.label',
    detail: {
      rendered: 'animation.queue.codecNotice.vp9Limited.detail',
      upcoming: 'animation.queue.codecNotice.vp9Limited.upcomingDetail',
    },
  },
};

export function CodecCompatibilityNote(props: {
  readonly codec: AnimationCodec | null;
  readonly moment: CodecNoteMoment;
}): JSX.Element | null {
  const { t } = useTranslation('bim3d');
  const notice = codecCompatibilityNotice(props.codec);
  if (notice === null) return null;
  const keys = CODEC_NOTICE_KEYS[notice];
  const detail = t(keys.detail[props.moment]);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <p className="m-0 flex min-w-0 items-center gap-1 text-[10px] text-[hsl(var(--text-warning))]" role="note">
          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{t(keys.label)}</span>
          <span className="sr-only">{detail}</span>
        </p>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{detail}</TooltipContent>
    </Tooltip>
  );
}

/**
 * ADR-957 §3.9 Φ2 — η ήρεμη υπόδειξη της καρτέλας Animation: ανίχνευση στο mount, ξανά μόνο όταν αλλάξει το fps.
 * Τίποτα όσο δεν έχει απαντήσει ο browser ή όταν ο codec είναι ο ασφαλής (H.264).
 */
export function UpcomingRenderCodecNote({ fps }: { readonly fps: number }): JSX.Element | null {
  const codec = useAnimationRenderCodec(fps);
  if (codec === undefined) return null;
  return <CodecCompatibilityNote codec={codec} moment="upcoming" />;
}
