'use client';

/**
 * @fileoverview ADR-957 §3.32 · ADR-956 Ε5 — the mascot harness: the flat owl of the ENGINE, painted by the ONE frame
 * painter (`renderTimelineFrame`, Δ20α) and never by the mascot painter directly, so what is seen here is exactly what
 * the player, the preflight and the export paint. Its purpose is a side-by-side comparison with the sketch artifact
 * (motion: breath · blink · greeting · beak with the text), on the «drafting paper» background, in 9:16 · 16:9 · 1:1.
 *
 * The time slider stops on any instant: the pose is a pure function of time, so a paused frame is the same frame
 * the export would write at that instant.
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import { Slider } from '@/components/ui/slider';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { renderTimelineFrame, timelineGeometry, type TimelineAssets } from '@/lib/media/video-composer';

import {
  MASCOT_HARNESS_ASPECTS,
  MASCOT_HARNESS_SCENE_SEC,
  mascotHarnessTimeline,
  type MascotHarnessAspect,
} from './mascot-owl-timeline';
import styles from './mascot-owl.module.css';

/** The owl and the paper load nothing (ADR-957 §3.32). */
const NO_ASSETS: TimelineAssets = new Map();
const SLIDER_STEP_SEC = 1 / 30;
/** A long tab pause must not jump the clock: one frame advances at most this much. */
const MAX_FRAME_STEP_SEC = 0.05;

/** The harness clock: advances on animation frames while playing and wraps at the end of the scene. */
function useHarnessClock(playing: boolean): readonly [number, (sec: number) => void] {
  const [timeSec, setTimeSec] = useState(0.6);
  useEffect(() => {
    if (!playing) return undefined;
    let last = performance.now();
    let handle = requestAnimationFrame(function tick(now: number) {
      const step = Math.min(MAX_FRAME_STEP_SEC, (now - last) / 1000);
      last = now;
      setTimeSec((t) => (t + step) % MASCOT_HARNESS_SCENE_SEC);
      handle = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(handle);
  }, [playing]);
  return [timeSec, setTimeSec] as const;
}

export default function MascotOwlHarness() {
  const { t } = useTranslation('files-media');
  const [aspect, setAspect] = useState<MascotHarnessAspect>('9:16');
  const [playing, setPlaying] = useState(true);
  const [timeSec, setTimeSec] = useHarnessClock(playing);
  const timeline = useMemo(() => mascotHarnessTimeline(aspect), [aspect]);
  const size = timelineGeometry(timeline);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) renderTimelineFrame(ctx, timeline, timeSec, size, NO_ASSETS);
  }, [timeline, timeSec, size]);

  return (
    <main className={styles.page}>
      <nav className={styles.controls}>
        {MASCOT_HARNESS_ASPECTS.map((a) => (
          <button key={a} type="button" className={styles.button} aria-pressed={a === aspect} onClick={() => setAspect(a)}>
            {a}
          </button>
        ))}
        <button type="button" className={styles.button} onClick={() => setPlaying((p) => !p)}>
          {playing ? 'pause' : 'play'}
        </button>
        <output className={styles.time}>t = {timeSec.toFixed(2)} s</output>
        <Slider
          className={styles.slider}
          thumbAriaLabel={t('media.timelinePlayer.scrubber')}
          min={0}
          max={MASCOT_HARNESS_SCENE_SEC}
          step={SLIDER_STEP_SEC}
          value={[timeSec]}
          onValueChange={([sec]) => { setPlaying(false); setTimeSec(sec); }}
        />
      </nav>
      <canvas ref={canvasRef} className={styles.stage} width={size.width} height={size.height} />
    </main>
  );
}
