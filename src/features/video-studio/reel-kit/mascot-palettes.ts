/**
 * @fileoverview **Τα χρώματα του παρουσιαστή στο Reel οντότητας** (ADR-956 Δ42β · ADR-957 §3.33).
 * @module features/video-studio/reel-kit/mascot-palettes
 *
 * 🔑 Ο σκελετός φορά ΟΠΟΙΑΔΗΠΟΤΕ παλέτα (χρώμα = ρόλος: `primary` · `secondary`, ADR-957 §3.32 αρχή 5)· εδώ ζει η
 *    παλέτα που φορά ένας χαρακτήρας πελάτη στο reel.
 * ✅ **Ε-3 αποφασίστηκε 2026-12-07 (#475569/#f2c230)**: ΜΙΑ ουδέτερη παλέτα για όλους τους χαρακτήρες πελατών
 *    (απόφαση του συντονιστή με ανάθεση Giorgio, κατά την πρακτική των μεγάλων). Χωρίς χρώμα πλατφόρμας (το `NESTOR_MASCOT_PALETTE` ανήκει στην κουκουβάγια, Δ42α). Το
 *    `primary` είναι hex, γιατί η σκιά του (`primary-shade`) υπολογίζεται από hex.
 */

import type { MascotPalette } from '@/lib/media/video-composer';

/** Η ουδέτερη παλέτα του παρουσιαστή (Ε-3, 2026-12-07). */
export const NEUTRAL_REEL_MASCOT_PALETTE: MascotPalette = Object.freeze({
  primary: '#475569',
  secondary: '#f2c230',
});
