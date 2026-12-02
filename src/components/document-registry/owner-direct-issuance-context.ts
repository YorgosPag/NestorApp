'use client';

/**
 * @fileoverview ADR-945 §8.4 Φ3α — **οι απευθείας αναθέσεις του ιδιώτη και οι πράξεις τους**, για την κάρτα κάθε μόνιμης
 *   υποχρέωσης, χωρίς να περνούν από την κοινή ενότητα (μητρώο · καρτέλα ακινήτου · συρτάρι) ως props (ιδίωμα
 *   `issuance-assignment-context.ts`).
 * @related hooks/document-registry/useOwnerDirectIssuance.ts (ο πάροχος) · PropertyUpkeepSection.tsx (όπου παρέχεται) ·
 *   OwnerDirectIssuanceSlot.tsx · OwnerDirectIssuanceCard.tsx (οι καταναλωτές)
 * @module components/document-registry/owner-direct-issuance-context
 *
 * `null` ⇒ καμία απευθείας ανάθεση εδώ (μητρώο γραφείου · συρτάρι δημιουργίας · ακίνητο εταιρείας): η κάρτα σιωπά.
 */

import { createContext, useContext } from 'react';

import type { DocumentKind } from '@/config/document-validity/document-validity';
import type { OwnerDirectAssignmentInput, OwnerDirectIssuanceReading } from '@/lib/document-validity/issuance-owner-direct-request';

/** Τι έγινε με μια πράξη — `accessCode` (§29) **μία** φορά, για να τον πει ο ιδιώτης τηλεφωνικά. */
export type OwnerDirectActOutcome =
  | { readonly ok: true; readonly accessCode: string | null }
  | { readonly ok: false };

export interface OwnerDirectIssuanceActions {
  readonly reading: Exclude<OwnerDirectIssuanceReading, { readonly kind: 'none' }>;
  readonly act: (body: OwnerDirectAssignmentInput) => Promise<OwnerDirectActOutcome>;
  /** Είδη με πράξη σε πτήση — η κάρτα λέει «Αποθηκεύεται…» και κρύβει τα κουμπιά (καμία διπλή πράξη). */
  readonly busy: ReadonlySet<DocumentKind>;
  /** Εργονομία, όχι ασφάλεια (ADR-801): ο διακομιστής κρίνει ξανά με τον ΙΔΙΟ κριτή (`canDecide`). */
  readonly canAct: boolean;
}

const OwnerDirectIssuanceContext = createContext<OwnerDirectIssuanceActions | null>(null);

export const OwnerDirectIssuanceProvider = OwnerDirectIssuanceContext.Provider;

export function useOwnerDirectIssuanceActions(): OwnerDirectIssuanceActions | null {
  return useContext(OwnerDirectIssuanceContext);
}
