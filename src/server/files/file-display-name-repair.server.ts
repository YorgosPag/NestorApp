/**
 * @fileoverview **Εκτελεστής επισκευής ονομάτων αρχείων** — διαβάζει, σχεδιάζει, γράφει (ADR-031 · ADR-887 · ADR-704).
 * @module server/files/file-display-name-repair.server
 *
 * Υποψήφια = (α) ονόματα που ξεκινούν με λατινικό πεζό (ωμά κλειδιά — κανένα αυτόματο ελληνικό όνομα δεν ξεκινά
 * έτσι) **∪** (β) όλα τα αρχεία ορόφου (ετικέτα + δεσμός κτιρίου). Η απόφαση ανά αρχείο είναι **μόνο** του
 * `planFileRepair`. Ιδεμπότητο: δεύτερη εκτέλεση = μηδέν εγγραφές.
 */

import 'server-only';

import type { DocumentData, Firestore, QueryDocumentSnapshot } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import { ENTITY_TYPES } from '@/config/domain-constants';
import { flushInBatches, type BatchUpdate } from '@/lib/admin-batch-utils';
import {
  planFileRepair,
  type FileRepairPlan,
  type RepairFloor,
  type RepairableFileRecord,
} from '@/lib/files/file-display-name-repair';
import { SERVER_FILE_LABELS } from '@/services/upload/utils/file-display-labels.server';
import type { ResolvedPerformer } from '@/server/lib/performer-stamp';

/** Το εύρος των ονομάτων που ξεκινούν με λατινικό πεζό: `[a, {)`. */
const RAW_NAME_RANGE = { from: 'a', to: '{' } as const;

export interface FileDisplayNameRepairReport {
  readonly dryRun: boolean;
  readonly scanned: number;
  readonly repairs: ReadonlyArray<Extract<FileRepairPlan, { kind: 'repair' }>>;
  readonly missingLabels: ReadonlyArray<Extract<FileRepairPlan, { kind: 'missing-label' }>>;
  readonly written: number;
  readonly batchErrors: readonly string[];
}

function repairableRecordOf(snap: QueryDocumentSnapshot<DocumentData>): RepairableFileRecord | null {
  const d = snap.data();
  if (typeof d.displayName !== 'string' || typeof d.category !== 'string') return null;
  return {
    id: snap.id,
    displayName: d.displayName,
    domain: d.domain,
    category: d.category,
    ...(typeof d.entityType === 'string' ? { entityType: d.entityType } : {}),
    entityId: typeof d.entityId === 'string' ? d.entityId : '',
    ...(typeof d.purpose === 'string' ? { purpose: d.purpose } : {}),
    ...(typeof d.entityLabel === 'string' ? { entityLabel: d.entityLabel } : {}),
    ...(Array.isArray(d.linkedTo) ? { linkedTo: d.linkedTo.filter((t): t is string => typeof t === 'string') } : {}),
  };
}

async function loadCandidates(db: Firestore): Promise<Map<string, QueryDocumentSnapshot<DocumentData>>> {
  // tenant-scope-exempt: μετάπτωση super-admin (ADR-703) πάνω σε ΟΛΟΥΣ τους μισθωτές· φρουρά στο createMigrationRoute.
  //   Κάθε επισκευή γράφει μόνο το ίδιο έγγραφο, και ο δεσμός `linkedTo` βγαίνει από τον όροφο ΤΟΥ αρχείου.
  const files = db.collection(COLLECTIONS.FILES);
  const [raw, floor] = await Promise.all([
    files.where('displayName', '>=', RAW_NAME_RANGE.from).where('displayName', '<', RAW_NAME_RANGE.to).get(),
    files.where('entityType', '==', ENTITY_TYPES.FLOOR).get(),
  ]);
  const byId = new Map<string, QueryDocumentSnapshot<DocumentData>>();
  for (const snap of [...raw.docs, ...floor.docs]) byId.set(snap.id, snap);
  return byId;
}

async function loadFloors(db: Firestore, records: readonly RepairableFileRecord[]): Promise<Map<string, RepairFloor>> {
  const ids = [...new Set(records.filter((r) => r.entityType === ENTITY_TYPES.FLOOR && r.entityId).map((r) => r.entityId))];
  if (ids.length === 0) return new Map();
  const snaps = await db.getAll(...ids.map((id) => db.collection(COLLECTIONS.FLOORS).doc(id)));
  const floors = new Map<string, RepairFloor>();
  for (const snap of snaps) {
    const d = snap.data();
    if (!d || typeof d.number !== 'number') continue;
    floors.set(snap.id, { number: d.number, name: d.name ?? null, longName: d.longName ?? null, kind: d.kind ?? null, buildingId: d.buildingId ?? null });
  }
  return floors;
}

/** Επισκευή ονομάτων αρχείων — `dryRun` = μόνο σχέδιο, καμία εγγραφή. */
export async function runFileDisplayNameRepair(
  db: Firestore,
  dryRun: boolean,
  performer: ResolvedPerformer,
): Promise<FileDisplayNameRepairReport> {
  const snaps = await loadCandidates(db);
  const records = [...snaps.values()].map(repairableRecordOf).filter((r): r is RepairableFileRecord => r !== null);
  const floors = await loadFloors(db, records);
  const plans = records
    .map((r) => planFileRepair(r, r.entityType === ENTITY_TYPES.FLOOR ? floors.get(r.entityId) : undefined, SERVER_FILE_LABELS))
    .filter((p): p is FileRepairPlan => p !== null);
  const repairs = plans.filter((p): p is Extract<FileRepairPlan, { kind: 'repair' }> => p.kind === 'repair');
  const missingLabels = plans.filter((p): p is Extract<FileRepairPlan, { kind: 'missing-label' }> => p.kind === 'missing-label');

  if (dryRun || repairs.length === 0) {
    return { dryRun, scanned: records.length, repairs, missingLabels, written: 0, batchErrors: [] };
  }
  const updates: BatchUpdate[] = repairs.flatMap((plan) => {
    const snap = snaps.get(plan.id);
    return snap ? [{ ref: snap.ref, data: { ...plan.after } }] : [];
  });
  const { written, errors } = await flushInBatches(db, updates, { collections: [COLLECTIONS.FILES], performer });
  return { dryRun, scanned: records.length, repairs, missingLabels, written, batchErrors: errors };
}
