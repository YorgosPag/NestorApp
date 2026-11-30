/**
 * Firestore Rules — `floorplan_backgrounds` (ADR-340 Phase 7 · §3.13 Β)
 *
 * Σχήμα κανόνα: read = `canReadBimPresentation(companyId)` (ADR-657 PRESENTATION — όλος ο μισθωτής, και ο
 * `external_user`) · write = `if false` (μόνο ο διακομιστής: `FloorplanBackgroundService`, ο ενορχηστρωτής κλίμακας
 * `server/files/drawing-scale.server`, το `floorplan-floor-wipe.service`).
 *
 * 🔑 Γιατί κανένας πελάτης δεν γράφει: η θέση (`transform`) είναι είσοδος της βαθμονόμησης, και τα `scale` ·
 * `calibration` γράφονται ΜΟΝΟ στην ίδια συναλλαγή με την κλίμακα του αρχείου και τα overlays. Ο παλιός κανόνας
 * (ρόλος + αμετάβλητα D6 + μετρικός φράχτης) φύλαγε πόρτα που κανένας client δεν χρησιμοποιούσε.
 *
 * @since 2026-05-07 (ADR-340 Phase 7) · 2026-11-30 (ADR-340 §3.13 Β — γράφει ο διακομιστής)
 */

import { assertFails } from '@firebase/rules-unit-testing';
import { getContext } from '../_harness/auth-contexts';
import { seedFloorplanBackground } from '../_harness/seed-helpers-dxf';
import {
  defineServerWrittenTenantAnchors,
  defineServerWrittenTenantCell,
  useServerWrittenTenantEmulator,
  type TenantPayload,
} from '../_harness/server-written-tenant-suite';
import { FIRESTORE_RULES_COVERAGE } from '../_registry/coverage-manifest';
import { PERSONA_CLAIMS } from '../_registry/personas';

export const COVERAGE = FIRESTORE_RULES_COVERAGE.find(
  (c) => c.collection === 'floorplan_backgrounds',
)!;

/** Το έγγραφο όπως το γεννά ο διακομιστής (`FloorplanBackgroundService.create`). */
const payload: TenantPayload = (companyId) => ({
  companyId,
  floorId: 'floor-test',
  fileId: 'file-test',
  providerId: 'pdf-page',
  providerMetadata: { pdfPageNumber: 1, imageDecoderUsed: 'native' },
  naturalBounds: { width: 1000, height: 800 },
  transform: { translateX: 0, translateY: 0, scaleX: 1, scaleY: 1, rotation: 0 },
  calibration: null,
  opacity: 1,
  visible: true,
  locked: false,
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  createdBy: PERSONA_CLAIMS.same_tenant_user.uid,
  updatedBy: PERSONA_CLAIMS.same_tenant_user.uid,
});

/**
 * Τα πεδία που ο παλιός κανόνας ΑΦΗΝΕ να γράφονται (`transform`, `opacity`) και εκείνα που ο μετρικός φράχτης έκλεινε
 * (`scale`, `calibration`) — με ΑΛΗΘΙΝΟ, δομικά έγκυρο σχήμα, ώστε η άρνηση να αποδίδεται στο σύνορο και όχι σε έλεγχο
 * σχήματος.
 */
const FORMER_CLIENT_WRITES: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
  ['transform', { transform: { translateX: 5, translateY: 5, scaleX: 2, scaleY: 2, rotation: 0 } }],
  ['opacity', { opacity: 0.4 }],
  ['scale', { scale: { unitsPerMeter: 250, sourceUnit: 'pixel' } }],
  ['calibration', {
    calibration: {
      method: 'two-point', pointA: { x: 0, y: 0 }, pointB: { x: 100, y: 0 },
      realDistance: 5000, unit: 'mm', rotationDerived: false, calibratedAt: 1_700_000_000_001, calibratedBy: 'user_1',
    },
  }],
];

describe('floorplan_backgrounds.rules — διαβάζει ο μισθωτής, γράφει ο ΔΙΑΚΟΜΙΣΤΗΣ (ADR-340 §3.13 Β)', () => {
  const env = useServerWrittenTenantEmulator();

  for (const cell of COVERAGE.matrix) {
    defineServerWrittenTenantCell(env, cell, COVERAGE.collection, payload);
  }
  defineServerWrittenTenantAnchors(env, COVERAGE.collection, payload);

  // Ο εσωτερικός χρήστης και ο διαχειριστής ΠΕΡΝΟΥΣΑΝ τον παλιό κανόνα για `transform` · `opacity`: αν κάποιος
  // ξανανοίξει `allow update` «μόνο για τη θέση», αυτό το test κοκκινίζει πρώτο — και ο super admin μαζί.
  describe.each(FORMER_CLIENT_WRITES)('⛔ καμία εγγραφή πελάτη — %s', (_field, patch) => {
    it.each(['same_tenant_user', 'same_tenant_admin', 'super_admin'] as const)('%s ⇒ ΑΡΝΗΣΗ', async (persona) => {
      const docId = 'rbg-server-authored';
      await seedFloorplanBackground(env(), docId);
      const doc = getContext(env(), persona).firestore().collection('floorplan_backgrounds').doc(docId);
      await assertFails(doc.update({ ...patch, updatedAt: 1_700_000_000_002 }));
    });
  });
});
