/**
 * @fileoverview Το `preSubmit` του `UnifiedShareDialog` για showcase με PDF — **ένας** παραγωγός.
 * @module components/sharing/showcase-pdf-pre-submit
 *
 * Πριν δημιουργηθεί ο σύνδεσμος, ο server παράγει το PDF και επιστρέφει πού το αποθήκευσε· το
 * `showcaseMeta` ταξιδεύει μαζί με το share. Το έγραφαν κατά λέξη το `BuildingDetails` και το
 * `project-details` (CHECK 3.28) — εδώ γράφεται μία φορά· από τις 2026-11-29 και το ακίνητο
 * (`usePropertyShowcase`), που είχε δικό του αντίγραφο.
 *
 * 🔴 **ΜΕΣΩ `apiClient`, ΠΟΤΕ ΩΜΟ `fetch`** (ADR-951 §4.11.1 · ADR-787 §5.3 ζ): μόνο ο `apiClient`
 * δηλώνει **σε ποιον χώρο** ενεργεί το αίτημα. Με ωμό `fetch` ο server κρίνει τον χώρο του
 * **λογαριασμού** ⇒ σε ξένο χώρο (super admin, `platform-bypass`) ο έλεγχος μισθωτή του snapshot
 * builder απέρριπτε το έργο του **ενεργού** χώρου ⇒ 500, κανένας σύνδεσμος (μετρημένο στην
 * παραγωγή 2026-11-29). Φρουρός: `__tests__/showcase-pdf-pre-submit.test.ts`.
 *
 * ⚠️ `retry: false`: κάθε εκτέλεση παράγει **νέο** PDF + αξίωση αρχείου — μια αυτόματη επανάληψη
 * θα άφηνε δεύτερο ορφανό αντίγραφο.
 */

import { apiClient } from '@/lib/api/enterprise-api-client';
import { nowISO } from '@/lib/date-local';
import type { CreateShareInput } from '@/types/sharing';

export type ShowcasePdfPreSubmit = () => Promise<Pick<CreateShareInput, 'showcaseMeta'>>;

/** Το προαιρετικό σώμα — ό,τι δέχεται το βασικό σχήμα του `create-pdf-route`. */
export interface ShowcasePdfRequestBody {
  readonly locale?: 'el' | 'en';
}

interface ShowcasePdfResponseData {
  pdfStoragePath?: string | null;
  pdfRegeneratedAt?: string | null;
}

/** `endpoint` = η διαδρομή `POST …/showcase/pdf` της οντότητας. */
export function createShowcasePdfPreSubmit(
  endpoint: string,
  body?: ShowcasePdfRequestBody,
): ShowcasePdfPreSubmit {
  return async () => {
    const data = await apiClient.post<ShowcasePdfResponseData>(endpoint, body, { retry: false });
    const pdfStoragePath = data?.pdfStoragePath?.trim();
    if (!pdfStoragePath) throw new Error('PDF generation returned no storage path');
    return {
      showcaseMeta: {
        pdfStoragePath,
        pdfRegeneratedAt: data?.pdfRegeneratedAt ?? nowISO(),
      },
    };
  };
}
