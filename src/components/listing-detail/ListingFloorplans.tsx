'use client';

/**
 * @fileoverview **ΟΙ ΚΑΤΟΨΕΙΣ ΤΗΣ ΑΓΓΕΛΙΑΣ** — δίπλα στη συλλογή, ποτέ μέσα της (ADR-841 §7 Α17).
 * @related ADR-841 §7 (Α17.2 · Α17.3) · §9 Ο-20 · lib/listings/listing-material
 * @module components/listing-detail/ListingFloorplans
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ ΞΕΧΩΡΙΣΤΟ ΦΥΛΛΟ ΚΑΙ ΟΧΙ ΑΛΛΟ ΕΝΑ `map` ΜΕΣΑ ΣΤΟ `ListingGallery`
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Η **δομή της οθόνης καθρεφτίζει τη δομή του σχήματος**, και το σχήμα έβαλε τις
 * κατόψεις **δίπλα** στη συλλογή για τρεις λόγους *(δες `PublicListing.floorplans`)*.
 * Ένα δεύτερο `map` μέσα στο `ListingGallery` θα ξανάδενε τα δύο πράγματα στην απόδοση
 * αφού το σχήμα τα χώρισε — και το πρώτο που θα ξανα-εμφανιζόταν θα ήταν το `{index}`
 * `{total}`, δηλαδή **ακριβώς** το Ο-18 με άλλο πρόσωπο.
 *
 * ⚠️ **ΚΑΜΙΑ ΑΡΙΘΜΗΣΗ ΕΔΩ, ΕΠΙΤΗΔΕΣ.** Το `alt` μιας κάτοψης λέει *τι είναι* και *τίνος
 * είναι* — όχι *«3 από 8»*. Μια κάτοψη δεν είναι θέση σε σειρά.
 *
 * ⛔ **ΚΑΙ ΚΑΜΙΑ ΟΝΟΜΑΣΜΕΝΗ ΑΠΟΥΣΙΑ.** Το `ListingGallery` λέει ρητά *«δεν υπάρχει
 * φωτογραφία»* γιατί μια αγγελία **οφείλει** να έχει· η κάτοψη είναι **προαιρετική**, και
 * μια πρόταση *«δεν υπάρχει κάτοψη»* θα κατηγορούσε τον κάτοχο για πεδίο που κανείς δεν
 * του ζήτησε. Ίδιο επιχείρημα με το `stay: null` του ADR-835 §4.5.
 */

import dynamic from 'next/dynamic';
import React from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { LISTING_MATERIAL_KEYS } from '@/lib/listings/listing-authorship';
import { LISTING_FLOORPLAN_PROVENANCE_KEYS } from '@/lib/listings/listing-material';
import { listingFloorplanHref } from '@/lib/listings/listing-routes';
import { floorplanSpotsByUrl, listingFloorplanSpots } from '@/lib/listings/listing-capture-spots';
import { listingGalleryImages } from '@/lib/listings/listing-images';
import { presentedDrawingsOf } from '@/lib/listings/listing-drawing-kind';
import { Link } from '@/lib/workspace/navigation';
import type { ListingFloorplan, PublicListing } from '@/types/public-listing';

import { ListingFloorplanWithSpots } from './ListingFloorplanWithSpots';

/**
 * 🔑 **Πίσω από όριο `next/dynamic`** (ADR-907 Φ2β-3): η σκηνή φέρνει το `useZoomPan`, τα χειριστήρια και το namespace
 * `common-photos`. Η καρτέλα «Κάτοψη» **δεν** είναι η προεπιλογή — τίποτα από αυτά δεν ανήκει στο πρώτο καρέ ούτε στο
 * route slice της αγγελίας (CHECK 3.34). Η θέση κρατιέται με ουδέτερο πλακίδιο, ώστε η καρτέλα να μην πηδά.
 */
const ListingFloorplanStage = dynamic(() => import('./media/ListingFloorplanStage').then((m) => m.ListingFloorplanStage), {
  ssr: false,
  loading: () => <span aria-hidden className="block aspect-[4/3] max-h-[70vh] animate-pulse rounded-lg bg-muted" />,
});

/** Τα `sizes` μιας κάτοψης — δύο σε σειρά σε οθόνη, μία σε κινητό. */
const FLOORPLAN_SIZES = '(min-width: 1024px) 31vw, 100vw';

export interface ListingFloorplansProps {
  readonly listing: PublicListing;
  /** Μέσα σε καρτέλα του προβολέα: την επικεφαλίδα τη λέει ήδη η καρτέλα — η ενότητα κρατά μόνο το `aria-label` της. */
  readonly embedded?: boolean;
}

export function ListingFloorplans({ listing, embedded = false }: ListingFloorplansProps) {
  // `listing-detail`: η ετικέτα `public-record` ζει εκεί (ADR-890 Φ0 · CHECK 3.34).
  const { t } = useTranslation(['search-results', 'listing-detail']);

  // 🔴 **Ο ΚΡΙΤΗΣ ΤΟΥ ADR-842 Α7, ΞΑΝΑΧΡΗΣΙΜΟΠΟΙΗΜΕΝΟΣ — ΟΧΙ ΞΑΝΑΓΡΑΜΜΕΝΟΣ.**
  //    Κάτοψη που **μάντεψε μοντέλο** και **δεν ενέκρινε άνθρωπος** δεν φτάνει στον
  //    αγοραστή ως γεγονός. Σήμερα καμία δεν είναι `inferred` — αλλά η γραμμή γράφεται
  //    **τώρα**, γιατί η μέρα που θα υπάρξει δεν θα έρθει με υπενθύμιση.
  //    ADR-920 §14.13 Φ3: μόνο ΚΑΤΟΨΕΙΣ — το τοπογραφικό έχει δική του καρτέλα (`ListingPlotPlans`).
  const shown = presentedDrawingsOf(listing, 'floor-plan');

  if (shown.length === 0) return null;
  // 📍 ADR-897 — τα σημεία λήψης, με τη σειρά που θα τα δει ο επισκέπτης στο lightbox.
  const images = listingGalleryImages(listing);
  const spotsByUrl = floorplanSpotsByUrl(listingFloorplanSpots(listing, images));
  const provenanceOf = (floorplan: ListingFloorplan): React.ReactNode => (
    <p className="text-xs text-muted-foreground">{t(LISTING_FLOORPLAN_PROVENANCE_KEYS[floorplan.provenance])}</p>
  );

  return (
    <section
      aria-label={t('search-results:detail.media.floorplanHeading', { count: shown.length })}
      className="flex flex-col gap-2"
    >
      {!embedded && (
        <h2 className="text-sm font-medium text-foreground">
          {t('search-results:detail.media.floorplanHeading', { count: shown.length })}
        </h2>
      )}

      {/*
        🏆 **Η ΓΡΑΜΜΗ ΠΟΥ Η ZILLOW ΔΕΝ ΕΧΕΙ** *(Α17.3)* — η προέλευση κάθε κάτοψης: εκείνη δείχνει κάτοψη χωρίς να λέει
        αν τη σχεδίασε άνθρωπος ή τη μέτρησε μηχανή. ⚠️ Το κλειδί έρχεται από `Record<AttributeProvenance, …>` και
        **όχι** από τριαδικό: μια σταθερά εδώ θα έλεγε «Δηλωμένη» σε **μετρημένη** κάτοψη την ημέρα της Φ4.

        🔍 **Μέσα σε καρτέλα** (ADR-907 Φ2β-3/4): μία κάτοψη σε σκηνή που μεγεθύνεται, με τη φωτογραφία κάθε σημείου
        λήψης δίπλα της. Έξω από καρτέλα μένει το πλέγμα — εκεί το πάτημα σημείου οδηγεί στη σελίδα φωτογραφιών.
      */}
      {embedded ? (
        <ListingFloorplanStage listing={listing} shown={shown} caption={provenanceOf} />
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((floorplan) => (
            <li key={floorplan.value.url} className="flex flex-col gap-1">
              <ListingFloorplanWithSpots listingId={listing.id} floorplan={floorplan}
                spots={spotsByUrl.get(floorplan.value.url) ?? null} total={images.length} sizes={FLOORPLAN_SIZES} />
              {provenanceOf(floorplan)}
            </li>
          ))}
        </ul>
      )}

      {/*
        🔴 **`floorplanNote`, ΠΟΤΕ `sourceNote`** — βρέθηκε **περπατώντας** (Α17): το
        δεύτερο λέει *«οι ΦΩΤΟΓΡΑΦΙΕΣ είναι υλικό του κατόχου»*, και τυπωνόταν **κάτω
        από μια κάτοψη**, **δύο φορές**, σε δύο γραμμές απόσταση από τον εαυτό του.
        Ίδια κλάση με το Ο-18, γεννημένη από τη διόρθωσή του.
      */}
      <p className="text-xs text-muted-foreground">
        {t(LISTING_MATERIAL_KEYS[listing.authorship].floorplanNote)}
      </p>

      {/* ADR-884 Φ2στ · §4.12 Μέρος Δ — η πλήρης-παραθύρου όψη «Κάτοψη» (πρότυπο Zillow). */}
      <nav>
        <Link href={listingFloorplanHref(listing.id)} className="text-sm underline underline-offset-2">
          {t('search-results:detail.media.openFloorplan')}
        </Link>
      </nav>
    </section>
  );
}
