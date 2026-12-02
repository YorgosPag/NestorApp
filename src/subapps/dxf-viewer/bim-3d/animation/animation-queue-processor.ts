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
 *
 * ADR-957 §3.11 — η ουρά επιβιώνει το reload (`useRenderQueueSync`) και κάθε δουλειά είναι ΜΙΣΘΩΣΗ στο Firestore
 * (`render-job-lease.ts`): ο processor πιάνει ΜΟΝΟ δουλειές που κρατά αυτή η καρτέλα, αποδίδει το ΣΤΙΓΜΙΟΤΥΠΟ
 * της δουλειάς (όχι την κίνηση που είναι φορτωμένη τώρα), και γράφει κάθε τελική κατάσταση fenced.
 */

import { useEffect, useRef, type MutableRefObject } from 'react';
import { VIDEO_ENCODING } from '@/config/media-constants';
import { estimateEncodedBytes } from '@/lib/media/video-encoding';
import { useRenderQueueStore, withActiveRenderJob, type JobRecord } from './RenderQueueStore';
import { BimAnimationsService, type UpdateRenderJobInput } from '../services/bim-animations.service';
import { detectSupportedCodec, exportAnimationMP4 } from './MP4Exporter';
import { buildWaypointPath } from './core/WaypointPathBuilder';
import { serializeCheckpoint } from './render-checkpoint';
import { endLease, leaseTokenOfJob } from './render-job-lease';
import { useRenderQueueSync } from './render-queue-sync';
import { publishRenderAsProjectFile, type RenderUploader } from './render-project-file';
import type { ThreeJsSceneManager } from '../scene/ThreeJsSceneManager';
import { animationConfigOf, type AnimationCodec, type AnimationConfig } from './animation-types';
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
  useRenderQueueSync({ companyId: ctx.companyId, projectId: ctx.projectId, userId: ctx.userId });

  useEffect(() => {
    const tryClaim = (): void => {
      if (inFlightRef.current) return;
      const state = useRenderQueueStore.getState();
      if (state.activeJobId !== null) return;
      // ADR-957 §3.11 — ΜΟΝΟ δική μας κράτηση: ξένη/ορφανή δουλειά δεν ξεκινά ποτέ μόνη της.
      const next = state.jobs.find((j) => j.status === 'queued' && j.lease === 'mine');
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
      (s) => `${s.activeJobId ?? ''}|${s.jobs.length}|${s.jobs.map((j) => `${j.status}:${j.lease}`).join(',')}`,
      () => tryClaim(),
    );
    return () => { unsub(); };
  }, []);
}

// ---------------------------------------------------------------------------
// Job lifecycle
// ---------------------------------------------------------------------------

/** Η δουλειά και η κράτησή της — ό,τι χρειάζεται κάθε fenced εγγραφή (ADR-957 §3.11). */
interface LeasedJob {
  readonly jobId: string;
  readonly animationId: string;
  readonly animationName: string;
  readonly leaseToken: string;
}

/** Ό,τι χρειάζεται μια δουλειά που πήρε τη θέση — λύνεται ΜΙΑ φορά, πριν τη μίσθωση (ADR-957 §3.8). */
interface RenderRun extends LeasedJob {
  readonly record: JobRecord;
  /** Ο ref, όχι η σκηνή: διαβάζεται τη στιγμή της κωδικοποίησης, μετά τις αναμονές. */
  readonly managerRef: MutableRefObject<ThreeJsSceneManager | null>;
  readonly companyId: string;
  readonly projectId: string;
  readonly uploader: RenderUploader;
  /** ADR-957 §3.11 — το στιγμιότυπο της δουλειάς, όχι το `AnimationStore`. */
  readonly config: AnimationConfig;
  readonly callbacks?: QueueProcessorCallbacks;
}

async function processJob(
  jobId: string,
  ctxRef: MutableRefObject<QueueProcessorContext>,
): Promise<void> {
  const record = useRenderQueueStore.getState().jobs.find((j) => j.jobId === jobId);
  if (!record) return;
  const run = await preflightJob(record, ctxRef.current);
  if (!run) return;
  // ADR-957 §3.8 — η ενεργή δουλειά είναι ΜΙΣΘΩΣΗ: καμία έξοδος του σώματος δεν παρακάμπτει την απελευθέρωση.
  await withActiveRenderJob(jobId, (signal) => runClaimedJob(run, signal));
}

/** ΠΡΙΝ τη μίσθωση: δουλειά που δεν μπορεί να ξεκινήσει αποτυγχάνει χωρίς να πιάσει τη θέση ούτε να σιγάσει μετρήσεις. */
async function preflightJob(record: JobRecord, ctx: QueueProcessorContext): Promise<RenderRun | null> {
  const leaseToken = leaseTokenOfJob(record.jobId);
  if (leaseToken === null) {
    useRenderQueueStore.getState().setJobLease(record.jobId, 'none');
    return null;
  }
  const job: LeasedJob = { jobId: record.jobId, animationId: record.animationId, animationName: record.animationName, leaseToken };
  const { managerRef, companyId, projectId, userId, userName, callbacks } = ctx;
  if (!managerRef.current || !companyId || !projectId || !userId) {
    // ADR-957 §3.4 — ένας κωδικός ανά αιτία: «λείπει κάτι» δεν λέει ΤΙ να διορθώσει ο χρήστης.
    // Χρήστης και εταιρεία έρχονται από τον ΙΔΙΟ λογαριασμό ⇒ χωρίς χρήστη ο κλάδος είναι `company-missing`.
    const hasAccount = Boolean(companyId) && Boolean(userId);
    finalizeFailed(job, missingContextCode(managerRef.current !== null, hasAccount), callbacks);
    return null;
  }
  let config: AnimationConfig | null;
  try {
    config = await resolveRenderConfig(record);
  } catch (err) {
    finalizeFailed(job, toRenderFailureCode(err), callbacks, err);
    return null;
  }
  if (!config || config.waypoints.length < 2) {
    finalizeFailed(job, 'no-waypoints', callbacks);
    return null;
  }
  const uploader: RenderUploader = { userId, displayName: userName };
  return { ...job, record, managerRef, companyId, projectId, uploader, config, callbacks };
}

/**
 * ADR-957 §3.11 — ΤΙ αποδίδεται: το στιγμιότυπο της δουλειάς (DaVinci/AME). Δουλειά πριν από το στιγμιότυπο ⇒
 * η κίνηση όπως είναι αποθηκευμένη τώρα — ποτέ η κίνηση που τυχαίνει να είναι φορτωμένη στην οθόνη.
 */
async function resolveRenderConfig(record: JobRecord): Promise<AnimationConfig | null> {
  const job = await BimAnimationsService.getRenderJob(record.animationId, record.jobId);
  if (job?.spec) return job.spec.config;
  const animation = await BimAnimationsService.getAnimation(record.animationId);
  return animation ? animationConfigOf(animation) : null;
}

/** Το σώμα της μίσθωσης: απόδοση → αρχείο του έργου → «done». Κάθε αποτυχία καταλήγει σε ΕΝΑ σημείο. */
async function runClaimedJob(run: RenderRun, signal: AbortSignal): Promise<void> {
  const { record, callbacks } = run;
  try {
    if (!(await startRendering(run))) return;
    callbacks?.onRenderStarted?.(record.animationName);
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
      handleCancelledResumable(run, callbacks);
      return;
    }
    finalizeFailed(run, toRenderFailureCode(err), callbacks, err);
  }
}

/**
 * ADR-957 §3.11 — `rendering` γράφεται FENCED πριν το πρώτο καρέ. `false` = η κράτηση χάθηκε (θερίστηκε, ή την
 * πήρε άλλη καρτέλα): δεν αποδίδουμε — η ουρά θα δείξει ό,τι λέει το Firestore. Η απόδοση ξεκινά ΠΑΝΤΑ από το
 * καρέ 0: τα κωδικοποιημένα καρέ μιας διακοπής ζουν μόνο στη μνήμη, άρα «συνέχεια» = βίντεο χωρίς αρχή.
 */
async function startRendering(run: RenderRun): Promise<boolean> {
  const held = await BimAnimationsService.updateRenderJobFenced(run.animationId, run.jobId, run.leaseToken, {
    status: 'rendering',
    progress: 0,
    lastSampleCount: 0,
  });
  const queue = useRenderQueueStore.getState();
  if (!held) {
    endLease(run.leaseToken);
    queue.setJobLease(run.jobId, 'none');
    return false;
  }
  queue.setJobProgress(run.jobId, 0, 0);
  queue.setJobStatus(run.jobId, 'rendering');
  return true;
}

/** Το αποτέλεσμα της απόδοσης: τα bytes **και** ο codec με τον οποίο γράφτηκαν (ADR-957 §3.9). */
interface RenderedVideo {
  readonly blob: Blob;
  readonly codec: AnimationCodec;
}

/** Codec → καρέ → ταβάνι → κωδικοποίηση (πάντα από το καρέ 0). `null` = η αποτυχία έχει ήδη δηλωθεί. */
async function renderBlob(run: RenderRun, signal: AbortSignal): Promise<RenderedVideo | null> {
  const { config, callbacks } = run;
  // ADR-957 Μ3 — probe the geometry that is actually rendered, not a fixed 1080p.
  const codec = await detectSupportedCodec({ width: DEFAULT_RENDER_WIDTH, height: DEFAULT_RENDER_HEIGHT, fps: config.fps });
  const frames = buildWaypointPath(config.waypoints, config);
  if (frames.length === 0) {
    finalizeFailed(run, 'no-frames', callbacks);
    return null;
  }
  // ADR-957 §3.7 — κρίνεται ΠΡΙΝ ξεκινήσουν λεπτά απόδοσης: ο ρυθμός bit είναι σταθερός, άρα το μέγεθος γνωστό.
  if (exceedsProjectVideoCeiling(estimateEncodedBytes({ frameCount: frames.length, fps: config.fps }))) {
    throw new RenderPublishError('output-too-large');
  }
  const manager = run.managerRef.current;
  if (!manager) {
    finalizeFailed(run, 'viewport-missing', callbacks);
    return null;
  }
  const blob = await exportAnimationMP4({
    scene: manager.scene,
    frames,
    fps: config.fps,
    width: DEFAULT_RENDER_WIDTH,
    height: DEFAULT_RENDER_HEIGHT,
    codec,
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
  useRenderQueueStore.getState().setJobStatus(run.jobId, 'done', { fileId, codec });
  await persistFinalState(run, { status: 'done', progress: 100, outputAssetId: fileId, codec });
  run.callbacks?.onRenderCompleted?.(run.record.animationName, fileId);
}

/**
 * ADR-957 §3.11 — η τελική κατάσταση γράφεται FENCED, και ΜΕΤΑ λήγει η κράτηση: αν έληγε πρώτα, ένας
 * παρατηρητής θα έβλεπε «νεκρό κάτοχο» πάνω σε έγγραφο που ακόμη λέει `rendering`.
 */
async function persistFinalState(job: LeasedJob, patch: UpdateRenderJobInput): Promise<void> {
  try {
    const held = await BimAnimationsService.updateRenderJobFenced(job.animationId, job.jobId, job.leaseToken, patch);
    if (!held) logger.warn('render lease lost before final state', { jobId: job.jobId, status: patch.status });
  } catch (err) {
    logger.error('render final state not persisted', {
      jobId: job.jobId,
      status: patch.status,
      reason: err instanceof Error ? err.message : String(err),
    });
  } finally {
    endLease(job.leaseToken);
    useRenderQueueStore.getState().setJobLease(job.jobId, 'none');
  }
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

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function handleCancelledResumable(job: LeasedJob, callbacks?: QueueProcessorCallbacks): void {
  const queue = useRenderQueueStore.getState();
  const record = queue.jobs.find((j) => j.jobId === job.jobId);
  // Αφαιρέθηκε ενώ αποδιδόταν: το έγγραφο σβήνεται από την ίδια εντολή — μένει μόνο να λήξει η κράτηση.
  if (!record) {
    void persistFinalState(job, { status: 'cancelled-resumable' });
    return;
  }
  const checkpoint = serializeCheckpoint({ lastFrameIndex: record.currentFrame, lastWaypointIndex: 0 });
  queue.setJobStatus(job.jobId, 'cancelled-resumable');
  void persistFinalState(job, { status: 'cancelled-resumable', ...checkpoint });
  callbacks?.onRenderCancelled?.(job.animationName);
}

/** Stores the failure CODE (translated by the UI); the raw cause goes to the log only. */
function finalizeFailed(
  job: LeasedJob,
  code: RenderFailureCode,
  callbacks?: QueueProcessorCallbacks,
  cause?: unknown,
): void {
  const { jobId, animationName } = job;
  if (cause !== undefined) {
    const root = cause instanceof Error && cause.cause !== undefined ? cause.cause : cause;
    logger.error('render job failed', {
      jobId,
      code,
      reason: root instanceof Error ? root.message : String(root),
    });
  }
  useRenderQueueStore.getState().setJobStatus(jobId, 'failed', { errorMessage: code });
  // ADR-957 §3.11 — στο Firestore κι αυτό: αλλιώς η δουλειά έμενε `rendering` για πάντα μετά το reload.
  void persistFinalState(job, { status: 'failed', errorMessage: code });
  callbacks?.onRenderFailed?.(animationName, code);
}
