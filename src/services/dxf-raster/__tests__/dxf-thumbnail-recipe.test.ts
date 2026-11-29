/**
 * @fileoverview ADR-922 §3.10 — η συνταγή της μικρογραφίας DXF (καθαρές συναρτήσεις, κανένα mock).
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | πλαίσιο = `scene.bounds` (όλες οι οντότητες) | «πλαίσιο = μελάνι» |
 * | κρυμμένα (FROZEN) μετρούν στο πλαίσιο | «FROZEN έξω από το πλαίσιο» |
 * | κανένα μελάνι ⇒ χάνονται τα όρια | «τίποτα δεν βάφεται» |
 * | «τρέχουσα» = απλώς υπάρχει `thumbnailUrl` | «μπαγιάτικη του server» |
 * | η μικρογραφία του browser μπαγιάτικη χωρίς καμία αποθήκευση σκηνής | «του browser… ανέγγιχτο» |
 * | απούσα μέθοδος ⇒ τρέχουσα | «απούσα = 1» |
 * | «τρέχουσα» αγνοεί το `revision` (§3.12) | «αποθηκευμένη σκηνή… χωρίς σφραγίδα» · «παλιότερης έκδοσης» |
 * | έκδοση ελέγχεται, συνταγή όχι | «οι δύο ερωτήσεις» |
 * | CAS επιτρέπει παλιότερη πάνω σε νεότερη | «παλιότερη απόδοση πάνω σε νεότερη» |
 * | πηγή = πάντα `.processed.json` (το ελάττωμα του Functions) | «αποδίδεται Η ΣΚΗΝΗ» |
 * | εγγραφή χωρίς πρωτότυπο ⇒ καμία μικρογραφία | «γέννηση από τον viewer» |
 */

import {
  DXF_THUMBNAIL_METHOD,
  isThumbnailCurrent,
  mayStampThumbnail,
  sceneRevisionOf,
  thumbnailRenderPlanOf,
  thumbnailSceneOf,
} from '../dxf-thumbnail-recipe';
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

  it('του browser (χωρίς `thumbnailStoragePath`), σχέδιο ανέγγιχτο ⇒ τρέχουσα', () => {
    expect(isThumbnailCurrent({ thumbnailUrl: 'https://x/floorplan-thumb.png' })).toBe(true);
  });
});

describe('isThumbnailCurrent — έκδοση περιεχομένου (§3.12)', () => {
  const CURRENT = {
    thumbnailUrl: 'https://x/t.png',
    thumbnailStoragePath: 'companies/c/files/f.dxf.thumbnail.png',
    thumbnailMethod: DXF_THUMBNAIL_METHOD,
  };

  it('🔴 αποθηκευμένη σκηνή, μικρογραφία χωρίς σφραγίδα ⇒ μπαγιάτικη (του server ΚΑΙ του browser)', () => {
    expect(isThumbnailCurrent({ ...CURRENT, revision: 2 })).toBe(false);
    expect(isThumbnailCurrent({ thumbnailUrl: 'https://x/floorplan-thumb.png', revision: 2 })).toBe(false);
  });

  it('🔴 σφραγίδα παλιότερης έκδοσης ⇒ μπαγιάτικη', () => {
    expect(isThumbnailCurrent({ ...CURRENT, revision: 13, thumbnailSourceRevision: 12 })).toBe(false);
  });

  it('σφραγίδα ίδιας (ή νεότερης) έκδοσης ⇒ τρέχουσα', () => {
    expect(isThumbnailCurrent({ ...CURRENT, revision: 13, thumbnailSourceRevision: 13 })).toBe(true);
    expect(isThumbnailCurrent({ ...CURRENT, revision: 13, thumbnailSourceRevision: 14 })).toBe(true);
  });

  it('🔴 σωστή έκδοση αλλά παλιά συνταγή ⇒ μπαγιάτικη (οι δύο ερωτήσεις, όχι η μία)', () => {
    expect(isThumbnailCurrent({ ...CURRENT, thumbnailMethod: 1, revision: 5, thumbnailSourceRevision: 5 })).toBe(false);
  });

  it('μη έγκυρη έκδοση (0, αρνητική, κείμενο) ⇒ σαν απούσα', () => {
    expect(sceneRevisionOf({ revision: 0 })).toBeNull();
    expect(sceneRevisionOf({ revision: -3 })).toBeNull();
    expect(sceneRevisionOf({ revision: '7' })).toBeNull();
    expect(isThumbnailCurrent({ ...CURRENT, revision: 0 })).toBe(true);
  });
});

describe('mayStampThumbnail — CAS: ποτέ πάνω σε νεότερη σφραγίδα', () => {
  it('χωρίς υπάρχουσα σφραγίδα ⇒ ναι', () => {
    expect(mayStampThumbnail({}, 4)).toBe(true);
    expect(mayStampThumbnail({}, null)).toBe(true);
  });

  it('🔴 παλιότερη απόδοση πάνω σε νεότερη σφραγίδα ⇒ όχι', () => {
    expect(mayStampThumbnail({ thumbnailSourceRevision: 9 }, 8)).toBe(false);
    expect(mayStampThumbnail({ thumbnailSourceRevision: 9 }, null)).toBe(false);
  });

  it('ίδια ή νεότερη ⇒ ναι (ιδεμπότητα · νέα συνταγή)', () => {
    expect(mayStampThumbnail({ thumbnailSourceRevision: 9 }, 9)).toBe(true);
    expect(mayStampThumbnail({ thumbnailSourceRevision: 9 }, 10)).toBe(true);
  });
});

describe('thumbnailRenderPlanOf — ποια σκηνή, ποιος κάδος, πού η εικόνα', () => {
  const DIR = 'companies/c/entities/floor/f1/domains/construction/categories/floorplans/files/';

  it('🔴 auto-save (`.scene.json`) ⇒ αποδίδεται Η ΣΚΗΝΗ, από τον κάδο του είδους της — όχι το `.processed.json`', () => {
    const plan = thumbnailRenderPlanOf({
      storagePath: `${DIR}file_1.dxf`,
      revision: 13,
      processedData: { processedDataPath: `${DIR}file_1.scene.json` },
    });
    expect(plan).toEqual({
      source: { path: `${DIR}file_1.scene.json`, home: 'client-default' },
      target: { path: `${DIR}file_1.dxf.thumbnail.png`, home: 'beside-original' },
      sourceRevision: 13,
    });
  });

  it('εισαγωγή (μόνο `.processed.json`) ⇒ δίπλα στο πρωτότυπο, χωρίς έκδοση', () => {
    expect(thumbnailRenderPlanOf({ storagePath: `${DIR}file_1.dxf` })).toEqual({
      source: { path: `${DIR}file_1.dxf.processed.json`, home: 'beside-original' },
      target: { path: `${DIR}file_1.dxf.thumbnail.png`, home: 'beside-original' },
      sourceRevision: null,
    });
  });

  it('🔴 γέννηση από τον viewer (χωρίς πρωτότυπο) ⇒ η μικρογραφία δίπλα στη σκηνή, με το σχήμα του μητρώου', () => {
    expect(thumbnailRenderPlanOf({ revision: 23, processedData: { processedDataPath: `${DIR}file_2.scene.json` } })).toEqual({
      source: { path: `${DIR}file_2.scene.json`, home: 'client-default' },
      target: { path: `${DIR}file_2.dxf.thumbnail.png`, home: 'client-default' },
      sourceRevision: 23,
    });
  });

  it('ούτε πρωτότυπο ούτε σκηνή ⇒ null', () => {
    expect(thumbnailRenderPlanOf({})).toBeNull();
    expect(thumbnailRenderPlanOf({ processedData: { processedDataPath: `${DIR}file_3.dxf.processed.json` } })).toBeNull();
  });
});
