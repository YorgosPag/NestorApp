'use client';

/**
 * @fileoverview **Η κατάσταση του στούντιο «Reel αγγελίας»** (ADR-961 Φ2 · ADR-956 Δ55): κείμενα στη γλώσσα της οθόνης,
 *   QR του ιδιώτη, χρονολόγιο και εικόνες — φορτωμένα ΜΙΑ φορά.
 * @module features/video-studio/listing/useListingReel
 *
 * 🔑 Η αγγελία έρχεται **ήδη** από το σύνορο ανάγνωσης (`usePublicListing`, CHECK 3.74)· καμία νέα ανάγνωση εδώ.
 * 🔑 Το QR αποδίδεται **μόνο** για ιδιώτη με δημόσια, προσβάσιμη σελίδα, και η βιβλιοθήκη φορτώνεται τεμπέλικα
 *    (όπως στο `ShowcaseQrPanel`). Σφάλμα απόδοσης ⇒ μένει `pending`· ποτέ βίντεο χωρίς κανάλι επικοινωνίας.
 * 🔑 **Η αλλαγή σχήματος ΔΕΝ ξαναφορτώνει εικόνες** (ADR-957 §3.24): οι πηγές βγαίνουν από τη βασική κατασκευή
 *    (προεπιλεγμένο σχήμα) — το `useTimelineAssets` κλειδώνει στην ταυτότητα του αντικειμένου, όπως στο Reel εταιρείας.
 * 🔑 **Ούτε η επιλογή/σειρά φωτογραφιών** (ADR-956 Δ59): η βασική κατασκευή είναι ΧΩΡΙΣ επιλογή, και τα asset ids είναι
 *    θέσεις στην αγγελία ⇒ οι πηγές δεν αλλάζουν. Οι ίδιες πηγές δίνονται στον επεξεργαστή ως βάση των edits της
 *    συνεδρίας (`sessionSources`), ώστε κάθε edit να ακολουθεί τη φωτογραφία του (ADR-957 Δ3).
 * 🔑 **Παρουσιαστής** (ADR-956 Δ42β Β5): πίσω από τον διακόπτη `LISTING_REEL_MASCOT`, που διαβάζεται σε ΚΑΘΕ render·
 *    κλειστός ⇒ `presenter === null` ⇒ η βραχυκύκλωση δίνει την ΙΔΙΑ βάση, ό,τι κι αν επιλέχθηκε.
 */

import { useEffect, useMemo, useState } from 'react';

import { isAppFeatureEnabled } from '@/config/feature-flags';
import { useTimelineAssets, type UseTimelineAssets } from '@/hooks/media/useTimelineAssets';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { resolveHumanLanguage } from '@/i18n/languages';
import { formatNumber } from '@/lib/intl-formatting';
import { displayPriceLabel } from '@/lib/listings/listing-price-label';
import { createCanvasTextMeasure, type TimelineAssetSources } from '@/lib/media/video-composer';
import type { ListingCustody } from '@/lib/owner-property/listing-custody';
import { resolveDisplayPrice } from '@/lib/properties/price-resolver';
import type { ListingImage, PublicListing } from '@/types/public-listing';
import type { CompanyClosingCard } from '../company/company-video-timeline';
import { DEFAULT_REEL_ASPECT, type ReelAspect } from '../reel-kit/reel-aspect';
import { REEL_FONT_FAMILY } from '../reel-kit/reel-frame';
import { DEFAULT_LISTING_REEL_MASCOT, isReelMascotOffered, reelPresenterFor, type ReelMascot } from '../reel-kit/reel-mascot';
import {
  EMPTY_LISTING_REEL_PHOTO_SELECTION,
  listingPublicPageUrl,
  listingVideoPhotos,
  type ListingReelPhotoSelection,
} from './listing-video-readiness';
import {
  buildListingVideoTimeline,
  type ListingReelClosing,
  type ListingVideoBuild,
  type ListingVideoTimelineInput,
} from './listing-video-timeline';

const NO_SOURCES: TimelineAssetSources = {};
const NO_PHOTOS: readonly ListingImage[] = [];
/** Πλευρά του QR σε pixels — αρκετά μεγάλη για καθαρή σάρωση από οθόνη 1080p. */
const QR_PX = 720;

/** Τα στοιχεία του γραφείου για την κάρτα κλεισίματος — `null` για ιδιώτη. */
export interface ListingReelAgency {
  readonly card: CompanyClosingCard;
  readonly logoUrl: string | null;
}

export interface UseListingReelInput {
  readonly listingId: string;
  readonly listing: PublicListing | null;
  readonly custody: ListingCustody['kind'];
  readonly agency: ListingReelAgency | null;
}

export interface ListingReelState {
  readonly build: ListingVideoBuild;
  /** Το σχήμα του βίντεο (ADR-957 §3.24) — προεπιλογή κάθετο 9:16. */
  readonly aspect: ReelAspect;
  readonly setAspect: (aspect: ReelAspect) => void;
  readonly assets: UseTimelineAssets;
  /** Οι πηγές που φορτώθηκαν — σταθερές σε σχήμα και επιλογή· η βάση των edits της συνεδρίας. */
  readonly sources: TimelineAssetSources;
  /** ΟΛΕΣ οι δημόσιες φωτογραφίες, με τη σειρά της αγγελίας (ο επιλογέας τις δείχνει όλες). */
  readonly photos: readonly ListingImage[];
  readonly photoSelection: ListingReelPhotoSelection;
  readonly setPhotoSelection: (selection: ListingReelPhotoSelection) => void;
  /** Ο παρουσιαστής (ADR-956 Δ42β Β5) — προεπιλογή «Καμία»· χωρίς επίδραση όσο ο διακόπτης είναι κλειστός. */
  readonly mascot: ReelMascot;
  readonly setMascot: (mascot: ReelMascot) => void;
  /** `true` ⇒ η οθόνη δείχνει τον επιλογέα (διακόπτης ανοιχτός ΚΑΙ υπάρχει χαρακτήρας πελάτη). */
  readonly mascotOffered: boolean;
}

/** Η εικόνα του QR (data URL) για τη δημόσια σελίδα — `null` όσο δεν έχει αποδοθεί ή δεν χρειάζεται. */
function useQrImage(url: string | null): string | null {
  const [rendered, setRendered] = useState<{ readonly url: string; readonly image: string } | null>(null);
  useEffect(() => {
    if (url === null) return undefined;
    let alive = true;
    import('@/lib/qr/qr-code')
      .then(({ qrPngDataUrl }) => qrPngDataUrl(url, 'print', QR_PX))
      .then((image) => { if (alive) setRendered({ url, image }); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [url]);
  return rendered !== null && rendered.url === url ? rendered.image : null;
}

function closingOf(custody: ListingCustody['kind'], agency: ListingReelAgency | null, qrImage: string | null, qrLabel: string): ListingReelClosing | null {
  if (custody === 'company') {
    return agency !== null ? { kind: 'agency', card: agency.card, logoUrl: agency.logoUrl } : null;
  }
  return qrImage !== null ? { kind: 'personal', qrImage, qrLabel } : null;
}

export function useListingReel({ listingId, listing, custody, agency }: UseListingReelInput): ListingReelState {
  const { t, i18n } = useTranslation('video-studio');
  const measure = useMemo(() => createCanvasTextMeasure(REEL_FONT_FAMILY), []);
  const publicPageUrl = useMemo(() => listingPublicPageUrl(listingId), [listingId]);
  const qrImage = useQrImage(custody === 'personal' ? publicPageUrl : null);
  const language = resolveHumanLanguage(i18n.language);
  const [aspect, setAspect] = useState<ReelAspect>(DEFAULT_REEL_ASPECT);
  const [photoSelection, setPhotoSelection] = useState<ListingReelPhotoSelection>(EMPTY_LISTING_REEL_PHOTO_SELECTION);
  const [mascot, setMascot] = useState<ReelMascot>(DEFAULT_LISTING_REEL_MASCOT);
  const enabled = isAppFeatureEnabled('LISTING_REEL_MASCOT');
  const presenter = useMemo(() => reelPresenterFor(mascot, enabled), [mascot, enabled]);
  const photos = useMemo(() => (listing !== null ? listingVideoPhotos(listing) : NO_PHOTOS), [listing]);

  const input = useMemo<ListingVideoTimelineInput>(() => {
    const facts: string[] = [];
    if (listing?.areaSqm) facts.push(t('listingReel.facts.area', { area: formatNumber(listing.areaSqm) }));
    if (listing?.bedrooms) facts.push(t('listingReel.facts.bedrooms', { count: listing.bedrooms }));
    return {
      listing, custody, publicPageUrl, language, measure,
      texts: { price: listing !== null ? displayPriceLabel(t, resolveDisplayPrice(listing)) : '', facts },
      closing: closingOf(custody, agency, qrImage, t('listingReel.qrLabel')),
    };
  }, [listing, custody, publicPageUrl, language, measure, t, agency, qrImage]);

  const base = useMemo(() => buildListingVideoTimeline(input), [input]);
  const build = useMemo(
    () => (aspect === DEFAULT_REEL_ASPECT && photoSelection === EMPTY_LISTING_REEL_PHOTO_SELECTION && presenter === null
      ? base
      : buildListingVideoTimeline({ ...input, profile: aspect, photoSelection, presenter: presenter ?? undefined })),
    [base, input, aspect, photoSelection, presenter],
  );
  const sources = base.kind === 'built' ? base.sources : NO_SOURCES;
  const assets = useTimelineAssets(sources);
  return {
    build, aspect, setAspect, assets, sources, photos, photoSelection, setPhotoSelection,
    mascot, setMascot, mascotOffered: isReelMascotOffered(enabled),
  };
}
