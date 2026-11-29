/**
 * @fileoverview 🖼️ **ADR-922 — ο κριτής «υπάρχει εικόνα δημοσίευσης;»** (κοινός για φόρμα και βιτρίνα).
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | διαδρομή χωρίς `ready` (π.χ. και σε `failed`) | «μόνο ready» |
 * | μη-DXF με `publishRaster` δίνει διαδρομή | «μόνο DXF» |
 * | αποτυχία ξαναζητιέται (βρόχος CPU) | «needs» |
 * | `failed` λέγεται «ετοιμάζεται» | «progress» |
 */

import {
  dxfPublishRasterPathOf,
  dxfPublishRasterProgressOf,
  dxfPublishRasterRevisionOf,
  isDxfFile,
  needsDxfPublishRaster,
  dxfPublishRasterExcludedOf,
  DXF_PUBLISH_RASTER_METHOD,
  type DxfPublishRaster,
} from '../dxf-publish-raster';

const AT = '2026-10-24T18:00:00.000Z';
const READY: DxfPublishRaster = {
  status: 'ready', width: 3000, height: 2000, renderedAt: AT, method: DXF_PUBLISH_RASTER_METHOD,
};
const FAILED: DxfPublishRaster = {
  status: 'failed', failure: 'empty-drawing', failedAt: AT, method: DXF_PUBLISH_RASTER_METHOD,
};
/** Εκβάσεις της μεθόδου 1 (πριν το ADR-922 §3.6) — χωρίς `method`. */
const LEGACY_READY: DxfPublishRaster = { status: 'ready', width: 3000, height: 664, renderedAt: AT };
const LEGACY_FAILED: DxfPublishRaster = { status: 'failed', failure: 'empty-drawing', failedAt: AT };
const PATH = 'people/u/entities/property_dossier/p/domains/admin/categories/documents/files/file_a.dxf';

describe('isDxfFile — ο κατάλογος ειδών του αγωγού κάτοψης', () => {
  it.each([['dxf'], ['DXF'], ['.dxf']])('«%s» ⇒ DXF', (ext) => expect(isDxfFile({ ext })).toBe(true));
  it.each([['pdf'], ['png'], [undefined], ['']])('«%s» ⇒ όχι', (ext) => expect(isDxfFile({ ext })).toBe(false));
});

describe('dxfPublishRasterPathOf — η διαδρομή του PNG, ΜΟΝΟ όταν είναι έτοιμο', () => {
  it('μόνο ready: η διαδρομή βγαίνει από το μητρώο συνοδευτικών, δίπλα στο πρωτότυπο', () => {
    expect(dxfPublishRasterPathOf({ ext: 'dxf', storagePath: PATH, publishRaster: READY })).toBe(`${PATH}.publish.png`);
    expect(dxfPublishRasterPathOf({ ext: 'dxf', storagePath: PATH, publishRaster: FAILED })).toBeNull();
    expect(dxfPublishRasterPathOf({ ext: 'dxf', storagePath: PATH })).toBeNull();
  });

  it('μόνο DXF · μόνο με μονοπάτι', () => {
    expect(dxfPublishRasterPathOf({ ext: 'png', storagePath: PATH, publishRaster: READY })).toBeNull();
    expect(dxfPublishRasterPathOf({ ext: 'dxf', storagePath: '  ', publishRaster: READY })).toBeNull();
  });
});

describe('dxfPublishRasterRevisionOf (ADR-922 §3.8) — η ταυτότητα του PNG, ΜΟΝΟ όταν είναι έτοιμο', () => {
  const HASH = 'a'.repeat(64);

  it('από το περιεχόμενο όπου υπάρχει — ίδια pixels ⇒ ίδια ταυτότητα, όποια κι αν είναι η στιγμή', () => {
    const one = dxfPublishRasterRevisionOf({ ext: 'dxf', storagePath: PATH, publishRaster: { ...READY, contentHash: HASH } });
    const two = dxfPublishRasterRevisionOf({
      ext: 'dxf', storagePath: PATH, publishRaster: { ...READY, renderedAt: '2026-11-29T00:00:00.000Z', contentHash: HASH },
    });
    expect(one).toBe(`dxf-publish-raster:sha256:${HASH}`);
    expect(two).toBe(one);
  });

  it('χωρίς hash (πριν το §3.8) ⇒ μέθοδος + στιγμή · απούσα μέθοδος = 1', () => {
    expect(dxfPublishRasterRevisionOf({ ext: 'dxf', storagePath: PATH, publishRaster: READY }))
      .toBe(`dxf-publish-raster:m${DXF_PUBLISH_RASTER_METHOD}@${AT}`);
    expect(dxfPublishRasterRevisionOf({ ext: 'dxf', storagePath: PATH, publishRaster: LEGACY_READY }))
      .toBe(`dxf-publish-raster:m1@${AT}`);
  });

  it('καμία ταυτότητα όπου δεν υπάρχει εικόνα — ίδιος φρουρός με τη διαδρομή', () => {
    expect(dxfPublishRasterRevisionOf({ ext: 'dxf', storagePath: PATH, publishRaster: FAILED })).toBeNull();
    expect(dxfPublishRasterRevisionOf({ ext: 'dxf', storagePath: PATH })).toBeNull();
    expect(dxfPublishRasterRevisionOf({ ext: 'png', storagePath: PATH, publishRaster: READY })).toBeNull();
    expect(dxfPublishRasterRevisionOf({ ext: 'dxf', storagePath: ' ', publishRaster: READY })).toBeNull();
  });
});

describe('needs / progress — τι ζητά ο πελάτης και τι λέει η οθόνη', () => {
  it('needs: DXF χωρίς έκβαση της ΤΡΕΧΟΥΣΑΣ μεθόδου — η αποτυχία της ίδιας μεθόδου δεν ξαναζητιέται', () => {
    expect(needsDxfPublishRaster({ ext: 'dxf' })).toBe(true);
    expect(needsDxfPublishRaster({ ext: 'dxf', publishRaster: FAILED })).toBe(false);
    expect(needsDxfPublishRaster({ ext: 'dxf', publishRaster: READY })).toBe(false);
    expect(needsDxfPublishRaster({ ext: 'png' })).toBe(false);
  });

  it('needs (ADR-922 §3.6): έκβαση ΠΑΛΙΟΤΕΡΗΣ μεθόδου ξαναζητιέται — έτοιμη ή αποτυχημένη', () => {
    expect(needsDxfPublishRaster({ ext: 'dxf', publishRaster: LEGACY_READY })).toBe(true);
    expect(needsDxfPublishRaster({ ext: 'dxf', publishRaster: LEGACY_FAILED })).toBe(true);
  });

  it('progress (ADR-922 §3.6): παλιά αποτυχία = «ετοιμάζεται» · παλιά έτοιμη μένει δημοσιεύσιμη', () => {
    expect(dxfPublishRasterProgressOf({ ext: 'dxf', publishRaster: LEGACY_FAILED })).toBe('preparing');
    expect(dxfPublishRasterProgressOf({ ext: 'dxf', publishRaster: LEGACY_READY })).toBeNull();
  });

  it('excluded: μόνο από έτοιμη έκβαση, 0 όταν απουσιάζει', () => {
    expect(dxfPublishRasterExcludedOf({ ext: 'dxf', publishRaster: { ...READY, excludedOutliers: 13 } })).toBe(13);
    expect(dxfPublishRasterExcludedOf({ ext: 'dxf', publishRaster: READY })).toBe(0);
    expect(dxfPublishRasterExcludedOf({ ext: 'dxf', publishRaster: FAILED })).toBe(0);
    expect(dxfPublishRasterExcludedOf({ ext: 'png' })).toBe(0);
  });

  it('progress: preparing · failed · null (έτοιμο ή μη-DXF)', () => {
    expect(dxfPublishRasterProgressOf({ ext: 'dxf' })).toBe('preparing');
    expect(dxfPublishRasterProgressOf({ ext: 'dxf', publishRaster: FAILED })).toBe('failed');
    expect(dxfPublishRasterProgressOf({ ext: 'dxf', publishRaster: READY })).toBeNull();
    expect(dxfPublishRasterProgressOf({ ext: 'jpg' })).toBeNull();
  });
});
