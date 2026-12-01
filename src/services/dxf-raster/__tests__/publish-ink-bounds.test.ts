/**
 * @fileoverview 🖼️ **ADR-922 §3.6 — το πλαίσιο της εικόνας δημοσίευσης είναι το ΜΕΛΑΝΙ** (καθαρή συνάρτηση, κανένα mock).
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | μετράει σημεία μηδενικού μεγέθους | «μηδενικό μέγεθος» |
 * | κάθετη γραμμή θεωρείται μηδενική | «κάθετη» |
 * | αγνοεί OFF ή FROZEN | «κρυμμένα layers» |
 * | μετράει κείμενα χωρίς γραμματοσειρά | «κείμενα» |
 * | εξαιρεί αδέσποτα χωρίς τον όρο «ελάχιστα» | «μεγάλος δεύτερος όγκος» |
 * | εξαιρεί κοντινά (πινακίδα δίπλα) | «κοντινό» |
 * | εξαιρεί σιωπηλά | «αδέσποτο» (excludedOutliers) |
 * | εφεδρεία πριν τον κριτή ή πριν το φίλτρο layer | «εφεδρεία» |
 */

import {
  STRAY_MAX_SHARE,
  STRAY_MIN_DISTANCE_DIAGONALS,
  publishFramingOf,
  type InkEntityLike,
} from '../publish-ink-bounds';

const line = (x1: number, y1: number, x2: number, y2: number, layer = 'A'): InkEntityLike & Record<string, unknown> => ({
  type: 'line', layer, start: { x: x1, y: y1 }, end: { x: x2, y: y2 },
});

/** Πυκνό σχέδιο 10×10 από `n` διαγώνιες γραμμές γύρω από το (100,100). */
function drawing(n: number): Array<InkEntityLike & Record<string, unknown>> {
  return Array.from({ length: n }, (_, i) => line(100 + (i % 10), 100, 100, 100 + (i % 10) + 1));
}

describe('publishFramingOf — τι είναι μελάνι', () => {
  it('μηδενικό μέγεθος: γραμμές-σημεία στο (0,0) δεν ορίζουν πλαίσιο', () => {
    const framing = publishFramingOf([line(10, 10, 20, 30), line(0, 0, 0, 0), line(0, 0, 0, 0)], undefined);
    expect(framing.bounds).toEqual({ min: { x: 10, y: 10 }, max: { x: 20, y: 30 } });
    expect(framing.inkedEntities).toBe(1);
  });

  it('κάθετη / οριζόντια γραμμή ΕΙΝΑΙ μελάνι', () => {
    const framing = publishFramingOf([line(5, 0, 5, 40), line(0, 7, 12, 7)], undefined);
    expect(framing.bounds).toEqual({ min: { x: 0, y: 0 }, max: { x: 12, y: 40 } });
  });

  it('κρυμμένα layers: OFF ή FROZEN δεν ορίζουν πλαίσιο', () => {
    const entities = [line(10, 10, 20, 20, 'WALLS'), line(-500, 0, -400, 5, 'OFF'), line(900, 0, 950, 5, 'FRZ')];
    const framing = publishFramingOf(entities, { WALLS: {}, OFF: { visible: false }, FRZ: { frozen: true } });
    expect(framing.bounds).toEqual({ min: { x: 10, y: 10 }, max: { x: 20, y: 20 } });
  });

  // ADR-922 §5.1 — ΙΔΙΑ κρίση με τον σειριοποιητή: χωρίς φορτωμένες όψεις το κείμενο δεν βάφεται, άρα ούτε πλαισιώνει.
  // Με όψεις πλαισιώνει από τα ΙΔΙΑ περιγράμματα — `svg-text-ink.test.ts`.
  it('κείμενα χωρίς φορτωμένες όψεις: δεν βάφονται ⇒ δεν ορίζουν πλαίσιο', () => {
    const text = { type: 'text', layer: 'A', position: { x: -1000, y: -1000 } };
    const framing = publishFramingOf([line(0, 0, 10, 10), text], undefined);
    expect(framing.bounds).toEqual({ min: { x: 0, y: 0 }, max: { x: 10, y: 10 } });
  });

  // ADR-955 Δ14 — ο θεατής περνά εφεδρεία για ό,τι ΔΕΝ απαντά ο κριτής· ό,τι απαντά δεν τη ρωτά ποτέ, και οι κανόνες
  // (κρυμμένο layer · μηδενικό μέγεθος) ισχύουν και για το κουτί της εφεδρείας.
  it('εφεδρεία: ρωτιέται ΜΟΝΟ για ό,τι ο κριτής δεν απαντά, με τους ίδιους κανόνες', () => {
    const asked: string[] = [];
    const fallbackBoxOf = (entity: InkEntityLike) => {
      asked.push(entity.type);
      const p = (entity as { position?: { x: number; y: number } }).position;
      return p ? { min: p, max: { x: p.x + 4, y: p.y + 2 } } : null;
    };
    const text = { type: 'text', layer: 'A', position: { x: 50, y: 50 } };
    const hiddenText = { type: 'text', layer: 'OFF', position: { x: -900, y: 0 } };
    const framing = publishFramingOf([line(0, 0, 10, 10), text, hiddenText], { A: {}, OFF: { visible: false } }, { fallbackBoxOf });
    expect(framing.bounds).toEqual({ min: { x: 0, y: 0 }, max: { x: 54, y: 52 } });
    expect(asked).toEqual(['text']);
  });

  it('τίποτα δεν βάφεται ⇒ bounds null, 0 μελάνι', () => {
    expect(publishFramingOf([line(0, 0, 0, 0)], undefined)).toEqual({ bounds: null, inkedEntities: 0, excludedOutliers: 0 });
  });
});

describe('publishFramingOf — απομονωμένα αδέσποτα', () => {
  it('αδέσποτο: ελάχιστο ΚΑΙ μακριά ⇒ έξω από το πλαίσιο, και λέγεται', () => {
    const framing = publishFramingOf([...drawing(200), line(-90000, -90000, -89990, -89990)], undefined);
    expect(framing.excludedOutliers).toBe(1);
    expect(framing.bounds?.min.x).toBeGreaterThanOrEqual(100);
    expect(framing.inkedEntities).toBe(201);
  });

  it('μεγάλος δεύτερος όγκος (> μερίδιο) ΜΕΝΕΙ — δεν είναι αδέσποτο', () => {
    const far = Array.from({ length: Math.ceil(200 * STRAY_MAX_SHARE) + 1 }, () => line(-90000, -90000, -89990, -89990));
    const framing = publishFramingOf([...drawing(200), ...far], undefined);
    expect(framing.excludedOutliers).toBe(0);
    expect(framing.bounds?.min.x).toBe(-90000);
  });

  it('κοντινό (π.χ. πινακίδα δίπλα στο σχέδιο) ΜΕΝΕΙ', () => {
    // Πυρήνας κέντρων ≈ 4,5×4,5 ⇒ διαγώνιος ≈ 6,4· η πινακίδα απέχει 15,5 ≈ 2,4 διαγωνίους — όχι «μακριά».
    const near = line(120, 100, 125, 105);
    expect(STRAY_MIN_DISTANCE_DIAGONALS).toBeGreaterThan(2.5);
    const framing = publishFramingOf([...drawing(200), near], undefined);
    expect(framing.excludedOutliers).toBe(0);
    expect(framing.bounds?.max.x).toBe(125);
  });

  it('μικρό σχέδιο: ποτέ εξαίρεση όταν το μερίδιο δεν επιτρέπει ούτε ένα', () => {
    const framing = publishFramingOf([...drawing(20), line(-90000, -90000, -89990, -89990)], undefined);
    expect(framing.excludedOutliers).toBe(0);
  });
});
