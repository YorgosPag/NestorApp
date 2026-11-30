'use client';

/**
 * @fileoverview 📏 **Το εργαλείο «Ορισμός κλίμακας» πάνω στο σχέδιο** — ΕΝΑ hook για τον επεξεργαστή θέσεων λήψης ΚΑΙ τον
 * θεατή του γραφείου (ADR-340 §3.13 · ADR-897 §3.12).
 * @related ./ScaleCalibrationPanel (η φόρμα) · MeasureToolOverlay `onCapture` (τα δύο κλικ) · lib/files/measurement-scale
 * @module components/shared/files/media/calibration/use-scale-calibration-tool
 *
 * 🏆 **Bluebeam «Calibrate» / Revit «Scale» — και πέρα από αυτά**:
 *   - τα δύο σημεία πατιούνται **στο ίδιο το σχέδιο**, με ζουμ, μετακίνηση και snap (όχι σε μικρογραφία 640×420)·
 *   - PDF με δηλωμένη κλίμακα (AutoCAD/Revit/ArchiCAD) ⇒ **ένα κλικ**, χωρίς μέτρηση·
 *   - τυποποιημένη κλίμακα (1:50 · 1:100) από το φυσικό μέγεθος της σελίδας·
 *   - **μέτρηση ελέγχου** με ένδειξη απόκλισης, και **κούμπωμα** σε τυποποιημένη κλίμακα όταν η μέτρηση πέφτει κοντά.
 * 🔑 Το hook δεν ξέρει τον φιλοξενούμενο: παίρνει θέμα, παράθυρο πηγής και διαστάσεις εικόνας, δίνει μονάδες μέτρησης.
 */

import { useCallback, useMemo, useState } from 'react';

import type { CalibrationUnit, PixelPoint, PixelSize } from '@/lib/geometry/scale-calibration';
import type { SourceFrame } from '@/lib/listings/capture-spot-frame';
import {
  imagePixelToSource,
  measurementViewOf,
  metresPerSourceWidthFromTwoPoints,
  metresPerSourceWidthOfRatio,
  resolveMeasurementScale,
  scaleCheckDeviation,
  sourceAspectOf,
  unitsPerMeterOfPageScale,
  MEASUREMENT_SCALE_DEFAULT_PAGE,
  type MeasurementScaleSubject,
  type MeasurementView,
  type PageScaleInput,
  type ResolvedMeasurementScale,
} from '@/lib/files/measurement-scale';
import type { EmbeddedPdfScale, PdfMeasureFacts } from '@/lib/files/pdf-page-measure-facts';

import { useFileMeasurementScale, type FileMeasurementScaleState } from './use-file-measurement-scale';
import { usePdfMeasureFacts } from './use-pdf-measure-facts';

export interface CapturedSegment {
  readonly a: PixelPoint;
  readonly b: PixelPoint;
}

/** Ό,τι πληκτρολογεί ο άνθρωπος για ένα τμήμα. */
export interface KnownDistance {
  readonly distance: number;
  readonly unit: CalibrationUnit;
}

export type CalibrationTarget = 'reference' | 'check';

export interface ScaleCalibrationToolInput {
  readonly subject: MeasurementScaleSubject | null;
  /** Το παράθυρο της πηγής που δείχνει η εικόνα (PNG δημοσίευσης· `FULL_PDF_PAGE_FRAME` στον θεατή· `null` για εικόνα). */
  readonly frame: SourceFrame | null;
  readonly image: PixelSize | null;
  /** Η κλίμακα του υποβάθρου ορόφου — **μόνο** όταν το αρχείο είναι το υπόβαθρο (κληρονομιά ADR-340 Phase 9). */
  readonly legacyUnitsPerMeter?: number | null;
}

export interface ScaleCalibrationTool {
  readonly resolved: ResolvedMeasurementScale;
  /** Υπάρχει αρχείο, όψη και εικόνα ⇒ μπορεί να βαθμονομηθεί. */
  readonly canCalibrate: boolean;
  readonly active: boolean;
  readonly start: () => void;
  readonly stop: () => void;
  readonly target: CalibrationTarget;
  readonly setTarget: (target: CalibrationTarget) => void;
  /** Το `onCapture` του `MeasureToolOverlay` — μόνο όσο το εργαλείο είναι ενεργό. */
  readonly capture: (a: PixelPoint, b: PixelPoint) => void;
  readonly reference: CapturedSegment | null;
  readonly check: CapturedSegment | null;
  readonly facts: PdfMeasureFacts | null;
  readonly store: FileMeasurementScaleState;
  /** Μέτρα ανά πλάτος πηγής από το τμήμα αναφοράς — `null` ως να μετρηθεί σωστά. */
  readonly metresFromReference: (known: KnownDistance) => number | null;
  /** Η απόκλιση της μέτρησης ελέγχου για μια υποψήφια κλίμακα (`+0.02` = 2 %). */
  readonly checkDeviation: (metresPerSourceWidth: number, known: KnownDistance) => number | null;
  readonly saveTwoPoint: (known: KnownDistance, check: KnownDistance | null) => Promise<boolean>;
  readonly savePreset: (ratio: number, check: KnownDistance | null) => Promise<boolean>;
  readonly saveEmbedded: (fact: EmbeddedPdfScale) => Promise<boolean>;
}

interface Geometry {
  readonly view: MeasurementView;
  readonly image: PixelSize;
}

function geometryOf(subject: MeasurementScaleSubject | null, frame: SourceFrame | null, image: PixelSize | null): Geometry | null {
  if (subject === null || image === null) return null;
  const view = measurementViewOf(subject.kind, frame);
  return view === null ? null : { view, image };
}

function checkOf(
  geometry: Geometry,
  metresPerSourceWidth: number,
  segment: CapturedSegment | null,
  known: KnownDistance | null,
): PageScaleInput['check'] {
  if (segment === null || known === null) return undefined;
  const upm = unitsPerMeterOfPageScale({ space: geometry.view.space, metresPerSourceWidth }, geometry.view, geometry.image.width);
  const deviation = upm === null ? null : scaleCheckDeviation(upm, segment.a, segment.b, known.distance, known.unit);
  if (deviation === null) return undefined;
  const { view, image } = geometry;
  return { a: imagePixelToSource(segment.a, image, view), b: imagePixelToSource(segment.b, image, view), ...known, deviation };
}

function inputOf(
  geometry: Geometry,
  metresPerSourceWidth: number,
  evidence: PageScaleInput['evidence'],
  check: PageScaleInput['check'],
): PageScaleInput | null {
  const sourceAspect = sourceAspectOf(geometry.image, geometry.view);
  if (sourceAspect === null) return null;
  return { space: geometry.view.space, metresPerSourceWidth, sourceAspect, evidence, ...(check === undefined ? {} : { check }) };
}

function useCalibrationState() {
  const [active, setActive] = useState(false);
  const [target, setTarget] = useState<CalibrationTarget>('reference');
  const [reference, setReference] = useState<CapturedSegment | null>(null);
  const [check, setCheck] = useState<CapturedSegment | null>(null);
  const reset = useCallback(() => { setTarget('reference'); setReference(null); setCheck(null); }, []);
  const start = useCallback(() => { reset(); setActive(true); }, [reset]);
  const stop = useCallback(() => { setActive(false); reset(); }, [reset]);
  const capture = useCallback((a: PixelPoint, b: PixelPoint) => {
    if (target === 'check') setCheck({ a, b });
    else setReference({ a, b });
  }, [target]);
  return { active, target, setTarget, reference, check, start, stop, capture };
}

type CalibrationState = ReturnType<typeof useCalibrationState>;

type Savers = Pick<ScaleCalibrationTool, 'metresFromReference' | 'checkDeviation' | 'saveTwoPoint' | 'savePreset' | 'saveEmbedded'>;

/** Οι τρεις δρόμοι αποθήκευσης + οι υπολογισμοί που τους προηγούνται — όλοι καταλήγουν στην ΙΔΙΑ εντολή `set`. */
function useScaleSavers(
  geometry: Geometry | null,
  state: CalibrationState,
  store: FileMeasurementScaleState,
  facts: PdfMeasureFacts | null,
): Savers {
  const metresFromReference = useCallback((known: KnownDistance) => (geometry === null || state.reference === null ? null
    : metresPerSourceWidthFromTwoPoints(state.reference.a, state.reference.b, known.distance, known.unit, geometry.image, geometry.view)),
  [geometry, state.reference]);

  const checkDeviation = useCallback((metres: number, known: KnownDistance) =>
    (geometry === null ? null : checkOf(geometry, metres, state.check, known)?.deviation ?? null), [geometry, state.check]);

  const save = useCallback(async (metres: number | null, evidence: PageScaleInput['evidence'], check: KnownDistance | null) => {
    if (geometry === null || metres === null) return false;
    const scale = inputOf(geometry, metres, evidence, checkOf(geometry, metres, state.check, check));
    if (scale === null) return false;
    const saved = await store.send({ op: 'set', page: MEASUREMENT_SCALE_DEFAULT_PAGE, scale });
    if (saved) state.stop();
    return saved;
  }, [geometry, state, store]);

  const saveTwoPoint = useCallback(async (known: KnownDistance, check: KnownDistance | null) => {
    const reference = state.reference;
    if (geometry === null || reference === null) return false;
    const { view, image: size } = geometry;
    const evidence = { kind: 'two-point' as const, a: imagePixelToSource(reference.a, size, view),
      b: imagePixelToSource(reference.b, size, view), ...known };
    return save(metresFromReference(known), evidence, check);
  }, [geometry, state.reference, save, metresFromReference]);

  const savePreset = useCallback((ratio: number, check: KnownDistance | null) =>
    save(facts === null ? null : metresPerSourceWidthOfRatio(ratio, facts.pageWidthPt), { kind: 'preset', ratio }, check), [facts, save]);

  const saveEmbedded = useCallback((fact: EmbeddedPdfScale) =>
    save(facts === null ? null : fact.metresPerPoint * facts.pageWidthPt, { kind: 'pdf-embedded', label: fact.label }, null), [facts, save]);

  return { metresFromReference, checkDeviation, saveTwoPoint, savePreset, saveEmbedded };
}

export function useScaleCalibrationTool(input: ScaleCalibrationToolInput): ScaleCalibrationTool {
  const { subject, frame, image, legacyUnitsPerMeter = null } = input;
  const state = useCalibrationState();
  const store = useFileMeasurementScale(subject);
  const geometry = useMemo(() => geometryOf(subject, frame, image), [subject, frame, image]);
  // 📐 ADR-922 §3.13 — πρώτα τα γεγονότα του manifest (ήρθαν με το έγγραφο)· το GET μόνο ως εφεδρεία, και μόνο στη βαθμονόμηση.
  const facts = usePdfMeasureFacts(
    subject?.fileId ?? null, subject?.custody ?? 'company', state.active && subject?.kind === 'pdf', subject?.pageFacts ?? null,
  );
  const resolved = useMemo(() => resolveMeasurementScale({
    frame, view: geometry?.view ?? null, image, fileScale: store.scale, legacyUnitsPerMeter,
  }), [frame, geometry, image, store.scale, legacyUnitsPerMeter]);
  const savers = useScaleSavers(geometry, state, store, facts);

  return {
    resolved, canCalibrate: geometry !== null, active: state.active, start: state.start, stop: state.stop,
    target: state.target, setTarget: state.setTarget, capture: state.capture, reference: state.reference,
    check: state.check, facts, store, ...savers,
  };
}
