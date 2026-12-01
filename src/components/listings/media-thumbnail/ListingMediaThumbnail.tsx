'use client';

/**
 * @fileoverview **Η ΜΙΚΡΟΓΡΑΦΙΑ ΜΙΑΣ ΓΡΑΜΜΗΣ ΥΛΙΚΟΥ ΑΓΓΕΛΙΑΣ** — δείχνει ό,τι θα δει ο κόσμος, και μεγεθύνεται με κλικ.
 * @related ADR-866 §2.12 · ADR-899 §4.1 · ADR-880 · search-results/listing-photo-position-class
 * @module components/listings/media-thumbnail/ListingMediaThumbnail
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🏆 ΓΙΑΤΙ 3:2 ΚΑΙ ΟΧΙ ΤΕΤΡΑΓΩΝΟ — Η ΜΙΚΡΟΓΡΑΦΙΑ ΕΙΝΑΙ Η ΚΑΡΤΑ ΣΕ ΜΙΚΡΟΓΡΑΦΙΑ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Zillow, Airbnb και Idealista δείχνουν στον διαχειριστή της αγγελίας την ίδια εικόνα που θα δει ο αγοραστής.
 * Εδώ πάμε ένα βήμα παραπέρα: η φωτογραφία κόβεται στο **κάδρο της κάρτας** ({@link LISTING_CARD_ASPECT}), με τη
 * **ίδια** κλάση θέσης που αποδίδει η κάρτα (`photoPositionClass`, ADR-880). Έτσι ο άνθρωπος βλέπει **χωρίς να
 * ανοίξει τίποτα** ότι η εστίασή του κράτησε το θέμα μέσα στο κάδρο, και η μικρογραφία αλλάζει μόλις εφαρμόσει νέα.
 * ⚠️ Χωρίς δηλωμένο σημείο ⇒ κέντρο. Το αυτόματο σημείο γεννιέται στο ράφι κατά τη δημοσίευση· να το μαντεύαμε εδώ
 *    θα ήταν υπόσχεση χωρίς κάλυψη.
 *
 * 🔑 **Σχέδιο (κάτοψη · τοπογραφικό) ⇒ ο ΕΝΑΣ `FileThumbnail`**: σελίδα 1 του PDF, `.thumbnail.png` του DXF, εικονίδιο.
 *    Κανένας δεύτερος κλάδος PDF/DXF εδώ. Η φωτογραφία χρησιμοποιεί την **ίδια** μηχανή πηγών
 *    (`thumbnailCandidatesOf` + `useThumbnailCandidate`), όπως η κάρτα της γκαλερί (`MediaCard`).
 *
 * ♿ Το κουμπί είναι **αδελφός** πάνω από την εικόνα, όχι γονέας της: ένα `<figure>` μέσα σε `<button>` είναι άκυρο HTML.
 *
 * 🎠 **Μέσα σε `ListingMediaGallery`** η μικρογραφία **δηλώνεται** εκεί και το κλικ ανοίγει τον ΕΝΑ θεατή της
 *    συλλογής, με πλοήγηση στα διπλανά της ίδιας ομάδας (ADR-866 §2.14). Εκτός συλλογής ανοίγει μόνη της, όπως πριν.
 */

import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { FileThumbnail } from '@/components/shared/files/FileThumbnail';
import { thumbnailCandidatesOf } from '@/components/shared/files/file-thumbnail-sources';
import { useThumbnailCandidate } from '@/components/shared/files/use-thumbnail-candidate';
import { isImageFile } from '@/components/shared/files/utils/file-icons';
import { LISTING_CARD_ASPECT } from '@/components/search-results/listing-card-frame';
import { photoPositionClass } from '@/components/search-results/listing-photo-position-class';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { imageDimensionsOf } from '@/lib/images/image-dimensions';
import type { PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import { cn } from '@/lib/utils';
import type { FileRecord } from '@/types/file-record';

import { useListingMediaGallery } from './ListingMediaGallery';
import { ListingMediaLightbox } from './ListingMediaLightbox';
import { LISTING_MEDIA_THUMB_BOX, LISTING_MEDIA_THUMB_CLASS } from './listing-media-thumb-box';
import type { ListingMediaSubject } from './listing-media-subject';

const NS = 'property-market';
const K = `${NS}:offer.media.thumbnail`;

export type ListingMediaThumbnailKind = 'photo' | 'drawing';

interface ListingMediaThumbnailProps {
  readonly subject: ListingMediaSubject;
  readonly displayName: string;
  /** `photo` ⇒ κάδρο κάρτας με εστίαση · `drawing` ⇒ ολόκληρο, από τον `FileThumbnail`. */
  readonly kind: ListingMediaThumbnailKind;
  /** Η **δηλωμένη** εστίαση — `null` ⇒ κέντρο. */
  readonly focalPoint: PhotoFocalPoint | null;
  /** Η εγγραφή, όταν υπάρχει (φάκελος) — για τη μεγέθυνση του DXF. */
  readonly record: FileRecord | null;
}

/** **Φωτογραφία στο κάδρο της κάρτας** — παράγωγο του server, θέση από τη δηλωμένη εστίαση. */
function CardFramedPhoto({
  subject,
  displayName,
  focalPoint,
}: Pick<ListingMediaThumbnailProps, 'subject' | 'displayName' | 'focalPoint'>): React.ReactElement {
  const candidates = useMemo(
    () => thumbnailCandidatesOf(subject, { isImage: true }, LISTING_MEDIA_THUMB_BOX),
    [subject],
  );
  const { candidate, handleError } = useThumbnailCandidate(candidates);

  // Εξαντλημένη λίστα (ή εν αναμονή επανάληψης) ⇒ ο ΕΝΑΣ χειριστής εφεδρείας, με το εικονίδιό του.
  if (candidate === null) {
    return <FileThumbnail file={subject} displayName={displayName} size="md" className={LISTING_MEDIA_THUMB_CLASS} />;
  }

  const dimensions = imageDimensionsOf(subject.imageDimensions);
  const position = dimensions === null ? '' : photoPositionClass(dimensions, LISTING_CARD_ASPECT, focalPoint);
  return (
    <figure className={cn('m-0 overflow-hidden rounded-md bg-muted', LISTING_MEDIA_THUMB_CLASS)}>
      <img
        src={candidate.src}
        srcSet={candidate.srcSet}
        sizes={candidate.sizes}
        alt={displayName}
        loading="lazy"
        decoding="async"
        onError={handleError}
        className={cn('h-full w-full object-cover', position)}
      />
    </figure>
  );
}

export function ListingMediaThumbnail({
  subject,
  displayName,
  kind,
  focalPoint,
  record,
}: ListingMediaThumbnailProps): React.ReactElement {
  const { t } = useTranslation([NS]);
  const [open, setOpen] = useState(false);
  const photo = kind === 'photo' && isImageFile(subject.ext ?? undefined, subject.contentType ?? undefined);
  const gallery = useListingMediaGallery();
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Δήλωση σε κάθε απόδοση — ο θεατής της συλλογής βλέπει πάντα τα τρέχοντα στοιχεία της γραμμής.
  useLayoutEffect(() => gallery?.register(id, { group: kind, subject, displayName, record, element: buttonRef.current }));

  return (
    <div className="relative shrink-0">
      {photo ? (
        <CardFramedPhoto subject={subject} displayName={displayName} focalPoint={focalPoint} />
      ) : (
        <FileThumbnail file={subject} displayName={displayName} size="md" className={LISTING_MEDIA_THUMB_CLASS} />
      )}
      <button
        ref={buttonRef}
        type="button"
        onClick={() => (gallery !== null ? gallery.open(id) : setOpen(true))}
        className="absolute inset-0 cursor-zoom-in rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <span className="sr-only">{t(`${K}.open`, { name: displayName })}</span>
      </button>
      {gallery === null && (
        <ListingMediaLightbox
          open={open}
          onOpenChange={setOpen}
          subject={subject}
          displayName={displayName}
          record={record}
        />
      )}
    </div>
  );
}
