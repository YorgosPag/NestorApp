/**
 * @fileoverview ADR-922 §3.10 — ο ΕΝΑΣ αναγνώστης του `.dxf.processed.json` (πρώην δύο `extractScene`).
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | διαβάζει μόνο το επίπεδο σχήμα | «φωλιασμένο `scene`» |
 * | κρατά οντότητες χωρίς `type` | «σκουπίδια» |
 * | χάνει το `frozen` των layers | «layers αυτούσια» |
 * | κενή σκηνή ⇒ σκηνή αντί για `null` | «κενό» |
 * | αγνοεί το σημερινό `layersById` (ζωντανό σφάλμα) | «layers με κλειδί το ΟΝΟΜΑ» |
 * | δεν δίνει `layer` από το `layerId` | «κάθε οντότητα παίρνει `layer`» |
 * | το παλιό `layer` κερδίζει το `layerId` (ADR-358, CHECK 3.7) | «id-first» |
 */

import { processedSceneFromJson } from '../processed-scene';

const line = { type: 'line', layer: 'A', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } };

describe('processedSceneFromJson', () => {
  it('επίπεδο σχήμα: entities · layers · bounds', () => {
    const bounds = { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } };
    expect(processedSceneFromJson({ entities: [line], layers: { A: { color: '#fff' } }, bounds })).toEqual({
      entities: [line],
      layers: { A: { color: '#fff' } },
      bounds,
    });
  });

  it('φωλιασμένο `scene`', () => {
    const scene = processedSceneFromJson({ scene: { entities: [line], layers: { A: {} } } });
    expect(scene?.entities).toEqual([line]);
    expect(scene?.layers).toEqual({ A: {} });
  });

  it('σκουπίδια: οντότητες χωρίς `type` συμβολοσειρά πετιούνται', () => {
    const scene = processedSceneFromJson({ entities: [line, null, 7, { type: 3 }, { layer: 'B' }] });
    expect(scene?.entities).toEqual([line]);
  });

  it('layers αυτούσια — το `frozen` φτάνει στον κριτή ορατότητας', () => {
    const scene = processedSceneFromJson({ entities: [line], layers: { ISO: { visible: true, frozen: true } } });
    expect(scene?.layers?.ISO).toEqual({ visible: true, frozen: true });
  });

  describe('σημερινό σχήμα (ADR-358): `layersById` + `entity.layerId` — μετρημένο ζωντανά 2026-11-29', () => {
    const byId = {
      lyr_a: { id: 'lyr_a', name: 'WALLS', color: '#ff0000', visible: true, frozen: false, locked: false },
      lyr_b: { id: 'lyr_b', name: 'ISO', color: '#00ff00', visible: true, frozen: true },
    };
    const wall = { type: 'line', layerId: 'lyr_a', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } };
    const iso = { type: 'line', layerId: 'lyr_b', start: { x: 0, y: 0 }, end: { x: 1, y: 1 } };

    it('layers με κλειδί το ΟΝΟΜΑ (χρώμα + διακόπτες) — αλλιώς χάνονται χρώματα ΚΑΙ απόκρυψη', () => {
      const scene = processedSceneFromJson({ entities: [wall, iso], layersById: byId });
      expect(scene?.layers).toEqual({
        WALLS: { color: '#ff0000', visible: true, frozen: false },
        ISO: { color: '#00ff00', visible: true, frozen: true },
      });
    });

    it('κάθε οντότητα παίρνει `layer` = όνομα από το `layerId`', () => {
      const scene = processedSceneFromJson({ entities: [wall, iso], layersById: byId });
      expect(scene?.entities.map((e) => e.layer)).toEqual(['WALLS', 'ISO']);
    });

    it('id-first: το `layerId` κερδίζει το παλιό `layer` · άγνωστο `layerId` ⇒ η οντότητα αυτούσια', () => {
      const stale = { ...wall, layer: 'OLD' };
      const orphan = { ...wall, layerId: 'lyr_missing', layer: 'LEGACY' };
      const scene = processedSceneFromJson({ entities: [stale, orphan], layersById: byId });
      expect(scene?.entities[0].layer).toBe('WALLS');
      expect(scene?.entities[1]).toBe(orphan);
    });

    it('φωλιασμένο `scene.layersById`', () => {
      const scene = processedSceneFromJson({ scene: { entities: [iso], layersById: byId } });
      expect(scene?.entities[0].layer).toBe('ISO');
    });
  });

  it.each([
    ['όχι αντικείμενο', 'κείμενο'],
    ['null', null],
    ['χωρίς entities', { layers: {} }],
    ['κενό', { entities: [] }],
    ['μόνο σκουπίδια', { entities: [{ foo: 1 }] }],
  ])('κενό / άκυρο (%s) ⇒ null', (_label, raw) => {
    expect(processedSceneFromJson(raw)).toBeNull();
  });
});
