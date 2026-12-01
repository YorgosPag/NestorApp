/**
 * @fileoverview 🖼️ **ADR-955 Δ14 — το κάδρο του gallery είναι το ΜΕΛΑΝΙ** (πραγματικός κριτής + πραγματικό Zoom Extents
 * του editor, κανένα mock).
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | επιστροφή στο `computeSceneBounds` (κάθε συντεταγμένη) | «τοπογραφικό» · «OFF/FROZEN» |
 * | χωρίς εφεδρεία `getEntityBounds` (μόνο ο κριτής του server) | «διαγράμμιση» · «κείμενο χωρίς όψη» |
 * | χωρίς εφεδρεία στο «τίποτα μελάνι» | «τίποτα μελάνι» |
 * | χωρίς μνήμη ανά σκηνή | «ίδια σκηνή» |
 */

import type { DxfSceneData, DxfSceneEntity } from '@/types/file-record';
import { floorplanViewBoundsOf } from '../floorplan-view-framing';

const line = (x1: number, y1: number, x2: number, y2: number, layer = 'A'): DxfSceneEntity => ({
  type: 'line', layer, start: { x: x1, y: y1 }, end: { x: x2, y: y2 },
});

/** Ένα «σχέδιο» από 20 γραμμές μέσα στο [x0, x0+100] × [y0, y0+50]. */
function drawingAt(x0: number, y0: number): DxfSceneEntity[] {
  return Array.from({ length: 20 }, (_, i) => line(x0 + i * 5, y0, x0 + 100 - i * 5, y0 + 50));
}

const scene = (entities: DxfSceneEntity[], layers: DxfSceneData['layers'] = { A: { name: 'A' } }): DxfSceneData => ({
  entities, layers,
});

describe('floorplanViewBoundsOf — τι ΔΕΝ τεντώνει το κάδρο', () => {
  it('τοπογραφικό: 12 γραμμές μηδενικού μήκους στο (0,0) δεν απλώνουν το πλαίσιο ως το σχέδιο', () => {
    const zeroLines = Array.from({ length: 12 }, () => line(0, 0, 0, 0));
    const bounds = floorplanViewBoundsOf(scene([...zeroLines, ...drawingAt(17000, 17000)]));
    expect(bounds).toEqual({ min: { x: 17000, y: 17000 }, max: { x: 17100, y: 17050 } });
  });

  it('OFF ή FROZEN layers (κατάσταση του ΕΓΓΡΑΦΟΥ) δεν ορίζουν κάδρο', () => {
    const entities = [...drawingAt(0, 0), line(-3200, 0, -3100, 10, 'OFF'), line(900, 0, 950, 5, 'FRZ')];
    const layers = { A: { name: 'A' }, OFF: { name: 'OFF', visible: false }, FRZ: { name: 'FRZ', frozen: true } };
    expect(floorplanViewBoundsOf(scene(entities, layers))).toEqual({ min: { x: 0, y: 0 }, max: { x: 100, y: 50 } });
  });
});

describe('floorplanViewBoundsOf — ό,τι ζωγραφίζει ο θεατής ΔΕΝ κόβεται', () => {
  it('διαγράμμιση στην άκρη (είδος που ο server δεν βάφει) μένει μέσα — κουτί του Zoom Extents', () => {
    const hatch: DxfSceneEntity = {
      type: 'hatch', layer: 'A', boundaryPaths: [[{ x: 100, y: 0 }, { x: 160, y: 0 }, { x: 160, y: 80 }, { x: 100, y: 80 }]],
    };
    const bounds = floorplanViewBoundsOf(scene([...drawingAt(0, 0), hatch]));
    expect(bounds.max).toEqual({ x: 160, y: 80 });
  });

  // Στο jest καμία όψη CAD δεν είναι φορτωμένη ⇒ ο κριτής μελανιού απαντά `null` για το κείμενο (ίδια κατάσταση με τον
  // browser πριν φορτωθούν οι γραμματοσειρές). Ο server θα το άφηνε έξω (`publish-ink-bounds.test`)· ο θεατής όχι.
  it('κείμενο χωρίς φορτωμένη όψη μένει μέσα — πινακίδα μακριά δεξιά', () => {
    const title: DxfSceneEntity = { type: 'text', layer: 'A', position: { x: 140, y: 10 }, text: 'ΠΙΝΑΚΙΔΑ', height: 5 };
    const bounds = floorplanViewBoundsOf(scene([...drawingAt(0, 0), title]));
    expect(bounds.max.x).toBeGreaterThan(140);
  });
});

describe('floorplanViewBoundsOf — συμβόλαιο', () => {
  it('τίποτα μελάνι ⇒ τα γεωμετρικά όρια (ο καμβάς έχει πάντα μετασχηματισμό)', () => {
    const bounds = floorplanViewBoundsOf(scene([line(10, 20, 10, 20), line(30, 40, 30, 40)]));
    expect(bounds).toEqual({ min: { x: 10, y: 20 }, max: { x: 30, y: 40 } });
  });

  it('ίδια σκηνή ⇒ ΙΔΙΟ αντικείμενο (καμβάς · επικαλύψεις · κλικ μοιράζονται μία τιμή)', () => {
    const data = scene(drawingAt(0, 0));
    expect(floorplanViewBoundsOf(data)).toBe(floorplanViewBoundsOf(data));
  });
});
