/**
 * @fileoverview 📍 **Τα σημεία λήψης επιβιώνουν μια νέα απόδοση της κάτοψης** (ADR-897 §3.7).
 *
 * Το PNG δημοσίευσης ξαναβγαίνει με άλλο κόψιμο στο μελάνι. Αν το σημείο δεν επαναπροβαλλόταν, το «σαλόνι» θα
 * έπεφτε σιωπηλά σε άλλο δωμάτιο της δημόσιας σελίδας. Εδώ καρφώνεται: ακριβής θέση στην πηγή · φορά y ανά χώρο ·
 * κατεύθυνση/πεδίο αμετάβλητα · έξω ⇒ `displaced`, ποτέ «κολλημένο» στην άκρη.
 */

import {
  displacedCaptureSpotIds,
  readSourceFrame,
  reprojectCaptureSpot,
  reprojectDeclaredCaptureSpots,
  type SourceFrame,
} from '../capture-spot-frame';

const DXF_OLD: SourceFrame = { space: 'dxf-world', minX: 0, minY: 0, maxX: 100, maxY: 50 };
// Νέα απόδοση: το μελάνι μεγάλωσε προς τα αριστερά και πάνω ⇒ άλλο παράθυρο, άλλη κλίμακα.
const DXF_NEW: SourceFrame = { space: 'dxf-world', minX: -100, minY: 0, maxX: 100, maxY: 100 };
const PDF_OLD: SourceFrame = { space: 'pdf-page', minX: 0.1, minY: 0.2, maxX: 0.9, maxY: 0.6 };
const PDF_NEW: SourceFrame = { space: 'pdf-page', minX: 0, minY: 0, maxX: 1, maxY: 1 };

const spot = (x: number, y: number, frame?: SourceFrame) => ({
  floorplanFileId: 'plan', x, y, headingRad: 1.25, fovRad: 1.1, ...(frame === undefined ? {} : { frame }),
});

describe('reprojectCaptureSpot', () => {
  it('ίδιο παράθυρο ⇒ `same`, το ίδιο αντικείμενο', () => {
    const declared = spot(0.3, 0.4, DXF_OLD);
    const outcome = reprojectCaptureSpot(declared, { ...DXF_OLD });
    expect(outcome).toEqual({ kind: 'same', spot: declared });
  });

  it('χωρίς παράθυρο (εικόνα ή παλιό σημείο) ⇒ `same`, ως έχει', () => {
    expect(reprojectCaptureSpot(spot(0.3, 0.4), DXF_NEW).kind).toBe('same');
    expect(reprojectCaptureSpot(spot(0.3, 0.4, DXF_OLD), null).kind).toBe('same');
  });

  it('🔴 DXF (y προς τα πάνω): το ίδιο σημείο του σχεδίου, στη νέα εικόνα', () => {
    // (0.5, 0.5) στο παλιό ⇒ κόσμος (50, 25) ⇒ στο νέο: x = 150/200 = 0.75 · y = (100 − 25)/100 = 0.75.
    const outcome = reprojectCaptureSpot(spot(0.5, 0.5, DXF_OLD), DXF_NEW);
    expect(outcome.kind).toBe('moved');
    if (outcome.kind !== 'moved') return;
    expect(outcome.spot.x).toBeCloseTo(0.75, 12);
    expect(outcome.spot.y).toBeCloseTo(0.75, 12);
    expect(outcome.spot.frame).toEqual(DXF_NEW);
  });

  it('🔴 PDF (y προς τα κάτω): το ίδιο σημείο της σελίδας, στη νέα εικόνα', () => {
    // (0.5, 0.25) στο παλιό ⇒ σελίδα (0.5, 0.3) ⇒ στο νέο (ολόκληρη σελίδα): ίδιο (0.5, 0.3).
    const outcome = reprojectCaptureSpot(spot(0.5, 0.25, PDF_OLD), PDF_NEW);
    expect(outcome.kind).toBe('moved');
    if (outcome.kind !== 'moved') return;
    expect(outcome.spot.x).toBeCloseTo(0.5, 12);
    expect(outcome.spot.y).toBeCloseTo(0.3, 12);
  });

  it('κατεύθυνση, πεδίο και κάτοψη ΔΕΝ αλλάζουν (ομοιόμορφη κλίμακα)', () => {
    const outcome = reprojectCaptureSpot(spot(0.5, 0.5, DXF_OLD), DXF_NEW);
    if (outcome.kind !== 'moved') throw new Error('expected moved');
    expect(outcome.spot).toMatchObject({ floorplanFileId: 'plan', headingRad: 1.25, fovRad: 1.1 });
  });

  it('έξω από τη νέα εικόνα ⇒ `displaced` (ποτέ «κολλημένο» στην άκρη)', () => {
    // Το νέο παράθυρο έκοψε τα αριστερά: κόσμος x = 10 είναι πλέον έξω.
    const tighter: SourceFrame = { space: 'dxf-world', minX: 50, minY: 0, maxX: 100, maxY: 50 };
    expect(reprojectCaptureSpot(spot(0.1, 0.5, DXF_OLD), tighter)).toEqual({ kind: 'displaced' });
  });

  it('άλλος χώρος ⇒ `displaced`', () => {
    expect(reprojectCaptureSpot(spot(0.5, 0.5, DXF_OLD), PDF_NEW)).toEqual({ kind: 'displaced' });
  });
});

describe('χάρτες δηλώσεων', () => {
  const frames = new Map([['plan', DXF_NEW]]);
  const frameOf = (id: string) => frames.get(id) ?? null;

  it('επαναπροβάλλει τα μετακινημένα και ΚΡΑΤΑ αμετάβλητα τα `displaced` (κανένα δεδομένο δεν χάνεται)', () => {
    const tighter = new Map([['plan', { space: 'dxf-world', minX: 50, minY: 0, maxX: 100, maxY: 50 } as SourceFrame]]);
    const outside = spot(0.1, 0.5, DXF_OLD);
    const next = reprojectDeclaredCaptureSpots(new Map([['p1', outside]]), (id) => tighter.get(id) ?? null);
    expect(next.get('p1')).toBe(outside);
    expect(displacedCaptureSpotIds(next, (id) => tighter.get(id) ?? null)).toEqual(new Set(['p1']));
  });

  it('τίποτα δεν μετακινήθηκε ⇒ ο ΙΔΙΟΣ χάρτης (καμία ψευδής αλλαγή στο πρόχειρο)', () => {
    const spots = new Map([['p1', spot(0.5, 0.5, DXF_NEW)]]);
    expect(reprojectDeclaredCaptureSpots(spots, frameOf)).toBe(spots);
  });
});

describe('readSourceFrame', () => {
  it('δέχεται έγκυρο, απορρίπτει μηδενικό εμβαδόν, άγνωστο χώρο και επιπλέον πεδία', () => {
    expect(readSourceFrame(DXF_OLD)).toEqual(DXF_OLD);
    expect(readSourceFrame({ ...DXF_OLD, maxX: 0 })).toBeNull();
    expect(readSourceFrame({ ...DXF_OLD, space: 'svg' })).toBeNull();
    expect(readSourceFrame({ ...DXF_OLD, extra: 1 })).toBeNull();
    expect(readSourceFrame(undefined)).toBeNull();
  });
});
