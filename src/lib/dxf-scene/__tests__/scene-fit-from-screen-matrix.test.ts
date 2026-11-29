/**
 * ADR-897 §3.11 · ADR-340 §3.6 — `fitTransformFromScreenMatrix`: η επικάλυψη μέτρησης ζωγραφίζει από τον ΙΔΙΟ πίνακα
 * οθόνης με τα σημεία λήψης. Καρφώνεται ότι ένα pixel εικόνας πέφτει στο ίδιο pixel καμβά μέσω της προβολής του SSoT
 * (`projectX` / `projectY` πάνω σε `rectBoundsToScene`), και ότι η προβολή αντιστρέφεται ακριβώς.
 */

import {
  fitTransformFromScreenMatrix,
  projectX,
  projectY,
  rectBoundsToScene,
  screenToWorld,
} from '../scene-fit-transform';

// Εικόνα 1000×500 ζωγραφισμένη στο 0,6 css px/px, μετατοπισμένη στο (130, 90) της οθόνης.
const MATRIX = { a: 0.6, e: 130, f: 90 };
const IMAGE = rectBoundsToScene(1000, 500);

describe('fitTransformFromScreenMatrix', () => {
  it('Π1 — καμβάς ίδιου μεγέθους με το css του: pixel εικόνας → σωστό pixel καμβά', () => {
    const rect = { left: 100, top: 50, width: 800, height: 600 };
    const fit = fitTransformFromScreenMatrix(MATRIX, rect, { width: 800, height: 600 });
    const imageX = 250;
    const imageY = 100;
    // Οθόνη: (130 + 0,6·250, 90 + 0,6·100) = (280, 150) ⇒ καμβάς (180, 100).
    expect(projectX(imageX, IMAGE, fit)).toBeCloseTo(180);
    expect(projectY(IMAGE.max.y - imageY, IMAGE, fit)).toBeCloseTo(100);
  });

  it('Π2 — buffer διαφορετικό από το css (π.χ. στρογγύλεμα) ⇒ η αναλογία εφαρμόζεται μία φορά', () => {
    const rect = { left: 100, top: 50, width: 800, height: 600 };
    const fit = fitTransformFromScreenMatrix(MATRIX, rect, { width: 400, height: 300 });
    expect(projectX(250, IMAGE, fit)).toBeCloseTo(90);
    expect(fit.scale).toBeCloseTo(0.3);
  });

  it('Π3 — η προβολή αντιστρέφεται ακριβώς (κλικ καμβά → pixel εικόνας)', () => {
    const rect = { left: 100, top: 50, width: 800, height: 600 };
    const fit = fitTransformFromScreenMatrix(MATRIX, rect, { width: 800, height: 600 });
    const world = screenToWorld(180, 100, IMAGE, fit);
    expect(world.x).toBeCloseTo(250);
    expect(IMAGE.max.y - world.y).toBeCloseTo(100);
  });
});
