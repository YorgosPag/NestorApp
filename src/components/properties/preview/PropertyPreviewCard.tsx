'use client';

/**
 * @fileoverview **Η κάρτα προεπισκόπησης ενός ακινήτου** — ό,τι χρειάζεται το μάτι για να πει «α, ΑΥΤΟ»: εξώφυλλο,
 *   όνομα, τύπος, εμβαδόν, όροφος. Τίποτα περισσότερο (Baymard: κάθε επιπλέον πεδίο μειώνει τη σάρωση· το υπόλοιπο
 *   ζει στη σελίδα του ακινήτου, που ανοίγει ο ίδιος ο σύνδεσμος).
 * @related PropertyHoverPreview.tsx · hooks/properties/usePropertyPreview.ts · search-results/ListingCard.tsx (η γλώσσα)
 * @module components/properties/preview/PropertyPreviewCard
 *
 * 🔑 **Η ΓΛΩΣΣΑ ΤΗΣ ΚΑΡΤΑΣ ΑΓΓΕΛΙΑΣ, όχι δεύτερη**: πλαίσιο 3:2 (`LISTING_CARD_ASPECT_CLASS`), σημείο εστίασης
 *   (`photoPositionClass`, ADR-880), χάρτης θέσης όταν λείπει φωτογραφία (`ListingCardNoPhotoCover`, ADR-777 §8.80) —
 *   ποτέ εικονίδιο σπιτιού ή «ενδεικτική» εικόνα (§25.5.2).
 * 🔑 **Το πλαίσιο έχει ΣΤΑΘΕΡΟ ύψος σε κάθε κατάσταση** (φόρτωση · φωτογραφία · χάρτης · αποτυχία): η κάρτα δεν
 *   «πηδά» όταν φτάνουν τα δεδομένα.
 * 🔑 **Εμβαδόν από τον ΕΝΑ μορφοποιητή του εσωτερικού χώρου** (`displayAreaLabel`, namespace `common`) — ίδιο κείμενο
 *   με τις σελίδες ακινήτων· όχι το `search-results` της δημόσιας κάρτας, που δεν ανήκει σε αυτή την οθόνη.
 * 🔑 **Εξώφυλλο + στοιχεία = ΚΟΙΝΑ κομμάτια** ({@link PreviewCover} · {@link usePropertyPreviewDetails}): τα ζητά και η
 *   μικρογραφία της κεφαλίδας ομάδας (`PropertyPreviewSummary`, ADR-958 §3.5) — ένα σημείο για «τι δείχνω για ένα ακίνητο».
 */

import React, { useMemo } from 'react';

import { useThumbnailCandidate } from '@/components/shared/files/use-thumbnail-candidate';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { useFloorLabel } from '@/hooks/useFloorLabel';
import {
  PROPERTY_PREVIEW_IMAGE_SIZES,
  usePropertyPreview,
  type PropertyPreviewState,
} from '@/hooks/properties/usePropertyPreview';
import { PROPERTY_TYPE_I18N_KEYS } from '@/constants/property-types';
import { hostedFloorRef } from '@/lib/floor/hosted-floor';
import { displayAreaLabel } from '@/lib/properties/display-area-label';
import { resolveListingDisplayArea } from '@/lib/properties/property-display-area';
import type { PropertyPreview, PropertyPreviewCover } from '@/lib/properties/property-preview-request';
import { ListingCardNoPhotoCover } from '@/components/search-results/ListingCardNoPhotoCover';
import { LISTING_CARD_ASPECT, LISTING_CARD_ASPECT_CLASS } from '@/components/search-results/listing-card-frame';
import { photoPositionClass } from '@/components/search-results/listing-photo-position-class';

/** `properties` φέρνει μόνο του την οικογένειά του (`properties-enums` κ.λπ., ADR-280 · CHECK 3.108). */
const NAMESPACES = ['properties', 'common'] as const;

/** Το πλαίσιο του εξωφύλλου — ΙΔΙΟ σε φωτογραφία, χάρτη, φόρτωση και αποτυχία. */
export const COVER_FRAME = `${LISTING_CARD_ASPECT_CLASS} w-full overflow-hidden`;

/** Η κάρτα: πλάτος = `PROPERTY_PREVIEW_IMAGE_SIZES` (20rem), ώστε ο browser να διαλέξει το σωστό παράγωγο. */
const PROPERTY_PREVIEW_CARD_CLASS =
  'w-80 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-lg';

interface CoverPhotoProps {
  readonly cover: Extract<PropertyPreviewCover, { kind: 'photo' }>;
  /** Το όνομα (alt) και η θέση (χάρτης εφεδρείας όταν η εικόνα δεν φορτωθεί). */
  readonly facts: PropertyPreview['facts'];
  /** Το πλάτος απόδοσης — ο browser διαλέγει από το `srcset` το μικρότερο παράγωγο που αρκεί. */
  readonly sizes: string;
}

/**
 * 🔴 **ΠΟΤΕ ΒΟΥΒΟ ΠΛΑΙΣΙΟ** (εύρημα ζωντανού ελέγχου 2026-12-03, ADR-958): η εικόνα περνά από τη **μία** μηχανή πηγών
 * (`useThumbnailCandidate`) — το εξώφυλλο είναι πάντα παράγωγο του server (ADR-899), άρα η αστοχία μπορεί να είναι
 * παροδική ⇒ `retryable`. Όσο ξαναδοκιμάζει μένει το ουδέτερο πλαίσιο· όταν εξαντληθεί, ο χάρτης θέσης — ή η λεζάντα
 * «δεν φορτώθηκε», **όχι** «Χωρίς φωτογραφία» (το ακίνητο ΕΧΕΙ φωτογραφία· ίδιο μάθημα με το ADR-866 §2.13).
 */
function CoverPhoto({ cover, facts, sizes }: CoverPhotoProps) {
  const { t } = useTranslation(NAMESPACES);
  const candidates = useMemo(
    () => [{ src: cover.src, srcSet: cover.srcSet ?? undefined, sizes, retryable: true as const }],
    [cover.src, cover.srcSet, sizes],
  );
  const { candidate, phase, handleError } = useThumbnailCandidate(candidates);
  if (phase === 'exhausted') {
    return <ListingCardNoPhotoCover listing={facts} absenceLabel={t('properties:preview.coverUnavailable')} />;
  }
  const position =
    cover.width !== null && cover.height !== null
      ? photoPositionClass({ width: cover.width, height: cover.height }, LISTING_CARD_ASPECT, cover.focalPoint)
      : '';
  return (
    <figure className={`${COVER_FRAME} m-0 bg-muted`}>
      {candidate === null ? null : (
        // eslint-disable-next-line @next/next/no-img-element -- παράγωγα ADR-899 με δικό τους srcset, όπως το OwnerPropertyPhoto
        <img
          src={candidate.src}
          srcSet={candidate.srcSet}
          sizes={candidate.sizes}
          width={cover.width ?? undefined}
          height={cover.height ?? undefined}
          alt={t('properties:preview.coverAlt', { title: facts.title })}
          decoding="async"
          onError={handleError}
          className={`h-full w-full object-cover ${position}`}
        />
      )}
    </figure>
  );
}

/** **Τα στοιχεία ενός ακινήτου** — τύπος · εμβαδόν · όροφος, μόνο όσα υπάρχουν. ΕΝΑΣ κανόνας για κάρτα και κεφαλίδα. */
export function usePropertyPreviewDetails(facts: PropertyPreview['facts']): readonly string[] {
  const { t } = useTranslation(NAMESPACES);
  const floorLabel = useFloorLabel();
  const area = resolveListingDisplayArea(facts);
  return [
    facts.type === null ? '' : t(`properties-enums:${PROPERTY_TYPE_I18N_KEYS[facts.type]}`),
    area === null ? '' : displayAreaLabel(t, area),
    floorLabel(hostedFloorRef(facts)),
  ].filter((text) => text.length > 0);
}

/** **Το εξώφυλλο — ή ο χάρτης θέσης** (δηλωμένη απουσία, ποτέ ενδεικτική εικόνα), στο ΙΔΙΟ πλαίσιο 3:2. */
export function PreviewCover({ preview, sizes }: { readonly preview: PropertyPreview; readonly sizes: string }): React.ReactElement {
  const { facts, cover } = preview;
  return cover.kind === 'photo'
    ? <CoverPhoto cover={cover} facts={facts} sizes={sizes} />
    : <ListingCardNoPhotoCover listing={facts} />;
}

function PreviewBody({ preview }: { readonly preview: PropertyPreview }): React.ReactElement {
  const { facts } = preview;
  const details = usePropertyPreviewDetails(facts);

  return (
    <>
      <PreviewCover preview={preview} sizes={PROPERTY_PREVIEW_IMAGE_SIZES} />
      <header className="space-y-1 p-3">
        <h3 className="text-sm font-semibold leading-snug text-foreground">{facts.title}</h3>
        {details.length > 0 ? (
          <ul className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
            {details.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        ) : null}
      </header>
    </>
  );
}

/** Φόρτωση: το ΙΔΙΟ πλαίσιο, χωρίς κίνηση για όσους τη ζήτησαν απενεργοποιημένη. */
function PreviewSkeleton(): React.ReactElement {
  const { t } = useTranslation(NAMESPACES);
  return (
    <section aria-busy="true" aria-label={t('common:common.loading')}>
      <span className={`${COVER_FRAME} block bg-muted motion-safe:animate-pulse`} />
      <span className="m-3 block h-4 w-2/3 rounded bg-muted motion-safe:animate-pulse" />
    </section>
  );
}

function PropertyPreviewCard({ state }: { readonly state: PropertyPreviewState }): React.ReactElement {
  const { t } = useTranslation(NAMESPACES);
  return (
    <article className={PROPERTY_PREVIEW_CARD_CLASS}>
      {state.kind === 'ready' ? <PreviewBody preview={state.preview} /> : null}
      {state.kind === 'loading' ? <PreviewSkeleton /> : null}
      {state.kind === 'failed' ? (
        <p role="status" className="p-3 text-xs text-muted-foreground">
          {t('properties:preview.failed')}
        </p>
      ) : null}
    </article>
  );
}

/**
 * **Η κάρτα ενός ακινήτου, με τα δεδομένα της** — το σημείο εισόδου του **δυναμικού συνόρου** (`PropertyHoverPreview`).
 * Ζει όσο η κάρτα είναι ανοιχτή· η απάντηση βρίσκεται συνήθως ήδη στη μνήμη συνεδρίας (προφόρτωση με την πρόθεση).
 */
export function PropertyPreviewPanel({ propertyId }: { readonly propertyId: string }): React.ReactElement {
  return <PropertyPreviewCard state={usePropertyPreview(propertyId)} />;
}
