/**
 * @fileoverview **«Sudo mode»** — ο ΕΝΑΣ κριτής «είναι η σύνδεση αρκετά πρόσφατη για ευαίσθητη πράξη;»
 *   (GitHub sudo mode · Stripe · Google «verify it's you»). Κοινό client + server: καμία βάση, κανένα SDK.
 * @module lib/auth/recent-sign-in
 *
 * Ο χρόνος σύνδεσης έρχεται **μόνο** από το επαληθευμένο token (`auth_time` → `AuthContext.authTimeSec`), ποτέ από
 * το σώμα του αιτήματος. Όταν η σύνδεση δεν είναι πρόσφατη, ο server απαντά με τον κωδικό `REAUTHENTICATION_REQUIRED`
 * και ο πελάτης ανοίγει την επιβεβαίωση ταυτότητας (`useIdentityConfirmation`) και ξαναστέλνει.
 *
 * Καταναλωτές: αλλαγή στοιχείων πίστωσης (ADR-943 §5.14) · επαλήθευση τραπεζικού λογαριασμού (ADR-963 §4.10).
 */

/** Ο κωδικός άρνησης όταν η πράξη θέλει **πρόσφατη** επιβεβαίωση ταυτότητας. */
export const REAUTHENTICATION_REQUIRED = 'reauthentication-required';

/** Πόσο πρόσφατη πρέπει να είναι η σύνδεση για ευαίσθητη πράξη (GitHub sudo mode · Stripe: λεπτά). */
export const RECENT_SIGN_IN_WINDOW_SEC = 5 * 60;

const MS_PER_SECOND = 1000;

/** `true` μόνο όταν το token δηλώνει σύνδεση μέσα στο παράθυρο. Άγνωστος χρόνος σύνδεσης ⇒ **όχι** πρόσφατη. */
export function isRecentSignIn(
  authTimeSec: number | undefined,
  nowMs: number,
  windowSec: number = RECENT_SIGN_IN_WINDOW_SEC,
): boolean {
  return authTimeSec !== undefined && nowMs / MS_PER_SECOND - authTimeSec <= windowSec;
}
