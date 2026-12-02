'use client';

/**
 * @fileoverview **ΔΥΟ ΣΤΗΛΕΣ ΜΕΣΑ ΣΕ ΚΑΡΤΑ ΧΩΡΙΣ ΣΥΝΔΕΣΗ** — η φόρμα στην κύρια στήλη, τα στοιχεία της αίτησης δίπλα της
 *   (ADR-945 §8.4 Φ3α). Μέσα σε `AuthCardSection width="wide"` (`cardWideWidth`).
 * @related components/ui/auth-card-section.tsx · hooks/useLayoutClasses.ts (`cardWideWidth`) · ADR-797
 * @module components/ui/auth-card-columns
 *
 * 🔑 **Πρώτα ποιος και τι, μετά το κουμπί** (κανόνας κατά του phishing, ίδια σειρά με το email): το `<aside>` είναι
 *    **πρώτο στο DOM** ⇒ στο κινητό και στον αναγνώστη οθόνης τα στοιχεία διαβάζονται πριν από τη φόρμα. Στη μεγάλη οθόνη
 *    το grid το στέλνει στη **δεξιά** στήλη (`lg:col-start-2 lg:row-start-1`) — η σειρά ανάγνωσης δεν αλλάζει, μόνο η θέση.
 * 🔑 Στη μεγάλη οθόνη τα στοιχεία μένουν **ορατά** όσο κυλά η μακριά φόρμα (`lg:sticky`), όπως η σύνοψη παραγγελίας
 *    δίπλα στο checkout (Stripe Checkout · Airbnb «Request to book»).
 * ⚠️ **Όχι** `@container` στο grid: ο container query δημιουργεί containment που σπάει το `position: sticky` του `<aside>`.
 * ⚠️ `minmax(0,1fr)` και `min-w-0`: χωρίς αυτά ένα μακρύ κείμενο της φόρμας φαρδαίνει τη στήλη και σπρώχνει το `<aside>`
 *    έξω από την κάρτα.
 */

import React from 'react';

export interface AuthCardColumnsProps {
  /** Τα στοιχεία της αίτησης (ποιος · τι · ως πότε) — η δεξιά στήλη στη μεγάλη οθόνη, πρώτα στη στενή. */
  readonly aside: React.ReactNode;
  /** Το όνομα της περιοχής των στοιχείων για τον αναγνώστη οθόνης (μεταφρασμένο από τον καλούντα). */
  readonly asideLabel: string;
  /** Η κύρια στήλη: η φόρμα και οι πράξεις της. */
  readonly children: React.ReactNode;
}

export function AuthCardColumns({ aside, asideLabel, children }: AuthCardColumnsProps): React.ReactElement {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <aside aria-label={asideLabel} className="flex flex-col gap-4 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1 lg:self-start">
        {aside}
      </aside>
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">{children}</div>
    </div>
  );
}
