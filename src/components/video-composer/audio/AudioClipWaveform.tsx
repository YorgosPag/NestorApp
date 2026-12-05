'use client';

/**
 * @fileoverview **Η κυματομορφή ενός clip μουσικής** στη λωρίδα ήχου (ADR-957 §3.19, Σ3 βήμα 3) — ζωγραφίζεται ως
 * φόντο (`renderBackdrop`) του κουτιού της λωρίδας.
 * @module components/video-composer/audio/AudioClipWaveform
 *
 * 🔑 Κανένας αριθμός εδώ: η αριθμητική ζει στο `lib/…/audio/waveform-path.ts` και τα δεδομένα έρχονται από τη ΜΙΑ
 *   μίξη (`planAudioMix` · `useTimelineAudioMix().decoded` → `usePeakPyramid`). «Τι ακούγεται» = περίβλημα clip ×
 *   δίαυλος ducking — ό,τι εφαρμόζει και ο μίκτης.
 * 🔑 SVG, όχι καμβάς: χρώμα από token με `currentColor` (το θέμα ισχύει χωρίς επαναζωγράφισμα) · χωρίς DPR. Ο όρος
 *   της έγκρισης: μέτρηση στον browser (~3.000 σημεία, zoom-out + σύρσιμο)· < 60 fps ⇒ καμβάς.
 * 🔑 Διακοσμητικό (`aria-hidden`): το όνομα και ο χρόνος του clip ανακοινώνονται από το κουτί της λωρίδας.
 */
import { useMemo, useRef } from 'react';
import { useFractionalPlacement } from '@/hooks/layout/useFractionalPlacement';
import {
  columnGains,
  duckShades,
  heardLine,
  loopSeams,
  peaksForClip,
  waveformPath,
  type ClipFraction,
  type GainPoint,
  type PeakPyramid,
  type ScheduledAudioSource,
  type TimeInterval,
} from '@/lib/media/video-composer';

export interface AudioClipWaveformProps {
  /** Η πυραμίδα του κομματιού (`usePeakPyramid`)· `null` όσο χτίζεται ⇒ μόνο η γραμμή στάθμης. */
  readonly pyramid: PeakPyramid | null;
  /** Η πηγή του clip από το `planAudioMix` (βρέθηκε με `clipId`). */
  readonly source: ScheduledAudioSource;
  /** Ο δίαυλος μουσικής (`AudioMixPlan.musicEnvelope`). */
  readonly bus: readonly GainPoint[];
  /** Παράθυρα φωνής (`duckIntervals`) — σκιάζονται. */
  readonly ducking: readonly TimeInterval[];
  /** Διάρκεια του κομματιού-πηγής, για τα σημάδια ραφής του loop. */
  readonly sourceDurationSec: number;
  /** Στήλες = πλάτος του κουτιού σε px (μία στήλη ανά pixel). */
  readonly columns: number;
}

function Placed({ at, className }: { readonly at: ClipFraction | number; readonly className: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useFractionalPlacement(ref, typeof at === 'number' ? { start: at } : at);
  return <span ref={ref} className={className} />;
}

export function AudioClipWaveform({ pyramid, source, bus, ducking, sourceDurationSec, columns }: AudioClipWaveformProps) {
  const count = Math.max(1, Math.floor(columns));
  const gains = useMemo(() => columnGains(source, bus, count), [source, bus, count]);
  const outline = useMemo(
    () => (pyramid ? waveformPath(peaksForClip(pyramid, source, count), gains) : ''),
    [pyramid, source, count, gains],
  );
  const line = useMemo(() => heardLine(gains), [gains]);
  const shades = useMemo(() => duckShades(ducking, source), [ducking, source]);
  const seams = useMemo(() => loopSeams(source, sourceDurationSec), [source, sourceDurationSec]);

  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 block">
      {shades.map((shade) => (
        <Placed key={`duck-${shade.start}`} at={shade} className="absolute inset-y-0 bg-muted-foreground opacity-20" />
      ))}
      <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${count} 2`} preserveAspectRatio="none">
        {outline && <path d={outline} className="fill-current text-muted-foreground" />}
        <polyline
          points={line}
          fill="none"
          vectorEffect="non-scaling-stroke"
          className="stroke-current text-foreground"
          strokeWidth={1}
        />
      </svg>
      {seams.map((seam) => (
        <Placed key={`seam-${seam}`} at={seam} className="absolute inset-y-0 w-px bg-border" />
      ))}
    </span>
  );
}
