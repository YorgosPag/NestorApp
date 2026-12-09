/**
 * @fileoverview Η πολιτική πόρτας της επαλήθευσης τραπεζικού λογαριασμού (ADR-963 §4.10)
 * @description Μόνο **διοικητικοί** ρόλοι (ταβάνι `ADMINISTRATIVE_ROLES`, ADR-801 §2.11 — δεν αγοράζεται από extra claim)
 *   ανεβάζουν, αποσύρουν και **ανοίγουν** βεβαίωση τράπεζας: το έγγραφο κρατά IBAN και όνομα δικαιούχου, και ο
 *   λογαριασμός πληρωμής είναι ο στόχος της απάτης BEC. Ίδια δήλωση για Λογιστικό και Επαφές — ΜΙΑ πόρτα.
 *
 * @module server/banking/bank-account-verification-policy
 * @see ADR-963 §4.10 · §4.6
 */

import { ADMINISTRATIVE_ROLES } from '@/lib/auth/roles';
import type { RoutePolicy } from '@/lib/auth/route-policy-ceiling';

/** Η πόρτα των `…/attestation` (POST · DELETE) και `…/attestation/url` (GET). */
export const BANK_ACCOUNT_VERIFICATION_POLICY: RoutePolicy = { requiredGlobalRoles: ADMINISTRATIVE_ROLES };
