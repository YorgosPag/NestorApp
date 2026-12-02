'use client';

/**
 * ADR-366 Phase 9 / C.1.a — BIM Animations client-side Firestore CRUD.
 *
 * Mirror of BimCommentsService + BimDimensions3DService pattern:
 *  - Direct setDoc/updateDoc/deleteDoc via Firebase client SDK.
 *  - Audit trail written by CDC trigger on document change (ADR-195) —
 *    entityType 'bim_animation' added to AuditEntityType union.
 *  - subscribeByProject uses firestoreQueryService (companyId auto-applied).
 *  - subscribeRenderJobs uses firestoreQueryService.subscribeSubcollection (SSoT).
 *
 * Render job CRUD is foundation for C.1.c — C.1.a καλύπτει μόνο
 * persistence shape. Actual render queue management arrives σε C.1.c.
 */

import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  orderBy,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentReference,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { COLLECTIONS, SUBCOLLECTIONS } from '@/config/firestore-collections';
import {
  generateBimAnimationId,
  generateBimRenderJobId,
} from '@/services/enterprise-id.service';
import { firestoreQueryService } from '@/services/firestore/firestore-query.service';
import type {
  AnimationCodec,
  AnimationConfig,
  BimAnimationDoc,
  RenderConfig,
  RenderJobDoc,
  RenderJobSpec,
  RenderJobStatus,
} from '../animation/animation-types';

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

export interface CreateAnimationInput {
  readonly projectId: string;
  readonly companyId: string;
  readonly createdBy: string;
  readonly name: string;
  readonly config: AnimationConfig;
  readonly codec?: AnimationCodec;
  readonly renderConfig?: RenderConfig;
}

export interface UpdateAnimationInput {
  readonly name?: string;
  readonly config?: Partial<AnimationConfig>;
  readonly codec?: AnimationCodec;
  readonly renderConfig?: RenderConfig;
  readonly updatedBy: string;
}

/** ADR-957 §3.11 — η κράτηση που γράφει ο κάτοχος: fencing token + η συσκευή του. */
export interface RenderJobLeaseClaim {
  readonly token: string;
  readonly device: string | null;
}

export interface CreateRenderJobInput {
  readonly animationId: string;
  readonly companyId: string;
  readonly status?: RenderJobStatus;
  /** ADR-957 §3.11 — στιγμιότυπο της προδιαγραφής· γράφεται ΜΙΑ φορά, εδώ. */
  readonly spec?: RenderJobSpec;
  /** ADR-957 §3.11 — η δουλειά γεννιέται ΗΔΗ κρατημένη από την καρτέλα που την έφτιαξε. */
  readonly lease?: RenderJobLeaseClaim;
}

export interface UpdateRenderJobInput {
  readonly status?: RenderJobStatus;
  readonly progress?: number;
  readonly lastSampleCount?: number;
  readonly lastWaypointIndex?: number;
  readonly outputAssetId?: string;
  /** ADR-957 §3.9 — ο codec της απόδοσης, γράφεται μαζί με το `done`. */
  readonly codec?: AnimationCodec;
  readonly errorMessage?: string;
}

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

const DEFAULT_CODEC: AnimationCodec = 'h264';

/** ADR-957 §3.11 — καταστάσεις από τις οποίες μια δουλειά ξαναμπαίνει στην ουρά (καμία ζωντανή μίσθωση). */
const REQUEUEABLE_STATUSES: ReadonlySet<RenderJobStatus> = new Set(['failed', 'cancelled', 'cancelled-resumable']);
/** ADR-957 §3.11 — καταστάσεις που κρατούν μίσθωση· μόνο αυτές μπορεί να «θερίσει» ο παρατηρητής. */
const LEASED_STATUSES: ReadonlySet<RenderJobStatus> = new Set(['queued', 'rendering']);

function renderJobRef(animationId: string, jobId: string): DocumentReference {
  return doc(collection(doc(db, COLLECTIONS.BIM_ANIMATIONS, animationId), SUBCOLLECTIONS.BIM_RENDER_JOBS), jobId);
}

function leaseFields(lease: RenderJobLeaseClaim): Record<string, unknown> {
  return {
    leaseToken: lease.token,
    leaseDevice: lease.device ?? deleteField(),
    heartbeatAt: serverTimestamp(),
  };
}

/** Το ΕΝΑ σημείο που μεταφράζει μια ενημέρωση δουλειάς σε πεδία Firestore (απλή και fenced εγγραφή). */
function renderJobUpdates(patch: UpdateRenderJobInput): Record<string, unknown> {
  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.status !== undefined) updates['status'] = patch.status;
  if (patch.progress !== undefined) updates['progress'] = patch.progress;
  if (patch.lastSampleCount !== undefined) updates['lastSampleCount'] = patch.lastSampleCount;
  if (patch.lastWaypointIndex !== undefined) updates['lastWaypointIndex'] = patch.lastWaypointIndex;
  if (patch.outputAssetId !== undefined) updates['outputAssetId'] = patch.outputAssetId;
  if (patch.codec !== undefined) updates['codec'] = patch.codec;
  if (patch.errorMessage !== undefined) updates['errorMessage'] = patch.errorMessage;
  return updates;
}
const DEFAULT_RENDER_CONFIG: RenderConfig = {
  width: 1920,
  height: 1080,
  qualityPreset: 'standard',
};

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export const BimAnimationsService = {
  async createAnimation(input: CreateAnimationInput): Promise<string> {
    const id = generateBimAnimationId();
    const payload = {
      id,
      projectId: input.projectId,
      companyId: input.companyId,
      name: input.name,
      durationSec: input.config.durationSec,
      fps: input.config.fps,
      axis: input.config.axis,
      direction: input.config.direction,
      waypoints: input.config.waypoints,
      splitTracks: input.config.splitTracks,
      codec: input.codec ?? DEFAULT_CODEC,
      renderConfig: input.renderConfig ?? DEFAULT_RENDER_CONFIG,
      createdBy: input.createdBy,
      updatedBy: input.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const ref = doc(db, COLLECTIONS.BIM_ANIMATIONS, id);
    await setDoc(ref, payload);
    return id;
  },

  async updateAnimation(
    animationId: string,
    patch: UpdateAnimationInput,
  ): Promise<void> {
    const ref = doc(db, COLLECTIONS.BIM_ANIMATIONS, animationId);
    const updates: Record<string, unknown> = {
      updatedBy: patch.updatedBy,
      updatedAt: serverTimestamp(),
    };
    if (patch.name !== undefined) updates['name'] = patch.name;
    if (patch.codec !== undefined) updates['codec'] = patch.codec;
    if (patch.renderConfig !== undefined) updates['renderConfig'] = patch.renderConfig;
    if (patch.config) {
      const cfg = patch.config;
      if (cfg.durationSec !== undefined) updates['durationSec'] = cfg.durationSec;
      if (cfg.fps !== undefined) updates['fps'] = cfg.fps;
      if (cfg.axis !== undefined) updates['axis'] = cfg.axis;
      if (cfg.direction !== undefined) updates['direction'] = cfg.direction;
      if (cfg.splitTracks !== undefined) updates['splitTracks'] = cfg.splitTracks;
      if (cfg.waypoints !== undefined) updates['waypoints'] = cfg.waypoints;
    }
    await updateDoc(ref, updates);
  },

  async deleteAnimation(animationId: string): Promise<void> {
    const ref = doc(db, COLLECTIONS.BIM_ANIMATIONS, animationId);
    await deleteDoc(ref);
  },

  async getAnimation(animationId: string): Promise<BimAnimationDoc | null> {
    const ref = doc(db, COLLECTIONS.BIM_ANIMATIONS, animationId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return snap.data() as BimAnimationDoc;
  },

  subscribeByProject(
    projectId: string,
    onChange: (animations: readonly BimAnimationDoc[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    return firestoreQueryService.subscribe<BimAnimationDoc>(
      'BIM_ANIMATIONS',
      (result) => onChange(result.documents),
      (err) => onError?.(err),
      { constraints: [where('projectId', '==', projectId)] },
    );
  },

  // ---------------------------------------------------------------------------
  // Render Jobs (foundation για C.1.c)
  // ---------------------------------------------------------------------------

  async createRenderJob(input: CreateRenderJobInput): Promise<string> {
    const id = generateBimRenderJobId();
    const animationRef = doc(db, COLLECTIONS.BIM_ANIMATIONS, input.animationId);
    const jobRef = doc(
      collection(animationRef, SUBCOLLECTIONS.BIM_RENDER_JOBS),
      id,
    );
    await setDoc(jobRef, {
      id,
      animationId: input.animationId,
      companyId: input.companyId,
      status: input.status ?? 'queued',
      progress: 0,
      ...(input.spec ? { spec: input.spec } : {}),
      ...(input.lease ? { leaseToken: input.lease.token, heartbeatAt: serverTimestamp() } : {}),
      ...(input.lease?.device ? { leaseDevice: input.lease.device } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  },

  async getRenderJob(animationId: string, jobId: string): Promise<RenderJobDoc | null> {
    const snap = await getDoc(renderJobRef(animationId, jobId));
    return snap.exists() ? (snap.data() as RenderJobDoc) : null;
  },

  async updateRenderJob(
    animationId: string,
    jobId: string,
    patch: UpdateRenderJobInput,
  ): Promise<void> {
    await updateDoc(renderJobRef(animationId, jobId), renderJobUpdates(patch));
  },

  /**
   * ADR-957 §3.11 — **fenced** εγγραφή: γράφει ΜΟΝΟ αν η δουλειά κρατιέται ακόμη με το `token` (κάθε εγγραφή
   * ανανεώνει και το heartbeat). `false` = η μίσθωση χάθηκε (θερίστηκε ή την πήρε άλλος) ⇒ ο καλών σταματά.
   */
  async updateRenderJobFenced(
    animationId: string,
    jobId: string,
    token: string,
    patch: UpdateRenderJobInput,
  ): Promise<boolean> {
    const ref = renderJobRef(animationId, jobId);
    return runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists() || (snap.data() as RenderJobDoc).leaseToken !== token) return false;
      tx.update(ref, { ...renderJobUpdates(patch), heartbeatAt: serverTimestamp() });
      return true;
    });
  },

  /** ADR-957 §3.11 — «Επανάληψη»: ξαναμπαίνει στην ουρά ΜΟΝΟ από τελική κατάσταση, με νέα κράτηση. */
  async requeueRenderJob(animationId: string, jobId: string, lease: RenderJobLeaseClaim): Promise<boolean> {
    const ref = renderJobRef(animationId, jobId);
    return runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists() || !REQUEUEABLE_STATUSES.has((snap.data() as RenderJobDoc).status)) return false;
      tx.update(ref, { status: 'queued', errorMessage: deleteField(), updatedAt: serverTimestamp(), ...leaseFields(lease) });
      return true;
    });
  },

  /**
   * ADR-957 §3.11 — reaper: δουλειά με νεκρό κάτοχο γίνεται `cancelled-resumable` (το σημείο ελέγχου μένει).
   * Ιδεμποτές και ασφαλές για πολλούς παρατηρητές: γράφει ΜΟΝΟ αν η κράτηση είναι ακόμη η `observedToken`.
   */
  async reapRenderJob(animationId: string, jobId: string, observedToken: string | null): Promise<boolean> {
    const ref = renderJobRef(animationId, jobId);
    return runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return false;
      const data = snap.data() as RenderJobDoc;
      if (!LEASED_STATUSES.has(data.status) || (data.leaseToken ?? null) !== observedToken) return false;
      tx.update(ref, { status: 'cancelled-resumable', updatedAt: serverTimestamp() });
      return true;
    });
  },

  async deleteRenderJob(animationId: string, jobId: string): Promise<void> {
    const animationRef = doc(db, COLLECTIONS.BIM_ANIMATIONS, animationId);
    const jobRef = doc(
      collection(animationRef, SUBCOLLECTIONS.BIM_RENDER_JOBS),
      jobId,
    );
    await deleteDoc(jobRef);
  },

  subscribeRenderJobs(
    animationId: string,
    onChange: (jobs: readonly RenderJobDoc[]) => void,
    onError?: (err: Error) => void,
  ): Unsubscribe {
    return firestoreQueryService.subscribeSubcollection<RenderJobDoc>(
      'BIM_ANIMATIONS',
      animationId,
      SUBCOLLECTIONS.BIM_RENDER_JOBS,
      (result) => onChange(result.documents),
      (err) => onError?.(err),
      { constraints: [orderBy('createdAt', 'asc')], skipEqualityGuard: false },
    );
  },
} as const;
