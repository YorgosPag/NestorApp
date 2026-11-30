'use client';

/**
 * @fileoverview **Το εξώφυλλο της κάρτας «Οι φάκελοί μου»** — ή η ΔΗΛΩΜΕΝΗ απουσία του.
 * @related ADR-866 §2.13 · property-dossier-cover.ts (η κρίση) · owner-property/OwnerPropertyCardCover (το αδελφό σχήμα) ·
 *          listings/media-thumbnail/listing-media-subject (`dossierMediaView`) · ADR-899 §4.1 (παράγωγα του server)
 * @module components/property-dossier/PropertyDossierCardCover
 *
 * 🔑 **Δεν αποφασίζει τίποτα**: ποια αρχεία είναι υποψήφια και με ποια σειρά το λέει το `dossierCoverCandidatesOf`· από πού
 * έρχονται τα bytes το λέει το `dossierMediaView` (φρουρούμενος proxy του κατόχου, ποτέ η μόνιμη άδεια· DXF/PDF ⇒ η εικόνα
 * δημοσίευσης)· με ποια σειρά δοκιμάζονται οι πηγές το λέει η **μία** μηχανή (`thumbnailCandidatesOf` + `useThumbnailCandidate`).
 *
 * 🔑 **Ίδιο κάδρο 3:2 με την κάρτα αγγελίας** (`LISTING_CARD_ASPECT`): το ίδιο σπίτι φαίνεται ίδιο σε «Τα ακίνητά μου»
 * και εδώ. Η **φωτογραφία** κόβεται (`cover`)· το **σχέδιο** φαίνεται ολόκληρο (`contain`) — μια κομμένη άκρη κάτοψης
 * είναι πληροφορία που λείπει.
 *
 * 🔴 **ΠΟΤΕ ΒΟΥΒΟ ΠΛΑΙΣΙΟ** (εύρημα ζωντανού ελέγχου 2026-12-01): όσο η μηχανή πηγών **ξαναδοκιμάζει**, μένει το ουδέτερο
 * πλαίσιο· όταν οι πηγές ενός υποψηφίου **εξαντληθούν**, η κάρτα προχωρά στον επόμενο της λίστας· όταν τελειώσει η λίστα,
 * **λέει** ότι η εικόνα δεν φορτώθηκε — όχι «Χωρίς εικόνα ακόμη», που θα ήταν ψευδής ισχυρισμός για τον φάκελο.
 *
 * ⛔ **Η ΑΠΟΥΣΙΑ ΔΕΝ ΓΕΜΙΖΕΙ** (ADR-777 §8.70): φάκελος χωρίς φωτογραφία ή σχέδιο δείχνει κείμενο και τη θεραπεία του
 * («Πρόσθεσε φωτογραφίες»), στο **ίδιο** πλαίσιο — ώστε το πλέγμα να μη γίνεται σκαλοπάτια. Κανένα εικονίδιο, ούτε αρχείου.
 *
 * ♿ Ο σύνδεσμος της εικόνας είναι **διπλός** του ονόματος (ίδιος προορισμός) ⇒ εκτός σειράς εστίασης και με κενό `alt`
 * (W3C WAI: εικόνα δίπλα σε κείμενο που λέει το ίδιο είναι διακοσμητική)· ο αναγνώστης οθόνης ακούει το όνομα μία φορά.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AbsenceCover } from '@/components/listing-map-snapshot/AbsenceCover';
import {
  dossierMediaView,
  type DossierMediaView,
  type ListingMediaSubject,
} from '@/components/listings/media-thumbnail/listing-media-subject';
import { LISTING_CARD_ASPECT } from '@/components/search-results/listing-card-frame';
import { thumbnailCandidatesOf, type ThumbnailFit } from '@/components/shared/files/file-thumbnail-sources';
import { useThumbnailCandidate } from '@/components/shared/files/use-thumbnail-candidate';
import { isImageFile } from '@/components/shared/files/utils/file-icons';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { dossierDetailHref } from '@/lib/property-dossier/property-dossier-routes';
import { Link } from '@/lib/workspace/navigation';
import type { FileRecord } from '@/types/file-record';

import type { PropertyDossierCardCoverProps } from './dossier-card-surfaces';
import type { DossierCover } from './property-dossier-cover';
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

/** Ένας υποψήφιος μαζί με το **από πού** δείχνεται — και την ταυτότητα της απόπειρας. */
interface CoverAttempt {
  readonly cover: DossierCover<FileRecord>;
  readonly view: DossierMediaView;
  /**
   * Αρχείο **και** πηγή: όταν γυρίσει η εικόνα δημοσίευσης ενός σχεδίου, είναι **νέα** απόπειρα — μια αστοχία της
   * μικρογραφίας του ανεβάσματος δεν καταδικάζει το παράγωγο του server.
   */
  readonly key: string;
}

function attemptOf(cover: DossierCover<FileRecord>): CoverAttempt {
  const view = dossierMediaView(cover.file);
  return { cover, view, key: `${cover.file.id}:${view.source}` };
}

interface CoverImageProps {
  readonly subject: ListingMediaSubject;
  readonly fit: ThumbnailFit;
  readonly priority: boolean;
  /** Οι πηγές αυτού του υποψηφίου εξαντλήθηκαν **οριστικά** — η κάρτα προχωρά στον επόμενο. */
  readonly onExhausted: () => void;
}

/**
 * Εικόνα από τη **μία** μηχανή πηγών: παράγωγο του server στο μέγεθος του πλαισίου· για PDF χωρίς έτοιμη εικόνα
 * δημοσίευσης, η μικρογραφία του ανεβάσματος (μέσω του φρουρούμενου proxy) ώσπου να γυρίσει το παράγωγο.
 * Όσο ξαναδοκιμάζει ⇒ τίποτα μέσα στο (ήδη ουδέτερο) πλαίσιο· οριστική αστοχία ⇒ το λέει στον γονέα. Ποτέ εικονίδιο.
 */
function CoverImage({ subject, fit, priority, onExhausted }: CoverImageProps): React.ReactElement | null {
  const candidates = useMemo(() => {
    const isImage = isImageFile(subject.ext ?? undefined, subject.contentType ?? undefined);
    return thumbnailCandidatesOf(subject, { isImage }, COVER_BOX, fit);
  }, [subject, fit]);
  const { candidate, phase, handleError } = useThumbnailCandidate(candidates);
  useEffect(() => {
    if (phase === 'exhausted') onExhausted();
  }, [phase, onExhausted]);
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

/** Ο πρώτος υποψήφιος που **δεν** έχει αποτύχει — και ο τρόπος να δηλωθεί η αστοχία του. */
function useCoverAttempt(covers: PropertyDossierCardCoverProps['covers']) {
  const attempts = useMemo(() => (covers === 'unknown' ? [] : covers.map(attemptOf)), [covers]);
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const attempt = attempts.find((candidate) => !failed.has(candidate.key)) ?? null;
  const attemptKey = attempt?.key ?? null;
  const markFailed = useCallback(() => {
    if (attemptKey !== null) setFailed((before) => new Set(before).add(attemptKey));
  }, [attemptKey]);
  return { attempt, hasCandidates: attempts.length > 0, markFailed };
}

export function PropertyDossierCardCover({
  dossier,
  covers,
  priority = false,
}: PropertyDossierCardCoverProps): React.ReactElement {
  const { t } = useTranslation([NS]);
  const href = dossierDetailHref(dossier.id);
  const { attempt, hasCandidates, markFailed } = useCoverAttempt(covers);

  if (covers === 'unknown') return <DossierCoverPending />;
  if (attempt === null && hasCandidates) {
    // Ο φάκελος ΕΧΕΙ εικόνα, αλλά καμία δεν φορτώθηκε — άλλος ισχυρισμός από το «Χωρίς εικόνα ακόμη», άλλο κείμενο.
    return <AbsenceCover frameClassName={COVER_FRAME} label={t(`${K}.unavailable`)} />;
  }
  if (attempt === null) {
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

  const fit: ThumbnailFit = attempt.cover.kind === 'photo' ? 'cover' : 'contain';
  return (
    <Link href={href} tabIndex={-1} aria-hidden="true" className={`${COVER_FRAME} block bg-muted`}>
      <CoverImage
        key={attempt.key}
        subject={attempt.view.subject}
        fit={fit}
        priority={priority}
        onExhausted={markFailed}
      />
    </Link>
  );
}
