/**
 * ADR-957 §3.11 — reconcileRenderQueue: η τοπική ουρά απέναντι στο Firestore.
 */

import type { Timestamp } from 'firebase/firestore';
import { reconcileRenderQueue, type RenderQueueSnapshot } from '../render-queue-reconcile';
import type { BimAnimationDoc, RenderJobDoc } from '../animation-types';
import type { LeaseVerdict } from '../render-job-lease';
import type { JobRecord } from '../RenderQueueStore';

function ts(ms: number): Timestamp {
  return { toMillis: () => ms } as unknown as Timestamp;
}

function makeDoc(partial: Partial<RenderJobDoc>): RenderJobDoc {
  return {
    id: 'rnj_1',
    animationId: 'anm_1',
    companyId: 'co_1',
    status: 'queued',
    progress: 0,
    createdAt: ts(1),
    updatedAt: ts(1),
    ...partial,
  };
}

function localJob(partial: Partial<JobRecord>): JobRecord {
  return {
    jobId: 'rnj_1',
    animationId: 'anm_1',
    animationName: 'Local',
    status: 'rendering',
    progress: 50,
    totalFrames: 100,
    currentFrame: 50,
    startedAt: 10,
    fileId: null,
    codec: null,
    errorMessage: null,
    lease: 'mine',
    ...partial,
  };
}

function snapshot(
  docs: RenderJobDoc[],
  verdicts: Array<[string, LeaseVerdict]> = [],
  animations: BimAnimationDoc[] = [],
): RenderQueueSnapshot {
  return { docs, verdicts: new Map(verdicts), animations: new Map(animations.map((a) => [a.id, a])) };
}

describe('reconcileRenderQueue — who holds the job', () => {
  it('a DEAD holder shows «interrupted» immediately and is never claimable', () => {
    const [job] = reconcileRenderQueue([], snapshot([makeDoc({ status: 'rendering' })], [['rnj_1', 'dead']]));
    expect([job?.status, job?.lease]).toEqual(['cancelled-resumable', 'none']);
  });

  it('a LIVE holder elsewhere is read-only, with the Firestore progress', () => {
    const doc = makeDoc({ status: 'rendering', progress: 30, lastSampleCount: 72 });
    const [job] = reconcileRenderQueue([], snapshot([doc], [['rnj_1', 'elsewhere']]));
    expect([job?.status, job?.lease, job?.currentFrame, job?.progress]).toEqual(['rendering', 'elsewhere', 72, 30]);
  });

  it('⚠️ a foreign queued job NEVER becomes «mine» from a snapshot (only enqueue/requeue grant it)', () => {
    const [job] = reconcileRenderQueue([], snapshot([makeDoc({})], [['rnj_1', 'mine']]));
    expect(job?.lease).toBe('none');
  });

  it('the job this tab holds wins over a slower snapshot (same object)', () => {
    const mine = localJob({});
    const [job] = reconcileRenderQueue([mine], snapshot([makeDoc({ status: 'queued', progress: 0 })], [['rnj_1', 'dead']]));
    expect(job).toBe(mine);
  });
});

describe('reconcileRenderQueue — content', () => {
  it('name and frames come from the spec snapshot', () => {
    const spec = { config: {} as never, animationName: 'Χωρίς όνομα 20:19', totalFrames: 60 };
    const [job] = reconcileRenderQueue([], snapshot([makeDoc({ status: 'done', spec })]));
    expect([job?.animationName, job?.totalFrames]).toEqual(['Χωρίς όνομα 20:19', 60]);
  });

  it('a legacy job (no spec) takes name and frames from its animation', () => {
    const animation = { id: 'anm_1', name: 'Κίνηση Α', durationSec: 2, fps: 30 } as BimAnimationDoc;
    const [job] = reconcileRenderQueue([], snapshot([makeDoc({ status: 'done' })], [], [animation]));
    expect([job?.animationName, job?.totalFrames]).toEqual(['Κίνηση Α', 60]);
  });

  it('orders by creation; a pending (null) createdAt goes last', () => {
    const docs = [
      makeDoc({ id: 'rnj_pending', createdAt: null as unknown as Timestamp }),
      makeDoc({ id: 'rnj_late', createdAt: ts(20) }),
      makeDoc({ id: 'rnj_early', createdAt: ts(5) }),
    ];
    expect(reconcileRenderQueue([], snapshot(docs)).map((j) => j.jobId)).toEqual(['rnj_early', 'rnj_late', 'rnj_pending']);
  });

  it('keeps a held job the snapshot has not reached yet; drops a released one deleted elsewhere', () => {
    const mine = localJob({ jobId: 'rnj_new' });
    const gone = localJob({ jobId: 'rnj_gone', lease: 'none', status: 'done' });
    expect(reconcileRenderQueue([gone, mine], snapshot([])).map((j) => j.jobId)).toEqual(['rnj_new']);
  });

  it('returns the SAME array when nothing changed (no re-render)', () => {
    const first = reconcileRenderQueue([], snapshot([makeDoc({ status: 'done' })]));
    expect(reconcileRenderQueue(first, snapshot([makeDoc({ status: 'done' })]))).toBe(first);
  });
});
