/**
 * ADR-728 · ADR-340 (2026-12-01) — `IntersectionSnapEngine` **τη στιγμή του κέρσορα**, πάνω στο κόψιμο του
 * `intersection-locality`: μεγάλη πολυγραμμή (≥ 8 κορυφές) γίνεται τμήματα ΜΟΝΟ μέσα στο άνοιγμα.
 *
 * 🔑 Μάρτυρας ορθότητας = ο ΙΔΙΟΣ υπολογιστής χωρίς κόψιμο (`polylineLineIntersection` / `polylinePolylineIntersection`
 *   πάνω στις ΟΛΟΚΛΗΡΕΣ οντότητες), φιλτραρισμένος στην ακτίνα: το κόψιμο αλλάζει ΠΟΣΑ ζεύγη εξετάζονται, ποτέ ΤΙ βρίσκεται.
 */

import type { Point2D } from '../../../rendering/types/Types';
import type { SnapEngineContext } from '../../shared/BaseSnapEngine';
import { ExtendedSnapType, type Entity } from '../../extended-types';
import { intersectionPiecesNear } from '../../shared/intersection-locality';
import { IntersectionSnapEngine } from '../IntersectionSnapEngine';
import { polylineLineIntersection, polylinePolylineIntersection } from '../intersection-calculators';

const RADIUS = 5;

function context(entities: Entity[], excludeEntityId?: string): SnapEngineContext {
  return {
    entities,
    worldRadiusAt: () => RADIUS,
    worldRadiusForType: () => RADIUS,
    excludeEntityId,
    maxCandidates: 10,
  };
}

/** «Σκάλα» 21 κορυφών: (0,0) → (10,0) → (10,10) → (20,10) → … — κάθε τμήμα μήκους 10. */
function staircase(id: string, origin: Point2D = { x: 0, y: 0 }): Entity {
  const vertices: Point2D[] = [];
  for (let i = 0; i <= 20; i++) {
    const step = Math.floor(i / 2);
    vertices.push({ x: origin.x + (step + (i % 2)) * 10, y: origin.y + step * 10 });
  }
  return { id, type: 'polyline', layerId: 'lyr_test', closed: false, vertices } as unknown as Entity;
}

const line = (id: string, start: Point2D, end: Point2D): Entity =>
  ({ id, type: 'line', layerId: 'lyr_test', start, end }) as unknown as Entity;

const find = (entities: Entity[], cursor: Point2D, exclude?: string) =>
  new IntersectionSnapEngine().findSnapCandidates(cursor, context(entities, exclude)).candidates;

const withinRadius = (points: Point2D[], cursor: Point2D) =>
  points.filter((p) => Math.hypot(p.x - cursor.x, p.y - cursor.y) <= RADIUS);

describe('IntersectionSnapEngine — τομές τη στιγμή του κέρσορα (ADR-728 · ADR-340)', () => {
  const stairs = staircase('stairs');
  // Κάθετη γραμμή x = 55: κόβει το οριζόντιο τμήμα (50,50)→(60,50) της σκάλας στο (55, 50) — μέση της πολυγραμμής.
  const cutter = line('cutter', { x: 55, y: -100 }, { x: 55, y: 300 });

  it('μεγάλη πολυγραμμή × γραμμή: η τομή στη ΜΕΣΗ της πολυγραμμής βρίσκεται, ακριβώς', () => {
    const candidates = find([stairs, cutter], { x: 56, y: 51 });
    expect(candidates).toHaveLength(1);
    expect(candidates[0].type).toBe(ExtendedSnapType.INTERSECTION);
    expect(candidates[0].point.x).toBeCloseTo(55, 9);
    expect(candidates[0].point.y).toBeCloseTo(50, 9);
  });

  it('ίδια απάντηση με τον υπολογιστή πάνω στις ΟΛΟΚΛΗΡΕΣ οντότητες (κόψιμο = μόνο λιγότερα ζεύγη)', () => {
    for (const cursor of [{ x: 56, y: 51 }, { x: 54, y: 48 }, { x: 55, y: 60 }, { x: 200, y: 200 }]) {
      const oracle = withinRadius(polylineLineIntersection(stairs, cutter).map((r) => r.point), cursor);
      const got = find([stairs, cutter], cursor).map((c) => c.point);
      expect(got.map((p) => [p.x, p.y])).toEqual(oracle.map((p) => [p.x, p.y]));
    }
  });

  it('δύο μεγάλες πολυγραμμές: ίδια απάντηση με το `polylinePolylineIntersection`', () => {
    // Δεύτερη σκάλα καθρεφτισμένη: κατεβαίνει από (0,100) — τέμνει την πρώτη στη διαγώνιο.
    const vertices: Point2D[] = [];
    for (let i = 0; i <= 20; i++) {
      const step = Math.floor(i / 2);
      vertices.push({ x: (step + (i % 2)) * 10, y: 100 - step * 10 });
    }
    const down = { id: 'down', type: 'polyline', layerId: 'lyr_test', closed: false, vertices } as unknown as Entity;
    const all = polylinePolylineIntersection(stairs, down).map((r) => r.point);
    expect(all.length).toBeGreaterThan(0);
    const cursor = all[0];
    const got = find([stairs, down], { x: cursor.x + 1, y: cursor.y + 1 }).map((c) => c.point);
    const oracle = withinRadius(all, { x: cursor.x + 1, y: cursor.y + 1 });
    expect(new Set(got.map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`)))
      .toEqual(new Set(oracle.map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`)));
  });

  it('η πολυγραμμή δεν τέμνει τον εαυτό της — ούτε όταν κόβεται σε κομμάτια με το ίδιο id', () => {
    // Κέρσορας σε γωνία της σκάλας: δύο γειτονικά τμήματα της ΙΔΙΑΣ πολυγραμμής ακουμπούν — όχι τομή.
    expect(find([stairs], { x: 50, y: 50 })).toEqual([]);
  });

  it('`excludeEntityId` στον γονέα αποκλείει ΚΑΙ τα κομμάτια του', () => {
    expect(find([stairs, cutter], { x: 56, y: 51 }, 'stairs')).toEqual([]);
  });

  it('ο υποψήφιος δείχνει την ΠΡΑΓΜΑΤΙΚΗ οντότητα (id του γονέα), όχι κομμάτι', () => {
    const [candidate] = find([stairs, cutter], { x: 56, y: 51 });
    expect(['stairs', 'cutter']).toContain(candidate.entityId);
  });

  it('τομή έξω από την ακτίνα ⇒ τίποτα', () => {
    expect(find([stairs, cutter], { x: 70, y: 51 })).toEqual([]);
  });
});

describe('intersectionPiecesNear — τι κόβεται και τι όχι', () => {
  const box = { x: 55, y: 50 };

  it('πολυγραμμή ≥ 8 κορυφών ⇒ μόνο τα τμήματα που αγγίζουν το άνοιγμα, ως γραμμές με το id του γονέα', () => {
    const pieces = intersectionPiecesNear([staircase('stairs')], box, RADIUS);
    expect(pieces.length).toBeGreaterThan(0);
    expect(pieces.length).toBeLessThan(20);
    expect(pieces.every((p) => p.type === 'line' && p.id === 'stairs')).toBe(true);
  });

  it('πολυγραμμή με τόξα (bulges) μένει ΟΛΟΚΛΗΡΗ — ο υπολογιστής πρέπει να δει τα τόξα της', () => {
    const arcs = { ...staircase('arcs'), bulges: Array.from({ length: 21 }, (_, i) => (i === 5 ? 0.5 : 0)) } as unknown as Entity;
    expect(intersectionPiecesNear([arcs], box, RADIUS)).toEqual([arcs]);
  });

  it('μικρή πολυγραμμή (< 8 κορυφές) μένει ολόκληρη', () => {
    const small = {
      id: 'small', type: 'polyline', layerId: 'lyr_test', closed: true,
      vertices: [{ x: 50, y: 45 }, { x: 60, y: 45 }, { x: 60, y: 55 }, { x: 50, y: 55 }],
    } as unknown as Entity;
    expect(intersectionPiecesNear([small], box, RADIUS)).toEqual([small]);
  });

  it('κρυφή οντότητα δεν συμμετέχει', () => {
    const hidden = { ...line('hidden', { x: 0, y: 50 }, { x: 100, y: 50 }), visible: false } as unknown as Entity;
    expect(intersectionPiecesNear([hidden], box, RADIUS)).toEqual([]);
  });
});
