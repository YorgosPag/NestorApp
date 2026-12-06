'use client';

/**
 * @fileoverview **Οι φωτογραφίες του Reel αγγελίας: ποιες μπαίνουν, με ποια σειρά** (ADR-956 Δ59).
 * @module components/video-studio/listing/ListingReelPhotoOrder
 *
 * 🔑 **Όψη, όχι δεύτερος γραφέας**: αλλάζει ΜΟΝΟ το βίντεο της συνεδρίας. Η σειρά της αγγελίας (`publishedMediaOrder`,
 *    ADR-841 Α14.7) και η δημοσίευση μένουν όπως ήταν — όπως η επιλογή carousel του Zillow Showcase, χωριστή από τη σειρά
 *    της αγγελίας.
 * 🔑 **Το ΕΝΑ αναδιατασσόμενο στοιχείο** (`SortableList`, ADR-923): ποντίκι, αφή, πληκτρολόγιο, ανακοινώσεις στη γλώσσα του
 *    χρήστη. Η άλγεβρα (σειρά · μέσα/έξω · φράχτης) ζει καθαρή στον κριτή (`listing-video-readiness`).
 * 🔑 **Αναστρέψιμο χωρίς επιβεβαίωση**: η εξαιρεμένη μένει στη λίστα, αχνή, και ξαναμπαίνει στη θέση της.
 * 🔑 **Φράχτης ελάχιστου**: ο διακόπτης κλειδώνει στις `LISTING_VIDEO_MIN_PHOTOS` — η επιλογή δεν σβήνει ποτέ το βίντεο.
 */

import { useCallback, useId, useMemo, type ReactNode } from 'react';

import { SortableList } from '@/components/ui/sortable/SortableList';
import { reorderByMove, type SortableListMove } from '@/components/ui/sortable/sortable-model';
import { Switch } from '@/components/ui/switch';
import {
  canExcludeListingReelPhoto,
  LISTING_VIDEO_MIN_PHOTOS,
  orderListingReelPhotos,
  selectListingVideoPhotos,
  withListingReelPhoto,
  type ListingReelPhotoSelection,
} from '@/features/video-studio/listing/listing-video-readiness';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { listingImageSrcSet } from '@/lib/listings/listing-images';
import { cn } from '@/lib/utils';
import type { ListingImage } from '@/types/public-listing';

const K = 'listingReel.photos';
/** Πλάτος μικρογραφίας στη λίστα — για το `sizes` του `srcset`. */
const THUMB_SIZES = '64px';

export interface ListingReelPhotoOrderProps {
  /** ΟΛΕΣ οι δημόσιες φωτογραφίες, με τη σειρά της αγγελίας. */
  readonly photos: readonly ListingImage[];
  readonly selection: ListingReelPhotoSelection;
  readonly onChange: (selection: ListingReelPhotoSelection) => void;
}

interface PhotoRow {
  readonly photo: ListingImage;
  /** Ο αριθμός της στην αγγελία (1-based) — σταθερό όνομα, όποια κι αν είναι η σειρά του βίντεο. */
  readonly number: number;
  readonly included: boolean;
  readonly cover: boolean;
}

function useRows(photos: readonly ListingImage[], selection: ListingReelPhotoSelection): readonly PhotoRow[] {
  return useMemo(() => {
    const number = new Map(photos.map((photo, i) => [photo.url, i + 1]));
    const excluded = new Set(selection.excluded);
    const coverUrl = selectListingVideoPhotos(photos, selection)[0]?.url ?? null;
    return orderListingReelPhotos(photos, selection.order).map((photo) => ({
      photo, number: number.get(photo.url) ?? 0, included: !excluded.has(photo.url), cover: photo.url === coverUrl,
    }));
  }, [photos, selection]);
}

export function ListingReelPhotoOrder({ photos, selection, onChange }: ListingReelPhotoOrderProps) {
  const { t } = useTranslation('video-studio');
  const legendId = useId();
  const rows = useRows(photos, selection);
  const canExclude = canExcludeListingReelPhoto(photos, selection);
  const selected = rows.filter((row) => row.included).length;
  const labelOf = useCallback((row: PhotoRow) => t(`${K}.item`, { number: row.number }), [t]);
  const onMove = useCallback(
    (move: SortableListMove) => onChange({
      order: reorderByMove(rows, (row) => row.photo.url, move).map((row) => row.photo.url),
      excluded: selection.excluded,
    }),
    [rows, selection.excluded, onChange],
  );
  return (
    <section aria-labelledby={legendId} className="flex flex-col gap-2">
      <h3 id={legendId} className="m-0 text-sm font-medium">{t(`${K}.legend`)}</h3>
      <p className="m-0 text-xs text-muted-foreground">{t(`${K}.hint`)}</p>
      <p role="status" className="m-0 text-xs text-muted-foreground">
        {t(`${K}.count`, { selected, total: rows.length })}
        {!canExclude && <> · {t(`${K}.minimum`, { min: LISTING_VIDEO_MIN_PHOTOS })}</>}
      </p>
      <SortableList items={rows} getId={(row) => row.photo.url} getLabel={labelOf} onMove={onMove}
        ariaLabel={t(`${K}.legend`)}
        renderItem={(row, handle) => (
          <PhotoRowView row={row} handle={handle} label={labelOf(row)} locked={row.included && !canExclude}
            onToggle={(included) => onChange(withListingReelPhoto(selection, row.photo.url, included))} />
        )} />
    </section>
  );
}

interface PhotoRowViewProps {
  readonly row: PhotoRow;
  readonly handle: ReactNode;
  readonly label: string;
  /** Η τελευταία επιτρεπτή: δεν βγαίνει (φράχτης ελάχιστου). */
  readonly locked: boolean;
  readonly onToggle: (included: boolean) => void;
}

function PhotoRowView({ row, handle, label, locked, onToggle }: PhotoRowViewProps) {
  const { t } = useTranslation('video-studio');
  const { photo } = row;
  return (
    <article className={cn('flex items-center gap-2 rounded-md border border-border p-1', !row.included && 'opacity-50')}>
      {handle}
      {/* eslint-disable-next-line @next/next/no-img-element -- δημόσιο ράφι, content-addressed, εκτός optimizer (ADR-777 §8.11 · ADR-841 Α12) */}
      <img src={photo.url} srcSet={listingImageSrcSet(photo)} sizes={THUMB_SIZES} width={photo.width} height={photo.height}
        alt="" loading="lazy" decoding="async" className="h-12 w-16 shrink-0 rounded object-cover" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm">{label}</span>
        {row.cover && <span className="text-xs text-muted-foreground">{t(`${K}.cover`)}</span>}
      </span>
      <Switch checked={row.included} disabled={locked} onCheckedChange={onToggle}
        aria-label={t(`${K}.include`, { label })} />
    </article>
  );
}
