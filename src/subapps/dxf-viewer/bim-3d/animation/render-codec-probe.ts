/**
 * ADR-957 §3.9 Φ2 — **το ΕΝΑ probe κωδικοποιητή μιας απόδοσης 3D.**
 *
 * Το ρωτούν η απόδοση (`MP4Exporter.detectSupportedCodec`, μέσα στην ουρά) **και** η υπόδειξη πριν από την απόδοση
 * (`useAnimationRenderCodec`, στην καρτέλα Animation) — ίδια γεωμετρία, ίδιο fps, ίδιο λεξιλόγιο codec — ώστε οι
 * δύο να μη διαφωνήσουν ποτέ για το ποιον codec θα γράψει αυτός ο browser.
 *
 * 🔑 Η δεύτερη ερώτηση (στην απόδοση) δεν κάνει νέο probe: το Mediabunny απομνημονεύει το `canEncodeVideo` ανά
 * επιλυμένη ρύθμιση για όλη τη ζωή του module (`video-codec-detection.ts`). Γι' αυτό ο codec **δεν** ταξιδεύει μέσα
 * στο `RenderRun`: η δουλειά κρατά τον codec που **πραγματικά** χρησιμοποιήθηκε (Φάση 1 αμετάβλητη).
 *
 * ⛔ Καθαρό module — κανένα I/O, κανένα React, κανένα `three` (το διαβάζει η καρτέλα, όχι μόνο ο renderer).
 */

import type { EncodableVideoCodec, VideoCodecProbe } from '@/lib/media/video-encoding';
import type { AnimationCodec } from './animation-types';

/** Η γεωμετρία στην οποία κωδικοποιείται **κάθε** απόδοση κίνησης 3D (μέγεθος εξόδου της ουράς). */
export const ANIMATION_RENDER_SIZE = { width: 1920, height: 1080 } as const;

/** Γεωμετρία που πρέπει να κωδικοποιήσει ο codec, στο λεξιλόγιο της 3D κίνησης (`fps`). */
export interface CodecDetectionProbe {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
}

const ANIMATION_CODEC: Readonly<Record<EncodableVideoCodec, AnimationCodec>> = { avc: 'h264', vp9: 'vp9' };

/** Το probe του κοινού κωδικοποιητή για μια γεωμετρία 3D. */
export function animationCodecProbe(probe: CodecDetectionProbe): VideoCodecProbe {
  return { width: probe.width, height: probe.height, frameRate: probe.fps };
}

/** Το probe της απόδοσης της ουράς για ένα fps — ό,τι ακριβώς θα ρωτήσει η απόδοση. */
export function renderCodecProbe(fps: number): VideoCodecProbe {
  return animationCodecProbe({ ...ANIMATION_RENDER_SIZE, fps });
}

/** Codec του κοινού κωδικοποιητή → το αποθηκευμένο λεξιλόγιο 3D. */
export function toAnimationCodec(codec: EncodableVideoCodec): AnimationCodec {
  return ANIMATION_CODEC[codec];
}
