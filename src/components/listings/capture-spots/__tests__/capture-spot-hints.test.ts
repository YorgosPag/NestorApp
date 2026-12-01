/**
 * @fileoverview 💡 **ΤΙ ΠΡΟΤΕΙΝΟΥΝ ΤΑ ΜΕΤΑΔΕΔΟΜΕΝΑ** — πυξίδα και «από ψηλά» (ADR-897 Φ5.2 · §3.14).
 * @related ../capture-spot-hints.ts
 *
 * Π1 — καμία κάθετη λήψη ⇒ καμία πρόταση «από ψηλά»· με κάθετη λήψη, το **είδος** προτείνεται και μόνο του;
 * Π2 — περιστροφή μόνο με κατεύθυνση drone **και** βορρά της κάτοψης· μέγεθος μόνο με ύψος + φακό + κλίμακα της **ίδιας** κάτοψης;
 * Π3 — ο σπόρος της νέας τοποθέτησης παίρνει **γεγονότα** (φακός, αναλογία), ποτέ κρίσεις που ο άνθρωπος δεν δέχτηκε;
 * Π4 — η πυξίδα δεν προτείνει κατεύθυνση κώνου σε αποτύπωμα.
 */

import { degToRad } from '@/lib/geometry/angle';
import type { CaptureSurvey } from '@/lib/listings/capture-survey';
import type { PhotoCaptureSpot } from '@/lib/listings/photo-capture-spot';
import type { CaptureFactsSuggestion } from '@/services/filesystem/capture-facts.client';

import { compassHintOf, overheadHintOf, placementSeedOf } from '../capture-spot-hints';

const FACTS: CaptureFactsSuggestion = {
  fovRad: degToRad(73.7), compassRad: null, aspect: 0.75, overhead: { yawRad: degToRad(30), altitudeM: 30 },
};
const SURVEY: CaptureSurvey = { spots: new Map(), north: new Map([['plan', degToRad(10)]]) };
const SCALE = { floorplanId: 'plan', unitsPerMeter: 20, imageWidth: 2000 };

describe('Π1 — μόνο όταν η φωτογραφία λέει κάθετη λήψη', () => {
  it('χωρίς `overhead` ⇒ none', () => {
    expect(overheadHintOf({ ...FACTS, overhead: null }, null, SURVEY, 'plan', SCALE)).toEqual({ kind: 'none' });
    expect(overheadHintOf(null, null, SURVEY, 'plan', SCALE)).toEqual({ kind: 'none' });
  });

  it('κάθετη λήψη χωρίς τίποτε άλλο ⇒ προτείνεται μόνο το είδος', () => {
    const facts = { ...FACTS, overhead: { yawRad: null, altitudeM: null } };
    expect(overheadHintOf(facts, null, SURVEY, 'plan', null)).toEqual({ kind: 'suggest', rotationRad: null, extent: null });
  });
});

describe('Π2 — περιστροφή και μέγεθος', () => {
  it('πυξίδα 30° + βορράς 10° ⇒ 40°· 30 m με 73,7° × 20 px/m σε 2000 px ⇒ ~0,45', () => {
    const hint = overheadHintOf(FACTS, null, SURVEY, 'plan', SCALE);
    if (hint.kind !== 'suggest') throw new Error('expected suggestion');
    expect(hint.rotationRad).toBeCloseTo(degToRad(40), 9);
    expect(hint.extent).toBeCloseTo((2 * 30 * Math.tan(degToRad(36.85)) * 20) / 2000, 9);
  });

  it('χωρίς βορρά ⇒ καμία περιστροφή· κλίμακα ΑΛΛΗΣ κάτοψης ⇒ κανένα μέγεθος', () => {
    const hint = overheadHintOf(FACTS, null, { ...SURVEY, north: new Map() }, 'plan', { ...SCALE, floorplanId: 'other' });
    expect(hint).toEqual({ kind: 'suggest', rotationRad: null, extent: null });
  });

  it('με θέση, μετρά η κάτοψη της ΘΕΣΗΣ, όχι η ενεργή', () => {
    const placed: PhotoCaptureSpot = { floorplanFileId: 'plan', x: 0.5, y: 0.5, headingRad: 0, fovRad: 1 };
    const hint = overheadHintOf(FACTS, placed, SURVEY, 'elsewhere', SCALE);
    expect(hint.kind === 'suggest' && hint.extent).not.toBeNull();
  });
});

describe('Π3 — ο σπόρος της νέας τοποθέτησης', () => {
  it('από το έδαφος ⇒ ο φακός της φωτογραφίας', () => {
    expect(placementSeedOf({ kind: 'ground' }, FACTS)).toEqual({ kind: 'ground', fovRad: FACTS.fovRad });
  });

  it('από ψηλά ⇒ η αναλογία της φωτογραφίας, ΟΧΙ το προτεινόμενο μέγεθος αν δεν το δέχτηκε', () => {
    expect(placementSeedOf({ kind: 'overhead' }, FACTS)).toEqual({ kind: 'overhead', aspect: 0.75 });
    expect(placementSeedOf({ kind: 'overhead', extent: 0.4, headingRad: 1 }, FACTS))
      .toEqual({ kind: 'overhead', extent: 0.4, headingRad: 1, aspect: 0.75 });
  });
});

describe('Π4 — η πυξίδα αφορά μόνο τον κώνο', () => {
  it('αποτύπωμα ⇒ καμία πρόταση κατεύθυνσης κώνου', () => {
    const footprint: PhotoCaptureSpot = {
      kind: 'overhead', floorplanFileId: 'plan', x: 0.5, y: 0.5, headingRad: 0, extent: 0.2, aspect: 0.75,
    };
    expect(compassHintOf({ ...FACTS, compassRad: 1 }, footprint, SURVEY)).toEqual({ kind: 'none' });
  });
});
