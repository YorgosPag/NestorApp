'use client';
/**
 * @fileoverview **Η ανάλυση αναπαραγωγής της προεπισκόπησης** (ADR-957 §3.17) — ρύθμιση `auto | full | half | quarter`
 * (Resolve: Automatic από προεπιλογή · Premiere: Full/½/¼), και η κλίμακα με την οποία ζωγραφίζεται το τρέχον καρέ.
 * @related lib/media/video-composer/playback-resolution (οι κανόνες, καθαροί) · hooks/media/useTimelineFramePainter (ο ζωγράφος)
 * @module hooks/media/usePlaybackResolution
 *
 * 🔑 **Σε παύση: πάντα πλήρης** — εκεί κρίνεται το καρέ που θα εξαχθεί (Paused Resolution = Full, χωρίς ρύθμιση).
 * 🔑 **Αυτόματη = μετρημένη**: ο ζωγράφος αναφέρει τον χρόνο κάθε καρέ **όσο παίζει**· ο κυλιόμενος μέσος αποφασίζει
 *   (`nextAutoScale`, με υστέρηση). Νέα κατάσταση React **μόνο** όταν αλλάζει σκαλί — όχι ανά καρέ (πνεύμα ADR-040).
 * 🔑 **Ταβάνι οθόνης**: ποτέ περισσότερα pixel από όσα δείχνει ο καμβάς (ύψος CSS × `devicePixelRatio`).
 */
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';

import { useElementSize } from '@/hooks/media/useElementSize';
import {
  displayScaleCap,
  effectivePlaybackScale,
  nextAutoScale,
  smoothPaintMs,
  timelineGeometry,
  type PlaybackResolutionSetting,
  type PlaybackScale,
  type VideoTimeline,
} from '@/lib/media/video-composer';

/** Σκαλοπάτι μέτρησης του καμβά (css px): το ταβάνι οθόνης δεν χρειάζεται ακρίβεια pixel. */
const CANVAS_SIZE_STEP_PX = 8;

export interface PlaybackResolution {
  readonly setting: PlaybackResolutionSetting;
  readonly setSetting: (setting: PlaybackResolutionSetting) => void;
  /** Η κλίμακα του καρέ που ζωγραφίζεται τώρα (παύση ⇒ 1). */
  readonly scale: PlaybackScale;
  /** Το σκαλί που έχει διαλέξει η Αυτόματη (το δείχνει η ρύθμιση: «Αυτόματη · ½»). */
  readonly autoScale: PlaybackScale;
  /** Ο ζωγράφος αναφέρει πόσο κράτησε ένα καρέ, και σε ποια κλίμακα ζωγραφίστηκε. */
  readonly recordPaint: (paintMs: number, paintedScale: PlaybackScale) => void;
}

function devicePixelRatioNow(): number {
  return typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
}

export function usePlaybackResolution(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  timeline: VideoTimeline,
  playing: boolean,
): PlaybackResolution {
  const [setting, setSetting] = useState<PlaybackResolutionSetting>('auto');
  const [autoScale, setAutoScale] = useState<PlaybackScale>(1);
  const geometry = timelineGeometry(timeline);
  const { height: cssHeight } = useElementSize(canvasRef, CANVAS_SIZE_STEP_PX);
  const displayCap = displayScaleCap(geometry.height, cssHeight * devicePixelRatioNow());
  const scale = effectivePlaybackScale({ setting, playing, autoScale, displayCap });
  const recordPaint = useAutoScaleRecorder(setting, autoScale, geometry.fps, setAutoScale);
  return { setting, setSetting, scale, autoScale, recordPaint };
}

/**
 * Ο μετρητής της Αυτόματης: κυλιόμενος μέσος του χρόνου ζωγραφικής **σε μία κλίμακα**· αλλαγή κλίμακας ⇒ ο μέσος
 * ξεκινά από την αρχή (δείγματα άλλου μεγέθους δεν συγκρίνονται). Οι χειροκίνητες ρυθμίσεις δεν μετρούν.
 */
function useAutoScaleRecorder(
  setting: PlaybackResolutionSetting,
  autoScale: PlaybackScale,
  fps: number,
  setAutoScale: (scale: PlaybackScale) => void,
): (paintMs: number, paintedScale: PlaybackScale) => void {
  const average = useRef<{ readonly scale: PlaybackScale; readonly ms: number } | null>(null);
  const autoScaleRef = useRef(autoScale);
  useLayoutEffect(() => {
    autoScaleRef.current = autoScale;
  }, [autoScale]);

  return useCallback(
    (paintMs: number, paintedScale: PlaybackScale) => {
      if (setting !== 'auto') return;
      const previous = average.current?.scale === paintedScale ? average.current.ms : null;
      const ms = smoothPaintMs(previous, paintMs);
      average.current = { scale: paintedScale, ms };
      const next = nextAutoScale(paintedScale, ms, fps);
      if (next === paintedScale || next === autoScaleRef.current) return;
      average.current = null;
      autoScaleRef.current = next;
      setAutoScale(next);
    },
    [setting, fps, setAutoScale],
  );
}
