'use client';

/**
 * @fileoverview **Ο επιλογέας σχήματος του Reel** (9:16 · 16:9 · 1:1) — κοινός για Reel εταιρείας και αγγελίας
 *   (ADR-957 §3.24).
 * @module components/video-studio/ReelAspectChoice
 *
 * 🔑 Το ΕΝΑ «μία επιλογή από λίγες» της εφαρμογής (`ChoiceField`: Radio σε `<fieldset>`), όπως οι υπόλοιπες επιλογές
 *    του Reel (`CompanyReelOptions`).
 * 🔑 **Ετικέτα = προορισμός** («Shorts · Reels · TikTok», «YouTube»): ο άνθρωπος ξέρει πού θα το ανεβάσει, όχι τι
 *    σημαίνει «9:16». Η εξήγηση του επιλεγμένου σχήματος φαίνεται κάτω από την ομάδα — ένα κείμενο, όχι τρία.
 */

import { ChoiceField } from '@/components/document-registry/IssuanceChoiceField';
import { REEL_ASPECT_CHOICES, type ReelAspect } from '@/features/video-studio/reel-kit/reel-aspect';
import { useTranslation } from '@/i18n/hooks/useTranslation';

const K = 'reelAspect';

export interface ReelAspectChoiceProps {
  readonly value: ReelAspect;
  readonly onChange: (aspect: ReelAspect) => void;
}

export function ReelAspectChoice({ value, onChange }: ReelAspectChoiceProps) {
  const { t } = useTranslation('video-studio');
  return (
    <section className="flex min-w-0 max-w-md flex-col gap-1">
      <ChoiceField
        legend={t(`${K}.legend`)}
        options={REEL_ASPECT_CHOICES}
        value={value}
        onChange={onChange}
        labelOf={(aspect) => t(`${K}.choices.${aspect}.label`)}
      />
      <p className="m-0 text-xs text-muted-foreground">{t(`${K}.choices.${value}.hint`)}</p>
    </section>
  );
}
