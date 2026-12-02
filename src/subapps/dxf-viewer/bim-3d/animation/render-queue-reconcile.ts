/**
 * ADR-957 §3.11 — Συμφιλίωση της τοπικής ουράς με το Firestore (καθαρή συνάρτηση, χωρίς I/O).
 *
 * Κανόνες:
 *  - Δουλειά που **κρατά αυτή η καρτέλα** (`lease: 'mine'`): η τοπική εγγραφή είναι η αρχή — η πρόοδός της είναι
 *    ανά καρέ, του Firestore ανά 1,5″ και πάντα πίσω.
 *  - Κάθε άλλη: αρχή το Firestore. Μια ζωντανή ξένη κράτηση εμφανίζεται `lease: 'elsewhere'` (μόνο ανάγνωση)·
 *    μια νεκρή εμφανίζεται ΑΜΕΣΩΣ `cancelled-resumable` (ο reaper γράφει το ίδιο στο Firestore).
 *  - Ξένη δουλειά ΠΟΤΕ δεν εμφανίζεται `queued` με `lease: 'mine'` ⇒ ο processor δεν μπορεί να την πιάσει.
 *  - Όνομα / καρέ από το στιγμιότυπο της προδιαγραφής· για παλιές δουλειές από το έγγραφο της κίνησης.
 *  - `fileId` ΜΟΝΟ αν το `outputAssetId` είναι ταυτότητα `FileRecord`: πριν το ADR-957 §3.7 κρατούσε διαδρομή Storage.
 *
 * Επιστρέφει την ΙΔΙΑ αναφορά όταν τίποτα δεν άλλαξε (κανένα περιττό re-render).
 */

import { ENTERPRISE_ID_PREFIXES } from '@/services/enterprise-id-prefixes';
import { isEnterpriseIdOfPrefix } from '@/services/enterprise-id-parse';
import { renderFrameCount, type BimAnimationDoc, type RenderJobDoc } from './animation-types';
import type { LeaseVerdict } from './render-job-lease';
import type { JobRecord } from './RenderQueueStore';

export interface RenderQueueSnapshot {
  /** Όλες οι δουλειές των κινήσεων του έργου. */
  readonly docs: ReadonlyArray<RenderJobDoc>;
  /** Κρίση μίσθωσης ανά jobId (μόνο για `queued`/`rendering`· οι υπόλοιπες είναι `none`). */
  readonly verdicts: ReadonlyMap<string, LeaseVerdict>;
  /** Οι κινήσεις του έργου — όνομα και καρέ για δουλειές χωρίς στιγμιότυπο. */
  readonly animations: ReadonlyMap<string, BimAnimationDoc>;
}

function fileIdOf(outputAssetId: string | undefined): string | null {
  return outputAssetId !== undefined && isEnterpriseIdOfPrefix(outputAssetId, ENTERPRISE_ID_PREFIXES.FILE)
    ? outputAssetId
    : null;
}

function createdAtMs(doc: RenderJobDoc): number {
  // Εκκρεμές `serverTimestamp` (μόλις γράφτηκε εδώ) ⇒ τελευταίο.
  return doc.createdAt ? doc.createdAt.toMillis() : Number.POSITIVE_INFINITY;
}

function jobFromDoc(
  doc: RenderJobDoc,
  existing: JobRecord | undefined,
  verdict: LeaseVerdict,
  animation: BimAnimationDoc | undefined,
): JobRecord {
  return {
    jobId: doc.id,
    animationId: doc.animationId,
    animationName: doc.spec?.animationName ?? existing?.animationName ?? animation?.name ?? doc.id,
    status: verdict === 'dead' ? 'cancelled-resumable' : doc.status,
    progress: doc.progress,
    totalFrames: doc.spec?.totalFrames ?? existing?.totalFrames ?? (animation ? renderFrameCount(animation) : 0),
    currentFrame: Math.floor(doc.lastSampleCount ?? 0),
    startedAt: existing?.startedAt ?? null,
    fileId: fileIdOf(doc.outputAssetId),
    codec: doc.codec ?? null,
    errorMessage: doc.errorMessage ?? null,
    lease: verdict === 'elsewhere' ? 'elsewhere' : 'none',
  };
}

function sameJob(a: JobRecord, b: JobRecord): boolean {
  return (Object.keys(a) as Array<keyof JobRecord>).every((key) => a[key] === b[key]);
}

function sameQueue(a: ReadonlyArray<JobRecord>, b: ReadonlyArray<JobRecord>): boolean {
  return a.length === b.length && a.every((job, i) => {
    const other = b[i];
    return other !== undefined && sameJob(job, other);
  });
}

export function reconcileRenderQueue(
  local: ReadonlyArray<JobRecord>,
  snapshot: RenderQueueSnapshot,
): ReadonlyArray<JobRecord> {
  const byId = new Map(local.map((job) => [job.jobId, job] as const));
  const ordered = [...snapshot.docs].sort((a, b) => createdAtMs(a) - createdAtMs(b));
  const seen = new Set<string>();
  const next: JobRecord[] = [];
  for (const doc of ordered) {
    seen.add(doc.id);
    const existing = byId.get(doc.id);
    const verdict = snapshot.verdicts.get(doc.id) ?? 'none';
    // Η κράτηση αυτής της καρτέλας κερδίζει — ακόμη κι αν η κρίση ήρθε από στιγμιότυπο πριν δεθεί.
    if (existing?.lease === 'mine') {
      next.push(existing);
      continue;
    }
    next.push(jobFromDoc(doc, existing, verdict, snapshot.animations.get(doc.animationId)));
  }
  // Δική μας δουλειά που δεν έφτασε ακόμη στο στιγμιότυπο: μένει. Κάθε άλλη που λείπει σβήστηκε αλλού.
  for (const job of local) if (!seen.has(job.jobId) && job.lease === 'mine') next.push(job);
  return sameQueue(local, next) ? local : next;
}
