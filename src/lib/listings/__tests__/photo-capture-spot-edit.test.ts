/**
 * @fileoverview 📍 **ΟΙ ΠΡΑΞΕΙΣ ΤΟΥ ΕΠΕΞΕΡΓΑΣΤΗ** — τοποθέτηση, στόχευση, πεδίο, ομάδες (ADR-897 Φ3).
 * @related lib/listings/photo-capture-spot-edit · lib/geometry/view-cone
 *
 * 🔴 Η κρίσιμη ερώτηση: *«υπολογίζεται η γωνία σε PIXEL;»* — σε κάτοψη 2:1, ο στόχος στο `(+0,1; −0,1)` κανονικοποιημένο
 * είναι **63,4°**, όχι 45°. Ένας επεξεργαστής που μετρούσε σε κλάσματα θα έδειχνε στον επισκέπτη άλλη κατεύθυνση από
 * αυτήν που έσυρε ο άνθρωπος.
 */

import { degToRad } from '@/lib/geometry/angle';
import { conePath, headingTowards, pointAlongHeading } from '@/lib/geometry/view-cone';
import {
  CAPTURE_EXEMPTION,
  MAX_PHOTO_FOV_RAD,
  MIN_PHOTO_FOV_RAD,
  readCaptureDeclaration,
  type CaptureDeclaration,
  type GroundCaptureSpot,
} from '@/lib/listings/photo-capture-spot';
import { MAX_FOOTPRINT_EXTENT, type OverheadCaptureSpot } from '@/lib/listings/photo-capture-footprint';
import {
  FOOTPRINT_HANDLES,
  aimSpot,
  captureSpotPlacementOf,
  groupCaptureSpots,
  nudgeSpot,
  placeSpot,
  resizeFootprint,
  resizeSpotFov,
  rotateSpot,
  resizeFootprintFrom,
  widenSpot,
  withCaptureKind,
} from '@/lib/listings/photo-capture-spot-edit';

const WIDE = { width: 2000, height: 1000 };
const SPOT: GroundCaptureSpot = { floorplanFileId: 'plan', x: 0.5, y: 0.5, headingRad: 0, fovRad: 1 };

describe('view-cone — 0 = πάνω, δεξιόστροφα', () => {
  it.each([
    [{ x: 0, y: -1 }, 0],
    [{ x: 1, y: 0 }, Math.PI / 2],
    [{ x: 0, y: 1 }, Math.PI],
    [{ x: -1, y: 0 }, (3 * Math.PI) / 2],
  ])('προς %p ⇒ %p', (target, expected) => {
    expect(headingTowards({ x: 0, y: 0 }, target)).toBeCloseTo(expected);
  });

  it('pointAlongHeading είναι το αντίστροφο του headingTowards', () => {
    const tip = pointAlongHeading({ x: 10, y: 10 }, 1.1, 5);
    expect(headingTowards({ x: 10, y: 10 }, tip)).toBeCloseTo(1.1);
  });

  it('ο κώνος ανοίγει προς τα πάνω (αρνητικό y)', () => {
    expect(conePath(Math.PI / 4, 10)).toMatch(/^M 0 0 L -7\.07\d* -7\.07/u);
  });
});

describe('placeSpot — μετακίνηση δεν είναι επαναπροσανατολισμός', () => {
  it('νέα φωτογραφία ⇒ προς τα πάνω, με το πεδίο που δόθηκε', () => {
    expect(placeSpot(null, 'plan', { x: 0.1234567, y: 1.4 }, { kind: 'ground', fovRad: 1.3 })).toEqual(
      { floorplanFileId: 'plan', x: 0.123457, y: 1, headingRad: 0, fovRad: 1.3 },
    );
  });

  it('ADR-897 §3.11 — υπο-pixel ακρίβεια: σε κάτοψη 5.000 px το βήμα είναι < 1 px (όχι 5 px)', () => {
    const at = { x: 0.5 + 1 / 5000 / 3, y: 0.5 }; // ένα τρίτο του pixel δεξιά από το κέντρο
    const placed = placeSpot(null, 'plan', at, { kind: 'ground', fovRad: 1.3 });
    expect(Math.abs(placed.x * 5000 - at.x * 5000)).toBeLessThan(0.01);
    expect(placed.x).not.toBe(0.5);
  });

  it('υπάρχουσα ⇒ κρατά κατεύθυνση και πεδίο, αλλάζει όροφο/θέση', () => {
    const moved = placeSpot({ ...SPOT, headingRad: 2, fovRad: 0.7 }, 'upstairs', { x: 0.2, y: 0.3 });
    expect(moved).toEqual({ floorplanFileId: 'upstairs', x: 0.2, y: 0.3, headingRad: 2, fovRad: 0.7 });
  });
});

describe('aimSpot — η γωνία μετριέται σε PIXEL', () => {
  it('σε κάτοψη 2:1, το (+0,1; −0,1) είναι 63,4° και όχι 45°', () => {
    const aimed = aimSpot(SPOT, { x: 0.6, y: 0.4 }, WIDE);
    expect(aimed.headingRad).toBeCloseTo(Math.atan2(200, 100));
  });

  it('στόχος πάνω στο σημείο ⇒ καμία αλλαγή', () => {
    expect(aimSpot(SPOT, { x: 0.5, y: 0.5 }, WIDE)).toBe(SPOT);
  });
});

describe('widenSpot — διπλάσιο της γωνίας από την κατεύθυνση, σφηνωμένο', () => {
  it('άκρη στις 30° δεξιά ⇒ πεδίο 60°', () => {
    const edge = pointAlongHeading({ x: 1000, y: 500 }, degToRad(30), 100);
    expect(widenSpot(SPOT, { x: edge.x / 2000, y: edge.y / 1000 }, WIDE).fovRad).toBeCloseTo(degToRad(60));
  });

  it('η αριστερή άκρη δίνει το ίδιο (συμμετρικό)', () => {
    const edge = pointAlongHeading({ x: 1000, y: 500 }, degToRad(-30), 100);
    expect(widenSpot(SPOT, { x: edge.x / 2000, y: edge.y / 1000 }, WIDE).fovRad).toBeCloseTo(degToRad(60));
  });

  it('πίσω από την κάμερα ⇒ σφήνωμα στο μέγιστο, ποτέ πεδίο που η πόρτα αρνείται', () => {
    const widened = widenSpot(SPOT, { x: 0.5, y: 0.9 }, WIDE);
    expect(widened.fovRad).toBe(MAX_PHOTO_FOV_RAD);
    expect(readCaptureDeclaration(widened)).not.toBeNull();
  });
});

describe('πληκτρολόγιο — όρια και κανονικοποίηση', () => {
  it('nudge σφηνώνει στην εικόνα', () => {
    expect(nudgeSpot({ ...SPOT, x: 0.99 }, 0.05, 0)).toMatchObject({ x: 1, y: 0.5 });
  });

  it('rotate τυλίγεται στο [0, 2π)', () => {
    expect(rotateSpot(SPOT, -degToRad(15)).headingRad).toBeCloseTo(degToRad(345));
  });

  it('resize σφηνώνει στο ελάχιστο', () => {
    expect(resizeSpotFov(SPOT, -10).fovRad).toBe(MIN_PHOTO_FOV_RAD);
  });
});

describe('groupCaptureSpots — οι τέσσερις ομάδες, με τη σειρά της αγγελίας', () => {
  it('χωρίς θέση · εδώ · αλλού · ορφανό', () => {
    const spots = new Map([
      ['b', { ...SPOT, floorplanFileId: 'ground' }],
      ['c', { ...SPOT, floorplanFileId: 'first' }],
      ['d', { ...SPOT, floorplanFileId: 'withdrawn' }],
      ['e', { ...SPOT, floorplanFileId: 'ground' }],
    ]);
    expect(groupCaptureSpots(['a', 'b', 'c', 'd', 'e'], spots, ['ground', 'first'], 'ground')).toEqual({
      unplaced: ['a'], exempt: [], here: ['b', 'e'], elsewhere: ['c'], orphaned: ['d'], displaced: [],
    });
  });

  it('📍 ADR-897 §3.7 — θέση που δεν υπάρχει στη νέα εικόνα ⇒ `displaced`, ποτέ «εδώ» (η αποσυρμένη κάτοψη προηγείται)', () => {
    const spots = new Map([
      ['b', { ...SPOT, floorplanFileId: 'ground' }],
      ['d', { ...SPOT, floorplanFileId: 'withdrawn' }],
    ]);
    expect(groupCaptureSpots(['b', 'd'], spots, ['ground'], 'ground', new Set(['b', 'd']))).toEqual({
      unplaced: [], exempt: [], here: [], elsewhere: [], orphaned: ['d'], displaced: ['b'],
    });
  });
});

describe('captureSpotPlacementOf — ο ΕΝΑΣ κριτής της ετικέτας, του μετρητή και της ταινίας (ADR-897 §3.9)', () => {
  const declared = new Set(['plan']);
  it('χωρίς θέση ⇒ unplaced · σε αποσυρμένη κάτοψη ⇒ orphaned (νικά το displaced) · εκτός εικόνας ⇒ displaced', () => {
    expect(captureSpotPlacementOf(undefined, declared, false)).toBe('unplaced');
    expect(captureSpotPlacementOf({ ...SPOT, floorplanFileId: 'gone' }, declared, true)).toBe('orphaned');
    expect(captureSpotPlacementOf(SPOT, declared, true)).toBe('displaced');
    expect(captureSpotPlacementOf(SPOT, declared, false)).toBe('placed');
  });
});

describe('🛰️ ADR-897 §3.14 — «δεν έχει θέση»: δηλωμένο, όχι δουλειά που μένει', () => {
  it('ο κριτής λέει `exempt` και η ομαδοποίηση το βάζει στη δική του ομάδα — ποτέ «χωρίς θέση»', () => {
    expect(captureSpotPlacementOf(CAPTURE_EXEMPTION, new Set(['plan']), false)).toBe('exempt');
    const spots = new Map<string, CaptureDeclaration>([['a', CAPTURE_EXEMPTION], ['b', SPOT]]);
    expect(groupCaptureSpots(['a', 'b', 'c'], spots, ['plan'], 'plan')).toEqual({
      unplaced: ['c'], exempt: ['a'], here: ['b'], elsewhere: [], orphaned: [], displaced: [],
    });
  });
});

describe('🛰️ ADR-897 §3.14 — το αποτύπωμα', () => {
  const FOOTPRINT: OverheadCaptureSpot = {
    kind: 'overhead', floorplanFileId: 'plan', x: 0.5, y: 0.5, headingRad: 0, extent: 0.2, aspect: 0.75,
  };

  it('νέα τοποθέτηση «από ψηλά» ⇒ αποτύπωμα με τον σπόρο (μέγεθος, αναλογία, δεκτή περιστροφή)', () => {
    expect(placeSpot(null, 'plan', { x: 0.3, y: 0.4 }, { kind: 'overhead', extent: 0.3, aspect: 0.5, headingRad: 1 })).toEqual(
      { kind: 'overhead', floorplanFileId: 'plan', x: 0.3, y: 0.4, headingRad: 1, extent: 0.3, aspect: 0.5 },
    );
  });

  it('μετακίνηση κρατά είδος, μέγεθος και περιστροφή', () => {
    expect(placeSpot({ ...FOOTPRINT, headingRad: 2 }, 'plan', { x: 0.1, y: 0.2 })).toEqual({ ...FOOTPRINT, headingRad: 2, x: 0.1, y: 0.2 });
  });

  // FOOTPRINT σε εικόνα 2000×1000: κέντρο (1000, 500), πλάτος 400, ύψος 300 ⇒ πλευρές x 800…1200, y 350…650.
  it('🔴 λαβή ΠΛΕΥΡΑΣ (Giorgio 01/12) ⇒ αλλάζει ΜΟΝΟ η δική της διάσταση· η απέναντι πλευρά μένει στη θέση της', () => {
    const wider = resizeFootprintFrom(FOOTPRINT, 'e', { x: 1300 / 2000, y: 0.5 }, WIDE);
    expect(wider.extent).toBeCloseTo(0.25, 6); // 500 px
    expect(wider.extent * wider.aspect).toBeCloseTo(0.15, 6); // ύψος 300 px — ΑΜΕΤΑΒΛΗΤΟ
    expect(wider.x * 2000 - (wider.extent * 2000) / 2).toBeCloseTo(800, 3); // η αριστερή πλευρά δεν κουνήθηκε
    const taller = resizeFootprintFrom(FOOTPRINT, 'n', { x: 0.5, y: 250 / 1000 }, WIDE);
    expect(taller.extent).toBeCloseTo(0.2, 6); // πλάτος ΑΜΕΤΑΒΛΗΤΟ
    expect(taller.aspect).toBeCloseTo(1, 6); // ύψος 400 px
    expect(taller.y * 1000 + (taller.extent * 2000 * taller.aspect) / 2).toBeCloseTo(650, 3); // η κάτω πλευρά έμεινε
  });

  it('λαβή ΓΩΝΙΑΣ ⇒ πλάτος και ύψος ελεύθερα, απέναντι γωνία σταθερή· ⇧ Shift ⇒ σταθερή αναλογία', () => {
    const free = resizeFootprintFrom(FOOTPRINT, 'se', { x: 1300 / 2000, y: 700 / 1000 }, WIDE);
    expect(free).toMatchObject({ x: 0.525, y: 0.525, extent: 0.25 });
    expect(free.aspect).toBeCloseTo(0.7, 6);
    const locked = resizeFootprintFrom(FOOTPRINT, 'se', { x: 1300 / 2000, y: 700 / 1000 }, WIDE, true);
    expect(locked.extent).toBeCloseTo(0.25, 6);
    expect(locked.aspect).toBeCloseTo(0.75, 6);
  });

  it('η πλευρά ακολουθεί την ΠΕΡΙΣΤΡΟΦΗ: στραμμένο 90°, η «δεξιά» της φωτογραφίας είναι κάτω στην οθόνη', () => {
    const turned = resizeFootprintFrom({ ...FOOTPRINT, headingRad: Math.PI / 2 }, 'e', { x: 0.5, y: 800 / 1000 }, WIDE);
    expect(turned.extent).toBeCloseTo(0.25, 6);
    expect(turned.x).toBeCloseTo(0.5, 6);
    expect(turned.y).toBeCloseTo(0.55, 6);
  });

  it('όρια της πόρτας: πολύ μακριά ⇒ το μέγιστο· πέρα από την απέναντι πλευρά ⇒ ελάχιστο, ποτέ αναποδογύρισμα', () => {
    expect(resizeFootprintFrom(FOOTPRINT, 'e', { x: 5, y: 0.5 }, WIDE).extent).toBe(MAX_FOOTPRINT_EXTENT);
    const collapsed = resizeFootprintFrom(FOOTPRINT, 'e', { x: 0, y: 0.5 }, WIDE);
    expect(collapsed.extent).toBeGreaterThan(0);
    expect(readCaptureDeclaration(collapsed)).not.toBeNull();
  });

  it('η στόχευση στρέφει την πάνω πλευρά — η ίδια πράξη με τον κώνο', () => {
    expect(aimSpot(FOOTPRINT, { x: 0.6, y: 0.5 }, WIDE).headingRad).toBeCloseTo(Math.PI / 2);
  });

  it('μέγεθος πληκτρολογίου πολλαπλασιαστικό', () => {
    expect(resizeFootprint(FOOTPRINT, 1.25).extent).toBeCloseTo(0.25, 6);
  });

  it('αλλαγή είδους κρατά θέση + κατεύθυνση· ίδιο είδος ⇒ ίδιο αντικείμενο', () => {
    const asOverhead = withCaptureKind({ ...SPOT, headingRad: 1.5 }, { kind: 'overhead', aspect: 0.5 });
    expect(asOverhead).toEqual({ kind: 'overhead', floorplanFileId: 'plan', x: 0.5, y: 0.5, headingRad: 1.5, extent: 0.25, aspect: 0.5 });
    expect(withCaptureKind(asOverhead, { kind: 'ground', fovRad: 1 })).toEqual({ ...SPOT, headingRad: 1.5, fovRad: 1 });
    expect(withCaptureKind(FOOTPRINT, { kind: 'overhead' })).toBe(FOOTPRINT);
  });

  it('κάθε έξοδος περνά την πόρτα', () => {
    expect(readCaptureDeclaration(resizeFootprintFrom(FOOTPRINT, 'nw', { x: 0.1, y: 0.1 }, WIDE))).not.toBeNull();
  });
});

/**
 * 🧭 **Χρυσό των 8 προσήμων** (CompassHandle SSoT Φ4 · ADR-957 §3.30): ο literal πίνακας γράφεται ΕΔΩ, όχι από τον κώδικα —
 * ώστε μια λάθος πηγή προσήμων να κοκκινίζει. x δεξιά, y κάτω· `0` = η λαβή δεν πιάνει αυτόν τον άξονα.
 */
const GOLDEN_FOOTPRINT_SIGN = {
  n: { x: 0, y: -1 }, ne: { x: 1, y: -1 }, e: { x: 1, y: 0 }, se: { x: 1, y: 1 },
  s: { x: 0, y: 1 }, sw: { x: -1, y: 1 }, w: { x: -1, y: 0 }, nw: { x: -1, y: -1 },
} as const;

describe('🧭 Γ1 — οι 8 λαβές του αποτυπώματος: κάθε μία πιάνει τη ΔΙΚΗ της πλευρά', () => {
  // Κέντρο (1000, 500) σε 2000×1000· πλάτος 400, ύψος 300 ⇒ πλευρές x 800…1200, y 350…650.
  const FOOTPRINT: OverheadCaptureSpot = {
    kind: 'overhead', floorplanFileId: 'plan', x: 0.5, y: 0.5, headingRad: 0, extent: 0.2, aspect: 0.75,
  };
  const GROW = 50;

  it('ο πίνακας σειράς έχει ΑΚΡΙΒΩΣ τις 8 λαβές της πυξίδας', () => {
    expect(FOOTPRINT_HANDLES).toHaveLength(8);
    expect([...FOOTPRINT_HANDLES].sort()).toEqual(Object.keys(GOLDEN_FOOTPRINT_SIGN).sort());
  });

  it.each(Object.entries(GOLDEN_FOOTPRINT_SIGN))('%s ⇒ μεγαλώνει ο σωστός άξονας, η απέναντι πλευρά μένει', (handle, sign) => {
    const pointer = { x: (1000 + sign.x * (200 + GROW)) / 2000, y: (500 + sign.y * (150 + GROW)) / 1000 };
    const out = resizeFootprintFrom(FOOTPRINT, handle as keyof typeof GOLDEN_FOOTPRINT_SIGN, pointer, WIDE);
    const width = out.extent * 2000;
    const height = width * out.aspect;
    expect(width).toBeCloseTo(400 + Math.abs(sign.x) * GROW, 0);
    expect(height).toBeCloseTo(300 + Math.abs(sign.y) * GROW, 0);
    // Η απέναντι πλευρά (−πρόσημο) δεν κουνήθηκε· άξονας με πρόσημο 0 ⇒ κέντρο αμετάβλητο.
    expect(out.x * 2000 - sign.x * (width / 2)).toBeCloseTo(1000 - sign.x * 200, 0);
    expect(out.y * 1000 - sign.y * (height / 2)).toBeCloseTo(500 - sign.y * 150, 0);
  });
});
