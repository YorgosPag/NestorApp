'use client';

/**
 * @fileoverview **Το εξώφυλλο της κάρτας «Οι φάκελοί μου»** — ή η ΔΗΛΩΜΕΝΗ απουσία του.
 * @related ADR-866 §2.13 · property-dossier-cover.ts (η κρίση) · owner-property/OwnerPropertyCardCover (το αδελφό σχήμα) ·
 *          listings/media-thumbnail/listing-media-subject (`dossierMediaView`) · ADR-899 §4.1 (παράγωγα του server)
 * @module components/property-dossier/PropertyDossierCardCover
 *
 * 🔑 **Δεν αποφασίζει τίποτα**: ποιο αρχείο είναι το εξώφυλλο το λέει το `dossierCoverOf`· από πού έρχονται τα bytes
 * το λέει το `dossierMediaView` (φρουρούμενος proxy του κατόχου, ποτέ η μόνιμη άδεια· DXF/PDF ⇒ η εικόνα δημοσίευσης)·
 * με ποια σειρά δοκιμάζονται οι πηγές το λέει η **μία** μηχανή (`thumbnailCandidatesOf` + `useThumbnailCandidate`).
 *
 * 🔑 **Ίδιο κάδρο 3:2 με την κάρτα αγγελίας** (`LISTING_CARD_ASPECT`): το ίδιο σπίτι φαίνεται ίδιο σε «Τα ακίνητά μου»
 * και εδώ. Η **φωτογραφία** κόβεται (`cover`)· το **σχέδιο** φαίνεται ολόκληρο (`contain`) — μια κομμένη άκρη κάτοψης
 * είναι πληροφορία που λείπει.
 *
 * ⛔ **Η ΑΠΟΥΣΙΑ ΔΕΝ ΓΕΜΙΖΕΙ** (ADR-777 §8.70): φάκελος χωρίς φωτογραφία ή σχέδιο δείχνει κείμενο και τη θεραπεία του
 * («Πρόσθεσε φωτογραφίες»), στο **ίδιο** πλαίσιο — ώστε το πλέγμα να μη γίνεται σκαλοπάτια. Κανένα εικονίδιο σπιτιού.
 *
 * ♿ Ο σύνδεσμος της εικόνας είναι **διπλός** του ονόματος (ίδιος προορισμός) ⇒ εκτός σειράς εστίασης και με κενό `alt`
 * (W3C WAI: εικόνα δίπλα σε κείμενο που λέει το ίδιο είναι διακοσμητική)· ο αναγνώστης οθόνης ακούει το όνομα μία φορά.
 */

import React, { useMemo } from 'react';

import { AbsenceCover } from '@/components/listing-map-snapshot/AbsenceCover';
import {
  dossierMediaView,
  type ListingMediaSubject,
} from '@/components/listings/media-thumbnail/listing-media-subject';
import { LISTING_CARD_ASPECT } from '@/components/search-results/listing-card-frame';
import { FileThumbnail } from '@/components/shared/files/FileThumbnail';
import { thumbnailCandidatesOf, type ThumbnailFit } from '@/components/shared/files/file-thumbnail-sources';
import { useThumbnailCandidate } from '@/components/shared/files/use-thumbnail-candidate';
import { isImageFile } from '@/components/shared/files/utils/file-icons';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { dossierDetailHref } from '@/lib/property-dossier/property-dossier-routes';
import { Link } from '@/lib/workspace/navigation';

import type { PropertyDossierCardCoverProps } from './dossier-card-surfaces';
import { DOSSIER_COVER_FRAME, DossierCoverPending } from './property-dossier-cover-frame';

const NS = 'property-market';
const K = `${NS}:dossier.list.cover`;

/** Το μεγαλύτερο πλάτος που ζωγραφίζει η κάρτα (στήλη πλέγματος 20rem…~30rem) — από αυτό βγαίνει το `sizes`. */
const COVER_WIDTH_PX = 480;
const COVER_BOX = {
  width: COVER_WIDTH_PX,
  height: (COVER_WIDTH_PX * LISTING_CARD_ASPECT.h) / LISTING_CARD_ASPECT.w,
} as const;

/** Ίδιο πλαίσιο σε **κάθε** κατάσταση (σκελετός · φωτογραφία · σχέδιο · απουσία). */
const COVER_FRAME = DOSSIER_COVER_FRAME;

interface CoverImageProps {
  readonly subject: ListingMediaSubject;
  readonly fit: ThumbnailFit;
  readonly priority: boolean;
}

/** Εικόνα από παράγωγο του server στο μέγεθος του πλαισίου. Εξαντλημένες πηγές ⇒ άδειο πλαίσιο, ποτέ εικονίδιο. */
function CoverImage({ subject, fit, priority }: CoverImageProps): React.ReactElement | null {
  const candidates = useMemo(
    () => thumbnailCandidatesOf(subject, { isImage: true }, COVER_BOX, fit),
    [subject, fit],
  );
  const { candidate, handleError } = useThumbnailCandidate(candidates);
  if (candidate === null) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- φρουρούμενος proxy με δικό του srcset (ADR-899), όπως ο FileThumbnail
    <img
      src={candidate.src}
      srcSet={candidate.srcSet}
      sizes={candidate.sizes}
      alt=""
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      onError={handleError}
      className={fit === 'contain' ? 'h-full w-full object-contain' : 'h-full w-full object-cover'}
    />
  );
}

export function PropertyDossierCardCover({
  dossier,
  cover,
  priority = false,
}: PropertyDossierCardCoverProps): React.ReactElement {
  const { t } = useTranslation([NS]);
  const href = dossierDetailHref(dossier.id);
  const view = useMemo(
    () => (cover === null || cover === 'unknown' ? null : dossierMediaView(cover.file)),
    [cover],
  );

  if (cover === 'unknown') return <DossierCoverPending />;
  if (cover === null || view === null) {
    return (
      <AbsenceCover
        frameClassName={COVER_FRAME}
        label={t(`${K}.none`)}
        action={
          <Link href={href} className="text-xs font-medium text-foreground underline">
            {t(`${K}.add`)}
          </Link>
        }
      />
    );
  }

  const { subject } = view;
  const fit: ThumbnailFit = cover.kind === 'photo' ? 'cover' : 'contain';
  const isImage = isImageFile(subject.ext ?? undefined, subject.contentType ?? undefined);
  return (
    <Link href={href} tabIndex={-1} aria-hidden="true" className={`${COVER_FRAME} block bg-muted`}>
      {isImage ? (
        <CoverImage subject={subject} fit={fit} priority={priority} />
      ) : (
        // PDF χωρίς έτοιμη εικόνα δημοσίευσης ⇒ σελίδα 1, από τον ΕΝΑ χειριστή (`FileThumbnail`).
        <FileThumbnail file={subject} size="lg" fit="contain" borderRadius="rounded-none" className="h-full w-full" />
      )}
    </Link>
  );
}
