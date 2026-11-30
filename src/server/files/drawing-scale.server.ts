/**
 * =============================================================================
 * Ο ΕΝΟΡΧΗΣΤΡΩΤΗΣ ΤΗΣ ΚΛΙΜΑΚΑΣ ΕΝΟΣ ΣΧΕΔΙΟΥ — ΜΙΑ αλήθεια, οι προβολές της στην ΙΔΙΑ συναλλαγή (ADR-340 §3.13 Β)
 * =============================================================================
 *
 * Ό,τι αλλάζει την κλίμακα ενός σχεδίου (συλλογή · viewer · περιήγηση · μετάβαση) περνά **από εδώ**:
 *   1. η κλίμακα του ΑΡΧΕΙΟΥ — ο reducer του ενός γραφέα (`decideMeasurementScaleWrite`, CAS στο `revision`)·
 *   2. (μόνο από τον viewer) η **αφετηρία** — το υπόβαθρο που βαθμονομήθηκε: νέα θέση + βαθμονόμηση (`drawing-scale-origin`)·
 *   3. κάθε **άλλο** υπόβαθρο με αυτό το `fileId` και μετρική τοποθέτηση — νέο `scaleX/Y` (`planBackgroundFollow`)·
 *   4. τα overlays κάθε υποβάθρου που μετακινείται — μεταφορά γεωμετρίας (`queueGeometryRemap`, ίδια μαθηματική με τον viewer).
 * Όλα σε **μία** συναλλαγή: πρώτα όλες οι αναγνώσεις, μετά όλες οι εγγραφές. Είτε ακολουθούν όλα, είτε τίποτα.
 *
 * 🔒 **Ποτέ τμηματικά.** Πάνω από το ταβάνι πράξεων του έργου (`FIRESTORE_LIMITS.BATCH_WRITE_LIMIT`, η ΜΙΑ τιμή — ADR-923
 *    §5.13 Τ4) η πράξη **αρνείται** (`too-many-overlays`) αντί να γράψει μισή μεταφορά: πολύγωνα πελάτη σε λάθος θέση.
 * 🔒 Οι περιηγήσεις 360° **δεν** αλλάζουν: κρατούν στιγμιότυπο της κλίμακας και ο editor τους δείχνει την ασυμφωνία.
 *
 * @module server/files/drawing-scale.server
 */

import 'server-only';

import type { Firestore as AdminFirestore, Transaction } from 'firebase-admin/firestore';

import { COLLECTIONS, FIRESTORE_LIMITS } from '@/config/firestore-collections';
import { isPayloadOwnedByCompany } from '@/lib/auth/tenant-ownership';
import { nowISO } from '@/lib/date-local';
import { pageScaleOf, readFileMeasurementScale, type FileMeasurementScale } from '@/lib/files/measurement-scale';
import { queueGeometryRemap, type OverlayDoc } from '@/services/floorplan-background/overlay-geometry-remap';
import {
  auditMeasurementScaleWrite,
  decideMeasurementScaleWrite,
  fileRecordRef,
  MEASUREMENT_SCALE_FIELD,
  type MeasurementScaleDecision,
  type WriteMeasurementScaleInput,
  type WriteMeasurementScaleOutcome,
} from './file-measurement-scale.server';
import {
  followingBackgroundRowOf,
  planBackgroundFollow,
  type BackgroundFollow,
  type FollowingBackgroundRow,
  type FollowPlan,
} from './drawing-scale-follow';
import { originCommand, originUpdate, readOrigin, type DrawingScaleOrigin } from './drawing-scale-origin';

/**
 * Ίδια είσοδος με τον γραφέα του αρχείου. Ο ενοικιαστής των υποβάθρων **δεν** είναι είσοδος: είναι ο κάτοχος του ΙΔΙΟΥ
 * του αρχείου, όπως τον διαβάζει η συναλλαγή (προσωπικό αρχείο ⇒ κανένα υπόβαθρο ορόφου).
 */
export type ApplyDrawingScaleInput = WriteMeasurementScaleInput;

export interface FollowReport {
  readonly backgrounds: number;
  readonly overlaysRemapped: number;
  readonly overlaysSkipped: number;
}

export type ApplyDrawingScaleOutcome =
  | Exclude<WriteMeasurementScaleOutcome, { kind: 'written' }>
  | { readonly kind: 'written'; readonly measurementScale: FileMeasurementScale | null; readonly followed: FollowReport }
  | { readonly kind: 'blocked'; readonly reason: 'background-locked' | 'background-mismatch'; readonly backgroundIds: readonly string[] }
  | { readonly kind: 'blocked'; readonly reason: 'too-many-overlays'; readonly operations: number };

const NO_FOLLOW: FollowReport = { backgrounds: 0, overlaysRemapped: 0, overlaysSkipped: 0 };

type DocRef = OverlayDoc['ref'];

/** Η μετακίνηση ενός υποβάθρου (ακόλουθου ή αφετηρίας) με τα overlays του. */
interface Move {
  readonly ref: DocRef;
  readonly follow: BackgroundFollow;
  readonly overlays: readonly OverlayDoc[];
  /** Τι γράφεται στο ίδιο το υπόβαθρο. */
  readonly update: Record<string, unknown>;
}

interface Staged {
  readonly input: ApplyDrawingScaleInput;
  readonly decision: MeasurementScaleDecision;
  readonly outcome: ApplyDrawingScaleOutcome;
}

async function readFollowers(
  db: AdminFirestore, tx: Transaction, input: ApplyDrawingScaleInput, decision: MeasurementScaleDecision,
  companyId: string, excludeId: string | null,
) {
  const query = db.collection(COLLECTIONS.FLOORPLAN_BACKGROUNDS)
    .where('companyId', '==', companyId).where('fileId', '==', input.fileId);
  const docs = (await tx.get(query)).docs.filter((d) => d.id !== excludeId);
  const refs = new Map(docs.map((d) => [d.id, d.ref] as const));
  const rows = docs.map((d) => followingBackgroundRowOf(d.id, d.data())).filter((r): r is FollowingBackgroundRow => r !== null);
  const plan = planBackgroundFollow(rows, input.command, pageScaleOf(decision.next, input.command.page));
  return { plan, refs };
}

async function overlaysOf(db: AdminFirestore, tx: Transaction, companyId: string, backgroundId: string) {
  const query = db.collection(COLLECTIONS.FLOORPLAN_OVERLAYS)
    .where('companyId', '==', companyId).where('backgroundId', '==', backgroundId);
  return (await tx.get(query)).docs;
}

async function followerMoves(
  db: AdminFirestore, tx: Transaction, companyId: string, follows: readonly BackgroundFollow[],
  refs: ReadonlyMap<string, DocRef>, uid: string, now: number,
): Promise<Move[]> {
  const moves: Move[] = [];
  for (const follow of follows) {
    const ref = refs.get(follow.id);
    if (ref === undefined) continue;
    if (follow.kind === 'uncalibrate') {
      moves.push({ ref, follow, overlays: [], update: { calibration: null, updatedAt: now, updatedBy: uid } });
      continue;
    }
    const overlays = await overlaysOf(db, tx, companyId, follow.id);
    moves.push({ ref, follow, overlays, update: { transform: follow.newTransform, updatedAt: now, updatedBy: uid } });
  }
  return moves;
}

/** Γράφει όλες τις μετακινήσεις — μόνο αφού έχουν γίνει ΟΛΕΣ οι αναγνώσεις (κανόνας συναλλαγής Firestore). */
function writeMoves(tx: Transaction, moves: readonly Move[], now: number): FollowReport {
  let matched = 0;
  let remapped = 0;
  for (const { ref, follow, overlays, update } of moves) {
    if (follow.kind === 'retransform') {
      matched += overlays.length;
      remapped += queueGeometryRemap(tx, overlays, follow.oldTransform, follow.newTransform, now);
    }
    tx.update(ref, update);
  }
  return { backgrounds: moves.length, overlaysRemapped: remapped, overlaysSkipped: matched - remapped };
}

/** 1 (το αρχείο) + ένα ανά υπόβαθρο + ένα ανά overlay. */
const countOps = (moves: readonly Move[]): number => 1 + moves.reduce((sum, m) => sum + 1 + m.overlays.length, 0);

/** Ό,τι δεν έγραψε τίποτα περνά όπως είναι (σύγκρουση · δεν βρέθηκε · απορρίφθηκε). */
function passThrough(outcome: WriteMeasurementScaleOutcome): ApplyDrawingScaleOutcome {
  return outcome.kind === 'written' ? { ...outcome, followed: NO_FOLLOW } : outcome;
}

function blockedOutcome(plan: Extract<FollowPlan, { kind: 'blocked' }>): ApplyDrawingScaleOutcome {
  return { kind: 'blocked', reason: plan.reason, backgroundIds: plan.backgroundIds };
}

/**
 * Τα κοινά βήματα μετά την απόφαση του αρχείου: ακόλουθοι → (αφετηρία) → όριο → εγγραφές. `origin` = η κίνηση της
 * αφετηρίας, ήδη ελεγμένη· εξαιρείται από τους ακόλουθους (γράφει τη ΔΙΚΗ της θέση, όχι την παραγόμενη).
 */
async function stageProjections(
  db: AdminFirestore, tx: Transaction, input: ApplyDrawingScaleInput, decision: MeasurementScaleDecision,
  companyId: string, origin: Move | null,
): Promise<ApplyDrawingScaleOutcome> {
  const now = Date.now();
  const { plan, refs } = await readFollowers(db, tx, input, decision, companyId, origin?.follow.id ?? null);
  if (plan.kind === 'blocked') return blockedOutcome(plan);
  const moves = [...(origin === null ? [] : [origin]), ...await followerMoves(db, tx, companyId, plan.follows, refs, input.uid, now)];
  const operations = countOps(moves);
  if (operations > FIRESTORE_LIMITS.BATCH_WRITE_LIMIT) return { kind: 'blocked', reason: 'too-many-overlays', operations };
  if (decision.update !== null) tx.update(fileRecordRef(db, input.custody, input.fileId), decision.update);
  const followed = writeMoves(tx, moves, now);
  return { kind: 'written', measurementScale: decision.next, followed };
}

async function stage(db: AdminFirestore, tx: Transaction, input: ApplyDrawingScaleInput, at: string): Promise<Staged> {
  const fileRef = fileRecordRef(db, input.custody, input.fileId);
  const snap = await tx.get(fileRef);
  const decision = decideMeasurementScaleWrite(snap.exists ? snap.data() : undefined, input, at);
  if (decision.update === null) return { input, decision, outcome: passThrough(decision.outcome) };
  const companyId = decision.owner?.companyId;
  if (companyId === undefined) {
    tx.update(fileRef, decision.update);
    return { input, decision, outcome: { kind: 'written', measurementScale: decision.next, followed: NO_FOLLOW } };
  }
  return { input, decision, outcome: await stageProjections(db, tx, input, decision, companyId, null) };
}

/** Η γραμμή ιστορικού του αρχείου, **μετά** τη δέσμευση: λέει πόσα υπόβαθρα και overlays ακολούθησαν. */
async function audit({ input, decision, outcome }: Staged): Promise<void> {
  if (outcome.kind !== 'written') return;
  const { backgrounds, overlaysRemapped, overlaysSkipped } = outcome.followed;
  await auditMeasurementScaleWrite(input, decision, { backgroundsFollowed: backgrounds, overlaysRemapped, overlaysSkipped });
}

/**
 * **Όρισε / επιβεβαίωσε / καθάρισε** την κλίμακα ενός σχεδίου — και κάνε τις προβολές της να ακολουθήσουν.
 */
export async function applyDrawingScale(
  db: AdminFirestore,
  input: ApplyDrawingScaleInput,
  now: () => string = nowISO,
): Promise<ApplyDrawingScaleOutcome> {
  const at = now();
  const staged = await db.runTransaction((tx) => stage(db, tx, input, at));
  await audit(staged);
  return staged.outcome;
}

// ─── Από τον viewer: η αφετηρία στην ΙΔΙΑ συναλλαγή (ΚΕΝΟ Α · ΚΕΝΟ Β) ─────────────────────────────

/** Τα υπόβαθρα ορόφου είναι πάντα αρχεία **εταιρείας** (ADR-340). */
const BACKGROUND_FILE_CUSTODY = 'company' as const;

export interface ApplyPlacementScaleInput {
  /** Ο ενοικιαστής του αιτήματος — η αφετηρία πρέπει να του ανήκει, και το αρχείο της επίσης. */
  readonly companyId: string;
  readonly uid: string;
  readonly origin: DrawingScaleOrigin;
}

export interface PlacementScaleWritten {
  readonly kind: 'written';
  readonly fileId: string;
  readonly measurementScale: FileMeasurementScale | null;
  readonly followed: FollowReport;
}

export type ApplyPlacementScaleOutcome =
  | PlacementScaleWritten
  | Exclude<ApplyDrawingScaleOutcome, { kind: 'written' }>;

/** Η αφετηρία δεν οδήγησε σε καμία εντολή — τίποτα δεν διαβάστηκε για εγγραφή, τίποτα δεν γράφεται. */
interface Unstaged {
  readonly input: null;
  readonly outcome: { readonly kind: 'not-measurable' } | { readonly kind: 'not-found' };
}

const UNMEASURABLE: Unstaged = { input: null, outcome: { kind: 'not-measurable' } };

function originMove(ref: DocRef, origin: DrawingScaleOrigin, overlays: readonly OverlayDoc[], uid: string): Move {
  const follow: BackgroundFollow = {
    kind: 'retransform', id: origin.backgroundId, oldTransform: origin.oldTransform, newTransform: origin.newTransform,
  };
  return { ref, follow, overlays, update: originUpdate(origin, uid, Date.now()) };
}

async function stagePlacement(
  db: AdminFirestore, tx: Transaction, input: ApplyPlacementScaleInput, at: string,
): Promise<Staged | Unstaged> {
  const { ref, row } = await readOrigin(db, tx, input.companyId, input.origin);
  if (row === null) return UNMEASURABLE;
  const fileRef = fileRecordRef(db, BACKGROUND_FILE_CUSTODY, row.fileId);
  const snap = await tx.get(fileRef);
  const data = snap.exists ? snap.data() : undefined;
  const revision = readFileMeasurementScale(data?.[MEASUREMENT_SCALE_FIELD])?.revision ?? 0;
  const command = originCommand(row, input.origin, revision);
  if (command === null) return UNMEASURABLE;
  const fileInput: ApplyDrawingScaleInput = { custody: BACKGROUND_FILE_CUSTODY, fileId: row.fileId, uid: input.uid, command };
  const decision = decideMeasurementScaleWrite(data, fileInput, at);
  // Το αρχείο πρέπει να ανήκει στον ΙΔΙΟ ενοικιαστή με την αφετηρία — αλλιώς είναι ξένο, και ξένο ≡ ανύπαρκτο.
  if (decision.owner !== null && !isPayloadOwnedByCompany(decision.owner, input.companyId)) return { input: null, outcome: { kind: 'not-found' } };
  if (decision.update === null) return { input: fileInput, decision, outcome: passThrough(decision.outcome) };
  const overlays = await overlaysOf(db, tx, input.companyId, input.origin.backgroundId);
  const origin = originMove(ref, input.origin, overlays, input.uid);
  return { input: fileInput, decision, outcome: await stageProjections(db, tx, fileInput, decision, input.companyId, origin) };
}

/**
 * **Η βαθμονόμηση του viewer (ή η αναίρεσή της) ως ΜΙΑ πράξη**: θέση + βαθμονόμηση της αφετηρίας, τα overlays της, η
 * κλίμακα του αρχείου και η ακολουθία των άλλων υποβάθρων — όλα ή τίποτα. Η αφετηρία δεν αλλάζει αν δεν γραφτεί το αρχείο.
 * Σφάλματα αφετηρίας (ξένη · κλειδωμένη · άλλη θέση) **πετιούνται**, όπως στον παλιό δρόμο, για να τα απαντήσει ο route.
 */
export async function applyPlacementScale(
  db: AdminFirestore,
  input: ApplyPlacementScaleInput,
  now: () => string = nowISO,
): Promise<ApplyPlacementScaleOutcome> {
  const at = now();
  const staged = await db.runTransaction((tx) => stagePlacement(db, tx, input, at));
  if (staged.input === null) return staged.outcome;
  await audit(staged);
  const { outcome } = staged;
  return outcome.kind === 'written' ? { ...outcome, fileId: staged.input.fileId } : outcome;
}
