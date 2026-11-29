'use client';

/**
 * @fileoverview **«ΧΑΜΗΛΗ ΑΝΑΛΥΣΗ»** — η ετυμηγορία του ενός κριτή, ειπωμένη στη γραμμή.
 * @related ADR-866 §2.12 · ./listing-photo-resolution
 * @module components/listings/media-thumbnail/ListingPhotoResolutionBadge
 *
 * ⚠️ **Σιωπά** όταν η ανάλυση φτάνει **ή** δεν μετρήθηκε ακόμη. Ένα σήμα «άγνωστο» δίπλα σε κάθε φρεσκοανεβασμένη
 *    φωτογραφία θα ήταν θόρυβος, και θα μάθαινε στον άνθρωπο να αγνοεί τα σήματα της γραμμής.
 * 🔑 Λέει **και τι να κάνει**: τις διαστάσεις της φωτογραφίας **και** το ελάχιστο, όχι σκέτο «κακή».
 */

import React from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { ImageDimensions } from '@/lib/images/image-dimensions';

import {
  LISTING_PHOTO_MIN_LONG_EDGE_PX,
  LISTING_PHOTO_MIN_SHORT_EDGE_PX,
  listingPhotoResolutionOf,
} from './listing-photo-resolution';

const NS = 'property-market';
const K = `${NS}:offer.media.resolution`;

export function ListingPhotoResolutionBadge({
  dimensions,
}: {
  readonly dimensions: ImageDimensions | null;
}): React.ReactElement | null {
  const { t } = useTranslation([NS]);
  const verdict = listingPhotoResolutionOf(dimensions);
  if (verdict.kind !== 'low') return null;

  return (
    <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">
      {t(`${K}.low`, {
        width: verdict.width,
        height: verdict.height,
        minLong: LISTING_PHOTO_MIN_LONG_EDGE_PX,
        minShort: LISTING_PHOTO_MIN_SHORT_EDGE_PX,
      })}
    </span>
  );
}
