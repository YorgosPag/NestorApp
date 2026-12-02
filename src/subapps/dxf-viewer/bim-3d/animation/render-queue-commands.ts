'use client';

/**
 * ADR-957 §3.11 — Οι εντολές του χρήστη πάνω στην ουρά αποδόσεων.
 *
 * Πρώτα η τοπική αλλαγή (αισιόδοξα, η οθόνη αλλάζει αμέσως), μετά το Firestore — που είναι η αρχή: χωρίς την
 * εγγραφή, ο συγχρονισμός θα ξανάφερνε μια σβησμένη δουλειά, και μια «Επανάληψη» δύο καρτελών θα αποδιδόταν δύο φορές.
 * Το store μένει καθαρό από I/O (`RenderQueueStore`)· ο processor μένει ο μόνος που αποδίδει.
 */

import { createModuleLogger } from '@/lib/telemetry';
import { BimAnimationsService } from '../services/bim-animations.service';
import { bindLease, endLease, openLease } from './render-job-lease';
import { useRenderQueueStore, type JobRecord } from './RenderQueueStore';

const logger = createModuleLogger('RenderQueueCommands');

function reasonOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Μια δουλειά που δεν κρατά κανείς και δεν τρέχει — η μόνη που επιτρέπεται να σβηστεί. */
function isRemovable(job: JobRecord): boolean {
  return job.lease === 'none' && (job.status === 'done' || job.status === 'failed' || job.status === 'cancelled');
}

/**
 * «Επανάληψη»: ξαναμπαίνει στην ουρά με ΝΕΑ κράτηση, μόνο αν καμία καρτέλα δεν την πήρε πρώτη (συναλλαγή).
 * Ο processor την πιάνει μόλις γίνει `lease: 'mine'` — όχι νωρίτερα.
 */
export async function retryRenderJob(jobId: string, userId: string): Promise<void> {
  const job = useRenderQueueStore.getState().jobs.find((j) => j.jobId === jobId);
  if (!job || job.lease !== 'none') return;
  useRenderQueueStore.getState().retry(jobId);
  const lease = await openLease(userId);
  bindLease(lease.token, jobId);
  try {
    if (await BimAnimationsService.requeueRenderJob(job.animationId, jobId, lease)) {
      useRenderQueueStore.getState().setJobLease(jobId, 'mine');
      return;
    }
    logger.info('render job already requeued elsewhere', { jobId });
  } catch (err) {
    logger.warn('render job requeue failed', { jobId, reason: reasonOf(err) });
  }
  endLease(lease.token);
  // Η αισιόδοξη αλλαγή αναιρείται: η γραμμή ξαναδείχνει ό,τι ίσχυε (το επόμενο στιγμιότυπο λέει την αλήθεια).
  useRenderQueueStore.getState().setJobStatus(jobId, job.status, { errorMessage: job.errorMessage ?? undefined });
}

/** «Αφαίρεση»: από την ουρά ΚΑΙ από το Firestore — αλλιώς ο συγχρονισμός θα την ξανάφερνε. */
export function removeRenderJob(jobId: string): void {
  const job = useRenderQueueStore.getState().jobs.find((j) => j.jobId === jobId);
  if (!job || !isRemovable(job)) return;
  useRenderQueueStore.getState().removeJob(jobId);
  deleteRenderJobDoc(job);
}

/** «Καθαρισμός ολοκληρωμένων»: ό,τι τελείωσε, από την ουρά ΚΑΙ από το Firestore. */
export function clearCompletedRenderJobs(): void {
  const removable = useRenderQueueStore.getState().jobs.filter(isRemovable);
  useRenderQueueStore.getState().clearCompleted();
  for (const job of removable) deleteRenderJobDoc(job);
}

function deleteRenderJobDoc(job: JobRecord): void {
  BimAnimationsService.deleteRenderJob(job.animationId, job.jobId).catch((err: unknown) => {
    logger.warn('render job delete failed', { jobId: job.jobId, reason: reasonOf(err) });
  });
}
