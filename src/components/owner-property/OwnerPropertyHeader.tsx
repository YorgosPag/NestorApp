'use client';

/**
 * @fileoverview **Η επικεφαλίδα της σελίδας μίας αγγελίας** — «σε ποιο ακίνητο δουλεύω;» με μία ματιά.
 * @related ADR-946 §3.5 · `PropertyDossierDetailContent` (`DossierHeader`, το πρότυπο) · `owner-property-facts`
 * @module components/owner-property/OwnerPropertyHeader
 *
 * 🧭 **Σχήμα Airbnb Listings / Idealista «Tus anuncios» / Zillow Rental Manager / Odoo form view**: το όνομα της
 *    εγγραφής ως `<h1>` πάνω από όλη τη σελίδα, γραμμή ταυτότητας από κάτω, η κατάσταση δεξιά. Ίδια δομή με τον φάκελο
 *    (`<header>` → `<hgroup>` → `<h1>` + `<p>`) ώστε οι δύο σελίδες του ίδιου σπιτιού να διαβάζονται ίδια.
 * 🔑 **Κλικ στον τίτλο ⇒ μετονομασία** (Airbnb: ο τίτλος ανοίγει το πεδίο του). Δεν φτιάχνει δεύτερο επεξεργαστή: ανοίγει
 *    την ενότητα «Βασικά στοιχεία» **στο πεδίο του τίτλου** (`openFormAt('title')`), με τη φύλαξη εξόδου της.
 * 🔑 **Οι λέξεις από ΜΙΑ πηγή** (`owner-property-facts`): ίδιες με την κάρτα της λίστας και τη σύνοψη των ενοτήτων.
 * 🔑 **Ο τίτλος και στην καρτέλα του browser** (`useDocumentTitle`, Google Docs/Figma).
 * ⚠️ Η κατάσταση κρίνεται με το **ρολόι της όψης** (`at`), όχι με δικό της — αλλιώς επικεφαλίδα και πλαϊνό μπορούν να
 *    διαφωνήσουν στο όριο λήξης μιας εντολής (ADR-777 §8.33).
 */

import React from 'react';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { ownerMarketStandingOf, type OwnerProperty } from '@/types/owner-property';
import { ListingReelAction } from '@/components/video-studio/listing/ListingReelAction';
import {
  joinOwnerPropertyFacts,
  OWNER_MARKET_STANDING_KEY,
  ownerPropertyAreaFact,
  ownerPropertyPlaceFact,
  ownerPropertyTypeFact,
} from './owner-property-facts';

const NS = 'property-market';
const K = `${NS}:offer`;

export interface OwnerPropertyHeaderProps {
  readonly property: OwnerProperty;
  /** Η στιγμή της όψης — η ίδια που κρίνει πλαϊνό και ενότητες. */
  readonly at: string;
  /** Ανοίγει τη μετονομασία (το πεδίο του τίτλου στα «Βασικά στοιχεία»). */
  readonly onRename: () => void;
}

export function OwnerPropertyHeader({ property, at, onRename }: OwnerPropertyHeaderProps): React.ReactElement {
  const { t } = useTranslation([NS, 'properties-enums']);
  useDocumentTitle(property.title);
  const facts = joinOwnerPropertyFacts([
    ownerPropertyTypeFact(property, t),
    ownerPropertyAreaFact(property, t),
    ownerPropertyPlaceFact(property),
  ]);

  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <hgroup className="flex min-w-0 flex-col gap-1">
        <h1 className="m-0 text-2xl font-semibold text-foreground">
          <button
            type="button"
            onClick={onRename}
            aria-label={`${t(`${K}.detail.renameTitle`)}: ${property.title}`}
            className="rounded-md text-left hover:bg-muted"
          >
            {property.title}
          </button>
        </h1>
        <p className="m-0 text-sm text-muted-foreground">{facts}</p>
      </hgroup>
      <section className="flex items-center gap-3">
        <p className="m-0 text-sm text-muted-foreground">
          {t(OWNER_MARKET_STANDING_KEY[ownerMarketStandingOf(property, at)])}
        </p>
        {/* ADR-961 Φ2 — «Δημιουργία Reel» μόνο σε όποιον διαχειρίζεται την αγγελία (`mayPerform … 'createReel'`). */}
        <ListingReelAction property={property} label={t(`${K}.detail.createReel`)} />
      </section>
    </header>
  );
}
