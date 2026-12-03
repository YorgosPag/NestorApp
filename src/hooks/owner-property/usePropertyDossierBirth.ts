'use client';

/**
 * @fileoverview **Η ΓΕΝΝΗΣΗ ΤΟΥ ΦΑΚΕΛΟΥ ΑΠΟ ΤΗ ΦΟΡΜΑ** — ο ΕΝΑΣ τρόπος για κάθε ανέβασμα που χρειάζεται φάκελο
 * (ADR-866 Φ1.3β · ADR-777 §8.94.11).
 * @related hooks/owner-property/useOwnerPropertyDossierFiles.ts (φωτογραφίες · σχέδια) ·
 *   hooks/energy-certificate/useEnergyCertificateImportPorts.ts (το ΠΕΑ) ·
 *   services/property-dossier/property-dossier.service.ts (`createPropertyDossierRequest`)
 * @module hooks/owner-property/usePropertyDossierBirth
 *
 * 🔑 **Εξήχθη επειδή το χρειάζονται ΔΥΟ** (ADR-777 §8.94.11): το ΠΕΑ ανεβαίνει στον **ίδιο** φάκελο με τις φωτογραφίες,
 *   και κατά τη δημιουργία ο φάκελος δεν υπάρχει ακόμη. Δεύτερο αντίγραφο της γέννησης θα απέκλινε στον πρώτο κανόνα
 *   (π.χ. ποιο όνομα παίρνει ο φάκελος).
 * 🔑 **Η γέννηση είναι ΡΗΤΗ ΠΡΑΞΗ ΕΓΓΡΑΦΗΣ, ποτέ παρενέργεια ανάγνωσης** (N.7.2 #1): συμβαίνει όταν ο άνθρωπος διαλέγει
 *   αρχείο, **όχι** όταν ανοίγει τη φόρμα.
 * ⚠️ **ΕΝΑ αίτημα ανά ζωή του hook** (N.7.2 #3): το `POST /api/property-dossiers` είναι **ιδεμπότητο** (η ταυτότητα
 *   **είναι** το κλειδί, §2.8.7 Δ4) — άρα δύο hooks (φωτογραφίες + ΠΕΑ) που γεννούν τον ίδιο φάκελο παίρνουν τον **ίδιο**
 *   φάκελο. Δύο γρήγορα κλικ μοιράζονται την ίδια εκκρεμή υπόσχεση· αποτυχία **δεν** απομνημονεύεται.
 */

import React from 'react';

import { createPropertyDossierRequest } from '@/services/property-dossier/property-dossier.service';
import type { DossierMediaOwner } from '@/services/property-dossier/dossier-media-publication';

/** Ο φάκελος όπως τον ξέρει η φόρμα τη στιγμή του ανεβάσματος — **όχι** στιγμιότυπο: ο τίτλος αλλάζει καθώς γράφει. */
export interface FormDossier extends DossierMediaOwner {
  /**
   * `true` όταν ο φάκελος **υπάρχει ήδη** στον διακομιστή (επεξεργασία αγγελίας που τον δηλώνει) ⇒ καμία γέννηση.
   * Στη δημιουργία είναι `false` **ακόμη κι αν** ο άνθρωπος είχε ανεβάσει πριν φύγει: το ιδεμπότητο `POST`
   * απαντά τον υπάρχοντα, και μια ψεύτικη «ξέρω ότι υπάρχει» θα ήταν μαντεψιά για την οποία κανείς δεν ρώτησε.
   */
  readonly existsOnServer: boolean;
  /**
   * ADR-866 §2.11.8 — από πού ήρθε το `label` της γέννησης: ο τίτλος της φόρμας (`listing`) ή το προεπιλεγμένο όνομα
   * του locale επειδή δεν γράφτηκε ακόμη τίτλος (`placeholder`). Και τα δύο ⇒ ο φάκελος ακολουθεί τον τίτλο.
   */
  readonly labelSource: 'placeholder' | 'listing';
}

export interface PropertyDossierBirth {
  /**
   * 🔴 **Το τρέχον πρόσωπο του φακέλου, διαβασμένο τη στιγμή της πράξης** — όχι στιγμιότυπο στο κλείσιμο. Ο άνθρωπος
   * γράφει τον τίτλο **ενώ** ανεβάζει (ίδιο μάθημα με τα event-time reads του ADR-040: getter, ποτέ snapshot).
   */
  readonly current: () => FormDossier;
  /** Ο φάκελος υπάρχει (ή μόλις γεννήθηκε); `false` ⇒ η γέννηση απέτυχε — ο καλών λέει την αστοχία. */
  readonly ensure: () => Promise<boolean>;
}

export function usePropertyDossierBirth(dossier: FormDossier): PropertyDossierBirth {
  const dossierRef = React.useRef(dossier);
  React.useEffect(() => {
    dossierRef.current = dossier;
  }, [dossier]);

  const bornRef = React.useRef(dossier.existsOnServer);
  const birthRef = React.useRef<Promise<boolean> | null>(null);

  const ensure = React.useCallback(async (): Promise<boolean> => {
    if (bornRef.current) return true;
    const current = dossierRef.current;
    birthRef.current ??= createPropertyDossierRequest(
      current.id,
      { label: current.label, type: current.type },
      current.labelSource,
    ).then((result) => result.kind === 'saved');

    const born = await birthRef.current;
    // ⚠️ Η **αποτυχία** δεν απομνημονεύεται: ο άνθρωπος που ξαναδοκιμάζει αξίζει καινούργια προσπάθεια, όχι το
    //    αποθηκευμένο «όχι» μιας στιγμής χωρίς δίκτυο.
    birthRef.current = null;
    bornRef.current = born;
    return born;
  }, []);

  const current = React.useCallback((): FormDossier => dossierRef.current, []);

  return React.useMemo(() => ({ current, ensure }), [current, ensure]);
}
