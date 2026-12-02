'use client';

/**
 * ADR-957 §3.11 — Συγχρονισμός της ουράς αποδόσεων με το Firestore: η ουρά ανήκει στο ΕΡΓΟ, όχι στην καρτέλα.
 *
 * Ακούει τις κινήσεις του έργου (`subscribeByProject`) και, ανά κίνηση, τις δουλειές της (`subscribeRenderJobs`) —
 * οι υπάρχουσες συνδρομές, κανένα collection-group (το repo το απαγορεύει στον πελάτη: `firestore.rules`, ADR-787).
 * Σε κάθε αλλαγή κρίνει τη ζωντάνια κάθε κράτησης (`leaseVerdict`) και περνά το στιγμιότυπο στο store
 * (`reconcileRenderQueue`). Νεκρή κράτηση ⇒ reaper (`reapRenderJob`, ιδεμποτές).
 *
 * Ένας χρονοδιακόπτης κάνει δύο δουλειές: heartbeat των δουλειών που κρατά αυτή η καρτέλα (fenced — αν χαθεί η
 * κράτηση, η καρτέλα σταματά) και επανεκτίμηση για κατόχους άλλης συσκευής (ο θάνατός τους δεν φέρνει στιγμιότυπο).
 *
 * Τοποθέτηση: μέσα από το `useAnimationQueueProcessor` (μία φορά, στην 3D προβολή).
 */

import { useEffect } from 'react';
import type { Unsubscribe } from 'firebase/firestore';
import { createModuleLogger } from '@/lib/telemetry';
import { DXF_TIMING } from '../../config/dxf-timing';
import { BimAnimationsService } from '../services/bim-animations.service';
import type { BimAnimationDoc, RenderJobDoc } from './animation-types';
import {
  createHeartbeatObserver,
  endLease,
  heldLeaseTokens,
  leaseDeviceOf,
  leaseVerdict,
  ownedLeases,
  type LeaseVerdict,
} from './render-job-lease';
import { useRenderQueueStore } from './RenderQueueStore';

const logger = createModuleLogger('RenderQueueSync');
const TICK_MS = DXF_TIMING.persist.RENDER_LEASE_HEARTBEAT;

export interface RenderQueueSyncContext {
  readonly companyId: string | null;
  readonly projectId: string | null;
  readonly userId: string | null;
}

export function useRenderQueueSync({ companyId, projectId, userId }: RenderQueueSyncContext): void {
  useEffect(() => {
    if (!companyId || !projectId || !userId) return undefined;
    const sync = new RenderQueueSync(projectId, userId);
    return () => sync.stop();
  }, [companyId, projectId, userId]);
}

class RenderQueueSync {
  private readonly animations = new Map<string, BimAnimationDoc>();
  private readonly jobDocs = new Map<string, ReadonlyArray<RenderJobDoc>>();
  private readonly jobUnsubs = new Map<string, Unsubscribe>();
  private readonly observer = createHeartbeatObserver();
  /** `jobId:token` που ήδη θερίζονται — ένα αίτημα ανά νεκρή κράτηση. */
  private readonly reaping = new Set<string>();
  private readonly unsubAnimations: Unsubscribe;
  private readonly timer: ReturnType<typeof setInterval>;
  private evaluation = 0;
  private stopped = false;

  constructor(projectId: string, private readonly userId: string) {
    this.unsubAnimations = BimAnimationsService.subscribeByProject(
      projectId,
      (animations) => this.onAnimations(animations),
      (err) => logger.error('animations subscription failed', { reason: err.message }),
    );
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  stop(): void {
    this.stopped = true;
    clearInterval(this.timer);
    this.unsubAnimations();
    for (const unsub of this.jobUnsubs.values()) unsub();
    this.jobUnsubs.clear();
    // Φεύγοντας από το έργο μένουν ΜΟΝΟ οι δουλειές που κρατά αυτή η καρτέλα.
    useRenderQueueStore.getState().hydrateFromFirestore({ docs: [], verdicts: new Map(), animations: new Map() });
  }

  private onAnimations(animations: ReadonlyArray<BimAnimationDoc>): void {
    const ids = new Set(animations.map((a) => a.id));
    this.animations.clear();
    for (const animation of animations) this.animations.set(animation.id, animation);
    for (const [animationId, unsub] of this.jobUnsubs) {
      if (ids.has(animationId)) continue;
      unsub();
      this.jobUnsubs.delete(animationId);
      this.jobDocs.delete(animationId);
    }
    for (const animationId of ids) {
      if (this.jobUnsubs.has(animationId)) continue;
      this.jobUnsubs.set(animationId, BimAnimationsService.subscribeRenderJobs(
        animationId,
        (docs) => { this.jobDocs.set(animationId, docs); void this.evaluate(); },
        (err) => logger.error('render jobs subscription failed', { animationId, reason: err.message }),
      ));
    }
    void this.evaluate();
  }

  /**
   * Κρίση + εφαρμογή. Οι κλειδαριές ρωτιούνται ΦΡΕΣΚΙΕΣ, μετά το στιγμιότυπο (βλ. `render-job-lease.ts`)· μόνο η
   * τελευταία εκτίμηση εφαρμόζεται, ώστε μια αργή απάντηση να μη γράψει πάνω σε νεότερη.
   */
  private async evaluate(): Promise<void> {
    const generation = ++this.evaluation;
    const heldTokens = await heldLeaseTokens();
    if (this.stopped || generation !== this.evaluation) return;
    const docs = [...this.jobDocs.values()].flat();
    const ctx = { myDevice: leaseDeviceOf(this.userId), heldTokens, nowMs: Date.now(), observer: this.observer };
    const verdicts = new Map<string, LeaseVerdict>();
    for (const doc of docs) verdicts.set(doc.id, leaseVerdict(doc, ctx));
    useRenderQueueStore.getState().hydrateFromFirestore({ docs, verdicts, animations: new Map(this.animations) });
    for (const doc of docs) if (verdicts.get(doc.id) === 'dead') this.reap(doc);
  }

  private reap(doc: RenderJobDoc): void {
    const key = `${doc.id}:${doc.leaseToken ?? ''}`;
    if (this.reaping.has(key)) return;
    this.reaping.add(key);
    BimAnimationsService.reapRenderJob(doc.animationId, doc.id, doc.leaseToken ?? null)
      .catch((err: unknown) => {
        this.reaping.delete(key); // αποτυχία δικτύου ⇒ ξαναδοκιμάζει η επόμενη εκτίμηση
        logger.warn('render job reap failed', { jobId: doc.id, reason: err instanceof Error ? err.message : String(err) });
      });
  }

  private async tick(): Promise<void> {
    await Promise.all(ownedLeases().map(({ token, jobId }) => this.heartbeat(token, jobId)));
    if (!this.stopped) await this.evaluate();
  }

  /** Fenced heartbeat. Χαμένη κράτηση ⇒ η καρτέλα σταματά: ακύρωση αν αποδίδει, αλλιώς απλώς αφήνει τη δουλειά. */
  private async heartbeat(token: string, jobId: string): Promise<void> {
    const queue = useRenderQueueStore.getState();
    const job = queue.jobs.find((j) => j.jobId === jobId);
    if (!job || (job.status !== 'queued' && job.status !== 'rendering')) return;
    let held: boolean;
    try {
      held = await BimAnimationsService.updateRenderJobFenced(job.animationId, jobId, token, {});
    } catch {
      return; // προσωρινή αποτυχία δικτύου: το TTL είναι μακρύ, η επόμενη προσπάθεια αρκεί
    }
    if (held) return;
    logger.warn('render lease lost', { jobId });
    if (queue.activeJobId === jobId) {
      queue.cancel(jobId); // ο processor γράφει fenced (θα αρνηθεί) και λήγει την κράτηση
      return;
    }
    endLease(token);
    queue.setJobLease(jobId, 'none');
  }
}
