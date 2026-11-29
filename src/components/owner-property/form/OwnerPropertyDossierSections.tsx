'use client';

/**
 * @fileoverview **ΔΥΟ ΕΝΟΤΗΤΕΣ, ΠΡΩΤΑ ΤΑ ΣΧΕΔΙΑ** — «Κατόψεις & τοπογραφικά» πάνω, «Φωτογραφίες» κάτω (ADR-897 §3.10).
 * @related OwnerPropertyDossierPanel.tsx (δεδομένα + γραμμές) · capture-spots/CaptureSpotControl.tsx (το κουμπί) ·
 *   capture-spots/CaptureSpotFloorplanBadge.tsx (τι κάνει το τικ σε ένα σχέδιο)
 * @module components/owner-property/form/OwnerPropertyDossierSections
 *
 * 🏆 **Πρακτική Rightmove**: οι κατόψεις ανεβαίνουν σε **δική τους** ενότητα, ποτέ ανάμεσα στις φωτογραφίες. Και η
 *   δημόσια αγγελία τα χωρίζει ήδη (`PublicListing.gallery` · `PublicListing.floorplans`) — η φόρμα δείχνει ό,τι θα δει ο
 *   κόσμος.
 * 🔑 **Τα σχέδια ΠΡΩΤΑ**: η κάτοψη είναι η **προϋπόθεση** των θέσεων λήψης (μόνο ό,τι δημοσιεύεται γίνεται βάση). Μετρημένο
 *   2026-11-30: με τις κατόψεις κάτω από εννέα φωτογραφίες και το κουμπί στο τέλος, ο κάτοχος δεν καταλάβαινε τι κάνει το
 *   τικ. Γι' αυτό η ενότητα λέει **μία** γραμμή εξήγησης και φέρει το κουμπί «Θέσεις λήψης» στην κεφαλή της.
 * ⚠️ **Μόνο διάταξη**: καμία δήλωση, καμία κρίση εδώ — οι γραμμές, η σειρά και το όριο έρχονται από τον φιλοξενούμενο.
 */

import React from 'react';

import { CaptureSpotControl } from '@/components/listings/capture-spots/CaptureSpotControl';
import { useTranslation } from '@/i18n/hooks/useTranslation';

const K = 'property-market:offer.media.dossier';

interface DossierSectionProps {
  readonly title: string;
  /** Κουμπιά ανεβάσματος της ενότητας. */
  readonly actions: React.ReactNode;
  /** Οι γραμμές — άδειο ⇒ δείχνεται το `empty`. */
  readonly rows: readonly React.ReactElement[];
  readonly empty: string;
  readonly children?: React.ReactNode;
}

/** **Μία ενότητα** — γραμμένη μία φορά για τις δύο (ποτέ sibling clone, CHECK 3.28). */
function DossierSection({ title, actions, rows, empty, children }: DossierSectionProps): React.ReactElement {
  const headingId = React.useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="m-0 text-sm font-semibold text-foreground">{title}</h3>
      {children}
      <div role="group" className="flex flex-wrap gap-2" aria-label={title}>{actions}</div>
      {rows.length === 0
        ? <p className="text-sm text-muted-foreground">{empty}</p>
        : <ul className="m-0 flex list-none flex-col p-0">{rows}</ul>}
    </section>
  );
}

interface OwnerPropertyDossierSectionsProps {
  /** Κουμπιά ανεβάσματος σχεδίων — ένα ανά σχέδιο της κλάσης (κενό ⇒ καμία ενότητα σχεδίων, αν δεν υπάρχουν αρχεία). */
  readonly drawingActions: readonly React.ReactElement[];
  readonly drawingRows: readonly React.ReactElement[];
  readonly photoAction: React.ReactElement;
  readonly photoRows: readonly React.ReactElement[];
}

export function OwnerPropertyDossierSections({
  drawingActions,
  drawingRows,
  photoAction,
  photoRows,
}: OwnerPropertyDossierSectionsProps): React.ReactElement {
  const { t } = useTranslation(['property-market']);
  const showDrawings = drawingActions.length > 0 || drawingRows.length > 0;
  return (
    <>
      {showDrawings && (
        <DossierSection title={t(`${K}.drawingsTitle`)} actions={drawingActions} rows={drawingRows}
          empty={t(`${K}.drawingsEmpty`)}>
          <p className="m-0 text-sm text-muted-foreground">{t(`${K}.drawingsHint`)}</p>
          <CaptureSpotControl />
        </DossierSection>
      )}
      <DossierSection title={t(`${K}.photosTitle`)} actions={photoAction} rows={photoRows}
        empty={t(`${K}.photosEmpty`)} />
    </>
  );
}
