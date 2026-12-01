/**
 * @fileoverview 🖼️ **ADR-922 · §3.13 — ο κριτής «υπάρχει εικόνα δημοσίευσης;»** (κοινός για φόρμα και βιτρίνα, DXF · PDF).
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | διαδρομή χωρίς `ready` (π.χ. και σε `failed`) | «μόνο ready» |
 * | είδος εκτός καταλόγου με `publishRaster` δίνει διαδρομή | «κατάλογος» |
 * | νέα μέθοδος PDF ξαναζητά τα DXF (μέθοδος ΚΟΙΝΗ αντί ανά είδος) | «ανά είδος» |
 * | η ταυτότητα DXF αλλάζει πρόθεμα (ξαναψήνει κάθε ράφι) | «ταυτότητα» |
 * | αποτυχία ξαναζητιέται (βρόχος CPU) | «needs» |
 * | `failed` λέγεται «ετοιμάζεται» | «progress» |
 */

import {
  publishRasterPathOf,
  publishRasterProgressOf,
  publishRasterRevisionOf,
  publishRasterSourcePagesOf,
  isPublishRasterSource,
  needsPublishRaster,
  publishRasterFrameOf,
  publishRasterExcludedOf,
  publishRasterSurveySpotHeightsOf,
  PUBLISH_RASTER_METHOD,
  type PublishRaster,
} from '../publish-raster';

const DXF_PUBLISH_RASTER_METHOD = PUBLISH_RASTER_METHOD.dxf;
const PREPARING = { state: 'preparing' };

const AT = '2026-10-24T18:00:00.000Z';
const READY: PublishRaster = {
  status: 'ready', width: 3000, height: 2000, renderedAt: AT, method: DXF_PUBLISH_RASTER_METHOD,
  sourceFrame: { space: 'dxf-world', minX: 0, minY: 0, maxX: 30, maxY: 20 },
};
const FAILED: PublishRaster = {
  status: 'failed', failure: 'empty-drawing', failedAt: AT, method: DXF_PUBLISH_RASTER_METHOD,
};
/** Εκβάσεις της μεθόδου 1 (πριν το ADR-922 §3.6) — χωρίς `method`. */
const LEGACY_READY: PublishRaster = { status: 'ready', width: 3000, height: 664, renderedAt: AT };
const LEGACY_FAILED: PublishRaster = { status: 'failed', failure: 'empty-drawing', failedAt: AT };
const PATH = 'people/u/entities/property_dossier/p/domains/admin/categories/documents/files/file_a.dxf';

describe('isPublishRasterSource — ο κατάλογος ειδών του αγωγού κάτοψης', () => {
  it.each([['dxf'], ['DXF'], ['.dxf'], ['pdf'], ['.PDF']])('«%s» ⇒ ναι', (ext) => expect(isPublishRasterSource({ ext })).toBe(true));
  it.each([['png'], ['jpg'], [undefined], ['']])('«%s» ⇒ όχι', (ext) => expect(isPublishRasterSource({ ext })).toBe(false));
});

describe('publishRasterPathOf — η διαδρομή του PNG, ΜΟΝΟ όταν είναι έτοιμο', () => {
  it('μόνο ready: η διαδρομή βγαίνει από το μητρώο συνοδευτικών, δίπλα στο πρωτότυπο', () => {
    expect(publishRasterPathOf({ ext: 'dxf', storagePath: PATH, publishRaster: READY })).toBe(`${PATH}.publish.png`);
    expect(publishRasterPathOf({ ext: 'dxf', storagePath: PATH, publishRaster: FAILED })).toBeNull();
    expect(publishRasterPathOf({ ext: 'dxf', storagePath: PATH })).toBeNull();
  });

  it('μόνο DXF · μόνο με μονοπάτι', () => {
    expect(publishRasterPathOf({ ext: 'png', storagePath: PATH, publishRaster: READY })).toBeNull();
    expect(publishRasterPathOf({ ext: 'dxf', storagePath: '  ', publishRaster: READY })).toBeNull();
  });
});

describe('publishRasterRevisionOf (ADR-922 §3.8) — η ταυτότητα του PNG, ΜΟΝΟ όταν είναι έτοιμο', () => {
  const HASH = 'a'.repeat(64);

  it('από το περιεχόμενο όπου υπάρχει — ίδια pixels ⇒ ίδια ταυτότητα, όποια κι αν είναι η στιγμή', () => {
    const one = publishRasterRevisionOf({ ext: 'dxf', storagePath: PATH, publishRaster: { ...READY, contentHash: HASH } });
    const two = publishRasterRevisionOf({
      ext: 'dxf', storagePath: PATH, publishRaster: { ...READY, renderedAt: '2026-11-29T00:00:00.000Z', contentHash: HASH },
    });
    expect(one).toBe(`dxf-publish-raster:sha256:${HASH}`);
    expect(two).toBe(one);
  });

  it('χωρίς hash (πριν το §3.8) ⇒ μέθοδος + στιγμή · απούσα μέθοδος = 1', () => {
    expect(publishRasterRevisionOf({ ext: 'dxf', storagePath: PATH, publishRaster: READY }))
      .toBe(`dxf-publish-raster:m${DXF_PUBLISH_RASTER_METHOD}@${AT}`);
    expect(publishRasterRevisionOf({ ext: 'dxf', storagePath: PATH, publishRaster: LEGACY_READY }))
      .toBe(`dxf-publish-raster:m1@${AT}`);
  });

  it('καμία ταυτότητα όπου δεν υπάρχει εικόνα — ίδιος φρουρός με τη διαδρομή', () => {
    expect(publishRasterRevisionOf({ ext: 'dxf', storagePath: PATH, publishRaster: FAILED })).toBeNull();
    expect(publishRasterRevisionOf({ ext: 'dxf', storagePath: PATH })).toBeNull();
    expect(publishRasterRevisionOf({ ext: 'png', storagePath: PATH, publishRaster: READY })).toBeNull();
    expect(publishRasterRevisionOf({ ext: 'dxf', storagePath: ' ', publishRaster: READY })).toBeNull();
  });
});

describe('needs / progress — τι ζητά ο πελάτης και τι λέει η οθόνη', () => {
  it('needs: DXF χωρίς έκβαση της ΤΡΕΧΟΥΣΑΣ μεθόδου — η αποτυχία της ίδιας μεθόδου δεν ξαναζητιέται', () => {
    expect(needsPublishRaster({ ext: 'dxf' })).toBe(true);
    expect(needsPublishRaster({ ext: 'dxf', publishRaster: FAILED })).toBe(false);
    expect(needsPublishRaster({ ext: 'dxf', publishRaster: READY })).toBe(false);
    expect(needsPublishRaster({ ext: 'png' })).toBe(false);
  });

  it('📍 needs (ADR-897 §3.7): έτοιμη ΧΩΡΙΣ παράθυρο πηγής ξαναζητιέται — ίδια μέθοδος· με άκυρο παράθυρο επίσης', () => {
    const withoutFrame = { status: 'ready', width: 3000, height: 2000, renderedAt: AT, method: DXF_PUBLISH_RASTER_METHOD } as const;
    expect(needsPublishRaster({ ext: 'dxf', publishRaster: withoutFrame })).toBe(true);
    expect(needsPublishRaster({ ext: 'dxf', publishRaster: { ...withoutFrame, sourceFrame: { space: 'dxf-world', minX: 1, minY: 0, maxX: 1, maxY: 1 } } })).toBe(true);
  });

  it('📍 publishRasterFrameOf: μόνο έτοιμη εικόνα, μόνο έγκυρο παράθυρο', () => {
    expect(publishRasterFrameOf({ ext: 'dxf', publishRaster: READY })).toEqual({ space: 'dxf-world', minX: 0, minY: 0, maxX: 30, maxY: 20 });
    expect(publishRasterFrameOf({ ext: 'dxf', publishRaster: FAILED })).toBeNull();
    expect(publishRasterFrameOf({ ext: 'png', publishRaster: READY })).toBeNull();
  });

  it('needs (ADR-922 §3.6): έκβαση ΠΑΛΙΟΤΕΡΗΣ μεθόδου ξαναζητιέται — έτοιμη ή αποτυχημένη', () => {
    expect(needsPublishRaster({ ext: 'dxf', publishRaster: LEGACY_READY })).toBe(true);
    expect(needsPublishRaster({ ext: 'dxf', publishRaster: LEGACY_FAILED })).toBe(true);
  });

  it('progress (ADR-922 §3.6): παλιά αποτυχία = «ετοιμάζεται» · παλιά έτοιμη μένει δημοσιεύσιμη', () => {
    expect(publishRasterProgressOf({ ext: 'dxf', publishRaster: LEGACY_FAILED })).toEqual(PREPARING);
    expect(publishRasterProgressOf({ ext: 'dxf', publishRaster: LEGACY_READY })).toBeNull();
  });

  it('excluded: μόνο από έτοιμη έκβαση, 0 όταν απουσιάζει', () => {
    expect(publishRasterExcludedOf({ ext: 'dxf', publishRaster: { ...READY, excludedOutliers: 13 } })).toBe(13);
    expect(publishRasterExcludedOf({ ext: 'dxf', publishRaster: READY })).toBe(0);
    expect(publishRasterExcludedOf({ ext: 'dxf', publishRaster: FAILED })).toBe(0);
    expect(publishRasterExcludedOf({ ext: 'png' })).toBe(0);
  });

  it('progress: preparing · failed · null (έτοιμο ή μη-DXF)', () => {
    expect(publishRasterProgressOf({ ext: 'dxf' })).toEqual(PREPARING);
    expect(publishRasterProgressOf({ ext: 'dxf', publishRaster: FAILED })).toEqual({ state: 'failed', failure: 'empty-drawing' });
    expect(publishRasterProgressOf({ ext: 'dxf', publishRaster: READY })).toBeNull();
    expect(publishRasterProgressOf({ ext: 'jpg' })).toBeNull();
  });
});

describe('ADR-922 §3.13 — ο κλάδος PDF', () => {
  const PDF = PATH.replace(/\.dxf$/, '.pdf');
  const PDF_READY: PublishRaster = {
    status: 'ready', width: 2120, height: 3000, renderedAt: AT, method: PUBLISH_RASTER_METHOD.pdf, sourcePages: 4, contentHash: 'e'.repeat(64),
    sourceFrame: { space: 'pdf-page', minX: 0.1, minY: 0.1, maxX: 0.9, maxY: 0.9 },
  };

  it('διαδρομή `….pdf.publish.png` και ταυτότητα με ΔΙΚΟ ΤΗΣ πρόθεμα — ποτέ σύγκρουση με DXF ίδιου ονόματος', () => {
    expect(publishRasterPathOf({ ext: 'pdf', storagePath: PDF, publishRaster: PDF_READY })).toBe(`${PDF}.publish.png`);
    expect(publishRasterRevisionOf({ ext: 'pdf', storagePath: PDF, publishRaster: PDF_READY }))
      .toBe(`pdf-publish-raster:sha256:${'e'.repeat(64)}`);
  });

  it('ταυτότητα — το πρόθεμα DXF μένει `dxf-publish-raster:` (κανένα ξαναψήσιμο υπαρχόντων ραφιών)', () => {
    expect(publishRasterRevisionOf({ ext: 'dxf', storagePath: PATH, publishRaster: { ...READY, contentHash: 'f' } }))
      .toBe('dxf-publish-raster:sha256:f');
  });

  it('ανά είδος — η μέθοδος του PDF κρίνει μόνο PDF (DXF της τρέχουσας μεθόδου DXF ΔΕΝ ξαναζητείται)', () => {
    expect(needsPublishRaster({ ext: 'pdf' })).toBe(true);
    expect(needsPublishRaster({ ext: 'pdf', publishRaster: PDF_READY })).toBe(false);
    expect(needsPublishRaster({ ext: 'dxf', publishRaster: READY })).toBe(false);
  });

  it('πλήθος σελίδων — λέγεται μόνο για έτοιμη εικόνα· `1` για DXF, μη έτοιμο ή εκτός καταλόγου', () => {
    expect(publishRasterSourcePagesOf({ ext: 'pdf', storagePath: PDF, publishRaster: PDF_READY })).toBe(4);
    expect(publishRasterSourcePagesOf({ ext: 'pdf', storagePath: PDF })).toBe(1);
    expect(publishRasterSourcePagesOf({ ext: 'dxf', storagePath: PATH, publishRaster: READY })).toBe(1);
    expect(publishRasterSourcePagesOf({ ext: 'png', publishRaster: PDF_READY })).toBe(1);
  });

  it('`protected` — η αιτία ταξιδεύει ως έχει στην οθόνη', () => {
    const protectedPdf: PublishRaster = { status: 'failed', failure: 'protected', failedAt: AT, method: PUBLISH_RASTER_METHOD.pdf };
    expect(publishRasterProgressOf({ ext: 'pdf', publishRaster: protectedPdf })).toEqual({ state: 'failed', failure: 'protected' });
  });
});

describe('publishRasterSurveySpotHeightsOf — 🏔️ «δεν ξέρουμε» ≠ «κανένα» (ADR-866 §2.15 Φ3)', () => {
  it('τρέχουσα μέθοδος ⇒ ο μετρητής, και στην επιτυχία και στην αποτυχία', () => {
    expect(publishRasterSurveySpotHeightsOf({ ext: 'dxf', publishRaster: { ...READY, surveySpotHeights: 42 } })).toBe(42);
    expect(publishRasterSurveySpotHeightsOf({ ext: 'dxf', publishRaster: { ...FAILED, surveySpotHeights: 7 } })).toBe(7);
  });

  it('τρέχουσα μέθοδος χωρίς πεδίο ⇒ 0 (μετρήθηκε)', () => {
    expect(publishRasterSurveySpotHeightsOf({ ext: 'dxf', publishRaster: READY })).toBe(0);
  });

  it('δεν ζητήθηκε · παλιότερη μέθοδος · PDF ⇒ null (δεν ξέρουμε ακόμη)', () => {
    expect(publishRasterSurveySpotHeightsOf({ ext: 'dxf' })).toBeNull();
    expect(publishRasterSurveySpotHeightsOf({ ext: 'dxf', publishRaster: { ...READY, method: DXF_PUBLISH_RASTER_METHOD - 1, surveySpotHeights: 9 } })).toBeNull();
    expect(publishRasterSurveySpotHeightsOf({ ext: 'pdf', publishRaster: { ...READY, method: PUBLISH_RASTER_METHOD.pdf } })).toBeNull();
  });
});
