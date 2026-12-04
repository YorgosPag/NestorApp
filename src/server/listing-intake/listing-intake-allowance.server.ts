import 'server-only';

/**
 * @fileoverview **Ένα σημείο απόφασης** για το «επιτρέπεται μια προσυμπλήρωση;» (ADR-960 Φ2 · Α8).
 * @related ADR-960 §4 Α8 · ADR-259A (μέτρηση) · `server/plan-recognition/plan-reading-allowance.server.ts` (το πρότυπο)
 * @module server/listing-intake/listing-intake-allowance.server
 *
 * Σειρά, ο φθηνότερος έλεγχος πρώτος:
 * 1. **Το κόστος της κλήσης** — εκτίμηση πριν την κλήση· άγνωστη ή πάνω από το πλαφόν ⇒ καμία κλήση.
 * 2. **Οι κλήσεις της ημέρας** — ανά **χρήστη**: ο ιδιώτης δεν έχει εταιρεία, άρα ούτε μηνιαία δαπάνη εταιρείας.
 *
 * 🔑 **Fail-closed** (δόγμα ADR-929): αν το όριο δεν διαβαστεί, η κλήση **δεν** γίνεται. Είναι ακίνδυνο, γιατί η άρνηση
 * δεν μπλοκάρει τίποτα — ο άνθρωπος συμπληρώνει τη φόρμα κανονικά.
 * ⚠️ Δύο ταυτόχρονες κλήσεις στο όριο μπορούν να το ξεπεράσουν κατά μία. Είναι όριο ασφαλείας, όχι χρέωση· το όριο
 * ρυθμού `HEAVY` της διαδρομής κόβει τις ριπές.
 */

import { AI_COST_CONFIG } from '@/config/ai-analysis-config';
import type { ListingIntakeRefusal } from '@/services/listing-intake/listing-intake-contract';
import { readDailyCallCount } from '@/services/ai-pipeline/ai-usage.service';

/** Το κανάλι της προσυμπλήρωσης στο `ai_usage`. */
export const LISTING_INTAKE_USAGE_CHANNEL = 'listing-intake';

export type ListingIntakeAllowance =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: Exclude<ListingIntakeRefusal, 'unavailable'> };

export interface ListingIntakeAllowanceDeps {
  /** Κλήσεις του χρήστη σήμερα. Throw ⇒ fail-closed. */
  readonly dailyCalls: (uid: string) => Promise<number>;
  readonly limits: { readonly dailyCalls: number; readonly callCapUsd: number };
}

/** Οι εξαρτήσεις της παραγωγής — εξάγονται ώστε ένα τεστ να αλλάζει **μία** και να τρέχει τις υπόλοιπες. */
export const DEFAULT_LISTING_INTAKE_ALLOWANCE_DEPS: ListingIntakeAllowanceDeps = {
  dailyCalls: (uid) => readDailyCallCount(uid, LISTING_INTAKE_USAGE_CHANNEL),
  limits: {
    dailyCalls: AI_COST_CONFIG.LIMITS.LISTING_INTAKE_USER_DAILY_CALLS,
    callCapUsd: AI_COST_CONFIG.LIMITS.LISTING_INTAKE_CALL_CAP_USD,
  },
};

export async function resolveListingIntakeAllowance(
  uid: string,
  estimateUsd: number | null,
  deps: ListingIntakeAllowanceDeps = DEFAULT_LISTING_INTAKE_ALLOWANCE_DEPS,
): Promise<ListingIntakeAllowance> {
  if (estimateUsd === null) return { allowed: false, reason: 'cost-unknown' };
  if (estimateUsd > deps.limits.callCapUsd) return { allowed: false, reason: 'call-cost-exceeds-cap' };
  let used: number;
  try {
    used = await deps.dailyCalls(uid);
  } catch {
    return { allowed: false, reason: 'allowance-unverifiable' };
  }
  return used < deps.limits.dailyCalls ? { allowed: true } : { allowed: false, reason: 'daily-limit' };
}
