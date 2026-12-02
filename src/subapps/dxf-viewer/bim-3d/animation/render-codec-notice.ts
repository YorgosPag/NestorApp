/**
 * ADR-957 §3.9 (Μ10) — **η ΜΙΑ απάντηση στο «θέλει αυτός ο codec σημείωση συμβατότητας;»**
 *
 * Ρωτούν την ίδια συνάρτηση η γραμμή της δουλειάς (μετά την απόδοση) και η υπόδειξη πριν από την απόδοση,
 * ώστε οι δύο να μη διαφωνήσουν ποτέ για το ποιος codec «θέλει σημείωση».
 *
 * 🔑 **Γιατί το VP9 θέλει σημείωση** (τεκμηρίωση στο ADR-957 §3.9):
 *  - μέσα στον Νέστορα, ο κριτής βίντεο αγγελίας (`lib/media/mp4-boxes`) δέχεται **μόνο** H.264 ⇒ το αρχείο δεν
 *    μπορεί να γίνει βίντεο αγγελίας·
 *  - το Instagram (Graph API Reels) και το YouTube (συνιστώμενη κωδικοποίηση) **δεν αναφέρουν** το VP9 — δεν
 *    λένε ότι το απορρίπτουν, γι' αυτό η διατύπωση είναι «προτείνουν H.264», ποτέ «απορρίπτεται».
 *
 * ⛔ Καθαρό module — κανένα I/O, κανένα React.
 */

import type { AnimationCodec } from './animation-types';

/** Το είδος της σημείωσης — ένα όνομα ανά αιτία, μεταφράζεται από τον καλούντα. */
export type CodecCompatibilityNotice = 'vp9-limited';

const NOTICE_BY_CODEC: Readonly<Record<AnimationCodec, CodecCompatibilityNotice | null>> = {
  h264: null,
  vp9: 'vp9-limited',
};

/** `null` ⇒ καμία σημείωση: ο codec είναι ο ασφαλής, ή δεν ξέρουμε ποιος ήταν (παλιά δουλειά). */
export function codecCompatibilityNotice(codec: AnimationCodec | null): CodecCompatibilityNotice | null {
  return codec === null ? null : NOTICE_BY_CODEC[codec];
}
