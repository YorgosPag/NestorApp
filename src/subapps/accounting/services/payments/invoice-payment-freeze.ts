/**
 * @fileoverview Τι παγώνει όταν ένα παραστατικό γίνεται αμετάβλητο — οδηγίες πληρωμής, RF, αναφορές λογαριασμών
 * @description Πρότυπο Stripe finalize: τη στιγμή της μετάβασης σε `IMMUTABLE_STATUSES` (διαβίβαση · ακύρωση
 *   πρόχειρου) γράφονται, **στην ίδια εγγραφή με την κατάσταση**:
 *
 *   - `issuer` — με την ταυτότητα και τον ΚΑΔ (ADR-964), τους λογαριασμούς (και το λογότυπο) που θα τύπωνε **εκείνη τη στιγμή** το πρόχειρο·
 *   - `paymentReference` — το RF όπως τυπώθηκε (ISO 11649), ώστε αλλαγή αλγορίθμου/σειράς να μην αλλάζει έγγραφο·
 *   - `paymentAccountIds` — τα `accountId` των λογαριασμών, για το «χρησιμοποιήθηκε;» του deletion-guard.
 *
 *   Καθαρή συνάρτηση· τον τρέχοντα εκδότη τον δίνει ο καλών (`freezeIssuerSnapshot`, διακομιστής).
 *
 * @see ADR-963 §4.4 · ADR-ACC-018 §15.2 · §17.3
 */

import type { Invoice, InvoiceIssuer } from '../../types/invoice';
import { invoicePaymentReference } from './invoice-payment-instructions';

/** Τα πεδία που γράφει ΜΟΝΟ το πάγωμα (server-owned — κόβονται από POST/PATCH). */
export interface FrozenPaymentFields {
  readonly issuer: InvoiceIssuer;
  readonly paymentReference: string | null;
  readonly paymentAccountIds: string[];
}

/** Τα πεδία παγώματος από παραστατικό που **ήδη** έχει το τρέχον στιγμιότυπο εκδότη. Ιδεμποτική. */
export function frozenPaymentFieldsOf(invoice: Invoice): FrozenPaymentFields {
  const accounts = invoice.issuer.bankAccounts ?? [];
  const ids = accounts.flatMap((account) => (account.accountId ? [account.accountId] : []));
  return {
    issuer: invoice.issuer,
    paymentReference: invoicePaymentReference(invoice).rf,
    paymentAccountIds: [...new Set(ids)],
  };
}
