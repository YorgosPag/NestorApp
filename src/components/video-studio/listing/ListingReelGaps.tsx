'use client';

/**
 * @fileoverview **«Τι λείπει» του Reel αγγελίας** (ADR-956 Δ17 · Δ55 · Δ61 · ADR-961 Φ2): τα κενά του κριτή — με τι να
 *   κάνει ο άνθρωπος και πού —, η συμβουλή και ο λόγος που το γραφείο δεν έχει κάρτα κλεισίματος.
 * @module components/video-studio/listing/ListingReelGaps
 */

import { AlertTriangle, ArrowRight, Lightbulb } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  listingVideoGapHref,
  partitionListingVideoGaps,
} from '@/features/video-studio/listing/listing-video-gap-guidance';
import type { ListingVideoAdvice, ListingVideoGap } from '@/features/video-studio/listing/listing-video-readiness';
import { LISTING_VIDEO_MIN_PHOTOS } from '@/features/video-studio/listing/listing-video-readiness';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { ListingCustody } from '@/lib/owner-property/listing-custody';
import { Link } from '@/lib/workspace/navigation';

const K = 'listingReel';
const GAP_LINK = 'inline-flex items-center gap-1 text-sm font-medium text-foreground underline underline-offset-4';

interface ListingReelGapsProps {
  readonly gaps: readonly ListingVideoGap[];
  readonly photoCount: number;
  /** Φωτογραφίες ίδιες με άλλη (μετρούν μία φορά) — εξηγούν γιατί το βίντεο μετρά λιγότερες από τις δημοσιευμένες. */
  readonly duplicateCount: number;
  readonly listingId: string;
  readonly custody: ListingCustody['kind'];
  /** Κλείνει το στούντιο όταν ο άνθρωπος πατά «Άνοιγμα …» — ο προορισμός είναι συχνά η ΙΔΙΑ σελίδα. */
  readonly onLeave?: () => void;
}

type GapItemProps = Omit<ListingReelGapsProps, 'gaps'> & { readonly gap: ListingVideoGap };

/** Ένα κενό: τι λείπει · γιατί και τι να κάνει · πού (σύνδεσμος, μόνο όπου υπάρχει οθόνη). */
function GapItem({ gap, photoCount, duplicateCount, listingId, custody, onLeave }: GapItemProps) {
  const { t } = useTranslation('video-studio');
  const href = listingVideoGapHref(gap, listingId, custody);
  return (
    <li className="space-y-1">
      <strong className="block font-medium">
        {gap === 'photos'
          ? t(`${K}.gaps.photos`, { have: photoCount, need: LISTING_VIDEO_MIN_PHOTOS })
          : t(`${K}.gaps.${gap}`)}
      </strong>
      <p className="m-0">{gap === 'photos' ? t(`${K}.gaps.how.photos`, { need: LISTING_VIDEO_MIN_PHOTOS }) : t(`${K}.gaps.how.${gap}`)}</p>
      {gap === 'photos' && duplicateCount > 0 ? (
        <p className="m-0">{t(`${K}.gaps.photosDuplicates`, { count: duplicateCount })}</p>
      ) : null}
      {href !== null && gap !== 'no-public-origin' ? (
        <Link href={href} className={GAP_LINK} onClick={onLeave}>
          {t(`${K}.gaps.action.${gap}`)}
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
        </Link>
      ) : null}
    </li>
  );
}

/** Μία ομάδα κενών με τον τίτλο του ιδιοκτήτη της («στην αγγελία» · «ρύθμιση της εφαρμογής»). */
function GapGroup({ heading, gaps, item }: {
  readonly heading: string;
  readonly gaps: readonly ListingVideoGap[];
  readonly item: Omit<GapItemProps, 'gap'>;
}) {
  if (gaps.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="m-0 text-sm font-semibold">{heading}</h3>
      <ol className="m-0 flex list-decimal flex-col gap-3 pl-5">
        {gaps.map((gap) => <GapItem key={gap} gap={gap} {...item} />)}
      </ol>
    </section>
  );
}

/**
 * Δ17 · Δ61 — λείπουν στοιχεία: χωρισμένα σε «στην αγγελία σας» και «ρύθμιση της εφαρμογής», με τη σειρά του κριτή,
 * και για καθένα **τι να κάνει και πού** (λίστα ρύθμισης, μοτίβο Stripe/Shopify).
 */
export function ListingReelGaps({ gaps, ...item }: ListingReelGapsProps) {
  const { t } = useTranslation('video-studio');
  const { listing, platform } = partitionListingVideoGaps(gaps);
  return (
    <Alert>
      <AlertTriangle aria-hidden="true" className="h-4 w-4" />
      <AlertTitle>{t(`${K}.gaps.title`)}</AlertTitle>
      <AlertDescription className="flex flex-col gap-4">
        <p className="m-0">{t(`${K}.gaps.intro`)}</p>
        <GapGroup heading={t(`${K}.gaps.listingHeading`)} gaps={listing} item={item} />
        <GapGroup heading={t(`${K}.gaps.platformHeading`)} gaps={platform} item={item} />
        {listing.length > 0 ? <p className="m-0 text-muted-foreground">{t(`${K}.gaps.reopen`)}</p> : null}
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
