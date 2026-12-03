'use client';

/**
 * @fileoverview ADR-957 §3.13 — the key-frame measurement instrument. Encodes the SAME test reel with
 * 0.5″ / 1″ / 2″ key-frame intervals (with scene-cut key frames) plus 1″ WITHOUT them (the old behaviour),
 * and prints size + PSNR/SSIM per variant. The page does not judge — it produces numbers for the decision.
 *
 * Runs in the real browser on purpose: WebCodecs (the encoder the product uses) exists only there.
 * Results are also written as JSON into `#keyframe-measurement-results` for a future Playwright gate.
 */

import { useCallback, useState } from 'react';

import { MEASUREMENT_TIMELINE, loadMeasurementAssets } from './keyframe-measurement-timeline';
import { measureKeyFrameVariant, type KeyFrameVariant, type KeyFrameVariantResult } from './measure-keyframe-variant';
import styles from './keyframe-measurement.module.css';

const RESULTS_ELEMENT_ID = 'keyframe-measurement-results';

const VARIANTS: readonly KeyFrameVariant[] = [
  { id: 'kf-0.5-cuts', keyFrameIntervalSec: 0.5, sceneCutKeyFrames: true },
  { id: 'kf-1-cuts', keyFrameIntervalSec: 1, sceneCutKeyFrames: true },
  { id: 'kf-2-cuts', keyFrameIntervalSec: 2, sceneCutKeyFrames: true },
  { id: 'kf-1-grid-only', keyFrameIntervalSec: 1, sceneCutKeyFrames: false },
];

type RunState = { readonly phase: 'idle' | 'running' | 'done' } | { readonly phase: 'failed'; readonly message: string };

function ResultRow({ row }: { readonly row: KeyFrameVariantResult }) {
  return (
    <tr>
      <td>{row.id}</td>
      <td>{row.codec}</td>
      <td>{(row.bytes / 1e6).toFixed(3)} MB</td>
      <td>{row.actualMbps}</td>
      <td>{row.keyFrames.length}</td>
      <td>{row.keyFramesMatchPlan ? '✅' : '❌'}</td>
      <td>{row.psnrMean} / {row.psnrMin}</td>
      <td>{row.ssimMean} / {row.ssimMin}</td>
      <td>{row.worstFrame}</td>
      <td>{row.decodedFrames}/{row.frameCount}</td>
      <td>{row.encodeMs} ms</td>
    </tr>
  );
}

function ResultsTable({ rows }: { readonly rows: readonly KeyFrameVariantResult[] }) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>variant</th>
          <th>codec</th>
          <th>size</th>
          <th>Mbps</th>
          <th>keys</th>
          <th>plan</th>
          <th>PSNR mean / min (dB)</th>
          <th>SSIM mean / min</th>
          <th>worst</th>
          <th>frames</th>
          <th>encode</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <ResultRow key={row.id} row={row} />
        ))}
      </tbody>
    </table>
  );
}

export default function KeyframeMeasurementHarness() {
  const [state, setState] = useState<RunState>({ phase: 'idle' });
  const [rows, setRows] = useState<readonly KeyFrameVariantResult[]>([]);

  const run = useCallback(async () => {
    setState({ phase: 'running' });
    setRows([]);
    try {
      const assets = await loadMeasurementAssets();
      for (const variant of VARIANTS) {
        const result = await measureKeyFrameVariant(MEASUREMENT_TIMELINE, assets, variant);
        setRows((previous) => [...previous, result]);
      }
      setState({ phase: 'done' });
    } catch (error) {
      setState({ phase: 'failed', message: error instanceof Error ? error.message : String(error) });
    }
  }, []);

  return (
    <main className={styles.page}>
      <header>
        <h1>ADR-957 §3.13 — key-frame interval measurement</h1>
        <p className={styles.note}>
          Test reel 1080×1920 · 30 fps · 8 Mbps · 6 scenes off the 1″ grid. Quality = luma PSNR/SSIM of every decoded
          frame against the renderer (x264/FFmpeg definitions). Key frames verified in the bitstream.
        </p>
      </header>
      <button type="button" className={styles.run} onClick={run} disabled={state.phase === 'running'}>
        {state.phase === 'running' ? `running… ${rows.length}/${VARIANTS.length}` : 'run'}
      </button>
      {state.phase === 'failed' && <p role="alert">{state.message}</p>}
      <ResultsTable rows={rows} />
      <output id={RESULTS_ELEMENT_ID} data-phase={state.phase} className={styles.json}>
        {JSON.stringify(rows)}
      </output>
    </main>
  );
}
