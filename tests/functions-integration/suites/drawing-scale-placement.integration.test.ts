/**
 * =============================================================================
 * Integration test — η βαθμονόμηση του viewer ως ΜΙΑ συναλλαγή (ADR-340 §3.13 Β)
 * =============================================================================
 *
 * `applyPlacementScale` (`src/server/files/drawing-scale.server.ts`) απέναντι σε ΖΩΝΤΑΝΟ Firestore emulator (Admin SDK).
 * Διάδοχος των τριών tests του `CalibrationRemapService` που διαγράφηκαν στη Φάση 5 — και δύο ακόμη που ΜΟΝΟ αληθινή
 * συναλλαγή αποδεικνύει: σε άρνηση (μπαγιάτικη θέση · κλειδωμένο) δεν γράφεται ΤΙΠΟΤΑ, ούτε στο αρχείο.
 *
 * Τι ΔΕΝ μπορεί να πει η σουίτα με ψεύτικη βάση (`src/server/files/__tests__/drawing-scale.server.test.ts`):
 *   - ότι το ερώτημα των overlays (`companyId` + `backgroundId`) φέρνει ΜΟΝΟ τα δικά μας, από αληθινή συλλογή·
 *   - ότι αρχείο + υπόβαθρο + overlays γράφονται (ή δεν γράφονται) ΜΑΖΙ·
 *   - ότι η γεωμετρία που αποθηκεύεται κρατά τη θέση στον κόσμο (ο ίδιος πυρήνας `overlay-geometry-remap`).
 *
 * Το σενάριο (εικόνα 1000×800 · σκηνή σε μέτρα · δύο σημεία 400 px = 4 m) είναι το ΙΔΙΟ με της σουίτας ψεύτικης βάσης,
 * ώστε οι δύο να κρίνουν την ίδια πράξη σε δύο βαθμίδες.
 *
 * Run: `npm run test:functions-integration -- drawing-scale-placement`
 * Prerequisite: `firebase emulators:start --only firestore`.
 *
 * @see ADR-340 §3.13 Β (ΚΕΝΟ Α — η βαθμονόμηση του viewer είναι ΜΙΑ πράξη)
 */

import { getAdminApp, clearFirestore, teardown } from '../_harness/emulator';
import { COLLECTIONS } from '@/config/firestore-collections';
import type {
  BackgroundTransform,
  CalibrationData,
  NaturalBounds,
  Point2D,
  ProviderMetadata,
} from '@/subapps/dxf-viewer/floorplan-background/providers/types';
import type { OverlayGeometry } from '@/types/floorplan-overlays';
import type { DrawingScaleOrigin } from '@/server/files/drawing-scale-origin';

// ============================================================================
// FIXTURES
// ============================================================================

const COMPANY_A = 'co-alpha';
const COMPANY_B = 'co-bravo';
const FLOOR_A = 'floor-101';
const ACTOR = 'integration-actor';
const NOW = '2026-11-30T10:00:00.000Z';

const NATURAL_BOUNDS: NaturalBounds = { width: 1000, height: 800 };
const META_IMG: ProviderMetadata = {
  pdfPageNumber: undefined,
  imageOrientation: 1,
  imageMimeType: 'image/png',
  imageDecoderUsed: 'native',
};

/** Η θέση πριν και μετά τη βαθμονόμηση — 0,02 m/pixel × 1000 pixel = 20 m ανά πλάτος πηγής. */
const OLD: BackgroundTransform = { translateX: 5, translateY: -3, scaleX: 0.01, scaleY: 0.01, rotation: 0 };
const NEW: BackgroundTransform = { translateX: 7, translateY: -1, scaleX: 0.02, scaleY: 0.02, rotation: 0 };

const CALIBRATION: CalibrationData = {
  method: 'two-point',
  pointA: { x: 100, y: 100 },
  pointB: { x: 500, y: 100 },
  realDistance: 4,
  unit: 'm',
  rotationDerived: false,
  calibratedAt: 1,
  // Ο πελάτης «δηλώνει» άλλον βαθμονομητή — ο server γράφει την ταυτότητα του αιτήματος.
  calibratedBy: 'forged-by-client',
  sceneUnits: 'm',
};

const POLYGON: Point2D[] = [{ x: 10, y: 20 }, { x: 30, y: 40 }, { x: 0, y: 0 }];

// Lazy imports — οι υπηρεσίες διαβάζουν το FIRESTORE_EMULATOR_HOST στην εκκίνηση του SDK (setup-env.ts).
async function loadServices() {
  const { FloorplanBackgroundService } = await import('@/services/floorplan-background/floorplan-background.service');
  const { applyPlacementScale } = await import('@/server/files/drawing-scale.server');
  const { applyTransform } = await import('@/services/floorplan-background/overlay-geometry-remap');
  const { BackgroundLockedError, CalibrationStaleError } = await import('@/services/floorplan-background/background-ownership');
  return { FloorplanBackgroundService, applyPlacementScale, applyTransform, BackgroundLockedError, CalibrationStaleError };
}

// ============================================================================
// SEED HELPERS
// ============================================================================

const db = () => getAdminApp().firestore();

function poly(...vertices: Point2D[]): OverlayGeometry {
  return { type: 'polygon', vertices };
}

function readVertices(raw: unknown): Point2D[] {
  const g = raw as OverlayGeometry | undefined;
  return g?.type === 'polygon' ? g.vertices : [];
}

/** Το αρχείο του υποβάθρου: εταιρικό, εικόνα, χωρίς δηλωμένη κλίμακα. */
async function seedFile(fileId: string, companyId = COMPANY_A): Promise<void> {
  await db().collection(COLLECTIONS.FILES).doc(fileId).set({ id: fileId, companyId, ext: 'png', contentType: 'image/png' });
}

/** Υπόβαθρο γεννημένο από την ΥΠΗΡΕΣΙΑ (αληθινό σχήμα εγγράφου), τοποθετημένο στο `OLD`. */
async function seedBackground(fileId: string, extra: Record<string, unknown> = {}): Promise<string> {
  const { FloorplanBackgroundService } = await loadServices();
  const bg = await FloorplanBackgroundService.create({
    companyId: COMPANY_A,
    floorId: FLOOR_A,
    fileId,
    providerId: 'image',
    providerMetadata: META_IMG,
    naturalBounds: NATURAL_BOUNDS,
    createdBy: ACTOR,
  });
  await db().collection(COLLECTIONS.FLOORPLAN_BACKGROUNDS).doc(bg.id).update({ transform: OLD, ...extra });
  return bg.id;
}

async function seedOverlay(args: { companyId?: string; backgroundId: string; geometry?: OverlayGeometry }): Promise<string> {
  const ref = db().collection(COLLECTIONS.FLOORPLAN_OVERLAYS).doc();
  await ref.set({
    id: ref.id,
    companyId: args.companyId ?? COMPANY_A,
    floorId: FLOOR_A,
    backgroundId: args.backgroundId,
    ...(args.geometry ? { geometry: args.geometry } : {}),
    role: 'auxiliary',
    createdAt: 1,
    updatedAt: 1,
    createdBy: ACTOR,
  });
  return ref.id;
}

const calibrate = (backgroundId: string, oldTransform: BackgroundTransform = OLD): DrawingScaleOrigin =>
  ({ backgroundId, oldTransform, newTransform: NEW, calibration: CALIBRATION });

async function run(origin: DrawingScaleOrigin, companyId = COMPANY_A) {
  const { applyPlacementScale } = await loadServices();
  return applyPlacementScale(db(), { companyId, uid: ACTOR, origin }, () => NOW);
}

const overlayData = async (id: string) => (await db().collection(COLLECTIONS.FLOORPLAN_OVERLAYS).doc(id).get()).data();
const backgroundData = async (id: string) => (await db().collection(COLLECTIONS.FLOORPLAN_BACKGROUNDS).doc(id).get()).data();
const fileData = async (id: string) => (await db().collection(COLLECTIONS.FILES).doc(id).get()).data();

function expectSamePoint(actual: Point2D, expected: Point2D): void {
  expect(actual.x).toBeCloseTo(expected.x, 9);
  expect(actual.y).toBeCloseTo(expected.y, 9);
}

// ============================================================================
// SUITES
// ============================================================================

describe('applyPlacementScale — η βαθμονόμηση του viewer σε ζωντανή συναλλαγή', () => {
  beforeAll(() => {
    getAdminApp();
  });

  afterAll(async () => {
    await teardown();
  });

  beforeEach(async () => {
    await clearFirestore();
  });

  it('θέση + βαθμονόμηση + overlays + κλίμακα αρχείου γράφονται ΜΑΖΙ, και κάθε κορυφή κρατά τη θέση της στον κόσμο', async () => {
    const { applyTransform } = await loadServices();
    await seedFile('file_calib');
    const bgId = await seedBackground('file_calib');
    const overlayId = await seedOverlay({ backgroundId: bgId, geometry: poly(...POLYGON) });

    const outcome = await run(calibrate(bgId));

    expect(outcome).toMatchObject({
      kind: 'written',
      fileId: 'file_calib',
      followed: { backgrounds: 1, overlaysRemapped: 1, overlaysSkipped: 0 },
    });

    const bg = await backgroundData(bgId);
    expect(bg?.transform).toEqual(NEW);
    expect(bg?.calibration).toMatchObject({ method: 'two-point', realDistance: 4, unit: 'm' });
    // Η ταυτότητα του βαθμονομητή είναι του αιτήματος, ποτέ του πελάτη.
    expect(bg?.calibration?.calibratedBy).toBe(ACTOR);

    // Η κλίμακα γράφτηκε στο ΑΡΧΕΙΟ (η μία αλήθεια), παραγμένη από τη νέα θέση: 0,02 m/px × 1000 px.
    const file = await fileData('file_calib');
    expect(file?.measurementScale?.revision).toBe(1);
    expect(file?.measurementScale?.pages?.['1']?.metresPerSourceWidth).toBeCloseTo(20, 9);

    // Αναλλοίωτο: NEW(κορυφή_νέα) === OLD(κορυφή_παλιά), με τον ΙΔΙΟ πυρήνα που ζωγραφίζει η οθόνη.
    const remapped = readVertices((await overlayData(overlayId))?.geometry);
    expect(remapped).toHaveLength(POLYGON.length);
    POLYGON.forEach((vertex, i) => expectSamePoint(applyTransform(remapped[i], NEW), applyTransform(vertex, OLD)));
    // Και πράγματι μετακινήθηκαν (το test δεν περνά με «τίποτα δεν άλλαξε»).
    expect(remapped[0]).not.toEqual(POLYGON[0]);
  });

  it('overlays άλλης εταιρείας και άλλου υποβάθρου ΔΕΝ αγγίζονται', async () => {
    await seedFile('file_scope');
    await seedFile('file_other');
    const bgId = await seedBackground('file_scope');
    const otherBgId = await seedBackground('file_other');
    const mine = await seedOverlay({ backgroundId: bgId, geometry: poly(...POLYGON) });
    const foreignCompany = await seedOverlay({ companyId: COMPANY_B, backgroundId: bgId, geometry: poly(...POLYGON) });
    const otherBackground = await seedOverlay({ backgroundId: otherBgId, geometry: poly(...POLYGON) });

    const outcome = await run(calibrate(bgId));

    expect(outcome).toMatchObject({ kind: 'written', followed: { overlaysRemapped: 1, overlaysSkipped: 0 } });
    expect(readVertices((await overlayData(mine))?.geometry)[0]).not.toEqual(POLYGON[0]);
    expect(readVertices((await overlayData(foreignCompany))?.geometry)).toEqual(POLYGON);
    expect(readVertices((await overlayData(otherBackground))?.geometry)).toEqual(POLYGON);
    // Το άλλο υπόβαθρο (άλλο αρχείο) μένει όπου ήταν.
    expect((await backgroundData(otherBgId))?.transform).toEqual(OLD);
  });

  it('overlay χωρίς γεωμετρία μετριέται ως παραλειμμένο και μένει ανέγγιχτο — ποτέ σιωπηλός μηδενισμός', async () => {
    await seedFile('file_malformed');
    const bgId = await seedBackground('file_malformed');
    const good = await seedOverlay({ backgroundId: bgId, geometry: poly({ x: 8, y: 8 }) });
    const broken = await seedOverlay({ backgroundId: bgId });

    const outcome = await run(calibrate(bgId));

    expect(outcome).toMatchObject({ kind: 'written', followed: { overlaysRemapped: 1, overlaysSkipped: 1 } });
    expect(readVertices((await overlayData(good))?.geometry)[0]).not.toEqual({ x: 8, y: 8 });
    expect((await overlayData(broken))?.geometry).toBeUndefined();
    // Η βαθμονόμηση η ίδια γράφτηκε.
    expect((await backgroundData(bgId))?.transform).toEqual(NEW);
  });

  it('🔴 μπαγιάτικη θέση (άλλη καρτέλα την άλλαξε) ⇒ άρνηση, και ΤΙΠΟΤΑ δεν γράφεται — ούτε στο αρχείο', async () => {
    const { CalibrationStaleError } = await loadServices();
    await seedFile('file_stale');
    const bgId = await seedBackground('file_stale');
    const overlayId = await seedOverlay({ backgroundId: bgId, geometry: poly(...POLYGON) });
    const staleOld: BackgroundTransform = { ...OLD, translateX: 99 };

    await expect(run(calibrate(bgId, staleOld))).rejects.toBeInstanceOf(CalibrationStaleError);

    expect((await backgroundData(bgId))?.transform).toEqual(OLD);
    expect((await backgroundData(bgId))?.calibration).toBeNull();
    expect(readVertices((await overlayData(overlayId))?.geometry)).toEqual(POLYGON);
    expect((await fileData('file_stale'))?.measurementScale).toBeUndefined();
  });

  it('🔴 κλειδωμένο υπόβαθρο ⇒ άρνηση, και ΤΙΠΟΤΑ δεν γράφεται', async () => {
    const { BackgroundLockedError } = await loadServices();
    await seedFile('file_locked');
    const bgId = await seedBackground('file_locked', { locked: true });
    const overlayId = await seedOverlay({ backgroundId: bgId, geometry: poly(...POLYGON) });

    await expect(run(calibrate(bgId))).rejects.toBeInstanceOf(BackgroundLockedError);

    expect((await backgroundData(bgId))?.transform).toEqual(OLD);
    expect(readVertices((await overlayData(overlayId))?.geometry)).toEqual(POLYGON);
    expect((await fileData('file_locked'))?.measurementScale).toBeUndefined();
  });

  it('🔴 υπόβαθρο άλλης εταιρείας ⇒ άρνηση, και ΤΙΠΟΤΑ δεν γράφεται', async () => {
    await seedFile('file_foreign');
    const bgId = await seedBackground('file_foreign');

    await expect(run(calibrate(bgId), COMPANY_B)).rejects.toBeDefined();

    expect((await backgroundData(bgId))?.transform).toEqual(OLD);
    expect((await fileData('file_foreign'))?.measurementScale).toBeUndefined();
  });
});
