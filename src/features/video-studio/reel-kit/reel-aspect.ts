/**
 * @fileoverview **Τα σχήματα που προσφέρει το Reel οντότητας** (εταιρεία · αγγελία) — ADR-957 §3.24.
 * @module features/video-studio/reel-kit/reel-aspect
 *
 * 🔑 **Επιλογή = προφίλ της μηχανής** (`VIDEO_OUTPUT_PROFILES`), όχι νέα γεωμετρία: ο αριθμός ζει μόνο εκεί.
 * 🔑 **Ένα κουμπί ανά ΣΧΗΜΑ, όχι ανά προφίλ**: `reel` και `short` έχουν την ίδια γεωμετρία (1080×1920) — δύο επιλογές
 *    που βγάζουν το ίδιο βίντεο θα ήταν ψέμα. Ο προορισμός (Shorts · Reels · TikTok) είναι η ετικέτα, όχι το προφίλ.
 * 🔑 **Η διάταξη ακολουθεί μόνη της**: `reelSceneKit(profile)` υπολογίζει περιοχή κειμένου και μέγεθος γραμμάτων ανά
 *    σχήμα — καμία χειροκίνητη θέση που να «φεύγει» όταν αλλάζει η αναλογία (η γνωστή αδυναμία του Auto Reframe).
 */

import { VIDEO_OUTPUT_PROFILES } from '@/config/media-constants';
import type { VideoOutputProfileId } from '@/lib/media/video-composer';

/** Η σειρά είναι η σειρά του επιλογέα: κάθετο · οριζόντιο · τετράγωνο. */
export const REEL_ASPECT_CHOICES = ['reel', 'long', 'square'] as const satisfies readonly VideoOutputProfileId[];

export type ReelAspect = (typeof REEL_ASPECT_CHOICES)[number];

/** Η προεπιλογή κάθε Reel οντότητας: κάθετο 9:16 (ADR-956 Δ5). */
export const DEFAULT_REEL_ASPECT: ReelAspect = 'reel';

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/**
 * Κατάληξη ονόματος αρχείου (ASCII, όχι κείμενο UI): κενή για την προεπιλογή — τα υπάρχοντα ονόματα μένουν ίδια —
 * αλλιώς η αναλογία από τη γεωμετρία του προφίλ (`-16x9`, `-1x1`), ώστε δύο σχήματα να μη γράφουν το ίδιο αρχείο.
 */
export function reelAspectFileSuffix(aspect: ReelAspect): string {
  if (aspect === DEFAULT_REEL_ASPECT) return '';
  const { width, height } = VIDEO_OUTPUT_PROFILES[aspect];
  const d = gcd(width, height);
  return `-${width / d}x${height / d}`;
}
