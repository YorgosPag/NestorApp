/**
 * @fileoverview 🏆 **ΑΓΚΥΡΕΣ Α41.1 · Α41.2 του ADR-866 Φ1.3** — «ποια αρχεία του φακέλου φεύγουν, και ως τι;»
 * @related ADR-866 §2.11 · services/property-dossier/dossier-media-publication · lib/owner-property/owner-media-publication
 *
 * 🔑 **Κανένα mock**: ο επιλογέας ρωτά τις **πραγματικές** εμβέλειες καρτέλας του φακέλου (`propertyDossierFileTabOf` →
 * `mediaTabScopePolicy` → `matchesFileScopes`). Τα σχήματα αρχείων είναι αυτά που **μετρήθηκαν** στην παραγωγή
 * (`files_personal`, 2026-09-22): φωτογραφία `sales/photos/view`, πρόοδος `construction/photos/progress`, τοπογραφικό
 * `admin/documents/study-topographic`.
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | αδήλωτο αρχείο φεύγει (π.χ. `orderByDeclaration` αντί φίλτρου δήλωσης) | Α41.1 «αδήλωτο» |
 * | η σειρά από τα αρχεία, όχι από τη δήλωση | Α41.1 «σειρά» |
 * | χωρίς έλεγχο κατόχου (`entityId`/`userId`) | Α41.1 «ξένο» |
 * | κατηγορία αντί καρτέλας (`floorplans` ⇒ κάτοψη) | Α41.1 «τοπογραφικό» |
 * | πτώση στο `media[]` όταν υπάρχει φάκελος | Α41.2 |
 * | ADR-920 Β4.4: έδαφος χωρίς φρουρά κατόχου · χωρίς «μόνο γη» · μόνο αν δηλωθεί · χωρίς φάκελο | Α41.3 |
 * | ADR-922: DXF φεύγει χωρίς έτοιμη εικόνα · ως φωτογραφία · με το DXF (όχι το PNG) ως πηγή ραφιού | Α41.4 |
 */

import {
  dossierMediaMaterial,
  dossierTerrainSource,
  publishedDossierMediaSources,
  type DossierMediaCandidate,
  type DossierMediaOwner,
} from '../dossier-media-publication';
import { ownerListingMediaSources } from '@/lib/owner-property/owner-media-publication';
import { PUBLISHED_MEDIA_LIMIT } from '@/services/upload/utils/storage-path-public-shelf';
import { FILE_CLASSIFICATIONS } from '@/config/domain-constants';
import { TERRAIN_PUBLICATION_IDENTITY } from '@/lib/listings/terrain-file-record';
import { TOPOGRAPHIC_DRAWING_IDENTITY } from '@/lib/listings/topographic-drawing-file-record';
import { TERRAIN_SOURCE_CONTENT_TYPE } from '@/lib/terrain/publication/terrain-publication-contract';
import type { OwnerPropertyMedia } from '@/types/owner-property';
import { terrainMaterial } from '@/lib/listings/listing-material';

/** Το υλικό που θα έδινε ο κριτής της προβολής για οικόπεδο (ADR-920 §14.13). */
const SHOWN = terrainMaterial('shown');

const DOSSIER: DossierMediaOwner = { id: 'pdos_a', label: 'Σπίτι', userId: 'user-1', type: 'land' };
const AT = '2026-09-22T10:41:33.000Z';

function file(id: string, over: Partial<DossierMediaCandidate> = {}): DossierMediaCandidate {
  return {
    id,
    entityType: 'property_dossier',
    entityId: DOSSIER.id,
    userId: DOSSIER.userId,
    storagePath: `people/user-1/entities/property_dossier/pdos_a/domains/sales/categories/photos/files/${id}.png`,
    contentType: 'image/png',
    status: 'ready',
    lifecycleState: 'active',
    isDeleted: false,
    createdAt: AT,
    domain: 'sales',
    category: 'photos',
    purpose: 'view',
    ...over,
  };
}

const VIEW = file('file_view');
const PROGRESS = file('file_progress', { domain: 'construction', purpose: 'progress' });
const TOPOGRAPHIC = file('file_topo', { domain: 'admin', category: 'documents', purpose: 'study-topographic' });
const TITLE_DEED = file('file_deed', { domain: 'admin', category: 'documents', purpose: 'study-title-deed' });

function paths(sources: ReturnType<typeof publishedDossierMediaSources>): string[] {
  return sources.map((source) => source.privateStoragePath.split('/').pop() ?? '');
}

describe('Α41.1 — η δήλωση ΕΙΝΑΙ η εξουσιοδότηση, η καρτέλα ΕΙΝΑΙ το υλικό', () => {
  it('αδήλωτο αρχείο ΔΕΝ φεύγει, όσο κατάλληλο κι αν είναι', () => {
    expect(paths(publishedDossierMediaSources(DOSSIER, [VIEW, PROGRESS], ['file_view']))).toEqual(['file_view.png']);
  });

  it('🎯 ADR-880 — το σημείο εστίασης δένεται στο ΑΡΧΕΙΟ, όχι στη θέση (και μέσω της αγγελίας)', () => {
    const points = new Map([['file_view', { x: 0.9, y: 0.1 }]]);
    const sources = publishedDossierMediaSources(DOSSIER, [VIEW, PROGRESS], ['file_progress', 'file_view'], { focalPoints: points });
    expect(sources.map((source) => source.focalPoint)).toEqual([null, { x: 0.9, y: 0.1 }]);

    const viaListing = ownerListingMediaSources(
      {
        type: null,
        media: [],
        dossierId: DOSSIER.id,
        publishedFileIds: ['file_view'],
        publishedFileFocalPoints: { file_view: { x: 0.9, y: 0.1 } },
      },
      { dossier: DOSSIER, files: [VIEW] },
    );
    expect(viaListing[0]?.focalPoint).toEqual({ x: 0.9, y: 0.1 });
  });

  it('η σειρά είναι της ΔΗΛΩΣΗΣ, όχι των αρχείων', () => {
    const sources = publishedDossierMediaSources(DOSSIER, [VIEW, PROGRESS], ['file_progress', 'file_view']);
    expect(paths(sources)).toEqual(['file_progress.png', 'file_view.png']);
  });

  it('τοπογραφικό (admin/documents) φεύγει από την καρτέλα σχεδίων — ΚΑΙ λέει ότι είναι τοπογραφικό (§14.13 Φ3)', () => {
    expect(dossierMediaMaterial(DOSSIER, TOPOGRAPHIC))
      .toEqual({ kind: 'floorplan', at: AT, provenance: 'declared', drawing: 'plot-plan' });
    expect(dossierMediaMaterial(DOSSIER, PROGRESS)).toEqual({ kind: 'photo' });
  });

  it('έγγραφα (συμβόλαιο, τίτλος) ΔΕΝ φεύγουν ποτέ, ακόμη κι αν δηλωθούν', () => {
    expect(publishedDossierMediaSources(DOSSIER, [TITLE_DEED], ['file_deed'])).toEqual([]);
  });

  it('ξένο αρχείο (άλλος φάκελος · άλλος κάτοχος) αγνοείται — ζώνη ασφαλείας πάνω από τον αναγνώστη', () => {
    const otherDossier = file('file_x', { entityId: 'pdos_other' });
    const otherOwner = file('file_y', { userId: 'user-2' });
    expect(publishedDossierMediaSources(DOSSIER, [otherDossier, otherOwner], ['file_x', 'file_y'])).toEqual([]);
  });

  it('μη έτοιμο · στα σκουπίδια · μη εικόνα ⇒ δεν φεύγει', () => {
    const files = [
      file('file_pending', { status: 'pending' }),
      file('file_trashed', { isDeleted: true, lifecycleState: 'trashed' }),
      file('file_dxf', { domain: 'construction', category: 'floorplans', purpose: 'property-floorplan', contentType: 'application/dxf' }),
    ];
    expect(publishedDossierMediaSources(DOSSIER, files, files.map((f) => f.id))).toEqual([]);
  });

  it('διπλή ταυτότητα μετρά μία φορά · όριο ραφιού', () => {
    const many = Array.from({ length: PUBLISHED_MEDIA_LIMIT + 3 }, (_, i) => file(`file_${i}`));
    const declared = ['file_0', 'file_0', ...many.map((f) => f.id)];
    const sources = publishedDossierMediaSources(DOSSIER, many, declared);
    expect(sources).toHaveLength(PUBLISHED_MEDIA_LIMIT);
    expect(new Set(paths(sources)).size).toBe(PUBLISHED_MEDIA_LIMIT);
  });
});

describe('Α41.2 — ΜΙΑ πηγή βιτρίνας, διπλή ανάγνωση: ο διακόπτης είναι η ΥΠΑΡΞΗ φακέλου', () => {
  const legacy: OwnerPropertyMedia[] = [
    { storagePath: 'owner_properties/user-1/ownp_a/old.png', fileName: 'old.png', sizeBytes: 1, uploadedAt: AT, published: true },
  ];
  const read = { dossier: DOSSIER, files: [VIEW] };

  it('χωρίς φάκελο ⇒ το παλιό `media[]`, αυτούσιο', () => {
    expect(ownerListingMediaSources({ type: null, media: legacy }, null).map((s) => s.privateStoragePath)).toEqual([
      'owner_properties/user-1/ownp_a/old.png',
    ]);
  });

  it('με φάκελο ⇒ η δήλωση πάνω στον φάκελο — το `media[]` ΔΕΝ διαβάζεται', () => {
    const listing = { type: null, media: legacy, dossierId: 'pdos_a', publishedFileIds: ['file_view'] };
    expect(paths(ownerListingMediaSources(listing, read))).toEqual(['file_view.png']);
  });

  it('με φάκελο και ΚΕΝΗ δήλωση ⇒ τίποτα (όχι πτώση στο `media[]`)', () => {
    expect(ownerListingMediaSources({ type: null, media: legacy, dossierId: 'pdos_a' }, read)).toEqual([]);
  });

  it('με φάκελο που δεν διαβάστηκε ή είναι ΑΛΛΟΣ ⇒ τίποτα', () => {
    const listing = { type: null, media: legacy, dossierId: 'pdos_a', publishedFileIds: ['file_view'] };
    expect(ownerListingMediaSources(listing, null)).toEqual([]);
    expect(ownerListingMediaSources({ ...listing, dossierId: 'pdos_b' }, read)).toEqual([]);
  });
});

describe('Α41.3 — ADR-920 Β4.4: το τοπογραφικό του φακέλου φεύγει ως ΕΔΑΦΟΣ, με την πράξη της πόρτας ως εξουσιοδότηση', () => {
  const TERRAIN = file('file_terrain', {
    domain: 'construction',
    category: 'drawings',
    purpose: undefined,
    contentType: TERRAIN_SOURCE_CONTENT_TYPE,
    classification: FILE_CLASSIFICATIONS.PUBLIC,
    publicationIdentity: TERRAIN_PUBLICATION_IDENTITY,
    storagePath: 'people/user-1/entities/property_dossier/pdos_a/domains/construction/categories/drawings/files/file_terrain.json',
  });
  const plot = { type: 'land' as const, media: [], dossierId: DOSSIER.id, publishedFileIds: ['file_view'] };
  const terrainOf = (sources: ReturnType<typeof ownerListingMediaSources>) =>
    sources.filter((source) => source.material.kind === 'terrain');

  it('οικόπεδο με φάκελο ⇒ οι δηλωμένες φωτογραφίες ΚΑΙ το έδαφος — χωρίς να δηλωθεί στο `publishedFileIds`', () => {
    const sources = ownerListingMediaSources(plot, { dossier: DOSSIER, files: [VIEW, TERRAIN] });
    expect(paths(sources)).toEqual(['file_view.png', 'file_terrain.json']);
    expect(terrainOf(sources)).toEqual([{
      privateStoragePath: TERRAIN.storagePath,
      storagePlacement: undefined,
      material: { kind: 'terrain', envelope: 'shown' },
      sourceFileId: 'file_terrain',
    }]);
  });

  it('🏆 §14.13 — μονοκατοικία/βίλα ⇒ η πηγή εδάφους μπαίνει (κατέχει το οικόπεδό της)', () => {
    const read = { dossier: DOSSIER, files: [TERRAIN] };
    expect(terrainOf(ownerListingMediaSources({ ...plot, type: 'villa' }, read))).toHaveLength(1);
    expect(terrainOf(ownerListingMediaSources({ ...plot, type: 'detached_house' }, read))).toHaveLength(1);
    // 🔴 ο ενδεικτικός όγκος ΔΕΝ δημοσιεύεται σε σπίτι — η απόφαση ταξιδεύει με το υλικό ως τη συνταγή του ραφιού.
    expect(terrainOf(ownerListingMediaSources({ ...plot, type: 'villa' }, read))[0].material)
      .toEqual({ kind: 'terrain', envelope: 'withheld' });
  });

  it('⛔ §14.13 — ακίνητο που ΔΕΝ κατέχει το οικόπεδό του ⇒ κανένα έδαφος (το ράφι το αποσύρει μόνο του)', () => {
    const read = { dossier: DOSSIER, files: [TERRAIN] };
    expect(terrainOf(ownerListingMediaSources({ ...plot, type: 'apartment' }, read))).toEqual([]);
    expect(terrainOf(ownerListingMediaSources({ ...plot, type: null }, read))).toEqual([]);
  });

  it('⛔ χωρίς φάκελο (παλιό `media[]`) ⇒ κανένα έδαφος, ακόμη και για γη', () => {
    expect(terrainOf(ownerListingMediaSources({ type: 'land', media: [] }, { dossier: DOSSIER, files: [TERRAIN] }))).toEqual([]);
  });

  it('🔴 ζώνη ασφαλείας — αρχείο άλλου φακέλου ή άλλου ανθρώπου ΔΕΝ γίνεται έδαφος', () => {
    expect(dossierTerrainSource(DOSSIER, [{ ...TERRAIN, entityId: 'pdos_other' }], SHOWN)).toBeNull();
    expect(dossierTerrainSource(DOSSIER, [{ ...TERRAIN, userId: 'user-2' }], SHOWN)).toBeNull();
  });

  it('⛔ χωρίς την πράξη της πόρτας (διαβάθμιση · ταυτότητα) ⇒ κανένα έδαφος', () => {
    expect(dossierTerrainSource(DOSSIER, [{ ...TERRAIN, classification: undefined }], SHOWN)).toBeNull();
    expect(dossierTerrainSource(DOSSIER, [{ ...TERRAIN, publicationIdentity: undefined }], SHOWN)).toBeNull();
  });

  it('🔑 ένα ανά φάκελο: νικά η νεότερη πηγή', () => {
    const newer = { ...TERRAIN, id: 'file_terrain_2', createdAt: '2026-10-24T09:00:00.000Z' };
    expect(dossierTerrainSource(DOSSIER, [TERRAIN, newer], SHOWN)?.sourceFileId).toBe('file_terrain_2');
  });

  it('🔑 η πηγή εδάφους ΔΕΝ φεύγει ως εικόνα, ακόμη κι αν δηλωθεί', () => {
    expect(dossierMediaMaterial(DOSSIER, TERRAIN)).toBeNull();
    const declared = ownerListingMediaSources({ ...plot, publishedFileIds: ['file_terrain'] }, { dossier: DOSSIER, files: [TERRAIN] });
    expect(declared.map((source) => source.material.kind)).toEqual(['terrain']);
  });
});

describe('Α41.4 — ADR-922: το DXF φεύγει ΜΟΝΟ ως κάτοψη, ΜΟΝΟ με έτοιμη εικόνα, και η εικόνα —όχι το DXF— πάει στο ράφι', () => {
  const DXF_PATH = 'people/user-1/entities/property_dossier/pdos_a/domains/admin/categories/documents/files/file_topo_dxf.dxf';
  const READY = { status: 'ready', width: 3000, height: 2000, renderedAt: AT } as const;
  const TOPO_DXF = file('file_topo_dxf', {
    domain: 'admin',
    category: 'documents',
    purpose: 'study-topographic',
    contentType: 'application/dxf',
    ext: 'dxf',
    storagePath: DXF_PATH,
  });

  it('χωρίς έκβαση ή με αποτυχία ⇒ ΔΕΝ φεύγει (η οθόνη λέει «ετοιμάζεται» / «απέτυχε»)', () => {
    const failed = { ...TOPO_DXF, publishRaster: { status: 'failed', failure: 'unreadable', failedAt: AT } as const };
    expect(dossierMediaMaterial(DOSSIER, TOPO_DXF)).toBeNull();
    expect(dossierMediaMaterial(DOSSIER, failed)).toBeNull();
    expect(publishedDossierMediaSources(DOSSIER, [TOPO_DXF, failed], ['file_topo_dxf'])).toEqual([]);
  });

  it('έτοιμη εικόνα ⇒ φεύγει ως ΚΑΤΟΨΗ, και το ράφι παραλαμβάνει το PNG δίπλα στο DXF — ποτέ το DXF', () => {
    const ready = { ...TOPO_DXF, publishRaster: READY, storagePlacement: { kind: 'regional', region: 'eu' } as never };
    expect(dossierMediaMaterial(DOSSIER, ready))
      .toEqual({ kind: 'floorplan', at: AT, provenance: 'declared', drawing: 'plot-plan' });
    const [source] = publishedDossierMediaSources(DOSSIER, [ready], ['file_topo_dxf']);
    expect(source?.privateStoragePath).toBe(`${DXF_PATH}.publish.png`);
    expect(source?.storagePlacement).toBe(ready.storagePlacement);
    expect(source?.sourceFileId).toBe('file_topo_dxf');
  });

  it('🍞 ADR-922 §3.8 — το PNG ταξιδεύει ΜΑΖΙ με την ταυτότητά του (είσοδος ψησίματος) · η φωτογραφία χωρίς καμία', () => {
    const hash = 'c'.repeat(64);
    const ready = { ...TOPO_DXF, publishRaster: { ...READY, method: 2, contentHash: hash } };
    const [dxf, photo] = publishedDossierMediaSources(DOSSIER, [ready, VIEW], ['file_topo_dxf', 'file_view']);
    expect(dxf?.bakeInputs).toEqual([`dxf-publish-raster:sha256:${hash}`]);
    expect(photo).not.toHaveProperty('bakeInputs');
  });

  it('⛔ DXF στην καρτέλα φωτογραφιών ΔΕΝ φεύγει ποτέ ως φωτογραφία, ακόμη και με έτοιμη εικόνα', () => {
    const asPhoto = file('file_photo_dxf', { contentType: 'application/dxf', ext: 'dxf', publishRaster: READY });
    expect(dossierMediaMaterial(DOSSIER, asPhoto)).toBeNull();
  });

  it('🔴 οι φρουροί καταλληλότητας ισχύουν και για το DXF: ξένο · στα σκουπίδια · μη έτοιμο ⇒ δεν φεύγει', () => {
    const ready = { ...TOPO_DXF, publishRaster: READY };
    for (const over of [{ userId: 'user-2' }, { entityId: 'pdos_other' }, { isDeleted: true }, { status: 'pending' as const }]) {
      expect(dossierMediaMaterial(DOSSIER, { ...ready, ...over })).toBeNull();
    }
  });
});

describe('ADR-922 §3.13 — το PDF φεύγει με τον ΙΔΙΟ μηχανισμό: μόνο ως κάτοψη, μόνο με έτοιμη εικόνα της σελίδας 1', () => {
  const PDF_PATH = 'people/user-1/entities/property_dossier/pdos_a/domains/admin/categories/documents/files/file_topo_pdf.pdf';
  const TOPO_PDF = file('file_topo_pdf', {
    domain: 'admin',
    category: 'documents',
    purpose: 'study-topographic',
    contentType: 'application/pdf',
    ext: 'pdf',
    storagePath: PDF_PATH,
  });
  const READY = { status: 'ready', width: 2120, height: 3000, renderedAt: AT, method: 1, sourcePages: 3, contentHash: 'a'.repeat(64) } as const;

  it('χωρίς έκβαση ⇒ ΔΕΝ φεύγει· έτοιμη ⇒ ΚΑΤΟΨΗ, με το PNG δίπλα στο PDF και τη ΔΙΚΗ του ταυτότητα — ποτέ το PDF', () => {
    expect(dossierMediaMaterial(DOSSIER, TOPO_PDF)).toBeNull();
    const ready = { ...TOPO_PDF, publishRaster: READY };
    expect(dossierMediaMaterial(DOSSIER, ready))
      .toEqual({ kind: 'floorplan', at: AT, provenance: 'declared', drawing: 'plot-plan' });
    const [source] = publishedDossierMediaSources(DOSSIER, [ready], ['file_topo_pdf']);
    expect(source?.privateStoragePath).toBe(`${PDF_PATH}.publish.png`);
    expect(source?.bakeInputs).toEqual([`pdf-publish-raster:sha256:${'a'.repeat(64)}`]);
  });

  it('⛔ PDF στην καρτέλα φωτογραφιών ΔΕΝ φεύγει ποτέ ως φωτογραφία, ακόμη και με έτοιμη εικόνα', () => {
    const asPhoto = file('file_photo_pdf', { contentType: 'application/pdf', ext: 'pdf', publishRaster: READY });
    expect(dossierMediaMaterial(DOSSIER, asPhoto)).toBeNull();
  });
});

describe('Α41.5 — ADR-920 §14.13 Φ3: σε βίλα η καρτέλα σχεδίων κρατά ΚΑΙ κατόψεις ΚΑΙ τοπογραφικό — τι είναι το λέει ο κριτής', () => {
  const VILLA: DossierMediaOwner = { ...DOSSIER, type: 'villa' };
  const drawingOf = (candidate: DossierMediaCandidate): unknown => {
    const material = dossierMediaMaterial(VILLA, candidate);
    return material?.kind === 'floorplan' ? material.drawing : material;
  };
  const PLAN = file('file_plan', { domain: 'construction', category: 'floorplans', purpose: 'dossier-floorplan' });

  it('κάτοψη από το κουμπί «Προσθήκη κάτοψης» ⇒ `floor-plan`', () => {
    expect(drawingOf(PLAN)).toBe('floor-plan');
  });

  it('τοπογραφικό από την είσοδο «Τοπογραφικό Διάγραμμα» ⇒ `plot-plan`', () => {
    expect(drawingOf(TOPOGRAPHIC)).toBe('plot-plan');
  });

  it('🔴 σε ΓΗ ό,τι ανέβηκε πριν το Φ3 με σκοπό `dossier-floorplan` ⇒ `plot-plan` (η καρτέλα ΕΙΝΑΙ «Τοπογραφικό»)', () => {
    // ⚠️ `plot`, όχι το `DOSSIER.type: 'land'` των παλιών σεναρίων: το `land` είναι ΚΛΑΣΗ, όχι είδος ακινήτου.
    const material = dossierMediaMaterial({ ...DOSSIER, type: 'plot' }, PLAN);
    expect(material?.kind === 'floorplan' ? material.drawing : material).toBe('plot-plan');
  });

  it('το σχέδιο που γέννησε ο server (ταυτότητα `terrain/plot-drawing`) ⇒ `plot-plan`, όποιος κι αν είναι ο σκοπός', () => {
    expect(drawingOf({ ...PLAN, publicationIdentity: TOPOGRAPHIC_DRAWING_IDENTITY })).toBe('plot-plan');
  });
});

describe('📍 ADR-897 §3.7 — το σημείο λήψης φτάνει στο ράφι στην ΤΡΕΧΟΥΣΑ εικόνα της κάτοψης', () => {
  const PLAN_PATH = 'people/user-1/entities/property_dossier/pdos_a/domains/construction/categories/floorplans/files/file_plan.dxf';
  const NEW_FRAME = { space: 'dxf-world', minX: -100, minY: 0, maxX: 100, maxY: 100 } as const;
  const OLD_FRAME = { space: 'dxf-world', minX: 0, minY: 0, maxX: 100, maxY: 50 } as const;
  const PLAN = file('file_plan', {
    domain: 'construction',
    category: 'floorplans',
    purpose: 'floor-plan',
    contentType: 'application/dxf',
    ext: 'dxf',
    storagePath: PLAN_PATH,
    publishRaster: { status: 'ready', width: 3000, height: 1500, renderedAt: AT, method: 2, sourceFrame: NEW_FRAME },
  });
  const spotOf = (x: number, y: number) => ({ floorplanFileId: 'file_plan', x, y, headingRad: 1, fovRad: 1.2, frame: OLD_FRAME });
  const captureSpotOf = (x: number, y: number) => {
    const sources = publishedDossierMediaSources(DOSSIER, [VIEW, PLAN], ['file_view', 'file_plan'], {
      captureSpots: new Map([['file_view', spotOf(x, y)]]),
    });
    return sources.find((source) => source.sourceFileId === 'file_view')?.captureSpot ?? null;
  };

  it('παλιό παράθυρο ⇒ ΕΠΑΝΑΠΡΟΒΟΛΗ στο ίδιο σημείο του σχεδίου (κόσμος (50, 25) ⇒ (0.75, 0.75))', () => {
    const spot = captureSpotOf(0.5, 0.5);
    expect(spot?.x).toBeCloseTo(0.75, 12);
    expect(spot?.y).toBeCloseTo(0.75, 12);
    expect(spot?.headingRad).toBe(1);
  });

  it('η νέα εικόνα δεν περιέχει το σημείο ⇒ ΚΑΜΙΑ θέση στο ράφι (ποτέ σε λάθος δωμάτιο)', () => {
    const tighter = { ...PLAN, publishRaster: { ...PLAN.publishRaster, sourceFrame: { space: 'dxf-world', minX: 50, minY: 0, maxX: 100, maxY: 50 } } } as DossierMediaCandidate;
    const sources = publishedDossierMediaSources(DOSSIER, [VIEW, tighter], ['file_view', 'file_plan'], {
      captureSpots: new Map([['file_view', spotOf(0.1, 0.5)]]),
    });
    expect(sources.find((source) => source.sourceFileId === 'file_view')?.captureSpot).toBeNull();
  });
});

describe('🤖 ADR-880 §6 #4 — το αυτόματο σημείο του ASSET φτάνει στο ράφι, τρεις καταστάσεις, ποτέ σε ξένα bytes', () => {
  it('σημείο ⇒ ταξιδεύει · `null` ⇒ ταξιδεύει ως «κανένα σήμα» · απόν/σκουπίδι ⇒ ΚΑΝΕΝΑ κλειδί (ό,τι πριν)', () => {
    const point = file('file_point', { imageFocalPoint: { x: 0.3, y: 0.6 } });
    const none = file('file_none', { imageFocalPoint: null });
    const absent = file('file_absent');
    const junk = file('file_junk', { imageFocalPoint: { x: 7, y: 'a' } as never });
    const ids = [point, none, absent, junk].map((f) => f.id);

    const [p, n, a, j] = publishedDossierMediaSources(DOSSIER, [point, none, absent, junk], ids);

    expect(p?.assetFocalPoint).toEqual({ x: 0.3, y: 0.6 });
    expect(n?.assetFocalPoint).toBeNull();
    expect(a).not.toHaveProperty('assetFocalPoint');
    expect(j).not.toHaveProperty('assetFocalPoint');
  });

  it('DXF: το γεγονός περιγράφει το DXF, το ράφι παίρνει το PNG ⇒ ΔΕΝ ταξιδεύει', () => {
    const ready = file('file_topo_dxf', {
      domain: 'admin',
      category: 'documents',
      purpose: 'study-topographic',
      contentType: 'application/dxf',
      ext: 'dxf',
      storagePath: 'people/user-1/x/file_topo_dxf.dxf',
      publishRaster: { status: 'ready', width: 3000, height: 2000, renderedAt: AT },
      imageFocalPoint: { x: 0.3, y: 0.6 },
    });
    const [source] = publishedDossierMediaSources(DOSSIER, [ready], ['file_topo_dxf']);
    expect(source?.privateStoragePath).toBe('people/user-1/x/file_topo_dxf.dxf.publish.png');
    expect(source).not.toHaveProperty('assetFocalPoint');
  });
});
