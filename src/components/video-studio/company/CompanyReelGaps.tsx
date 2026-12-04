'use client';

/**
 * @fileoverview **«Τι λείπει;»** — η απάντηση του ΕΝΟΣ κριτή (`companyVideoReadiness`) σε ανθρώπινη γλώσσα, αντί για
 *   μισό βίντεο (ADR-956 Δ17 · Δ44 · Δ50).
 * @module components/video-studio/company/CompanyReelGaps
 *
 * 🔑 Ό,τι δείχνει εδώ το αποφάσισε ο κριτής· το component **δεν** ξανακρίνει τίποτα.
 * 🔑 Τα `missingSubjects` είναι **συμβουλή**, ποτέ φράχτης: φαίνονται και όταν το βίντεο είναι έτοιμο.
 */

import { AlertTriangle, Lightbulb } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type {
  CompanyVideoGap,
  SelfContactUnusableReason,
} from '@/features/video-studio/company/company-video-readiness';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatList } from '@/lib/intl-formatting';
import type { CompanyPhotoSubject } from '@/lib/contacts/company-photos';

const K = 'companyReel';

function GapLine({ gap }: { readonly gap: CompanyVideoGap }) {
  const { t } = useTranslation('video-studio');
  if (gap.requirement === 'photos') return <li>{t(`${K}.gaps.photos`, { have: gap.have, need: gap.need })}</li>;
  return <li>{t(`${K}.gaps.${gap.requirement}`)}</li>;
}

/** Δ17 — λείπουν στοιχεία· η λίστα με τη σειρά του κριτή. */
export function CompanyReelGaps({ gaps }: { readonly gaps: readonly CompanyVideoGap[] }) {
  const { t } = useTranslation('video-studio');
  return (
    <Alert>
      <AlertTriangle aria-hidden="true" className="h-4 w-4" />
      <AlertTitle>{t(`${K}.gaps.title`)}</AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <p className="m-0">{t(`${K}.gaps.intro`)}</p>
        <ul className="m-0 list-disc pl-5">
          {gaps.map((gap) => <GapLine key={gap.requirement} gap={gap} />)}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

/** Η εταιρεία του χώρου δεν μπορεί να γίνει βίντεο (ή ο χώρος δεν έχει δηλώσει εταιρεία). */
export function CompanyReelUnusable({ reason }: { readonly reason: SelfContactUnusableReason | 'no-self-contact' }) {
  const { t } = useTranslation('video-studio');
  return (
    <Alert variant="destructive">
      <AlertTriangle aria-hidden="true" className="h-4 w-4" />
      <AlertTitle>{t(`${K}.unusable.title`)}</AlertTitle>
      <AlertDescription>{t(`${K}.unusable.${reason}`)}</AlertDescription>
    </Alert>
  );
}

/** Συμβουλή: είδη φωτογραφιών που δεν καλύπτει η συλλογή. Τα ονόματα ειδών από το ΕΝΑ λεξιλόγιο της συλλογής. */
export function CompanyReelSubjectAdvice({ subjects }: { readonly subjects: readonly CompanyPhotoSubject[] }) {
  const { t } = useTranslation(['video-studio', 'common-photos']);
  if (subjects.length === 0) return null;
  const names = subjects.map((subject) => t(`common-photos:photoManager.companyGallery.subjects.${subject}`));
  return (
    <p className="m-0 flex items-start gap-2 text-sm text-muted-foreground">
      <Lightbulb aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      {t(`video-studio:${K}.advice.missingSubjects`, { subjects: formatList(names) })}
    </p>
  );
}
