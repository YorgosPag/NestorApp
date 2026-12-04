/**
 * @fileoverview **Κείμενο → εμφανίσεις που ΧΩΡΑΝΕ** για το βίντεο εταιρείας (ADR-956 Δ13/Δ28 · Δ14).
 * @module features/video-studio/company/company-video-captions
 *
 * 🔑 **Λεπτό στρώμα πάνω στη μηχανή** (ADR-957 §3.18): το σπάσιμο σε προτάσεις, το πακετάρισμα ανά πλαίσιο και ο
 *    χρόνος ανάγνωσης ζουν στο `@/lib/media/video-composer` (`captions/caption-chunks`), ώστε τα αρχεία υποτίτλων
 *    (SRT/VTT) και ο προέλεγχος να απαντούν «χωρά; διαβάζεται;» με τους **ίδιους** κανόνες (`VIDEO_CAPTION_RULES`).
 *    Εδώ μένουν μόνο τα ονόματα που χρησιμοποιεί ο προσαρμογέας της εταιρείας.
 */

import type { CaptionFrame as TimelineCaptionFrame, TimelineTextMeasure } from '@/lib/media/video-composer';

export { captionChunks, fitsInFrame, packSentences, readingDurationSec } from '@/lib/media/video-composer';

/** Πλάτος κειμένου σε pixel — το ίδιο σχήμα με τη μέτρηση της μηχανής (`createCanvasTextMeasure`). */
export type CompanyVideoTextMeasure = TimelineTextMeasure;

/** Πού θα ζωγραφιστεί το κείμενο — ό,τι χρειάζεται για να κριθεί «χωρά;». */
export type CaptionFrame = TimelineCaptionFrame;
