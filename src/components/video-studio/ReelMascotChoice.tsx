'use client';

/**
 * @fileoverview **Ο επιλογέας παρουσιαστή του Reel** — «Καμία» ή ένας χαρακτήρας πελάτη, ΜΙΑ επιλογή για όλο το reel
 *   (ADR-956 Δ42β Β5 · ADR-957 §3.33).
 * @module components/video-studio/ReelMascotChoice
 *
 * 🔑 Το ΕΝΑ «μία επιλογή από λίγες» της εφαρμογής (`ChoiceField`), όπως ο `ReelAspectChoice`.
 * 🔑 **«Καμία» = ισότιμη επιλογή**, όχι κουμπί διαγραφής ανά σκηνή (Synthesia · HeyGen)· η αλλαγή φαίνεται αμέσως στο
 *    player του διαλόγου.
 * 🔑 Οι επιλογές έρχονται από το `REEL_MASCOT_CHOICES` (παράγωγο του κλειστού λεξιλογίου): χαρακτήρας πλατφόρμας δεν
 *    φτάνει ποτέ εδώ (Δ42α). Το αν φαίνεται ο επιλογέας το αποφασίζει ο καλών (`isReelMascotOffered`).
 */

import { ChoiceField } from '@/components/document-registry/IssuanceChoiceField';
import { REEL_MASCOT_CHOICES, type ReelMascot } from '@/features/video-studio/reel-kit/reel-mascot';
import { useTranslation } from '@/i18n/hooks/useTranslation';

const K = 'reelMascot';

export interface ReelMascotChoiceProps {
  readonly value: ReelMascot;
  readonly onChange: (mascot: ReelMascot) => void;
}

export function ReelMascotChoice({ value, onChange }: ReelMascotChoiceProps) {
  const { t } = useTranslation('video-studio');
  return (
    <section className="flex min-w-0 max-w-md flex-col gap-1">
      <ChoiceField
        legend={t(`${K}.legend`)}
        options={REEL_MASCOT_CHOICES}
        value={value}
        onChange={onChange}
        labelOf={(mascot) => t(`${K}.choices.${mascot}`)}
      />
      <p className="m-0 text-xs text-muted-foreground">{t(`${K}.hint`)}</p>
    </section>
  );
}
