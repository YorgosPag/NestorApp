'use client';

/**
 * ADR-366 Phase 9 / C.1.c — RenderQueueStore (Zustand SSoT).
 *
 * In-session FIFO queue for MP4 render jobs. Concurrent limit = 1 (GPU bound).
 * Sources of truth:
 *  - `jobs`         : insertion-ordered list (FIFO; newest at end)
 *  - `activeJobId`  : jobId currently rendering (null when idle)
 *
 * Non-serializable per-job state (AbortControllers) lives in a module-scope
 * Map — never inside the Zustand state. The processor wires the controller
 * into the encoder loop; cancel() flips status + signals abort.
 *
 * Firestore hydration (`hydrateFromFirestore`) keeps the local snapshot in
 * sync with persisted RenderJobDoc shape so cross-tab visibility eventually
 * reflects the same queue — runtime-only fields (fileId, startedAt) are
 * preserved across updates.
 */

import { create } from 'zustand';
import { devtools, subscribeWithSelector } from 'zustand/middleware';
import type { AnimationCodec, RenderJobDoc, RenderJobStatus } from './animation-types';
import { setOfflineRenderProbe } from '../performance/offline-render-probe';

export interface JobRecord {
  readonly jobId: string;
  readonly animationId: string;
  readonly animationName: string;
  readonly status: RenderJobStatus;
  readonly progress: number;
  readonly totalFrames: number;
  readonly currentFrame: number;
  readonly startedAt: number | null;
  /** Το `FileRecord` του έργου που έγινε η απόδοση (ADR-957 §3.7) — η λήψη περνά από `?fileId=`. */
  readonly fileId: string | null;
  /**
   * ADR-957 §3.9 (Μ10) — ο codec της απόδοσης. **Persisted** (`RenderJobDoc.codec`), όχι runtime: η σημείωση
   * συμβατότητας πρέπει να επιβιώνει την επαναφόρτωση. `null` = δεν ξέρουμε (δεν αποδόθηκε ακόμη · παλιά δουλειά).
   */
  readonly codec: AnimationCodec | null;
  readonly errorMessage: string | null;
}

export type EnqueueInput = Pick<
  JobRecord,
  'jobId' | 'animationId' | 'animationName' | 'totalFrames'
>;

export type StatusExtras = {
  readonly errorMessage?: string;
  readonly fileId?: string;
  readonly codec?: AnimationCodec;
};

interface RenderQueueState {
  readonly jobs: ReadonlyArray<JobRecord>;
  readonly activeJobId: string | null;
}

interface RenderQueueActions {
  enqueue(input: EnqueueInput): void;
  setJobProgress(jobId: string, currentFrame: number, progress: number): void;
  setJobStatus(jobId: string, status: RenderJobStatus, extras?: StatusExtras): void;
  setActiveJob(jobId: string | null): void;
  cancel(jobId: string): void;
  retry(jobId: string): void;
  removeJob(jobId: string): void;
  clearCompleted(): void;
  hydrateFromFirestore(jobs: ReadonlyArray<RenderJobDoc>): void;
  reset(): void;
}

type RenderQueueStore = RenderQueueState & RenderQueueActions;

// ---------------------------------------------------------------------------
// Module-scope AbortControllers — non-serializable, never in Zustand state.
// ---------------------------------------------------------------------------

const abortControllers = new Map<string, AbortController>();

export function registerAbortController(jobId: string, ac: AbortController): void {
  abortControllers.set(jobId, ac);
}

export function releaseAbortController(jobId: string): void {
  abortControllers.delete(jobId);
}

export function getAbortSignal(jobId: string): AbortSignal | null {
  return abortControllers.get(jobId)?.signal ?? null;
}

function abortJob(jobId: string): void {
  const ac = abortControllers.get(jobId);
  if (ac && !ac.signal.aborted) ac.abort();
}

// ---------------------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------------------

export const selectAllJobs = (s: RenderQueueStore): ReadonlyArray<JobRecord> => s.jobs;

export const selectAnyJobs = (s: RenderQueueStore): boolean => s.jobs.length > 0;

export const selectActiveJob = (s: RenderQueueStore): JobRecord | null => {
  if (s.activeJobId === null) return null;
  return s.jobs.find((j) => j.jobId === s.activeJobId) ?? null;
};

export const selectQueuedJobs = (s: RenderQueueStore): ReadonlyArray<JobRecord> =>
  s.jobs.filter((j) => j.status === 'queued');

export const selectCompletedJobs = (s: RenderQueueStore): ReadonlyArray<JobRecord> =>
  s.jobs.filter((j) => j.status === 'done');

export const selectFailedJobs = (s: RenderQueueStore): ReadonlyArray<JobRecord> =>
  s.jobs.filter((j) => j.status === 'failed' || j.status === 'cancelled-resumable');

export const selectNextQueuedJob = (s: RenderQueueStore): JobRecord | null => {
  if (s.activeJobId !== null) return null;
  return s.jobs.find((j) => j.status === 'queued') ?? null;
};

export function selectJobById(jobId: string): (s: RenderQueueStore) => JobRecord | undefined {
  return (s) => s.jobs.find((j) => j.jobId === jobId);
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

const initialState: RenderQueueState = {
  jobs: [],
  activeJobId: null,
};

function makeJobRecord(input: EnqueueInput): JobRecord {
  return {
    jobId: input.jobId,
    animationId: input.animationId,
    animationName: input.animationName,
    status: 'queued',
    progress: 0,
    totalFrames: input.totalFrames,
    currentFrame: 0,
    startedAt: null,
    fileId: null,
    codec: null,
    errorMessage: null,
  };
}

type MutableJobPatch = { -readonly [K in keyof JobRecord]?: JobRecord[K] };

function patchJob(
  jobs: ReadonlyArray<JobRecord>,
  jobId: string,
  patch: MutableJobPatch,
): ReadonlyArray<JobRecord> {
  let changed = false;
  const next = jobs.map((j) => {
    if (j.jobId !== jobId) return j;
    changed = true;
    return { ...j, ...patch };
  });
  return changed ? next : jobs;
}

export const useRenderQueueStore = create<RenderQueueStore>()(
  devtools(
    subscribeWithSelector((set, get) => ({
      ...initialState,

      enqueue: (input) =>
        set((s) => {
          const existing = s.jobs.find((j) => j.jobId === input.jobId);
          if (existing) return s;
          return { ...s, jobs: [...s.jobs, makeJobRecord(input)] };
        }),

      setJobProgress: (jobId, currentFrame, progress) =>
        set((s) => ({
          ...s,
          jobs: patchJob(s.jobs, jobId, {
            currentFrame: Math.max(0, Math.floor(currentFrame)),
            progress: Math.max(0, Math.min(100, progress)),
          }),
        })),

      setJobStatus: (jobId, status, extras) =>
        set((s) => {
          const patch: { -readonly [K in keyof JobRecord]?: JobRecord[K] } = { status };
          if (status === 'rendering' && !s.jobs.find((j) => j.jobId === jobId)?.startedAt) {
            patch.startedAt = Date.now();
          }
          if (extras?.errorMessage !== undefined) patch.errorMessage = extras.errorMessage;
          if (extras?.fileId !== undefined) patch.fileId = extras.fileId;
          if (extras?.codec !== undefined) patch.codec = extras.codec;
          return { ...s, jobs: patchJob(s.jobs, jobId, patch) };
        }),

      setActiveJob: (jobId) => set((s) => ({ ...s, activeJobId: jobId })),

      cancel: (jobId) => {
        abortJob(jobId);
        set((s) => ({
          ...s,
          jobs: patchJob(s.jobs, jobId, { status: 'cancelled-resumable' }),
          activeJobId: s.activeJobId === jobId ? null : s.activeJobId,
        }));
      },

      retry: (jobId) => {
        releaseAbortController(jobId);
        set((s) => ({
          ...s,
          // Ο codec ανήκει στην απόδοση που έγινε· η επανάληψη ξανανιχνεύει (ADR-957 §3.9).
          jobs: patchJob(s.jobs, jobId, { status: 'queued', errorMessage: null, codec: null }),
        }));
      },

      removeJob: (jobId) => {
        releaseAbortController(jobId);
        set((s) => ({
          ...s,
          jobs: s.jobs.filter((j) => j.jobId !== jobId),
          activeJobId: s.activeJobId === jobId ? null : s.activeJobId,
        }));
      },

      clearCompleted: () => {
        const removable = get().jobs.filter(
          (j) => j.status === 'done' || j.status === 'failed' || j.status === 'cancelled',
        );
        for (const j of removable) releaseAbortController(j.jobId);
        const removableIds = new Set(removable.map((j) => j.jobId));
        set((s) => ({ ...s, jobs: s.jobs.filter((j) => !removableIds.has(j.jobId)) }));
      },

      hydrateFromFirestore: (docs) =>
        set((s) => {
          const sameShape =
            s.jobs.length === docs.length &&
            docs.every((d, i) => {
              const local = s.jobs[i];
              if (!local) return false;
              return (
                local.jobId === d.id &&
                local.status === d.status &&
                Math.round(local.progress) === Math.round(d.progress) &&
                (d.codec === undefined || local.codec === d.codec)
              );
            });
          if (sameShape) return s;

          const byId = new Map(s.jobs.map((j) => [j.jobId, j] as const));
          const nextJobs: JobRecord[] = docs.map((d) => {
            const existing = byId.get(d.id);
            return {
              jobId: d.id,
              animationId: d.animationId,
              animationName: existing?.animationName ?? d.id,
              status: d.status,
              progress: d.progress,
              totalFrames: existing?.totalFrames ?? 0,
              currentFrame: existing?.currentFrame ?? Math.floor(d.lastSampleCount ?? 0),
              startedAt: existing?.startedAt ?? null,
              // ⚠️ ΟΧΙ `d.outputAssetId`: πριν το ADR-957 §3.7 κρατούσε διαδρομή Storage, όχι `fileId`.
              fileId: existing?.fileId ?? null,
              // ADR-957 §3.9 — ο codec ΕΡΧΕΤΑΙ από το Firestore (persisted), αλλιώς η σημείωση χάνεται στο reload.
              codec: d.codec ?? existing?.codec ?? null,
              errorMessage: existing?.errorMessage ?? d.errorMessage ?? null,
            };
          });
          return { ...s, jobs: nextJobs };
        }),

      reset: () => {
        for (const j of get().jobs) abortJob(j.jobId);
        abortControllers.clear();
        set((s) => ({ ...s, jobs: [], activeJobId: null }));
      },
    })),
    { name: 'RenderQueueStore' }
  )
);

// ---------------------------------------------------------------------------
// Active-job lease (ADR-957 §3.8)
// ---------------------------------------------------------------------------

/**
 * ADR-957 §3.8 — **the ONE way to hold the active-job slot.** Claims `activeJobId`, registers the job's
 * `AbortController`, runs `work`, and releases BOTH in `finally` — on success, failure, abort, or ANY early
 * `return` inside `work`. The slot is what the processor's `tryClaim` waits on and what the §3.6 metric
 * silence reads, so a leaked slot stops the whole queue and mutes the HUD for the rest of the session
 * (the defect this replaces: two early exits between `setActiveJob(jobId)` and the `try` of `processJob`).
 *
 * Compare-and-release: `cancel` / `removeJob` / `reset` may already have cleared the slot, and it is
 * never this lease's business to clear a slot it no longer owns.
 */
export async function withActiveRenderJob<T>(
  jobId: string,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  registerAbortController(jobId, controller);
  useRenderQueueStore.getState().setActiveJob(jobId);
  try {
    return await work(controller.signal);
  } finally {
    releaseAbortController(jobId);
    const queue = useRenderQueueStore.getState();
    if (queue.activeJobId === jobId) queue.setActiveJob(null);
  }
}

// ADR-957 §3.6 — the queue owns the «offline render running» truth; the 3D
// PerformanceCollector suspends its measurements while it holds. Wired here so
// the performance module never imports the animation module.
setOfflineRenderProbe(() => useRenderQueueStore.getState().activeJobId !== null);
