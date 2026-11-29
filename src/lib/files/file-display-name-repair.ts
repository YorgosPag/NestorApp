/**
 * @fileoverview **Επισκευή αυτόματων ονομάτων αρχείων** — καθαρός σχεδιαστής (ADR-031 §displayName · ADR-887).
 * @module lib/files/file-display-name-repair
 *
 * 🔑 **Τι επισκευάζει** (μετρημένο 2026-11-29): (α) όνομα που έγραψε ο server **χωρίς μεταφραστή** — η κεφαλή είναι
 * τα ωμά κλειδιά «`<category> <purpose>`» («floorplans floor-floorplan - SP»)· (β) η παλιά χειρόγραφη ετικέτα της
 * αποθήκευσης ορόφου («… - Όροφος 3 - floor-3»)· (γ) αρχείο ορόφου χωρίς δεσμό στο κτίριό του (`linkedTo`).
 *
 * 🛡️ **Ποτέ μετονομασία ανθρώπου**: ένα όνομα αλλάζει ΜΟΝΟ αν η κεφαλή του είναι **ακριβώς** κεφαλή μηχανής (ωμή ή
 * σωστή) — και η ουρά ξαναγράφεται μόνο αν είναι **ακριβώς** η ετικέτα οντότητας που έβαλε η μηχανή· αλλιώς μένει
 * όπως είναι. Η κεφαλή βγαίνει από τον **ΙΔΙΟ** `buildFileDisplayName` που γεννά τα νέα ονόματα — κανένας δεύτερος κανόνας.
 * Λέξη που λείπει από το λεξικό ⇒ **καμία** εγγραφή, αναφορά `missing-label` (ορατή, όχι «διορθωμένη»).
 */

import type { EntityType, FileCategory, FileDomain } from '@/config/domain-constants';
import { ENTITY_TYPES } from '@/config/domain-constants';
import { storedFloorLabel, type StoredFloorNaming } from '@/lib/floor/floor-label-bundle';
import { fileLinkTag } from '@/lib/files/file-link-tag';
import { buildFileDisplayName, type FileLabels } from '@/services/upload/utils/file-display-name';

/** Τα πεδία ενός `files/{id}` που κρίνουν το όνομά του. */
export interface RepairableFileRecord {
  readonly id: string;
  readonly displayName: string;
  readonly domain: FileDomain;
  readonly category: FileCategory;
  readonly purpose?: string;
  /** Λείπει από παλιά πρόχειρα εταιρείας· δεν συμμετέχει στο όνομα, μόνο στην ετικέτα/δεσμό ορόφου. */
  readonly entityType?: EntityType;
  readonly entityId: string;
  readonly entityLabel?: string;
  readonly linkedTo?: readonly string[];
}

/** Ο όροφος-κάτοχος ενός αρχείου ορόφου. */
export interface RepairFloor extends StoredFloorNaming {
  readonly buildingId?: string | null;
}

export type FileRepairReason = 'raw-label-head' | 'floor-label' | 'missing-building-link';

export interface FileRepairFields {
  readonly displayName?: string;
  readonly entityLabel?: string;
  readonly linkedTo?: string[];
}

export type FileRepairPlan =
  | { readonly kind: 'repair'; readonly id: string; readonly reasons: FileRepairReason[];
      readonly before: FileRepairFields; readonly after: FileRepairFields }
  | { readonly kind: 'missing-label'; readonly id: string; readonly displayName: string; readonly head: string };

/** Η παλιά χειρόγραφη ετικέτα της αποθήκευσης ορόφου (δεδομένο προς αναγνώριση, όχι κείμενο οθόνης). */
const LEGACY_HAND_FLOOR_LABEL = /^Όροφος (-?\d+)$/u;
const UNTRANSLATED = /(?:^|\s)(?:categories|purposes)\./u;
const SEPARATOR = ' - ';

/** Η κεφαλή του ονόματος — από τον ΙΔΙΟ builder με τα νέα αρχεία. */
function headOf(record: RepairableFileRecord, labels: FileLabels): string {
  return buildFileDisplayName({
    labels,
    entityType: record.entityType ?? ENTITY_TYPES.COMPANY,
    entityId: record.entityId,
    domain: record.domain,
    category: record.category,
    purpose: record.purpose,
  }).displayName;
}

/** Η κεφαλή που έγραφε ο server χωρίς μεταφραστή: τα ωμά κλειδιά. */
function rawHeadOf(record: RepairableFileRecord): string {
  return record.purpose ? `${record.category} ${record.purpose}` : record.category;
}

/** Η ουρά μετά από μια κεφαλή μηχανής — `undefined` αν το όνομα δεν ξεκινά με καμία. */
function tailAfterMachineHead(displayName: string, heads: readonly string[]): { head: string; tail: string } | undefined {
  for (const head of heads) {
    if (displayName === head) return { head, tail: '' };
    if (displayName.startsWith(head + SEPARATOR)) return { head, tail: displayName.slice(head.length + SEPARATOR.length) };
  }
  return undefined;
}

/** Η ετικέτα που θα έδινε σήμερα η μηχανή — μόνο για αρχείο ορόφου με αναγνωρίσιμη αυτόματη ετικέτα. */
function relabel(record: RepairableFileRecord, floor: RepairFloor | undefined): string | undefined {
  if (record.entityType !== ENTITY_TYPES.FLOOR || !floor || !record.entityLabel) return undefined;
  const canonical = storedFloorLabel(floor);
  const hand = LEGACY_HAND_FLOOR_LABEL.exec(record.entityLabel);
  const handMatches = hand !== null && Number(hand[1]) === floor.number;
  const isShortCode = !!floor.name && record.entityLabel === floor.name;
  if (record.entityLabel === canonical || (!handMatches && !isShortCode)) return undefined;
  return canonical;
}

/** Η νέα ουρά: ξαναγράφεται ΜΟΝΟ αν είναι ακριβώς η ετικέτα μηχανής (± η παλιά περιγραφή `floor-N`). */
function nextTail(tail: string, record: RepairableFileRecord, floor: RepairFloor | undefined, label: string | undefined): string {
  if (!label || !record.entityLabel) return tail;
  const machineTails = [record.entityLabel];
  if (floor) machineTails.push(`${record.entityLabel}${SEPARATOR}floor-${floor.number}`);
  return machineTails.includes(tail) ? label : tail;
}

function linkRepair(record: RepairableFileRecord, floor: RepairFloor | undefined): string[] | undefined {
  if (record.entityType !== ENTITY_TYPES.FLOOR || !floor?.buildingId) return undefined;
  const tag = fileLinkTag(ENTITY_TYPES.BUILDING, floor.buildingId);
  const current = record.linkedTo ?? [];
  return current.includes(tag) ? undefined : [...current, tag];
}

/** Το σχέδιο επισκευής ενός αρχείου — `null` όταν δεν χρειάζεται τίποτα. */
export function planFileRepair(
  record: RepairableFileRecord,
  floor: RepairFloor | undefined,
  labels: FileLabels,
): FileRepairPlan | null {
  const head = headOf(record, labels);
  const rawHead = rawHeadOf(record);
  const machine = tailAfterMachineHead(record.displayName, rawHead === head ? [head] : [rawHead, head]);
  if (machine && UNTRANSLATED.test(head)) return { kind: 'missing-label', id: record.id, displayName: record.displayName, head };

  const reasons: FileRepairReason[] = [];
  const before: { displayName?: string; entityLabel?: string; linkedTo?: string[] } = {};
  const after: { displayName?: string; entityLabel?: string; linkedTo?: string[] } = {};

  const label = machine ? relabel(record, floor) : undefined;
  const tail = machine ? nextTail(machine.tail, record, floor, label) : '';
  // Η ετικέτα αλλάζει ΜΟΝΟ μαζί με την ουρά: είναι η άγκυρα του `EntityFileDisplayPropagator` μέσα στο όνομα.
  const relabeled = machine !== undefined && label !== undefined && tail !== machine.tail;
  const displayName = machine ? (tail ? `${head}${SEPARATOR}${tail}` : head) : record.displayName;
  if (displayName !== record.displayName) {
    if (machine?.head === rawHead && rawHead !== head) reasons.push('raw-label-head');
    if (relabeled) reasons.push('floor-label');
    before.displayName = record.displayName;
    after.displayName = displayName;
    if (relabeled) { before.entityLabel = record.entityLabel; after.entityLabel = label; }
  }

  const linkedTo = linkRepair(record, floor);
  if (linkedTo) {
    reasons.push('missing-building-link');
    before.linkedTo = [...(record.linkedTo ?? [])];
    after.linkedTo = linkedTo;
  }
  return reasons.length > 0 ? { kind: 'repair', id: record.id, reasons, before, after } : null;
}
