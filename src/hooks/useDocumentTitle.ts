'use client';

/**
 * @fileoverview **Το όνομα της εγγραφής στην καρτέλα του browser**, όταν το όνομα είναι **δεδομένο** του πελάτη.
 * @related ADR-946 §3.5 · ADR-857 Φ8α (`PRODUCT_TITLE_TEMPLATE`)
 * @module hooks/useDocumentTitle
 *
 * 🔑 **Γιατί όχι `generateMetadata`**: η σελίδα είναι ιδιωτική και το όνομα φτάνει από τον ακροατή του Firestore
 *    **μετά** το mount — ο διακομιστής δεν το ξέρει. (Google Docs / Figma: η καρτέλα λέει το όνομα του αρχείου.)
 * 🔑 **Γιατί όχι `<title>` του React 19**: το Next ήδη αποδίδει `<title>` από το metadata· δύο ταυτόχρονα `<title>`
 *    είναι κατά την τεκμηρίωση του React **ακαθόριστη συμπεριφορά** του browser.
 * ⚠️ **Επαναφορά στην έξοδο**: ό,τι ήταν πριν γυρίζει πίσω, ώστε η επόμενη σελίδα να μη φορά ξένο όνομα.
 * ⚠️ `null` ⇒ καμία αλλαγή (π.χ. όσο φορτώνει) — ποτέ κενό «| Nestor App».
 */

import { useEffect } from 'react';
import { productDocumentTitle } from '@/constants/product-identity';

export function useDocumentTitle(pageName: string | null): void {
  useEffect(() => {
    if (pageName === null || pageName.trim() === '') return undefined;
    const previous = document.title;
    document.title = productDocumentTitle(pageName);
    return () => {
      document.title = previous;
    };
  }, [pageName]);
}
