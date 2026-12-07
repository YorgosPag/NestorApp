'use client';

/**
 * @fileoverview **Ο επιλογέας προτύπου του Reel** (classic · minimal · modern) ως ΚΑΡΤΕΣ με μικρογραφία του ΔΙΚΟΥ
 *   του βίντεο — κοινός για Reel εταιρείας και αγγελίας (ADR-956 Ε10 · ADR-957 §3.16, Φ1-Β των προτύπων Reel).
 * @module components/video-studio/ReelTemplateChoice
 *
 * 🔑 Σχήμα ΙΔΙΟ με το `ReelAspectChoice`: το ΕΝΑ «μία επιλογή από λίγες» (`ChoiceField`)· το `visualOf` το κάνει
 *    πλέγμα `RadioGroupCard` — το ίδιο Radix radio, όχι δεύτερο component επιλογής. Ρόλοι, βελάκια, `aria-checked`
 *    από το Radix.
 * 🔑 Η εικόνα είναι διακοσμητική (`alt=""`): το όνομα της κάρτας είναι η ετικέτα. Όσο αποδίδεται ⇒ παλλόμενο πλαίσιο· σε
 *    αποτυχία ⇒ κενό πλαίσιο. Η επιλογή δεν μπλοκάρει ποτέ.
 * 🔑 Αναλογία μικρογραφίας = το τρέχον σχήμα, από τον ΕΝΑ πίνακα πλαισίων του Reel (`useReelFocalFrames`).
 */

import { ChoiceField } from '@/components/document-registry/IssuanceChoiceField';
import { useReelFocalFrames } from '@/components/video-studio/use-reel-focal-frames';
import type { ReelAspect } from '@/features/video-studio/reel-kit/reel-aspect';
import { REEL_TEMPLATE_IDS, type ReelTemplateId } from '@/features/video-studio/reel-kit/reel-templates';
import type { ReelTemplatePreviews } from '@/features/video-studio/reel-kit/useReelTemplatePreviews';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { cn } from '@/lib/utils';

const K = 'reelTemplate';

export interface ReelTemplateChoiceProps {
  readonly value: ReelTemplateId;
  readonly onChange: (template: ReelTemplateId) => void;
  readonly previews: ReelTemplatePreviews;
  /** Το σχήμα του Reel — η αναλογία των μικρογραφιών. */
  readonly aspect: ReelAspect;
  /** Το επιλεγμένο πρότυπο περιμένει ακόμη τις γραμματοσειρές του (`templateLoading`). */
  readonly loading?: boolean;
}

export function ReelTemplateChoice({ value, onChange, previews, aspect, loading = false }: ReelTemplateChoiceProps) {
  const { t } = useTranslation('video-studio');
  const frames = useReelFocalFrames();
  const aspectClass = frames.find((frame) => frame.id === aspect)?.aspectClass;
  const visualOf = (template: ReelTemplateId) => {
    const preview = previews[template];
    const box = cn('block w-full rounded-sm bg-muted', aspectClass);
    // Η κάρτα είναι `<button>` (Radix Item) ⇒ μόνο phrasing content: `<span>`, όχι το `<div>` του `Skeleton`.
    if (preview.status === 'loading') return <span aria-hidden className={cn('animate-pulse', box)} />;
    if (preview.status === 'failed') return <span aria-hidden className={box} />;
    // Object URL από blob του browser ⇒ απλό `<img>` (το next/image δεν βελτιστοποιεί `blob:`), όπως το PosterFramePicker.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={preview.url} alt="" className={cn('object-cover', box)} />;
  };
  return (
    <section className="flex min-w-0 max-w-md flex-col gap-1">
      <ChoiceField
        legend={t(`${K}.legend`)}
        options={REEL_TEMPLATE_IDS}
        value={value}
        onChange={onChange}
        labelOf={(template) => t(`${K}.choices.${template}.label`)}
        visualOf={visualOf}
      />
      <p className="m-0 text-xs text-muted-foreground" aria-live="polite">
        {loading ? t(`${K}.loading`) : t(`${K}.choices.${value}.hint`)}
      </p>
    </section>
  );
}
