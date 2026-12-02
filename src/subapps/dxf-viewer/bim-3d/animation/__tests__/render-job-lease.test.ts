/**
 * ADR-957 §3.11 — render-job-lease: ποιος κρατά μια δουλειά απόδοσης, και ζει;
 */

import type { Timestamp } from 'firebase/firestore';
import type { RenderJobDoc } from '../animation-types';

jest.mock('@/services/session/EnterpriseSessionService', () => ({
  sessionService: { getCurrentSessionId: () => 'ses_this_browser' },
}));

import {
  bindLease,
  createHeartbeatObserver,
  endLease,
  heldLeaseTokens,
  leaseTokenOfJob,
  leaseVerdict,
  openLease,
  ownedLeases,
  type LivenessContext,
} from '../render-job-lease';

const TTL = 120000;

function ts(ms: number): Timestamp {
  return { toMillis: () => ms } as unknown as Timestamp;
}

function makeDoc(partial: Partial<RenderJobDoc>): RenderJobDoc {
  return {
    id: 'rnj_1',
    animationId: 'anm_1',
    companyId: 'co_1',
    status: 'rendering',
    progress: 0,
    leaseToken: 'tok_other',
    leaseDevice: 'ses_other_device',
    heartbeatAt: ts(1_000_000),
    createdAt: ts(0),
    updatedAt: ts(0),
    ...partial,
  };
}

function ctx(partial: Partial<LivenessContext> = {}): LivenessContext {
  return {
    myDevice: 'ses_this_browser',
    heldTokens: new Set<string>(),
    nowMs: 1_000_000,
    observer: createHeartbeatObserver(),
    ...partial,
  };
}

describe('leaseVerdict', () => {
  it('a finished job is held by nobody', () => {
    expect(leaseVerdict(makeDoc({ status: 'done' }), ctx())).toBe('none');
  });

  it('a queued/rendering job WITHOUT a lease (before §3.10) is dead — nobody can be rendering it', () => {
    expect(leaseVerdict(makeDoc({ leaseToken: undefined }), ctx())).toBe('dead');
  });

  it('a token this tab opened is «mine» — even before it is bound to a job', async () => {
    const lease = await openLease('uid_1');
    expect(leaseVerdict(makeDoc({ leaseToken: lease.token }), ctx())).toBe('mine');
    endLease(lease.token);
  });

  it('same browser: a held Web Lock ⇒ another tab is alive', () => {
    expect(leaseVerdict(makeDoc({ leaseDevice: 'ses_this_browser' }), ctx({ heldTokens: new Set(['tok_other']) }))).toBe('elsewhere');
  });

  it('⚠️ same browser, lock released (closed / crashed / reloaded tab) ⇒ dead IMMEDIATELY', () => {
    expect(leaseVerdict(makeDoc({ leaseDevice: 'ses_this_browser' }), ctx())).toBe('dead');
  });

  it('other device: alive on first sight, dead only after TTL of OBSERVED silence', () => {
    const c = ctx();
    expect(leaseVerdict(makeDoc({}), c)).toBe('elsewhere');
    expect(leaseVerdict(makeDoc({}), { ...c, nowMs: c.nowMs + TTL })).toBe('elsewhere');
    expect(leaseVerdict(makeDoc({}), { ...c, nowMs: c.nowMs + TTL + 1 })).toBe('dead');
  });

  it('other device: a changing heartbeat keeps it alive whatever the clocks say', () => {
    const c = ctx();
    leaseVerdict(makeDoc({}), c);
    const later = { ...c, nowMs: c.nowMs + TTL + 1 };
    expect(leaseVerdict(makeDoc({ heartbeatAt: ts(1_000_005) }), later)).toBe('elsewhere');
  });

  it('other device: a heartbeat far older than TTL + skew margin is dead without waiting', () => {
    expect(leaseVerdict(makeDoc({ heartbeatAt: ts(0) }), ctx({ nowMs: TTL + 11 * 60 * 1000 }))).toBe('dead');
  });

  it('without Web Locks, same device falls back to the heartbeat rule (never dead on first sight)', () => {
    expect(leaseVerdict(makeDoc({ leaseDevice: 'ses_this_browser' }), ctx({ heldTokens: null }))).toBe('elsewhere');
  });
});

describe('ownership of this tab', () => {
  it('bind → lookup by job → end releases everything', async () => {
    const lease = await openLease('uid_1');
    expect(lease.device).toBe('ses_this_browser');
    bindLease(lease.token, 'rnj_bound');
    expect(leaseTokenOfJob('rnj_bound')).toBe(lease.token);
    expect(ownedLeases()).toEqual([{ token: lease.token, jobId: 'rnj_bound' }]);
    endLease(lease.token);
    expect(leaseTokenOfJob('rnj_bound')).toBeNull();
    expect(ownedLeases()).toEqual([]);
  });
});

describe('heldLeaseTokens', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'locks');
  });

  it('null without the Web Locks API', async () => {
    await expect(heldLeaseTokens()).resolves.toBeNull();
  });

  it('only OUR lock names, stripped to the token', async () => {
    const held = [{ name: 'nestor-render-lease:tok_a' }, { name: 'nestor-active-session-sync:u1' }];
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { query: async () => ({ held }) } });
    await expect(heldLeaseTokens()).resolves.toEqual(new Set(['tok_a']));
  });
});
