/**
 * ⚓ ADR-340 §3.13 · ADR-922 §3.13 — ΕΝΑ σχήμα για τα γεγονότα μέτρησης σελίδας PDF, δύο δρόμοι (manifest · σύρμα).
 * Ό,τι έρχεται από έγγραφο ή σύρμα ξανακρίνεται· ό,τι γράφεται στο manifest δεν έχει ποτέ `undefined` (Admin SDK).
 */

import {
  EMBEDDED_SCALE_LABEL_MAX,
  pdfMeasureFactsFromWire,
  pdfMeasureFactsOfPublishRaster,
  publishRasterPdfFactsOf,
  type PdfMeasureFacts,
} from '../pdf-page-measure-facts';
import { measurementScaleSubjectOf } from '../measurement-scale';

const A3_LANDSCAPE = { width: 1190.55, height: 841.89 };
const SCALE_1_100 = { label: '1:100', metresPerPoint: 0.0352777, areaFraction: 0.8 };

const FACTS: PdfMeasureFacts = { pageWidthPt: A3_LANDSCAPE.width, pageHeightPt: A3_LANDSCAPE.height, embedded: [SCALE_1_100] };

const ready = (extra: Record<string, unknown>) => ({ status: 'ready', width: 3000, height: 2121, renderedAt: 'x', method: 3, ...extra });

describe('publishRasterPdfFactsOf — προς το manifest', () => {
  it('μέγεθος σελίδας + ενσωματωμένες κλίμακες', () => {
    expect(publishRasterPdfFactsOf(FACTS)).toEqual({ pageSizePt: A3_LANDSCAPE, embeddedScales: [SCALE_1_100] });
  });

  it('καμία κλίμακα ⇒ ΚΑΝΕΝΑ πεδίο `embeddedScales` (όχι κενός πίνακας, όχι undefined)', () => {
    const fields = publishRasterPdfFactsOf({ ...FACTS, embedded: [] });
    expect(fields).toEqual({ pageSizePt: A3_LANDSCAPE });
    expect(Object.prototype.hasOwnProperty.call(fields, 'embeddedScales')).toBe(false);
  });
});

describe('pdfMeasureFactsOfPublishRaster — από το manifest', () => {
  it('κύκλος: ό,τι γράφει ο γραφέας, το ξαναδιαβάζει ο πελάτης αυτούσιο', () => {
    expect(pdfMeasureFactsOfPublishRaster(ready(publishRasterPdfFactsOf(FACTS)))).toEqual(FACTS);
  });

  it('χωρίς `embeddedScales` ⇒ κενή λίστα, όχι `null`', () => {
    expect(pdfMeasureFactsOfPublishRaster(ready({ pageSizePt: A3_LANDSCAPE }))?.embedded).toEqual([]);
  });

  it.each([
    ['απόν manifest', undefined],
    ['manifest μεθόδου PDF < 3 (χωρίς `pageSizePt`)', ready({})],
    ['αποτυχημένη απόδοση', { status: 'failed', failure: 'unreadable', failedAt: 'x', pageSizePt: A3_LANDSCAPE }],
    ['μηδενικό πλάτος', ready({ pageSizePt: { width: 0, height: 10 } })],
    ['αρνητικό ύψος', ready({ pageSizePt: { width: 10, height: -1 } })],
    ['μη αριθμός', ready({ pageSizePt: { width: '595', height: 842 } })],
    ['πίνακας αντί αντικειμένου', ready({ pageSizePt: [595, 842] })],
  ])('%s ⇒ null (ο πελάτης πέφτει στην εφεδρεία GET)', (_case, raw) => {
    expect(pdfMeasureFactsOfPublishRaster(raw)).toBeNull();
  });

  it('αλλοιωμένες κλίμακες πετιούνται μία-μία· η ετικέτα κόβεται, η περιοχή φράσσεται στο [0,1]', () => {
    const facts = pdfMeasureFactsOfPublishRaster(ready({
      pageSizePt: A3_LANDSCAPE,
      embeddedScales: [
        null,
        { label: '1:50', metresPerPoint: 0 },
        { label: 'x'.repeat(500), metresPerPoint: 0.01, areaFraction: 7 },
        { metresPerPoint: 0.02, areaFraction: -1 },
      ],
    }));
    expect(facts?.embedded).toEqual([
      { label: 'x'.repeat(EMBEDDED_SCALE_LABEL_MAX), metresPerPoint: 0.01, areaFraction: 1 },
      { label: '', metresPerPoint: 0.02, areaFraction: 0 },
    ]);
  });
});

describe('pdfMeasureFactsFromWire — από το GET (εφεδρεία)', () => {
  it('το ίδιο σχήμα με τον αναγνώστη bytes', () => {
    expect(pdfMeasureFactsFromWire(FACTS)).toEqual(FACTS);
  });

  it.each([[null], [undefined], ['facts'], [{ pageWidthPt: 595 }], [{ pageWidthPt: NaN, pageHeightPt: 842 }]])(
    'άκυρο σώμα %p ⇒ null', (raw) => {
      expect(pdfMeasureFactsFromWire(raw)).toBeNull();
    },
  );
});

describe('measurementScaleSubjectOf — τα γεγονότα του manifest ταξιδεύουν με το θέμα', () => {
  it('PDF με τρέχον manifest ⇒ `pageFacts` χωρίς κλήση δικτύου', () => {
    const subject = measurementScaleSubjectOf(
      { id: 'f1', ext: 'pdf', publishRaster: ready(publishRasterPdfFactsOf(FACTS)) }, 'company',
    );
    expect(subject?.pageFacts).toEqual(FACTS);
  });

  it('PDF με παλιό manifest ⇒ `pageFacts: null`', () => {
    expect(measurementScaleSubjectOf({ id: 'f1', ext: 'pdf', publishRaster: ready({}) }, 'personal')?.pageFacts).toBeNull();
  });

  it('εικόνα ⇒ πάντα `pageFacts: null`, ακόμη κι αν κουβαλά ξένο πεδίο', () => {
    const subject = measurementScaleSubjectOf(
      { id: 'f2', ext: 'png', publishRaster: ready({ pageSizePt: A3_LANDSCAPE }) }, 'company',
    );
    expect(subject).toEqual(expect.objectContaining({ kind: 'image', pageFacts: null }));
  });
});
