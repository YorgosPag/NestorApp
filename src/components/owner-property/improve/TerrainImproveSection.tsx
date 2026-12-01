'use client';

/**
 * **Η ενότητα «Τοπογραφικό»** της οθόνης «Βελτίωσε την αγγελία σου» (ADR-920 Β4.9 · ADR-842 Φ4).
 * @related `improve-sections.ts` (ο καταχωρητής — ακίνητο που κατέχει το οικόπεδό του, §14.13) ·
 *   `components/terrain/survey-import/TerrainSurveyImportPanel.tsx` (όλη η ροή, κοινή με τη φόρμα του γραφείου) ·
 *   `services/realtime/hooks/usePublicListings` (`usePublicListing` — τι βλέπει ήδη ο αγοραστής, ζωντανά)
 *
 * 🔑 Εδώ μόνο η **σύνδεση**: η ενότητα ξέρει τον κάτοχο (πόρτα + ταυτότητα αγγελίας) και διαβάζει την κάρτα που δημοσιεύεται
 *   τώρα· το «πώς» είναι του πάνελ. Η κάρτα έρχεται από την ίδια ζωντανή ανάγνωση με τη δημόσια σελίδα ⇒ μόλις η πόρτα
 *   ξαναπροβάλει την αγγελία, το «Δημοσιευμένο τώρα» αλλάζει μόνο του.
 * ⚡ **Όριο φόρτωσης ΜΕΣΑ στην ενότητα** (όπως ορίζει ο καταχωρητής · ADR-744 §4.1 · CHECK 3.34 Κ2): το πάνελ κουβαλά
 *   ανάγνωση Excel/DXF, Web Worker, χάρτη και τέσσερις χώρους ονομάτων — και αφορά μόνο οικόπεδα. Στατικά θα φούσκωνε το
 *   slice της διαδρομής **74 %** (19,8 → 34,4 KB) για **κάθε** αγγελία. Το πάνελ περιμένει ο ίδιος τους χώρους ονομάτων του.
 */

import dynamic from 'next/dynamic';
import React from 'react';

import { isLandProperty, ownsItsGround } from '@/constants/property-classification';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { presentableTerrain } from '@/lib/listings/listing-spatial-media';
import type { TerrainImproveSubject } from '@/lib/terrain/publication/terrain-improve-subject';
import type { PublicListingLookup } from '@/services/realtime/hooks/usePublicListings';

const NS = 'objective-value';

/**
 * **Τι δημοσιεύεται τώρα** — ό,τι φτάνει στον αγοραστή (`presentableTerrain`, κριτής Α7): ο ίδιος κριτής με τη δημόσια
 * καρτέλα «Ανάγλυφο» και με τον καταχωρητή θέσεων (`listing-media-slots`), που δίνει τη σύνοψη της λίστας ενοτήτων
 * (ADR-866 §2.15 Φ1). Η ζωντανή ανάγνωση (`usePublicListing`) την κρατά η σελίδα, μία φορά.
 */
function publishedTerrainOf(lookup: PublicListingLookup) {
  return lookup.state === 'found' ? presentableTerrain(lookup.listing) : null;
}

/** Όσο φορτώνει το πάνελ (κώδικας ή χώροι ονομάτων) — μία πρόταση κατάστασης, ποτέ κενό. */
function TerrainPanelPending() {
  const { t } = useTranslation([NS]);
  return <p role="status" className="m-0 text-sm text-muted-foreground">{t(`${NS}:improve.sections.terrain.loading`)}</p>;
}

const TerrainSurveyImportPanel = dynamic(
  () => import('@/components/terrain/survey-import/TerrainSurveyImportPanel').then((m) => m.TerrainSurveyImportPanel),
  { loading: () => <TerrainPanelPending /> },
);

/**
 * **Το εμβαδόν που βοηθά να βρεθεί το περίγραμμα του οικοπέδου** — μόνο σε γη (ADR-920 §14.13).
 *
 * 🔴 Σε μονοκατοικία/βίλα το `areaSqm` είναι το εμβαδόν του **κτίσματος**: ως υπόδειξη, η κατάταξη υποψηφίων θα
 * προτιμούσε το αποτύπωμα του σπιτιού αντί για το οικόπεδο. Χωρίς υπόδειξη η κατάταξη δουλεύει κανονικά.
 */
function plotAreaHintOf(lookup: PublicListingLookup): number | null {
  return lookup.state === 'found' && isLandProperty(lookup.listing.type) ? lookup.listing.areaSqm : null;
}

export function TerrainImproveSection({ subject, lookup, sourceRequestKey = null }: {
  readonly subject: TerrainImproveSubject;
  /** Η δημόσια αγγελία, ζωντανά — από τη σελίδα (`usePublicListing(subject.listingId)`). */
  readonly lookup: PublicListingLookup;
  /**
   * 🏔️ ADR-866 §2.15 Φ3 — ο φάκελος από τον οποίο δέχεται «Δημιούργησε ανάγλυφο από αυτό» (`terrain-source-request`).
   * Μόνο η θέση «Ανάγλυφο» της φόρμας το δίνει· η «Βελτίωσε» δεν έχει γραμμές φακέλου.
   */
  readonly sourceRequestKey?: string | null;
}) {
  const { t } = useTranslation([NS]);
  const published = publishedTerrainOf(lookup);
  // Σε σπίτι ο αγοραστής δεν ρωτά «τι χωράει να χτιστεί» — ρωτά πώς είναι το έδαφος γύρω από το κτίσμα.
  // 🔑 Θετική κρίση «κτίσμα με δικό του έδαφος», όχι «όχι γη»: άγνωστο/κενό είδος ⇒ το ουδέτερο κείμενο, καμία μαντεψιά.
  const built = lookup.state === 'found' && ownsItsGround(lookup.listing.type) && !isLandProperty(lookup.listing.type);
  return (
    <>
      <p className="m-0 text-sm text-muted-foreground">
        {built ? t(`${NS}:improve.sections.terrain.leadBuilt`) : t(`${NS}:improve.sections.terrain.lead`)}
      </p>
      <TerrainSurveyImportPanel target={subject.target} published={published} pending={<TerrainPanelPending />}
        listingAreaM2={plotAreaHintOf(lookup)} sourceRequestKey={sourceRequestKey} />
    </>
  );
}
