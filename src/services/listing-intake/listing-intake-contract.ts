/**
 * @fileoverview **Το συμβόλαιο της πόρτας προσυμπλήρωσης** (ADR-960 Φ2) — αίτημα και απάντηση, κοινά σε πελάτη και server.
 * @related ADR-960 §4 Α2/Α8 · `app/api/owner-properties/intake/route.ts` · `./listing-intake-client.ts`
 * @module services/listing-intake/listing-intake-contract
 *
 * 🔑 **Άρνηση ≠ σφάλμα** (Α8): όριο, κόστος ή αστοχία μοντέλου απαντούν `ok: false` με **λόγο**, και η οθόνη λέει
 * «συμπληρώστε τη φόρμα κανονικά». Η φόρμα δεν μπλοκάρεται ποτέ από την προσυμπλήρωση.
 * 🔑 Η απάντηση είναι **υποψήφιες**, όχι πρόταση: η συγχώνευση με ό,τι έχει ήδη η φόρμα γίνεται στον πελάτη
 * (`listingIntakeProposalOf`, Φ1), γιατί μόνο εκεί υπάρχει το `getValues()`.
 */

import { z } from 'zod';

import type { IntakeCandidate } from '@/lib/owner-property/listing-intake-proposal';

/** Πώς έφτασε το κείμενο: γραμμένο, ή μεταγραφή φωνής που ο άνθρωπος είδε και μπορούσε να διορθώσει. */
export const LISTING_INTAKE_MEDIA = ['text', 'voice'] as const;
export type ListingIntakeMedium = (typeof LISTING_INTAKE_MEDIA)[number];

/**
 * Γιατί **δεν** δόθηκαν υποψήφιες.
 * - `daily-limit` — ο χρήστης εξάντλησε τις κλήσεις της ημέρας.
 * - `allowance-unverifiable` — το όριο δεν διαβάστηκε ⇒ όχι κλήση (fail-closed, δόγμα ADR-929).
 * - `cost-unknown` / `call-cost-exceeds-cap` — το κόστος δεν εκτιμάται ή ξεπερνά το πλαφόν μίας κλήσης.
 * - `unavailable` — το μοντέλο δεν απάντησε χρήσιμα (ή δεν υπάρχει κλειδί).
 */
export const LISTING_INTAKE_REFUSALS = [
  'daily-limit',
  'allowance-unverifiable',
  'cost-unknown',
  'call-cost-exceeds-cap',
  'unavailable',
] as const;
export type ListingIntakeRefusal = (typeof LISTING_INTAKE_REFUSALS)[number];

/**
 * Το σώμα του αιτήματος. Το ανώτατο μήκος **δεν** γράφεται εδώ: ζει στο `AI_COST_CONFIG.LIMITS` και το επιβάλλει η
 * διαδρομή, ώστε να υπάρχει **ένας** αριθμός.
 */
export const listingIntakeRequestSchema = z.object({
  text: z.string().trim().min(1),
  medium: z.enum(LISTING_INTAKE_MEDIA),
});
export type ListingIntakeRequest = z.infer<typeof listingIntakeRequestSchema>;

export type ListingIntakeResponse =
  | { readonly ok: true; readonly candidates: readonly IntakeCandidate[] }
  | { readonly ok: false; readonly reason: ListingIntakeRefusal };
