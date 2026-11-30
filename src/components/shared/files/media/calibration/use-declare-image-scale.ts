/**
 * 📏 **Μέτρηση εικόνας → κλίμακα του ΑΡΧΕΙΟΥ** — για όποια οθόνη βαθμονομεί μια εικόνα με τον `CalibrateScaleDialog`
 * εκτός της συλλογής (π.χ. η εισαγωγή κάτοψης, αμέσως μετά το ανέβασμα). ADR-340 §3.13 Β: ίδια σύνθεση
 * (`twoPointPageScaleInput`), ίδιος δρόμος (`sendMeasurementScaleCommand` → ενορχηστρωτής), ίδια μηνύματα με τη συλλογή.
 *
 * Απόρριψη ⇒ `Error` με το μεταφρασμένο μήνυμα: ο διάλογος το δείχνει και μένει ανοιχτός.
 *
 * @module components/shared/files/media/calibration/use-declare-image-scale
 */

'use client';

import { useCallback } from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  MEASUREMENT_SCALE_DEFAULT_PAGE,
  measurementViewOf,
  twoPointPageScaleInput,
} from '@/lib/files/measurement-scale';
import type { CustodyKind } from '@/lib/workspace/custody-scope';
import { sendMeasurementScaleCommand } from '@/services/filesystem/measurement-scale.client';
import type { CalibrationMeasurement } from '../CalibrateScaleDialog';
import { MEASUREMENT_SCALE_ERROR_KEY } from './use-file-measurement-scale';

const K = 'files-media:floorplan.scale.error';

export interface DeclareImageScaleTarget {
  readonly fileId: string;
  readonly custody: CustodyKind;
  /** Η αναθεώρηση που είδε η οθόνη (CAS) — `0` για αρχείο χωρίς κλίμακα, π.χ. μόλις ανέβηκε. */
  readonly expectedRevision: number;
}

export function useDeclareImageScale(target: DeclareImageScaleTarget | null) {
  const { t } = useTranslation(['files-media']);
  return useCallback(async (measurement: CalibrationMeasurement): Promise<void> => {
    const view = measurementViewOf('image', null);
    const scale = view === null || target === null
      ? null
      : twoPointPageScaleInput(measurement.a, measurement.b, measurement, measurement.image, view);
    if (target === null || scale === null) throw new Error(t(`${K}.${MEASUREMENT_SCALE_ERROR_KEY.rejected}`));
    const result = await sendMeasurementScaleCommand(target.fileId, target.custody, {
      op: 'set', page: MEASUREMENT_SCALE_DEFAULT_PAGE, expectedRevision: target.expectedRevision, scale,
    });
    if (result.kind === 'written') return;
    const reason = result.kind === 'conflict' ? 'conflict' : result.reason;
    throw new Error(t(`${K}.${MEASUREMENT_SCALE_ERROR_KEY[reason]}`));
  }, [target, t]);
}
