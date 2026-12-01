'use client';

/**
 * @fileoverview **Τα κουμπιά «προηγ./επόμ.» και ο μετρητής «3 / 7» των lightbox** — ένα σημείο (ADR-899 §9).
 * @related lightbox-navigation.ts (το βήμα) · καλούντες: shared/media/PhotoLightbox · listings/media-thumbnail/ListingMediaLightbox
 * @module components/shared/media/LightboxStepControls
 *
 * ♿ Αποδίδεται μέσα σε **σταθερό** κουτί (`relative`) που ΔΕΝ ξαναστήνεται ανά αρχείο: αλλιώς η εστίαση πέφτει σε `DIV`
 *   (μετρημένο: Enter ×3 κόλλησε στο 2/4) και η `<output aria-live>` γεννιέται με το κείμενό της, άρα δεν ανακοινώνεται.
 * ♿ Στο άκρο `aria-disabled`, όχι `disabled`: το κουμπί **μένει** εστιάσιμο (WAI-ARIA APG).
 * 🔑 **Το ΚΟΙΝΟ λεξιλόγιο φωτογραφιών** (`common-photos:photoPreview.navigation.*`, ίδιο με `PhotoPreviewModal` ·
 *   `SnapGallery`): είναι στην εκκίνηση (`CRITICAL_NAMESPACES`), άρα τα κουμπιά δεν περιμένουν λήψη σε καμία σελίδα και
 *   μπαίνουν **στατικά** παντού. Με το `listing-detail` κάθε φόρμα με μικρογραφίες τα φόρτωνε πίσω από `next/dynamic`
 *   και ο γεννήτορας μετρούσε 3 αδήλωτες αναμονές (`/offers/new` · `/offers/[offerId]` · `…/mandates/new`, CHECK 3.34).
 */

import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n/hooks/useTranslation';

import type { LightboxStep } from './lightbox-navigation';

interface LightboxStepControlsProps {
  readonly index: number;
  readonly total: number;
  readonly onStep: (step: LightboxStep) => void;
}

export function LightboxStepControls({ index, total, onStep }: LightboxStepControlsProps) {
  const { t } = useTranslation(['common-photos']);
  return (
    <>
      <Button type="button" variant="secondary" size="icon" className="absolute left-3 top-1/2 -translate-y-1/2"
        aria-disabled={index === 0 || undefined} onClick={() => onStep(-1)} aria-label={t('common-photos:photoPreview.navigation.previous')}>
        <ChevronLeft aria-hidden />
      </Button>
      <Button type="button" variant="secondary" size="icon" className="absolute right-3 top-1/2 -translate-y-1/2"
        aria-disabled={index === total - 1 || undefined} onClick={() => onStep(1)} aria-label={t('common-photos:photoPreview.navigation.next')}>
        <ChevronRight aria-hidden />
      </Button>
      <output aria-live="polite" className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded bg-background/80 px-2 py-0.5 text-xs tabular-nums">
        {t('common-photos:photoPreview.navigation.counter', { current: index + 1, total })}
      </output>
    </>
  );
}
