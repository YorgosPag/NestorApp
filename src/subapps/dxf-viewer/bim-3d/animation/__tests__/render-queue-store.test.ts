/**
 * ADR-366 §C.1.c — RenderQueueStore FSM + selectors tests.
 */

import {
  getAbortSignal,
  registerAbortController,
  releaseAbortController,
  selectActiveJob,
  selectAllJobs,
  selectAnyJobs,
  selectCompletedJobs,
  selectFailedJobs,
  selectJobById,
  selectNextQueuedJob,
  selectQueuedJobs,
  useRenderQueueStore,
  withActiveRenderJob,
} from '../RenderQueueStore';
import type { RenderJobDoc } from '../animation-types';
import type { LeaseVerdict } from '../render-job-lease';
import { generateFileId } from '@/services/enterprise-id.service';
import { isOfflineRenderActive } from '../../performance/offline-render-probe';
import type { Timestamp } from 'firebase/firestore';

const TS = { seconds: 0, nanoseconds: 0, toMillis: () => 0 } as unknown as Timestamp;

function freshStore(): void {
  useRenderQueueStore.getState().reset();
}

function enqueueFixture(jobId = 'rnj_bim_test1'): void {
  useRenderQueueStore.getState().enqueue({
    jobId,
    animationId: 'anm_bim_test',
    animationName: 'Untitled 14:30',
    totalFrames: 240,
  });
}

describe('RenderQueueStore — enqueue', () => {
  beforeEach(freshStore);

  it('starts with empty jobs + no active job', () => {
    const s = useRenderQueueStore.getState();
    expect(s.jobs).toHaveLength(0);
    expect(s.activeJobId).toBeNull();
    expect(selectAnyJobs(s)).toBe(false);
  });

  it('appends a queued job', () => {
    enqueueFixture();
    const s = useRenderQueueStore.getState();
    expect(s.jobs).toHaveLength(1);
    expect(s.jobs[0]!.status).toBe('queued');
    expect(s.jobs[0]!.progress).toBe(0);
    expect(s.jobs[0]!.currentFrame).toBe(0);
    expect(s.jobs[0]!.totalFrames).toBe(240);
    expect(selectAnyJobs(s)).toBe(true);
  });

  it('is idempotent for duplicate jobId', () => {
    enqueueFixture();
    enqueueFixture();
    expect(useRenderQueueStore.getState().jobs).toHaveLength(1);
  });

  it('preserves FIFO order', () => {
    enqueueFixture('rnj_a');
    enqueueFixture('rnj_b');
    enqueueFixture('rnj_c');
    const ids = useRenderQueueStore.getState().jobs.map((j) => j.jobId);
    expect(ids).toEqual(['rnj_a', 'rnj_b', 'rnj_c']);
  });
});

describe('RenderQueueStore — FSM transitions', () => {
  beforeEach(freshStore);

  it('queued → rendering sets startedAt timestamp', () => {
    enqueueFixture();
    const before = Date.now();
    useRenderQueueStore.getState().setJobStatus('rnj_bim_test1', 'rendering');
    const job = selectJobById('rnj_bim_test1')(useRenderQueueStore.getState());
    expect(job?.status).toBe('rendering');
    expect(job?.startedAt).toBeGreaterThanOrEqual(before);
  });

  it('progress updates clamp to [0,100]', () => {
    enqueueFixture();
    const api = useRenderQueueStore.getState();
    api.setJobProgress('rnj_bim_test1', 120, 105);
    const job = selectJobById('rnj_bim_test1')(useRenderQueueStore.getState());
    expect(job?.progress).toBe(100);
    expect(job?.currentFrame).toBe(120);

    api.setJobProgress('rnj_bim_test1', -3, -10);
    const job2 = selectJobById('rnj_bim_test1')(useRenderQueueStore.getState());
    expect(job2?.progress).toBe(0);
    expect(job2?.currentFrame).toBe(0);
  });

  it('cancel flips status to cancelled-resumable + clears active', () => {
    enqueueFixture();
    const api = useRenderQueueStore.getState();
    api.setActiveJob('rnj_bim_test1');
    api.setJobStatus('rnj_bim_test1', 'rendering');
    api.cancel('rnj_bim_test1');
    const s = useRenderQueueStore.getState();
    expect(selectJobById('rnj_bim_test1')(s)?.status).toBe('cancelled-resumable');
    expect(s.activeJobId).toBeNull();
  });

  it('cancel calls abort() on the registered controller', () => {
    enqueueFixture();
    const ac = new AbortController();
    registerAbortController('rnj_bim_test1', ac);
    useRenderQueueStore.getState().cancel('rnj_bim_test1');
    expect(ac.signal.aborted).toBe(true);
  });

  it('retry re-queues a failed job + clears error', () => {
    enqueueFixture();
    const api = useRenderQueueStore.getState();
    api.setJobStatus('rnj_bim_test1', 'failed', { errorMessage: 'boom' });
    api.retry('rnj_bim_test1');
    const job = selectJobById('rnj_bim_test1')(useRenderQueueStore.getState());
    expect(job?.status).toBe('queued');
    expect(job?.errorMessage).toBeNull();
  });

  it('setJobStatus done stores the project fileId (ADR-957 §3.7)', () => {
    enqueueFixture();
    expect(selectJobById('rnj_bim_test1')(useRenderQueueStore.getState())?.fileId).toBeNull();
    useRenderQueueStore.getState().setJobStatus('rnj_bim_test1', 'done', { fileId: 'file_render_1' });
    const job = selectJobById('rnj_bim_test1')(useRenderQueueStore.getState());
    expect(job?.status).toBe('done');
    expect(job?.fileId).toBe('file_render_1');
  });
});

describe('RenderQueueStore — selectors', () => {
  beforeEach(freshStore);

  it('selectNextQueuedJob returns first queued when idle, null when active', () => {
    enqueueFixture('rnj_a');
    enqueueFixture('rnj_b');
    const api = useRenderQueueStore.getState();
    expect(selectNextQueuedJob(useRenderQueueStore.getState())?.jobId).toBe('rnj_a');
    api.setActiveJob('rnj_a');
    expect(selectNextQueuedJob(useRenderQueueStore.getState())).toBeNull();
  });

  it('selectQueuedJobs + selectCompletedJobs + selectFailedJobs partition correctly', () => {
    enqueueFixture('rnj_a');
    enqueueFixture('rnj_b');
    enqueueFixture('rnj_c');
    enqueueFixture('rnj_d');
    const api = useRenderQueueStore.getState();
    api.setJobStatus('rnj_b', 'done');
    api.setJobStatus('rnj_c', 'failed', { errorMessage: 'e' });
    api.setJobStatus('rnj_d', 'cancelled-resumable');
    const s = useRenderQueueStore.getState();
    expect(selectQueuedJobs(s).map((j) => j.jobId)).toEqual(['rnj_a']);
    expect(selectCompletedJobs(s).map((j) => j.jobId)).toEqual(['rnj_b']);
    expect(selectFailedJobs(s).map((j) => j.jobId)).toEqual(['rnj_c', 'rnj_d']);
    expect(selectAllJobs(s)).toHaveLength(4);
  });

  it('selectActiveJob returns null when no active id', () => {
    enqueueFixture();
    expect(selectActiveJob(useRenderQueueStore.getState())).toBeNull();
  });
});

describe('RenderQueueStore — hydrateFromFirestore (ADR-957 §3.11)', () => {
  beforeEach(freshStore);

  function makeDoc(partial: Partial<RenderJobDoc>): RenderJobDoc {
    return {
      id: 'rnj_bim_test1',
      animationId: 'anm_bim_test',
      companyId: 'co_test',
      status: 'done',
      progress: 100,
      createdAt: TS,
      updatedAt: TS,
      ...partial,
    };
  }

  function hydrate(docs: RenderJobDoc[], verdicts: ReadonlyMap<string, LeaseVerdict> = new Map()): void {
    useRenderQueueStore.getState().hydrateFromFirestore({ docs, verdicts, animations: new Map() });
  }

  it('hydrates an empty store from Firestore docs (reload) — nobody holds them', () => {
    hydrate([makeDoc({ id: 'rnj_a', status: 'failed', progress: 40 }), makeDoc({ id: 'rnj_b' })]);
    const jobs = useRenderQueueStore.getState().jobs;
    expect(jobs.map((j) => [j.jobId, j.status, j.lease])).toEqual([
      ['rnj_a', 'failed', 'none'],
      ['rnj_b', 'done', 'none'],
    ]);
  });

  it('equality guard skips identical hydration (same reference)', () => {
    hydrate([makeDoc({})]);
    const before = useRenderQueueStore.getState().jobs;
    hydrate([makeDoc({})]);
    expect(useRenderQueueStore.getState().jobs).toBe(before);
  });

  it('a job held by THIS tab stays the local authority (progress per frame, fileId)', () => {
    enqueueFixture();
    useRenderQueueStore.getState().setJobStatus('rnj_bim_test1', 'rendering');
    useRenderQueueStore.getState().setJobProgress('rnj_bim_test1', 120, 50);
    hydrate([makeDoc({ status: 'rendering', progress: 10, lastSampleCount: 24 })], new Map([['rnj_bim_test1', 'mine']]));
    const job = selectJobById('rnj_bim_test1')(useRenderQueueStore.getState());
    expect([job?.currentFrame, job?.progress, job?.lease]).toEqual([120, 50, 'mine']);
  });

  it('⚠️ a legacy outputAssetId (Storage path) is NEVER taken as a fileId', () => {
    hydrate([makeDoc({ id: 'rnj_old', outputAssetId: 'companies/co1/bim_animations/a/renders/x.mp4' })]);
    expect(selectJobById('rnj_old')(useRenderQueueStore.getState())?.fileId).toBeNull();
  });

  it('a FileRecord id in outputAssetId becomes the fileId (download after reload)', () => {
    const fileId = generateFileId();
    hydrate([makeDoc({ id: 'rnj_new', outputAssetId: fileId })]);
    expect(selectJobById('rnj_new')(useRenderQueueStore.getState())?.fileId).toBe(fileId);
  });

  // ADR-957 §3.9 (Μ10) — ο codec είναι PERSISTED: η σημείωση συμβατότητας επιβιώνει την επαναφόρτωση.
  it('the codec arrives from Firestore into an empty store (reload)', () => {
    hydrate([makeDoc({ id: 'rnj_vp9', codec: 'vp9' })]);
    expect(selectJobById('rnj_vp9')(useRenderQueueStore.getState())?.codec).toBe('vp9');
  });

  it('a job without a persisted codec stays «unknown» (null), never H.264 by default', () => {
    hydrate([makeDoc({ id: 'rnj_legacy' })]);
    expect(selectJobById('rnj_legacy')(useRenderQueueStore.getState())?.codec).toBeNull();
  });

  it('once this tab releases the job, the Firestore codec is NOT swallowed by the equality guard', () => {
    enqueueFixture();
    useRenderQueueStore.getState().setJobStatus('rnj_bim_test1', 'done');
    useRenderQueueStore.getState().setJobLease('rnj_bim_test1', 'none');
    hydrate([makeDoc({ codec: 'vp9' })]);
    expect(selectJobById('rnj_bim_test1')(useRenderQueueStore.getState())?.codec).toBe('vp9');
  });

  it('enqueue upgrades a job whose Firestore snapshot arrived FIRST to «mine»', () => {
    hydrate([makeDoc({ status: 'queued', progress: 0 })], new Map([['rnj_bim_test1', 'mine']]));
    expect(selectJobById('rnj_bim_test1')(useRenderQueueStore.getState())?.lease).toBe('none');
    enqueueFixture();
    expect(selectJobById('rnj_bim_test1')(useRenderQueueStore.getState())?.lease).toBe('mine');
  });

  it('leaving the project keeps ONLY the jobs this tab holds', () => {
    enqueueFixture('rnj_mine');
    hydrate([makeDoc({ id: 'rnj_other' })]);
    hydrate([]);
    expect(useRenderQueueStore.getState().jobs.map((j) => j.jobId)).toEqual(['rnj_mine']);
  });
});

describe('RenderQueueStore — codec of the render (ADR-957 §3.9)', () => {
  beforeEach(freshStore);

  it('a new job has no codec until it is rendered', () => {
    enqueueFixture();
    expect(selectJobById('rnj_bim_test1')(useRenderQueueStore.getState())?.codec).toBeNull();
  });

  it('«done» carries the codec', () => {
    enqueueFixture();
    useRenderQueueStore.getState().setJobStatus('rnj_bim_test1', 'done', { fileId: 'file_x', codec: 'vp9' });
    expect(selectJobById('rnj_bim_test1')(useRenderQueueStore.getState())?.codec).toBe('vp9');
  });

  it('retry forgets the codec — the next render detects again', () => {
    enqueueFixture();
    useRenderQueueStore.getState().setJobStatus('rnj_bim_test1', 'done', { codec: 'vp9' });
    useRenderQueueStore.getState().retry('rnj_bim_test1');
    expect(selectJobById('rnj_bim_test1')(useRenderQueueStore.getState())?.codec).toBeNull();
  });
});

describe('RenderQueueStore — abort controller registry', () => {
  beforeEach(() => {
    freshStore();
    releaseAbortController('rnj_bim_test1');
  });

  it('register + retrieve signal', () => {
    const ac = new AbortController();
    registerAbortController('rnj_bim_test1', ac);
    expect(getAbortSignal('rnj_bim_test1')).toBe(ac.signal);
  });

  it('release removes from registry', () => {
    const ac = new AbortController();
    registerAbortController('rnj_bim_test1', ac);
    releaseAbortController('rnj_bim_test1');
    expect(getAbortSignal('rnj_bim_test1')).toBeNull();
  });
});

describe('RenderQueueStore — offline render probe (ADR-957 §3.6)', () => {
  beforeEach(freshStore);

  it('answers «rendering» exactly while a job is active', () => {
    expect(isOfflineRenderActive()).toBe(false);
    enqueueFixture();
    useRenderQueueStore.getState().setActiveJob('rnj_bim_test1');
    expect(isOfflineRenderActive()).toBe(true);
    useRenderQueueStore.getState().setActiveJob(null);
    expect(isOfflineRenderActive()).toBe(false);
  });
});

describe('RenderQueueStore — active-job lease (ADR-957 §3.8)', () => {
  beforeEach(() => {
    freshStore();
    releaseAbortController('rnj_bim_test1');
  });

  it('holds the slot + controller exactly while the work runs', async () => {
    enqueueFixture();
    let seenSignal: AbortSignal | null = null;
    await withActiveRenderJob('rnj_bim_test1', async (signal) => {
      expect(useRenderQueueStore.getState().activeJobId).toBe('rnj_bim_test1');
      expect(isOfflineRenderActive()).toBe(true);
      expect(getAbortSignal('rnj_bim_test1')).toBe(signal);
      seenSignal = signal;
    });
    expect(seenSignal).not.toBeNull();
    expect(useRenderQueueStore.getState().activeJobId).toBeNull();
    expect(getAbortSignal('rnj_bim_test1')).toBeNull();
    expect(isOfflineRenderActive()).toBe(false);
  });

  it('⚠️ releases on an EARLY RETURN — the codec / no-frames exits that froze the queue', async () => {
    enqueueFixture();
    const result = await withActiveRenderJob('rnj_bim_test1', async () => {
      useRenderQueueStore.getState().setJobStatus('rnj_bim_test1', 'failed', { errorMessage: 'no-frames' });
      return 'returned-early';
    });
    expect(result).toBe('returned-early');
    expect(useRenderQueueStore.getState().activeJobId).toBeNull();
    expect(selectNextQueuedJob(useRenderQueueStore.getState())).toBeNull();
    enqueueFixture('rnj_bim_test2');
    expect(selectNextQueuedJob(useRenderQueueStore.getState())?.jobId).toBe('rnj_bim_test2');
  });

  it('releases on a THROW and rethrows the same error', async () => {
    enqueueFixture();
    const boom = new Error('codec probe failed');
    await expect(
      withActiveRenderJob('rnj_bim_test1', async () => { throw boom; }),
    ).rejects.toBe(boom);
    expect(useRenderQueueStore.getState().activeJobId).toBeNull();
    expect(getAbortSignal('rnj_bim_test1')).toBeNull();
  });

  it('cancel() aborts the lease signal', async () => {
    enqueueFixture();
    await withActiveRenderJob('rnj_bim_test1', async (signal) => {
      useRenderQueueStore.getState().cancel('rnj_bim_test1');
      expect(signal.aborted).toBe(true);
    });
    expect(useRenderQueueStore.getState().activeJobId).toBeNull();
  });

  it('compare-and-release: never clears a slot another job now holds', async () => {
    enqueueFixture();
    enqueueFixture('rnj_bim_test2');
    await withActiveRenderJob('rnj_bim_test1', async () => {
      useRenderQueueStore.getState().setActiveJob('rnj_bim_test2');
    });
    expect(useRenderQueueStore.getState().activeJobId).toBe('rnj_bim_test2');
  });
});
