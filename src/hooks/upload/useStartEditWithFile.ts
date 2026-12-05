'use client';

/**
 * @fileoverview **«Άνοιξε την επεξεργασία κρατώντας το αρχείο»** — ADR-956 Φ2 · ADR-054.
 * @module hooks/upload/useStartEditWithFile
 *
 * Πρότυπο Zillow: ο άνθρωπος ρίχνει/διαλέγει εικόνα **στην προβολή**· η εικόνα δεν χάνεται και δεν ανεβαίνει από
 * δεύτερο δρόμο — κρατιέται εδώ, ανοίγει η επεξεργασία, και η θέση ανεβάσματος της επεξεργασίας την παίρνει
 * (`take`) για να τρέξει η **κανονική** ροή (`EnterprisePhotoUpload` → `FileRecord`).
 *
 * 🔑 **Ιδεμποτία**: όσο κρατιέται αρχείο, νέα επιλογή αγνοείται ⇒ `onStartEdit` καλείται ΜΙΑ φορά ανά κύκλο.
 * 🔑 **Παράδοση ΜΙΑ φορά**: το `take` αδειάζει τη θέση — δεύτερη κλήση (re-render, StrictMode) παίρνει `null`.
 * 🔑 Χωρίς `onStartEdit` (επεξεργασία ήδη, κάδος, μόνο ανάγνωση) ⇒ `pick` είναι `undefined`: καμία επιλογή από την προβολή.
 * 🔑 Ref, όχι state: η κράτηση δεν είναι κάτι που δείχνεται — καμία απόδοση για να κρατηθεί ένα αρχείο.
 */

import { useCallback, useRef } from 'react';

export interface StartEditWithFile {
  /** Κρατά το αρχείο και ανοίγει την επεξεργασία (ΜΙΑ φορά ανά κύκλο). `undefined` όταν δεν υπάρχει `onStartEdit`. */
  readonly pick: ((file: File) => void) | undefined;
  /** Παραδίδει το κρατημένο αρχείο ΜΙΑ φορά (μετά: `null`) και κλείνει τον κύκλο. */
  readonly take: () => File | null;
}

export function useStartEditWithFile(onStartEdit: (() => void) | undefined): StartEditWithFile {
  const held = useRef<File | null>(null);

  const pick = useCallback((file: File) => {
    if (held.current !== null) return;
    held.current = file;
    onStartEdit?.();
  }, [onStartEdit]);

  const take = useCallback((): File | null => {
    const file = held.current;
    held.current = null;
    return file;
  }, []);

  return { pick: onStartEdit ? pick : undefined, take };
}
