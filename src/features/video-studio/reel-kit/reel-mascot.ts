/**
 * @fileoverview **Η επιλογή παρουσιαστή του Reel οντότητας** — «Καμία» ή ένας χαρακτήρας πελάτη (ADR-956 Δ42β Β5 ·
 *   ADR-957 §3.33).
 * @module features/video-studio/reel-kit/reel-mascot
 *
 * 🔑 **Οι επιλογές ΠΑΡΑΓΟΝΤΑΙ** από το κλειστό λεξιλόγιο (`CLIENT_MASCOT_CHARACTERS`): χαρακτήρας πλατφόρμας (η
 *    κουκουβάγια) δεν μπορεί να βρεθεί εδώ ούτε στον τύπο ούτε στην τιμή (Δ42α) — καμία οθόνη δεν χρειάζεται να τον κρύψει.
 * 🔑 **«Καμία» = ισότιμη επιλογή**, όχι διαγραφή (Synthesia/HeyGen: Delete ανά σκηνή)· ΜΙΑ επιλογή για όλο το reel.
 * 🔑 **Διπλή πύλη (ζώνη και τιράντες)**: ο διακόπτης κυκλοφορίας (απόφαση) **και** μη κενή λίστα πελατών (δομή) για να
 *    φανεί ο επιλογέας· και ο παρουσιαστής βγαίνει `null` όταν ο διακόπτης είναι κλειστός, ό,τι κι αν έχει επιλεγεί ⇒
 *    κλειστός διακόπτης = βίντεο ταυτόσημο.
 * 🔑 Ο διακόπτης περνά ως όρισμα (`enabled`): η συνάρτηση μένει καθαρή· τον ρωτά ο καλών (`isAppFeatureEnabled`).
 */

import { CLIENT_MASCOT_CHARACTERS, type ClientMascotCharacterId } from '@/lib/media/video-composer';
import { NEUTRAL_REEL_MASCOT_PALETTE } from './mascot-palettes';
import type { ReelPresenter } from './reel-presenter';

/** Η επιλογή «χωρίς παρουσιαστή». */
export const REEL_MASCOT_NONE = 'none';

export type ReelMascot = ClientMascotCharacterId | typeof REEL_MASCOT_NONE;

/** Η σειρά του επιλογέα: «Καμία» πρώτη, μετά οι χαρακτήρες πελατών με τη σειρά του λεξιλογίου. */
export const REEL_MASCOT_CHOICES: readonly ReelMascot[] = Object.freeze([REEL_MASCOT_NONE, ...CLIENT_MASCOT_CHARACTERS]);

/**
 * Η ΜΙΑ προεπιλογή του Reel αγγελίας: «Καμία» (opt-in, απόφαση Giorgio 2026-12-07): όποιος δεν επιλέξει παίρνει το ίδιο
 * βίντεο με πριν. Αλλαγή σε χαρακτήρα ⇒ νέο σχέδιο (αλλάζουν `reel-mascot.test.ts` και τα tests του `useListingReel`).
 */
export const DEFAULT_LISTING_REEL_MASCOT: ReelMascot = REEL_MASCOT_NONE;

/** `true` ⇒ ο επιλογέας φαίνεται: ανοιχτός διακόπτης ΚΑΙ τουλάχιστον ένας χαρακτήρας πελάτη. */
export function isReelMascotOffered(enabled: boolean): boolean {
  return enabled && CLIENT_MASCOT_CHARACTERS.length > 0;
}

/**
 * Ο παρουσιαστής του reel — `null` όταν ο διακόπτης είναι κλειστός ή η επιλογή είναι «Καμία».
 * ⚠️ Σήμερα η επιλογή ζει μόνο στη μνήμη της συνεδρίας (καμία αποθήκευση). Μια ΑΠΟΘΗΚΕΥΜΕΝΗ τιμή είναι δεδομένα: περνά
 *    από φύλακα στο σημείο ανάγνωσης (μέλος του `REEL_MASCOT_CHOICES`, αλλιώς προεπιλογή) ΠΡΙΝ φτάσει εδώ.
 */
export function reelPresenterFor(choice: ReelMascot, enabled: boolean): ReelPresenter | null {
  if (!enabled || choice === REEL_MASCOT_NONE) return null;
  return { character: choice, palette: NEUTRAL_REEL_MASCOT_PALETTE };
}
