'use client';

/**
 * ADR-366 Phase 9 / C.1.c — Animation Queue Processor (glue layer).
 *
 * Wires four SSoTs into a single end-to-end render pipeline:
 *
 *   RenderQueueStore  ── subscribe ──▶  pickNextQueuedJob()
 *           │                              │
 *           │                              ▼
 *           │                       AnimationStore (config snapshot)
 *           │                              │
 *           │                              ▼
 *           │                       buildWaypointPath()  → frames
 *           │                              │
 *           │                              ▼
 *           │                       exportAnimationMP4() → Blob
 *           │                              │
 *           │                              ▼
 *           │                       publishRenderAsProjectFile() → FileRecord του έργου (ADR-957 §3.7)
 *           │                              │
 *           │                              ▼
 *           ◀──── setJobStatus 'done' + BimAnimationsService.updateRenderJob ─┘
 *
 * Cancellation, retry, and failure paths are all owned here so the React
 * UI (RenderQueuePanel) stays a pure presentation surface.
 *
 * Mounting: `useAnimationQueueProcessor(ctx)` runs once inside BimViewport3D
 * after the scene manager finishes mounting. The processor subscribes
 * to RenderQueueStore changes; when the queue has a `queued` job and no
 * active job is in flight, it claims the next FIFO entry.
 *
 * Concurrent jobs = 1 (GPU bound — single WebGL context, single VideoEncoder).
 */

import { useEffect, useRef, type MutableRefObject } from 'react';
import { VIDEO_ENCODING } from '@/config/media-constants';
import { estimateEncodedBytes } from '@/lib/media/video-encoding';
import { useAnimationStore, selectAnimationConfig } from './AnimationStore';
import { useRenderQueueStore, withActiveRenderJob, type JobRecord } from './RenderQueueStore';
import { BimAnimationsService } from '../services/bim-animations.service';
import { detectSupportedCodec, exportAnimationMP4 } from './MP4Exporter';
import { buildWaypointPath } from './core/WaypointPathBuilder';
import { resumeFrameIndex, serializeCheckpoint } from './render-checkpoint';
import { publishRenderAsProjectFile, type RenderUploader } from './render-project-file';
import type { ThreeJsSceneManager } from '../scene/ThreeJsSceneManager';
import type { AnimationCodec } from './animation-types';
import { DXF_TIMING } from '../../config/dxf-timing';
import { createModuleLogger } from '@/lib/telemetry';
import {
  missingContextCode,
  RenderPublishError,
  toRenderFailureCode,
  type RenderFailureCode,
} from './render-failure';

const logger = createModuleLogger('AnimationQueueProcessor');

export interface QueueProcessorCallbacks {
  readonly onRenderStarted?: (animationName: string) => void;
  /** `fileId` = το `FileRecord` του έργου που έγινε η απόδοση (ADR-957 §3.7). */
  readonly onRenderCompleted?: (animationName: string, fileId: string) => void;
  /** `code` is translated by the caller (`renderFailureI18nKey`), never shown raw. */
  readonly onRenderFailed?: (animationName: string, code: RenderFailureCode) => void;
  readonly onRenderCancelled?: (animationName: string) => void;
}

export interface QueueProcessorContext {
  readonly managerRef: MutableRefObject<ThreeJsSceneManager | null>;
  readonly companyId: string | null;
  readonly projectId: string | null;
  /** Ο συνδεδεμένος χρήστης — δημιουργός του αρχείου έργου (ADR-957 §3.7). */
  readonly userId: string | null;
  readonly userName?: string;
  readonly callbacks?: QueueProcessorCallbacks;
}

const PROGRESS_PERSIST_INTERVAL_MS = DXF_TIMING.persist.PROGRESS_INTERVAL; // ADR-516
const DEFAULT_RENDER_WIDTH = 1920;
const DEFAULT_RENDER_HEIGHT = 1080;

export function useAnimationQueueProcessor(ctx: QueueProcessorContext): void {
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const inFlightRef = useRef(false);

  useEffect(() => {
    const tryClaim = (): void => {
      if (inFlightRef.current) return;
      const state = useRenderQueueStore.getState();
      if (state.activeJobId !== null) return;
      const next = state.jobs.find((j) => j.status === 'queued');
      if (!next) return;
      inFlightRef.current = true;
      void processJob(next.jobId, ctxRef).finally(() => {
        inFlightRef.current = false;
        // Re-check immediately: another job may have queued during the run.
        tryClaim();
      });
    };

    // Initial check (covers retry-then-mount case).
    tryClaim();

    // React to enqueue / status changes.
    const unsub = useRenderQueueStore.subscribe(
      (s) => `${s.activeJobId ?? ''}|${s.jobs.length}|${s.jobs.map((j) => j.status).join(',')}`,
      () => tryClaim(),
    );
    return () => { unsub(); };
  }, []);
}

// ---------------------------------------------------------------------------
// Job lifecycle
// ---------------------------------------------------------------------------

type AnimationConfig = ReturnType<typeof selectAnimationConfig>;

/** Ό,τι χρειάζεται μια δουλειά που πήρε τη θέση — λύνεται ΜΙΑ φορά, πριν τη μίσθωση (ADR-957 §3.8). */
interface RenderRun {
  readonly jobId: string;
  readonly record: JobRecord;
  /** Ο ref, όχι η σκηνή: διαβάζεται τη στιγμή της κωδικοποίησης, μετά τις αναμονές. */
  readonly managerRef: MutableRefObject<ThreeJsSceneManager | null>;
  readonly companyId: string;
  readonly projectId: string;
  readonly uploader: RenderUploader;
  readonly config: AnimationConfig;
  readonly callbacks?: QueueProcessorCallbacks;
}

async function processJob(
  jobId: string,
  ctxRef: MutableRefObject<QueueProcessorContext>,
): Promise<void> {
  const record = useRenderQueueStore.getState().jobs.find((j) => j.jobId === jobId);
  if (!record) return;
  const run = preflightJob(record, ctxRef.current);
  if (!run) return;
  // ADR-957 §3.8 — η ενεργή δουλειά είναι ΜΙΣΘΩΣΗ: καμία έξοδος του σώματος δεν παρακάμπτει την απελευθέρωση.
  await withActiveRenderJob(jobId, (signal) => runClaimedJob(run, signal));
}

/** ΠΡΙΝ τη μίσθωση: δουλειά που δεν μπορεί να ξεκινήσει αποτυγχάνει χωρίς να πιάσει τη θέση ούτε να σιγάσει μετρήσεις. */
function preflightJob(record: JobRecord, ctx: QueueProcessorContext): RenderRun | null {
  const { managerRef, companyId, projectId, userId, userName, callbacks } = ctx;
  if (!managerRef.current || !companyId || !projectId || !userId) {
    // ADR-957 §3.4 — ένας κωδικός ανά αιτία: «λείπει κάτι» δεν λέει ΤΙ να διορθώσει ο χρήστης.
    // Χρήστης και εταιρεία έρχονται από τον ΙΔΙΟ λογαριασμό ⇒ χωρίς χρήστη ο κλάδος είναι `company-missing`.
    const hasAccount = Boolean(companyId) && Boolean(userId);
    finalizeFailed(record.jobId, record.animationName, missingContextCode(managerRef.current !== null, hasAccount), callbacks);
    return null;
  }
  const config = selectAnimationConfig(useAnimationStore.getState());
  if (config.waypoints.length < 2) {
    finalizeFailed(record.jobId, record.animationName, 'no-waypoints', callbacks);
    return null;
  }
  const uploader: RenderUploader = { userId, displayName: userName };
  return { jobId: record.jobId, record, managerRef, companyId, projectId, uploader, config, callbacks };
}

/** Το σώμα της μίσθωσης: απόδοση → αρχείο του έργου → «done». Κάθε αποτυχία καταλήγει σε ΕΝΑ σημείο. */
async function runClaimedJob(run: RenderRun, signal: AbortSignal): Promise<void> {
  const { jobId, record, callbacks } = run;
  useRenderQueueStore.getState().setJobStatus(jobId, 'rendering');
  callbacks?.onRenderStarted?.(record.animationName);
  try {
    const rendered = await renderBlob(run, signal);
    if (rendered === null) return;
    const fileId = await publishRender({
      blob: rendered.blob,
      companyId: run.companyId,
      projectId: run.projectId,
      uploader: run.uploader,
      animationName: record.animationName,
    });
    await completeJob(run, fileId, rendered.codec);
  } catch (err) {
    if (isAbortError(err)) {
      handleCancelledResumable(jobId, record, callbacks);
      return;
    }
    finalizeFailed(jobId, record.animationName, toRenderFailureCode(err), callbacks, err);
  }
}

/** Το αποτέλεσμα της απόδοσης: τα bytes **και** ο codec με τον οποίο γράφτηκαν (ADR-957 §3.9). */
interface RenderedVideo {
  readonly blob: Blob;
  readonly codec: AnimationCodec;
}

/** Codec → σημείο συνέχισης → καρέ → ταβάνι → κωδικοποίηση. `null` = η αποτυχία έχει ήδη δηλωθεί. */
async function renderBlob(run: RenderRun, signal: AbortSignal): Promise<RenderedVideo | null> {
  const { jobId, record, config, callbacks } = run;
  // ADR-957 Μ3 — probe the geometry that is actually rendered, not a fixed 1080p.
  const codec = await detectSupportedCodec({ width: DEFAULT_RENDER_WIDTH, height: DEFAULT_RENDER_HEIGHT, fps: config.fps });
  const startFrameIndex = await resolveStartFrame(record.animationId, jobId);
  const frames = buildWaypointPath(config.waypoints, config);
  if (frames.length === 0) {
    finalizeFailed(jobId, record.animationName, 'no-frames', callbacks);
    return null;
  }
  // ADR-957 §3.7 — κρίνεται ΠΡΙΝ ξεκινήσουν λεπτά απόδοσης: ο ρυθμός bit είναι σταθερός, άρα το μέγεθος γνωστό.
  if (exceedsProjectVideoCeiling(estimateEncodedBytes({ frameCount: frames.length, fps: config.fps }))) {
    throw new RenderPublishError('output-too-large');
  }
  const manager = run.managerRef.current;
  if (!manager) {
    finalizeFailed(jobId, record.animationName, 'viewport-missing', callbacks);
    return null;
  }
  const blob = await exportAnimationMP4({
    scene: manager.scene,
    frames,
    fps: config.fps,
    width: DEFAULT_RENDER_WIDTH,
    height: DEFAULT_RENDER_HEIGHT,
    codec,
    startFrameIndex,
    signal,
    onProgress: createProgressReporter(run),
  });
  return { blob, codec };
}

/** Πρόοδος στην ουρά σε κάθε καρέ· στο Firestore το πολύ μία φορά ανά `PROGRESS_PERSIST_INTERVAL_MS`. */
function createProgressReporter(run: RenderRun): (frameIndex: number, total: number) => void {
  let lastPersistAt = 0;
  return (frameIndex, total) => {
    const pct = total === 0 ? 0 : (frameIndex / total) * 100;
    useRenderQueueStore.getState().setJobProgress(run.jobId, frameIndex, pct);
    const now = Date.now();
    if (now - lastPersistAt <= PROGRESS_PERSIST_INTERVAL_MS) return;
    lastPersistAt = now;
    void BimAnimationsService.updateRenderJob(run.record.animationId, run.jobId, {
      progress: pct,
      lastSampleCount: frameIndex,
    }).catch(() => { /* silent: queue UI is authoritative for in-session */ });
  };
}

/** «done» + codec στην ΙΔΙΑ εγγραφή: η σημείωση συμβατότητας δεν μπορεί να φτάσει χωρίς την ολοκλήρωση (ADR-957 §3.9). */
async function completeJob(run: RenderRun, fileId: string, codec: AnimationCodec): Promise<void> {
  await BimAnimationsService.updateRenderJob(run.record.animationId, run.jobId, {
    status: 'done',
    progress: 100,
    outputAssetId: fileId,
    codec,
  });
  useRenderQueueStore.getState().setJobStatus(run.jobId, 'done', { fileId, codec });
  run.callbacks?.onRenderCompleted?.(run.record.animationName, fileId);
}

// ---------------------------------------------------------------------------
// Publish as a project file (ADR-957 §3.7)
// ---------------------------------------------------------------------------

function exceedsProjectVideoCeiling(bytes: number): boolean {
  return bytes > VIDEO_ENCODING.projectVideoMaxBytes;
}

/**
 * Η απόδοση γίνεται `FileRecord` του έργου. Δεύτερη ασφάλεια για το μέγεθος (η εκτίμηση δεν είναι υπόσχεση)
 * και αποτυχία ανεβάσματος με ΔΙΚΟ της κωδικό — ο χρήστης μαθαίνει ότι η απόδοση έγινε, αλλά δεν αποθηκεύτηκε.
 */
async function publishRender(input: Parameters<typeof publishRenderAsProjectFile>[0]): Promise<string> {
  if (exceedsProjectVideoCeiling(input.blob.size)) throw new RenderPublishError('output-too-large');
  try {
    return await publishRenderAsProjectFile(input);
  } catch (err) {
    throw new RenderPublishError('upload-failed', { cause: err });
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function resolveStartFrame(animationId: string, jobId: string): Promise<number> {
  try {
    const animation = await BimAnimationsService.getAnimation(animationId);
    if (!animation) return 0;
    // RenderJobDoc lives in subcollection — fetch via reading existing record
    // from RenderQueueStore (hydrated from Firestore subscription).
    const job = useRenderQueueStore.getState().jobs.find((j) => j.jobId === jobId);
    if (!job) return 0;
    return resumeFrameIndex({
      id: job.jobId,
      animationId: job.animationId,
      companyId: '',
      status: job.status,
      progress: job.progress,
      lastSampleCount: job.currentFrame,
      createdAt: { seconds: 0, nanoseconds: 0 } as never,
      updatedAt: { seconds: 0, nanoseconds: 0 } as never,
    });
  } catch {
    return 0;
  }
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function handleCancelledResumable(
  jobId: string,
  record: { animationId: string; animationName: string; currentFrame: number },
  callbacks?: QueueProcessorCallbacks,
): void {
  const queue = useRenderQueueStore.getState();
  const job = queue.jobs.find((j) => j.jobId === jobId);
  if (!job) return;
  const checkpoint = serializeCheckpoint({
    lastFrameIndex: job.currentFrame,
    lastWaypointIndex: 0,
  });
  queue.setJobStatus(jobId, 'cancelled-resumable');
  void BimAnimationsService.updateRenderJob(record.animationId, jobId, {
    status: 'cancelled-resumable',
    ...checkpoint,
  }).catch(() => { /* silent */ });
  callbacks?.onRenderCancelled?.(record.animationName);
}

/** Stores the failure CODE (translated by the UI); the raw cause goes to the log only. */
function finalizeFailed(
  jobId: string,
  animationName: string,
  code: RenderFailureCode,
  callbacks?: QueueProcessorCallbacks,
  cause?: unknown,
): void {
  if (cause !== undefined) {
    const root = cause instanceof Error && cause.cause !== undefined ? cause.cause : cause;
    logger.error('render job failed', {
      jobId,
      code,
      reason: root instanceof Error ? root.message : String(root),
    });
  }
  useRenderQueueStore.getState().setJobStatus(jobId, 'failed', { errorMessage: code });
  callbacks?.onRenderFailed?.(animationName, code);
}
