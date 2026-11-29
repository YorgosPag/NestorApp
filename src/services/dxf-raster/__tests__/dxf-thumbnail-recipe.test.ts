/**
 * @fileoverview ADR-922 §3.10 — η συνταγή της μικρογραφίας DXF (καθαρές συναρτήσεις, κανένα mock).
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | πλαίσιο = `scene.bounds` (όλες οι οντότητες) | «πλαίσιο = μελάνι» |
 * | κρυμμένα (FROZEN) μετρούν στο πλαίσιο | «FROZEN έξω από το πλαίσιο» |
 * | κανένα μελάνι ⇒ χάνονται τα όρια | «τίποτα δεν βάφεται» |
 * | «τρέχουσα» = απλώς υπάρχει `thumbnailUrl` | «μπαγιάτικη του server» |
 * | ο server αντικαθιστά τη μικρογραφία του browser | «του browser» |
 * | απούσα μέθοδος ⇒ τρέχουσα | «απούσα = 1» |
 */

import { DXF_THUMBNAIL_METHOD, isThumbnailCurrent, thumbnailSceneOf } from '../dxf-thumbnail-recipe';
import type { DxfSceneInput } from '../svg-from-dxf-scene';

const line = (x1: number, y1: number, x2: number, y2: number, layer = 'A') => ({
  type: 'line', layer, start: { x: x1, y: y1 }, end: { x: x2, y: y2 },
});

describe('thumbnailSceneOf', () => {
  it('πλαίσιο = μελάνι: γραμμές μηδενικού μήκους στο (0,0) δεν τραβούν το πλαίσιο', () => {
    const scene: DxfSceneInput = {
      entities: [line(100, 100, 140, 130), line(0, 0, 0, 0), line(0, 0, 0, 0)],
      bounds: { min: { x: 0, y: 0 }, max: { x: 140, y: 130 } },
    };
    const { scene: framed, framing } = thumbnailSceneOf(scene);
    expect(framed.bounds).toEqual({ min: { x: 100, y: 100 }, max: { x: 140, y: 130 } });
    expect(framing.inkedEntities).toBe(1);
    expect(framed.entities).toBe(scene.entities);
  });

  it('FROZEN έξω από το πλαίσιο, τα χρώματα των layers μένουν', () => {
    const layers = { A: { color: '#ff0000' }, ISO: { color: '#00ff00', frozen: true } };
    const { scene: framed } = thumbnailSceneOf({
      entities: [line(0, 0, 10, 10), line(-500, -500, -480, -480, 'ISO')],
      layers,
    });
    expect(framed.bounds).toEqual({ min: { x: 0, y: 0 }, max: { x: 10, y: 10 } });
    expect(framed.layers).toBe(layers);
  });

  it('τίποτα δεν βάφεται ⇒ μένουν τα όρια της σκηνής', () => {
    const bounds = { min: { x: 1, y: 2 }, max: { x: 3, y: 4 } };
    const { scene: framed, framing } = thumbnailSceneOf({ entities: [line(5, 5, 5, 5)], bounds });
    expect(framing.bounds).toBeNull();
    expect(framed.bounds).toBe(bounds);
  });
});

describe('isThumbnailCurrent', () => {
  const SERVER = { thumbnailUrl: 'https://x/t.png', thumbnailStoragePath: 'companies/c/files/f.dxf.thumbnail.png' };

  it('καμία μικρογραφία ⇒ όχι τρέχουσα', () => {
    expect(isThumbnailCurrent({})).toBe(false);
    expect(isThumbnailCurrent({ thumbnailUrl: '' })).toBe(false);
  });

  it('μπαγιάτικη του server ⇒ όχι τρέχουσα · απούσα = 1', () => {
    expect(isThumbnailCurrent(SERVER)).toBe(false);
    expect(isThumbnailCurrent({ ...SERVER, thumbnailMethod: DXF_THUMBNAIL_METHOD - 1 })).toBe(false);
  });

  it('τρέχουσα του server', () => {
    expect(isThumbnailCurrent({ ...SERVER, thumbnailMethod: DXF_THUMBNAIL_METHOD })).toBe(true);
  });

  it('του browser (χωρίς `thumbnailStoragePath`) ⇒ τρέχουσα — ο server δεν την αντικαθιστά', () => {
    expect(isThumbnailCurrent({ thumbnailUrl: 'https://x/floorplan-thumb.png' })).toBe(true);
  });
});
