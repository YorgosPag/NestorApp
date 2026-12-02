'use client';

/**
 * ADR-957 §3.11 — Η μίσθωση μιας δουλειάς απόδοσης ΑΝΑΜΕΣΑ σε καρτέλες και συσκευές.
 *
 * Η απόδοση τρέχει ΜΕΣΑ στον browser: όταν η καρτέλα κλείσει, η δουλειά δεν έχει πια κανέναν. Το Firestore κρατά
 * ποιος την κρατά (`leaseToken` = fencing token, νέο σε κάθε κράτηση · `leaseDevice` · `heartbeatAt`) και κάθε
 * παρατηρητής κρίνει αν ο κάτοχος ζει:
 *
 *  - **Ίδιος browser** → Web Locks API. Ο κάτοχος κρατά κλειδαριά με όνομα το token του, ΠΡΙΝ γράψει την κράτηση·
 *    ο browser την ελευθερώνει αμέσως όταν η καρτέλα κλείσει ή καταρρεύσει. Κανένα ρολόι, κανένα φρένο κρυφής
 *    καρτέλας ⇒ «διακόπηκε» αμέσως μετά το reload, και ποτέ ψευδώς.
 *  - **Άλλη συσκευή** → heartbeat, κριμένο με **παρατηρημένη αλλαγή** στο ΤΟΠΙΚΟ ρολόι (όχι σύγκριση ρολογιών,
 *    άρα ανεπηρέαστο από απόκλιση ρολογιού). Σιωπή > `RENDER_LEASE_TTL` ⇒ νεκρός.
 *
 * ⚠️ Το σύνολο κλειδαριών ρωτιέται **φρέσκο σε κάθε κρίση** (`heldLeaseTokens`), ποτέ από μνήμη: ο κάτοχος
 * κλειδώνει πριν γράψει, άρα κάθε στιγμιότυπο που δείχνει την κράτηση φτάνει ΜΕΤΑ την κλειδαριά — μια παλιά
 * απάντηση θα «θέριζε» δουλειά που μόλις γεννήθηκε.
 */

import { generateOpaqueToken } from '@/services/enterprise-id.service';
import { sessionService } from '@/services/session/EnterpriseSessionService';
import { DXF_TIMING } from '../../config/dxf-timing';
import type { RenderJobDoc, RenderJobLease, RenderJobStatus } from './animation-types';

const LOCK_PREFIX = 'nestor-render-lease:';
const LEASE_TTL_MS = DXF_TIMING.persist.RENDER_LEASE_TTL;
/** Heartbeat παλιότερο κατά TTL + αυτό (ρολόι server vs τοπικό) ⇒ νεκρό χωρίς αναμονή παρατήρησης. */
const CLOCK_SKEW_MARGIN_MS = DXF_TIMING.persist.RENDER_LEASE_CLOCK_SKEW_MARGIN;
const LEASED_STATUSES: ReadonlySet<RenderJobStatus> = new Set(['queued', 'rendering']);

/** Η κρίση για μια δουλειά: ποιος την κρατά, ή `dead` = την κρατούσε κάποιος που δεν ζει πια. */
export type LeaseVerdict = RenderJobLease | 'dead';

// ---------------------------------------------------------------------------
// Ιδιοκτησία αυτής της καρτέλας
// ---------------------------------------------------------------------------

export interface LeaseHandle {
  readonly token: string;
  readonly device: string | null;
}

interface OwnedLease {
  jobId: string | null;
  readonly release: () => void;
}

/** token → κράτηση αυτής της καρτέλας. Κλειδί το token (όχι το jobId): υπάρχει ΠΡΙΝ γεννηθεί η δουλειά. */
const owned = new Map<string, OwnedLease>();

function hasWebLocks(): boolean {
  return typeof navigator !== 'undefined' && navigator.locks !== undefined;
}

/** Κλειδαριά που κρατιέται μέχρι να κληθεί το `release`· επιστρέφει μόλις δοθεί. */
function holdBrowserLock(name: string): Promise<() => void> {
  if (!hasWebLocks()) return Promise.resolve(() => undefined);
  return new Promise((granted) => {
    void navigator.locks.request(name, () => new Promise<void>((release) => granted(release)));
  });
}

/** Νέα κράτηση: token + κλειδαριά (δοσμένη) + συσκευή. Ανοίγει ΠΡΙΝ από κάθε εγγραφή που τη δηλώνει. */
export async function openLease(userId: string): Promise<LeaseHandle> {
  const token = generateOpaqueToken();
  const release = await holdBrowserLock(`${LOCK_PREFIX}${token}`);
  owned.set(token, { jobId: null, release });
  return { token, device: leaseDeviceOf(userId) };
}

/** Η συσκευή = το id της ενεργής σύνδεσης αυτού του browser (κοινό σε όλες τις καρτέλες, επιβιώνει το reload). */
export function leaseDeviceOf(userId: string): string | null {
  return sessionService.getCurrentSessionId(userId);
}

/** Η κράτηση απέκτησε δουλειά (μετά τη δημιουργία ή την επανάληψη). */
export function bindLease(token: string, jobId: string): void {
  const lease = owned.get(token);
  if (lease) lease.jobId = jobId;
}

/** Τέλος κράτησης: ελευθερώνει την κλειδαριά. Ιδεμποτές. */
export function endLease(token: string): void {
  owned.get(token)?.release();
  owned.delete(token);
}

export function leaseTokenOfJob(jobId: string): string | null {
  for (const [token, lease] of owned) if (lease.jobId === jobId) return token;
  return null;
}

export function endLeaseOfJob(jobId: string): void {
  const token = leaseTokenOfJob(jobId);
  if (token !== null) endLease(token);
}

/** Οι δουλειές που κρατά αυτή η καρτέλα — για το heartbeat. */
export function ownedLeases(): ReadonlyArray<{ readonly token: string; readonly jobId: string }> {
  const out: Array<{ token: string; jobId: string }> = [];
  for (const [token, lease] of owned) if (lease.jobId !== null) out.push({ token, jobId: lease.jobId });
  return out;
}

export function isOwnedToken(token: string | undefined): boolean {
  return token !== undefined && owned.has(token);
}

// ---------------------------------------------------------------------------
// Κρίση ζωντάνιας (παρατηρητής)
// ---------------------------------------------------------------------------

/** Τα tokens που κρατούν κλειδαριά σε ΑΥΤΟΝ τον browser (κάθε καρτέλα). `null` = χωρίς Web Locks. */
export async function heldLeaseTokens(): Promise<ReadonlySet<string> | null> {
  if (!hasWebLocks()) return null;
  const snapshot = await navigator.locks.query();
  const tokens = new Set<string>();
  for (const lock of snapshot.held ?? []) {
    if (lock.name?.startsWith(LOCK_PREFIX)) tokens.add(lock.name.slice(LOCK_PREFIX.length));
  }
  return tokens;
}

/** Μνήμη παρατήρησης heartbeat ανά δουλειά: πότε (ΤΟΠΙΚΑ) είδαμε τελευταία φορά να αλλάζει. */
export interface HeartbeatObserver {
  isSilent(jobId: string, heartbeatMs: number | null, nowMs: number): boolean;
}

export function createHeartbeatObserver(): HeartbeatObserver {
  const seen = new Map<string, { readonly heartbeatMs: number | null; readonly seenAtMs: number }>();
  return {
    isSilent(jobId, heartbeatMs, nowMs) {
      if (heartbeatMs !== null && nowMs - heartbeatMs > LEASE_TTL_MS + CLOCK_SKEW_MARGIN_MS) return true;
      const last = seen.get(jobId);
      if (!last || last.heartbeatMs !== heartbeatMs || heartbeatMs === null) {
        seen.set(jobId, { heartbeatMs, seenAtMs: nowMs });
        return false;
      }
      return nowMs - last.seenAtMs > LEASE_TTL_MS;
    },
  };
}

export interface LivenessContext {
  readonly myDevice: string | null;
  /** Φρέσκο, από `heldLeaseTokens()` ΜΕΤΑ το στιγμιότυπο. */
  readonly heldTokens: ReadonlySet<string> | null;
  readonly nowMs: number;
  readonly observer: HeartbeatObserver;
}

/** Ποιος κρατά τη δουλειά — καθαρή κρίση πάνω στο έγγραφο και στο τι βλέπει αυτή η καρτέλα. */
export function leaseVerdict(doc: RenderJobDoc, ctx: LivenessContext): LeaseVerdict {
  if (!LEASED_STATUSES.has(doc.status)) return 'none';
  const token = doc.leaseToken;
  if (token === undefined) return 'dead'; // δουλειά πριν τη μίσθωση: κανείς δεν μπορεί να την αποδίδει
  if (isOwnedToken(token)) return 'mine';
  if (ctx.heldTokens?.has(token)) return 'elsewhere';
  if (ctx.heldTokens !== null && doc.leaseDevice !== undefined && doc.leaseDevice === ctx.myDevice) return 'dead';
  const heartbeatMs = doc.heartbeatAt ? doc.heartbeatAt.toMillis() : null;
  return ctx.observer.isSilent(doc.id, heartbeatMs, ctx.nowMs) ? 'dead' : 'elsewhere';
}
