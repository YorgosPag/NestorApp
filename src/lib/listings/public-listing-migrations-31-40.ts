/**
 * @fileoverview **Οι κρίκοι 31–40 της αλυσίδας μεταναστεύσεων.** Η ανοιχτή δεκάδα.
 * @module lib/listings/public-listing-migrations-31-40
 * @related ./public-listing-schema.ts
 */

import { isRecord } from '@/lib/type-guards';

import { readStoredDrawingKind } from './listing-drawing-kind';
import type { ListingMigration, StoredListingDocument } from './public-listing-schema-types';

/** Ένα αποθηκευμένο σχέδιο, με `value.drawing` κριμένο — ό,τι δεν είναι αντικείμενο μένει ως έχει (δεν το επινοούμε). */
function withJudgedDrawing(entry: unknown): unknown {
  if (!isRecord(entry) || !isRecord(entry.value)) return entry;
  return { ...entry, value: { ...entry.value, drawing: readStoredDrawingKind(entry.value.drawing) } };
}

/** Οι κρίκοι `to: 31` … `to: 40`, με τη σειρά που συνέβησαν. Παγωμένοι — δες την κεφαλίδα του `public-listing-schema.ts`. */
export const LISTING_MIGRATIONS_31_40: readonly ListingMigration[] = [
  {
    to: 31,
    adr: 'ADR-920 §14.13',
    /**
     * ⚠️ **`adds: []`, ίδιο προηγούμενο με τον κρίκο 7**: το πεδίο ζει **μέσα** σε κάθε στοιχείο του `floorplans[]`
     * (`value.drawing`), όπου η άγκυρα διαδρομών δεν κατεβαίνει. Την ορθότητα τη φυλάει η Κ22 (`public-listing-schema.test`).
     *
     * 🔑 **Η αλήθεια του παλιού εγγράφου είναι `null` = «δεν ρωτήθηκε»** — ποτέ «κάτοψη»: ένα τοπογραφικό που δημοσιεύτηκε
     * πριν από το Φ3 **είναι** τοπογραφικό, απλώς κανείς δεν το είπε. Η σελίδα δείχνει το `null` στις κατόψεις, όπως πάντα,
     * και η πραγματική τιμή έρχεται από τον κριτή στην επόμενη επαναπροβολή. Έγκυρη τιμή μένει (ιδεμπότητα)· σκουπίδι ⇒ `null`.
     */
    adds: [],
    apply: (doc: StoredListingDocument): StoredListingDocument =>
      Array.isArray(doc.floorplans) ? { ...doc, floorplans: doc.floorplans.map(withJudgedDrawing) } : doc,
  },
];
