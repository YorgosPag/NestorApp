/**
 * @fileoverview 🖼️ **Η κάτοψη στον επεξεργαστή = η ΙΔΙΑ εικόνα που παραλαμβάνει το ράφι** (ADR-897 §Φ3.1).
 *
 * Τα σημεία λήψης ζουν σε κανονικοποιημένες συντεταγμένες **της εικόνας**. Αν ο επεξεργαστής έδειχνε άλλα pixels από
 * όσα βλέπει ο κόσμος, κάθε σημείο θα μετατοπιζόταν δημόσια. Μετρημένο 2026-11-29: με `kind: 'file'` κάθε κάτοψη
 * DXF/PDF του φακέλου έδινε ακατέργαστα bytes σε `<img>` ⇒ «Η κάτοψη δεν φορτώθηκε».
 */

import { captureSpotMaterialOf, type CaptureSpotSourceEntry } from '../capture-spot-material';

const PDF_FRAME = { space: 'pdf-page', minX: 0.1, minY: 0.1, maxX: 0.9, maxY: 0.9 } as const;
const DXF_PNG = 'people/u1/property-dossiers/d1/floorplan/plan.dxf.publish.png';

const entry = (id: string, kind: CaptureSpotSourceEntry['kind'], image?: CaptureSpotSourceEntry['image']): CaptureSpotSourceEntry => ({
  file: { id, displayName: `${id}.name`, thumbnailUrl: null },
  kind,
  ...(image === undefined ? {} : { image }),
});

describe('captureSpotMaterialOf', () => {
  it('🔴 κάτοψη με εικόνα ραφιού ⇒ `guarded-path` στο PNG δημοσίευσης, ΠΟΤΕ τα bytes του DXF', () => {
    const { floorplans } = captureSpotMaterialOf(
      [entry('file_dxf', 'floorplan', { storagePath: DXF_PNG, storagePlacement: 'eu-originals', frame: null })],
      'personal',
    );
    expect(floorplans).toEqual([{
      id: 'file_dxf',
      name: 'file_dxf.name',
      source: { kind: 'guarded-path', storagePath: DXF_PNG, storagePlacement: 'eu-originals' },
      frame: null,
    }]);
  });

  it('κάτοψη χωρίς εικόνα ραφιού (γραφείο: ήδη εικόνα) ⇒ τα bytes του αρχείου από τον φρουρούμενο δρόμο', () => {
    const { floorplans } = captureSpotMaterialOf([entry('file_jpg', 'floorplan')], 'company');
    expect(floorplans[0]?.source).toEqual({ kind: 'file', fileId: 'file_jpg', custody: 'company' });
  });

  it('η ταυτότητα της κάτοψης μένει το id του ΑΡΧΕΙΟΥ, όχι η διαδρομή της εικόνας (εκεί δένουν τα σημεία)', () => {
    const { floorplans } = captureSpotMaterialOf(
      [entry('file_pdf', 'floorplan', { storagePath: 'x/plan.pdf.publish.png', frame: PDF_FRAME })],
      'personal',
    );
    expect(floorplans[0]?.id).toBe('file_pdf');
    // 📍 ADR-897 §3.7 — το τρέχον παράθυρο της εικόνας φτάνει στον επεξεργαστή (επαναπροβολή + σφράγιση νέων θέσεων).
    expect(floorplans[0]?.frame).toEqual(PDF_FRAME);
  });

  it('φωτογραφίες ⇒ ταινία · μοντέλα ⇒ τίποτα — η εικόνα ραφιού δεν αλλάζει τίποτα σε αυτά', () => {
    const material = captureSpotMaterialOf(
      [entry('p1', 'photo', { storagePath: 'x/p1.jpg', frame: null }), entry('m1', 'model')],
      'personal',
    );
    expect(material.photos).toEqual([{
      id: 'p1',
      name: 'p1.name',
      thumbnailUrl: null,
      // ADR-897 §3.8 — η μεγάλη προεπισκόπηση μόνο από τον φρουρούμενο proxy: κανένα μόνιμο `downloadUrl`.
      subject: { id: 'p1', displayName: 'p1.name', thumbnailUrl: null, downloadUrl: null },
    }]);
    expect(material.floorplans).toEqual([]);
  });
});
