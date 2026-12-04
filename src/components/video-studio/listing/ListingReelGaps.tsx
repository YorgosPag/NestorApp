'use client';

/**
 * @fileoverview **«Τι λείπει» του Reel αγγελίας** (ADR-956 Δ17 · Δ55 · ADR-961 Φ2): τα κενά του κριτή, η συμβουλή και ο
 *   λόγος που το γραφείο δεν έχει κάρτα κλεισίματος.
 * @module components/video-studio/listing/ListingReelGaps
 */

import { AlertTriangle, Lightbulb } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type { ListingVideoAdvice, ListingVideoGap } from '@/features/video-studio/listing/listing-video-readiness';
import { LISTING_VIDEO_MIN_PHOTOS } from '@/features/video-studio/listing/listing-video-readiness';
import { useTranslation } from '@/i18n/hooks/useTranslation';

const K = 'listingReel';

interface ListingReelGapsProps {
  readonly gaps: readonly ListingVideoGap[];
  readonly photoCount: number;
}

/** Δ17 — λείπουν στοιχεία· η λίστα με τη σειρά του κριτή. */
export function ListingReelGaps({ gaps, photoCount }: ListingReelGapsProps) {
  const { t } = useTranslation('video-studio');
  return (
    <Alert>
      <AlertTriangle aria-hidden="true" className="h-4 w-4" />
      <AlertTitle>{t(`${K}.gaps.title`)}</AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <p className="m-0">{t(`${K}.gaps.intro`)}</p>
        <ul className="m-0 list-disc pl-5">
          {gaps.map((gap) => (
            <li key={gap}>
              {gap === 'photos'
                ? t(`${K}.gaps.photos`, { have: photoCount, need: LISTING_VIDEO_MIN_PHOTOS })
                : t(`${K}.gaps.${gap}`)}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

/** Αγγελία γραφείου χωρίς επαφή χώρου ⇒ δεν υπάρχει κάρτα κλεισίματος (όνομα · τηλέφωνο). */
export function ListingReelNoAgencyCard() {
  const { t } = useTranslation('video-studio');
  return (
    <Alert variant="destructive">
      <AlertTriangle aria-hidden="true" className="h-4 w-4" />
      <AlertTitle>{t(`${K}.unusable.title`)}</AlertTitle>
      <AlertDescription>{t(`${K}.unusable.noAgencyCard`)}</AlertDescription>
    </Alert>
  );
}

/** Συμβουλή, ποτέ φράχτης: κάτοψη που λείπει · 3D που δεν μπαίνει ακόμη. */
export function ListingReelAdvice({ advice }: { readonly advice: readonly ListingVideoAdvice[] }) {
  const { t } = useTranslation('video-studio');
  if (advice.length === 0) return null;
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm text-muted-foreground">
      {advice.map((item) => (
        <li key={item} className="flex items-start gap-2">
          <Lightbulb aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          {t(`${K}.advice.${item}`)}
        </li>
      ))}
    </ul>
  );
}
