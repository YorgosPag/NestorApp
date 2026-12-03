/**
 * ADR-366 §B.4 — τα tiles της τελικής απόδοσης βγαίνουν από το ΜΕΓΕΘΟΣ της εικόνας (ήταν σταθερά 3×3).
 *
 * Μεταλλάξεις που πρέπει να πιάσει: σταθερό πλέγμα ανεξάρτητο της ανάλυσης · tile με πλευρά πάνω από το όριο
 * (υποβολή GPU που ξεπερνά τον TDR σε αδύναμη κάρτα) · μηδενικό πλέγμα σε μικρή εικόνα.
 */

jest.mock('three-gpu-pathtracer', () => ({ WebGLPathTracer: jest.fn() }));

import { FINAL_RENDER_TILE_EDGE_PX, finalRenderTileGrid } from '../final-render-session';

describe('finalRenderTileGrid', () => {
  it.each([
    [1280, 720, 3, 2],
    [1920, 1080, 4, 3],
    [3840, 2160, 8, 5],
    [7680, 4320, 15, 9],
    [64, 64, 1, 1],
  ])('%i×%i ⇒ %i×%i', (width, height, x, y) => {
    expect(finalRenderTileGrid(width, height)).toEqual({ x, y });
  });

  it('🔑 κανένα tile δεν ξεπερνά το όριο πλευράς, σε καμία ανάλυση', () => {
    for (const [width, height] of [[1555, 697], [2048, 2048], [5000, 333]] as const) {
      const grid = finalRenderTileGrid(width, height);
      expect(Math.ceil(width / grid.x)).toBeLessThanOrEqual(FINAL_RENDER_TILE_EDGE_PX);
      expect(Math.ceil(height / grid.y)).toBeLessThanOrEqual(FINAL_RENDER_TILE_EDGE_PX);
    }
  });
});
