'use client';

/**
 * @fileoverview 📏 **Η κλίμακα μέτρησης ενός αρχείου στην οθόνη** — ανάγνωση από το ήδη φορτωμένο έγγραφο + εντολές με
 * αισιόδοξη ενημέρωση (ADR-340 §3.13 · ADR-897 §3.12).
 * @related services/filesystem/measurement-scale.client (ο δρόμος) · lib/files/measurement-scale (η μείωση)
 * @module components/shared/files/media/calibration/use-file-measurement-scale
 *
 * ⚡ **Αισιόδοξα, όπως το Google Docs**: η οθόνη εφαρμόζει **την ίδια** μείωση με τον γραφέα (`reduceMeasurementScale`)
 *   και δείχνει μέτρα αμέσως· η απάντηση του διακομιστή αντικαθιστά την πρόβλεψη, η άρνηση την αναιρεί.
 * 🔑 **Καμία δεύτερη συνδρομή**: η αλήθεια έρχεται με το έγγραφο του αρχείου που ο φιλοξενούμενος **ήδη** διαβάζει. Η
 *   τοπική τιμή ισχύει μόνο όσο το έγγραφο μένει το ίδιο αντικείμενο — νέα έκδοσή του (π.χ. από τη συνδρομή) νικά.
 * 🔁 Σύγκρουση (άλλη καρτέλα βαθμονόμησε πρώτη) ⇒ υιοθετούμε την τρέχουσα τιμή του διακομιστή και το λέμε.
 */

import { useCallback, useMemo, useState } from 'react';

import { nowISO } from '@/lib/date-local';
import {
  readFileMeasurementScale,
  reduceMeasurementScale,
  type FileMeasurementScale,
  type MeasurementScaleCommand,
  type MeasurementScaleSubject,
} from '@/lib/files/measurement-scale';
import { sendMeasurementScaleCommand, type MeasurementScaleFailure } from '@/services/filesystem/measurement-scale.client';

export type MeasurementScaleError = 'conflict' | MeasurementScaleFailure;

/** Το κλειδί i18n κάθε άρνησης κάτω από `files-media:floorplan.scale.error` — ΕΝΑΣ χάρτης για κάθε οθόνη βαθμονόμησης. */
export const MEASUREMENT_SCALE_ERROR_KEY = {
  conflict: 'conflict',
  rejected: 'rejected',
  'not-measurable': 'notMeasurable',
  network: 'network',
  'background-locked': 'backgroundLocked',
  'background-mismatch': 'backgroundMismatch',
  'too-many-overlays': 'tooManyOverlays',
} as const satisfies Readonly<Record<MeasurementScaleError, string>>;

/** Η εντολή χωρίς `expectedRevision` — το CAS το συμπληρώνει το hook από ό,τι δείχνει η οθόνη. */
export type MeasurementScaleIntent =
  | Omit<Extract<MeasurementScaleCommand, { op: 'set' }>, 'expectedRevision'>
  | Omit<Extract<MeasurementScaleCommand, { op: 'confirm' }>, 'expectedRevision'>
  | Omit<Extract<MeasurementScaleCommand, { op: 'clear' }>, 'expectedRevision'>;

export interface FileMeasurementScaleState {
  readonly scale: FileMeasurementScale | null;
  readonly saving: boolean;
  readonly error: MeasurementScaleError | null;
  /** `true` ⇒ αποθηκεύτηκε. Ποτέ δεν πετά. */
  readonly send: (intent: MeasurementScaleIntent) => Promise<boolean>;
  readonly dismissError: () => void;
}

interface Override {
  readonly key: string;
  /** Το έγγραφο πάνω στο οποίο στηρίχτηκε η πρόβλεψη — άλλο έγγραφο ⇒ η πρόβλεψη παλιώνει. */
  readonly basis: unknown;
  readonly scale: FileMeasurementScale | null;
}

const keyOf = (subject: MeasurementScaleSubject | null): string => (subject === null ? '' : `${subject.custody}:${subject.fileId}`);

/** Το CAS στο σύρμα — ανά μέλος της ένωσης, ώστε ο μεταγλωττιστής να κρατά το σχήμα κάθε εντολής. */
function withRevision(intent: MeasurementScaleIntent, expectedRevision: number): MeasurementScaleCommand {
  switch (intent.op) {
    case 'set': return { ...intent, expectedRevision };
    case 'confirm': return { ...intent, expectedRevision };
    case 'clear': return { ...intent, expectedRevision };
  }
}

export function useFileMeasurementScale(subject: MeasurementScaleSubject | null): FileMeasurementScaleState {
  const [override, setOverride] = useState<Override | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<MeasurementScaleError | null>(null);
  const key = keyOf(subject);
  const persisted = subject?.persisted;
  const stored = useMemo(() => readFileMeasurementScale(persisted), [persisted]);
  const live = override !== null && override.key === key && override.basis === persisted;
  const scale = live ? override.scale : stored;

  const send = useCallback(async (intent: MeasurementScaleIntent): Promise<boolean> => {
    if (subject === null || saving) return false;
    const command = withRevision(intent, scale?.revision ?? 0);
    const predicted = reduceMeasurementScale(scale, command, subject.kind, { by: '', at: nowISO() });
    if (predicted.outcome === 'rejected') { setError('rejected'); return false; }
    const adopt = (next: FileMeasurementScale | null) => setOverride({ key, basis: subject.persisted, scale: next });
    if (predicted.outcome === 'next') adopt(predicted.next);
    setSaving(true);
    setError(null);
    const result = await sendMeasurementScaleCommand(subject.fileId, subject.custody, command);
    setSaving(false);
    if (result.kind === 'written') { adopt(result.measurementScale); return true; }
    if (result.kind === 'conflict') { adopt(result.measurementScale); setError('conflict'); return false; }
    adopt(scale);
    setError(result.reason);
    return false;
  }, [subject, saving, scale, key]);

  const dismissError = useCallback(() => setError(null), []);
  return { scale, saving, error, send, dismissError };
}
