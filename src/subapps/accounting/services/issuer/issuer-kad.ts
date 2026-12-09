/**
 * @fileoverview **Ποιος ΚΑΔ τυπώνεται στο παραστατικό** — καθαρή κρίση (ADR-964).
 * @module subapps/accounting/services/issuer/issuer-kad
 *
 * - Χωρίς αίτημα ⇒ ο **κύριος** ΚΑΔ της επαφής (ή κανένας, αν η επαφή δεν έχει).
 * - Με αίτημα ⇒ **μόνο** αν ο κωδικός είναι ένας από τους ΚΑΔ της επαφής· αλλιώς `not-on-contact` — ο καλών
 *   αποφασίζει (εγγραφή ⇒ 400 · ανάγνωση πρόχειρου ⇒ κύριος, γιατί ο ΚΑΔ μπορεί να αφαιρέθηκε στο μεταξύ).
 *
 * 🔑 Ο κατάλογος ΚΑΔ είναι **ένας**: `identityKads` της προβολής ταυτότητας — κανένα δεύτερο φίλτρο εδώ.
 */

import { identityKads, type CompanyIdentity } from '@/lib/company/company-identity';
import type { KadEntry } from '../../types/company';
import type { InvoiceIssuerKad } from '../../types/invoice';

export type IssuerKadResolution =
  | { readonly kind: 'resolved'; readonly kad: InvoiceIssuerKad | null }
  | { readonly kind: 'not-on-contact'; readonly requested: string };

function printedKadOf(entry: KadEntry): InvoiceIssuerKad {
  return { code: entry.code, description: entry.description };
}

export function resolveIssuerKad(identity: CompanyIdentity, requested: string | null | undefined): IssuerKadResolution {
  const code = requested?.trim() ?? '';
  if (code === '') return { kind: 'resolved', kad: identity.mainKad === null ? null : printedKadOf(identity.mainKad) };
  const match = identityKads(identity).find((entry) => entry.code === code);
  return match === undefined ? { kind: 'not-on-contact', requested: code } : { kind: 'resolved', kad: printedKadOf(match) };
}
