/**
 * @fileoverview 🏷️ **ΕΤΙΚΕΤΕΣ ΧΩΡΙΣ ΣΥΓΚΡΟΥΣΗ, ΕΚΤΕΛΕΣΜΕΝΕΣ** (ADR-897 §3.15).
 * @related ../circle-label-placement.ts
 *
 * Ε1 — μόνη της, η ετικέτα κάθεται στην προτίμησή της (όπως πριν: πίσω από την κάμερα), χωρίς γραμμή οδηγό.
 * Ε2 — δύο σημεία κοντά: καμία ετικέτα πάνω σε άλλη ετικέτα ή σε ξένο σημείο· ο πρώτος σε προτεραιότητα δεν μετακινείται.
 * Ε3 — πλήρης σύμπτωση (n = 2…12): βεντάλια — όλες ξεχωριστές, ίδια απόσταση από το κέντρο, γύρω από την προτίμηση.
 * Ε4 — ντετερμινισμός: ίδια είσοδος ⇒ ίδια διάταξη· αλλαγή σε ΜΑΚΡΙΝΟ σημείο δεν μετακινεί τα υπόλοιπα.
 * Ε5 — καμία ετικέτα έξω από την επιφάνεια, ακόμη κι όταν η προτίμηση βγαίνει έξω.
 * Ε6 — ξένο σημείο χωρίς ετικέτα (`obstacles`) δεν σκεπάζεται.
 */

import { placeCircleLabels, type CircleLabelPlacementInput, type LabelAnchor, type LabelPlacement } from '../circle-label-placement';

const R = 10;
const BOUNDS = { width: 1000, height: 600 };
const base = (anchors: LabelAnchor[], extra: Partial<CircleLabelPlacementInput> = {}): CircleLabelPlacementInput => ({
  anchors, labelRadius: R, gap: R * 0.15, padding: R * 0.2, bounds: BOUNDS, ...extra,
});
const anchor = (x: number, y: number, preferredAngleRad = Math.PI, radius = 11): LabelAnchor => ({ x, y, radius, preferredAngleRad });
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

function expectNoCollisions(input: CircleLabelPlacementInput, placed: readonly LabelPlacement[]): void {
  placed.forEach((label, i) => {
    placed.slice(i + 1).forEach((other) => expect(dist(label, other)).toBeGreaterThanOrEqual(2 * R + input.padding - 1e-6));
    const own = input.anchors[i];
    input.anchors.forEach((dot, j) => {
      // Τα σημεία της ΙΔΙΑΣ βεντάλιας κάθονται ήδη το ένα πάνω στο άλλο — εξαιρούνται, εκτός από το δικό της.
      const sameFan = j !== i && dist(dot, own) <= Math.max(dot.radius, own.radius);
      if (!sameFan) expect(dist(label, dot)).toBeGreaterThanOrEqual(dot.radius + input.gap + R - 1e-6);
    });
    expect(label.x - R).toBeGreaterThanOrEqual(-1e-6);
    expect(label.y - R).toBeGreaterThanOrEqual(-1e-6);
    expect(label.x + R).toBeLessThanOrEqual(BOUNDS.width + 1e-6);
    expect(label.y + R).toBeLessThanOrEqual(BOUNDS.height + 1e-6);
  });
}

describe('Ε1 — μόνη της, στην προτίμηση', () => {
  it('πίσω από την κάμερα (γωνία π = κάτω), στην απόσταση ακτίνα + κενό + ετικέτα', () => {
    const [label] = placeCircleLabels(base([anchor(500, 300)]));
    expect(label.x).toBeCloseTo(500);
    expect(label.y).toBeCloseTo(300 + 11 + R * 0.15 + R);
    expect(label.displaced).toBe(false);
  });
});

describe('Ε2 — δύο σημεία κοντά (το στιγμιότυπο του Giorgio)', () => {
  it('🔴 καμία σύγκρουση· ο πρώτος μένει στη θέση του, ο δεύτερος μετακινείται και το λέει', () => {
    const input = base([anchor(500, 300), anchor(506, 303)]);
    const placed = placeCircleLabels(input);
    expectNoCollisions(input, placed);
    expect(placed[0].displaced).toBe(false);
    expect(placed[1].displaced).toBe(true);
  });

  it('πυκνό σμήνος 15 σημείων: καμία σύγκρουση', () => {
    const anchors = Array.from({ length: 15 }, (_, i) => anchor(400 + (i % 5) * 18, 250 + Math.floor(i / 5) * 18, i));
    const input = base(anchors);
    expectNoCollisions(input, placeCircleLabels(input));
  });
});

describe('Ε3 — πλήρης σύμπτωση ⇒ βεντάλια', () => {
  it.each([2, 3, 5, 8, 12])('🔴 %i σημεία στο ίδιο κέντρο: ξεχωριστές ετικέτες, ίση απόσταση από το κέντρο', (count) => {
    const input = base(Array.from({ length: count }, () => anchor(500, 300)));
    const placed = placeCircleLabels(input);
    placed.forEach((label, i) => placed.slice(i + 1).forEach((other) => {
      expect(dist(label, other)).toBeGreaterThanOrEqual(2 * R + input.padding - 1e-6);
    }));
    const radii = placed.map((label) => dist(label, { x: 500, y: 300 }));
    radii.forEach((radius) => expect(radius).toBeCloseTo(radii[0]));
    expect(placed.slice(1).every((label) => label.displaced)).toBe(true);
  });

  it('η βεντάλια ανοίγει γύρω από την ΠΡΟΤΙΜΗΣΗ του πρώτου: δύο ετικέτες μένουν στο κάτω μισό', () => {
    const placed = placeCircleLabels(base([anchor(500, 300), anchor(500, 300)]));
    placed.forEach((label) => expect(label.y).toBeGreaterThan(300));
  });
});

describe('Ε4 — ντετερμινισμός', () => {
  it('ίδια είσοδος ⇒ ίδια διάταξη', () => {
    const input = base([anchor(500, 300), anchor(504, 300), anchor(500, 300), anchor(520, 310)]);
    expect(placeCircleLabels(input)).toEqual(placeCircleLabels(input));
  });

  it('μετακίνηση ενός ΜΑΚΡΙΝΟΥ σημείου δεν μετακινεί τις ετικέτες του σμήνους', () => {
    const cluster = [anchor(500, 300), anchor(504, 300), anchor(500, 304)];
    const before = placeCircleLabels(base([...cluster, anchor(100, 100)]));
    const after = placeCircleLabels(base([...cluster, anchor(900, 500)]));
    expect(after.slice(0, 3)).toEqual(before.slice(0, 3));
  });
});

describe('Ε5 — μέσα στην επιφάνεια', () => {
  it('🔴 σημείο στην κάτω άκρη, προτίμηση «κάτω»: η ετικέτα μένει μέσα, με γραμμή οδηγό', () => {
    const input = base([anchor(500, 595)]);
    const placed = placeCircleLabels(input);
    expectNoCollisions(input, placed);
    expect(placed[0].displaced).toBe(true);
  });

  it('τέσσερις γωνίες της επιφάνειας', () => {
    const input = base([anchor(2, 2), anchor(998, 2), anchor(2, 598), anchor(998, 598)]);
    expectNoCollisions(input, placeCircleLabels(input));
  });
});

describe('Ε6 — σημεία χωρίς ετικέτα', () => {
  it('η ετικέτα δεν σκεπάζει ξένο σημείο που κάθεται στην προτίμησή της', () => {
    const obstacle = { x: 500, y: 300 + 11 + R * 0.15 + R, radius: 11 };
    const [label] = placeCircleLabels(base([anchor(500, 300)], { obstacles: [obstacle] }));
    expect(dist(label, obstacle)).toBeGreaterThanOrEqual(obstacle.radius + R + R * 0.15 - 1e-6);
    expect(label.displaced).toBe(true);
  });
});
