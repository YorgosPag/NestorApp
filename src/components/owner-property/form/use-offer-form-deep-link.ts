'use client';

/**
 * @fileoverview **«Άνοιξε τη φόρμα σε αυτό το σημείο»** — από πρόταση της ίδιας σελίδας ή από διεύθυνση (ADR-842 §7.7.7).
 * @related ADR-842 §7.7.7 · `offer-form-target-focus` (η εστίαση) · `owner-property-routes` (`OFFER_EDIT_PARAM`)
 * @module components/owner-property/form/use-offer-form-deep-link
 *
 * Δύο είσοδοι, **ένας** δρόμος:
 *  - πρόταση στο πλαϊνό της **ίδιας** σελίδας ⇒ `openFormAt(target)` — καμία πλοήγηση, κανένας γύρος στον server·
 *  - σύνδεσμος από **άλλη** σελίδα (η «Βελτίωσε») ⇒ `?edit=<target>` στη διεύθυνση.
 *
 * 🔑 **Η παράμετρος είναι ΠΡΟΘΕΣΗ, όχι κατάσταση**: καταναλώνεται (σβήνεται με `replaceState`) μόλις διαβαστεί. Αν
 * έμενε, η ανανέωση της σελίδας ή το «πίσω» θα ξανάνοιγαν τη φόρμα που ο άνθρωπος μόλις έκλεισε — και το «ανοιχτή
 * φόρμα» θα είχε δύο αυθεντίες (τη διεύθυνση και την κατάσταση της σελίδας).
 */

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import { useUrlTabParam } from '@/hooks/useUrlTabParam';
import {
  OFFER_EDIT_PARAM,
  parseOfferFormTarget,
  type OfferFormTarget,
} from '@/lib/owner-property/owner-property-routes';

import { useOfferFormTargetFocus, type OfferFormFocusRequest } from './offer-form-target-focus';

export interface OfferFormDeepLink {
  /** Το δοχείο της φόρμας — εκεί μέσα αναζητείται το σημείο. */
  readonly formRef: RefObject<HTMLDivElement | null>;
  /** Ανοίγει την ενότητα του σημείου και εστιάζει σε αυτό. */
  readonly openFormAt: (target: OfferFormTarget) => void;
}

/**
 * @param openForm ανοίγει ό,τι φιλοξενεί τον στόχο — στη σελίδα αγγελίας την **ενότητα** του (ADR-946 §3.4,
 *   `sectionOfTarget`). Η σελίδα μένει ο κάτοχος του «ποια ενότητα είναι ανοιχτή».
 */
export function useOfferFormDeepLink(openForm: (target: OfferFormTarget) => void): OfferFormDeepLink {
  const formRef = useRef<HTMLDivElement | null>(null);
  const [request, setRequest] = useState<OfferFormFocusRequest | null>(null);
  const { raw, write } = useUrlTabParam(OFFER_EDIT_PARAM);

  // Η τελευταία `openForm` χωρίς να γίνει εξάρτηση: ο καλών περνά νέο κλείσιμο σε κάθε απόδοση.
  const openFormRef = useRef(openForm);
  useEffect(() => {
    openFormRef.current = openForm;
  });

  const openFormAt = useCallback((target: OfferFormTarget) => {
    openFormRef.current(target);
    setRequest((previous) => ({ target, nonce: (previous?.nonce ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    if (raw === null) return;
    const target = parseOfferFormTarget(raw);
    // Η παράμετρος φεύγει **πάντα** — και η άγνωστη: παλιός σύνδεσμος δεν αφήνει σκουπίδι στη διεύθυνση.
    write(raw, true);
    if (target !== null) openFormAt(target);
  }, [raw, write, openFormAt]);

  useOfferFormTargetFocus(formRef, request);
  return { formRef, openFormAt };
}
