/**
 * @fileoverview ADR-922 §3.12 — ο ΕΝΑΣ πυρήνας απόδοσης της μικρογραφίας (Functions + Next self-heal), με ψεύτικες θύρες.
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | διαβάζει άλλο αντικείμενο από το σχέδιο | «διαβάζει τη σκηνή του σχεδίου» |
 * | χωρίς επανέλεγχο έκδοσης πριν το ανέβασμα | «νεότερη αποθήκευση ⇒ superseded, ΚΑΝΕΝΑ ανέβασμα» |
 * | σφραγίδα χωρίς έκδοση / λάθος έκδοση | «σφραγίζει την έκδοση που απέδωσε» |
 * | αγνοεί την άρνηση του CAS | «CAS αρνείται ⇒ stamp-refused» |
 * | το `null` της έκδοσης γράφεται ως πεδίο | «εισαγωγή: κανένα πεδίο έκδοσης» |
 */

import {
  NoDxfSceneToRenderError,
  renderDxfThumbnailWith,
  thumbnailStampFields,
  type DxfThumbnailRenderPorts,
  type DxfThumbnailStamp,
} from '../dxf-thumbnail-render-core';
import { DXF_THUMBNAIL_METHOD, type ThumbnailObjectRef } from '../dxf-thumbnail-recipe';

const DIR = 'companies/c/files/';
const RECORD = {
  storagePath: `${DIR}file_1.dxf`,
  revision: 7,
  processedData: { processedDataPath: `${DIR}file_1.scene.json` },
};
const SCENE_JSON = JSON.stringify({ entities: [{ type: 'line', layer: '0', start: { x: 0, y: 0 }, end: { x: 10, y: 5 } }] });

interface Harness {
  readonly ports: DxfThumbnailRenderPorts;
  readonly downloads: ThumbnailObjectRef[];
  readonly uploads: ThumbnailObjectRef[];
  readonly stamps: DxfThumbnailStamp[];
}

function harness(opts: { revisionNow?: number | null; stampAllowed?: boolean } = {}): Harness {
  const downloads: ThumbnailObjectRef[] = [];
  const uploads: ThumbnailObjectRef[] = [];
  const stamps: DxfThumbnailStamp[] = [];
  const ports: DxfThumbnailRenderPorts = {
    download: async (ref) => {
      downloads.push(ref);
      return Buffer.from(SCENE_JSON, 'utf8');
    },
    rasterize: () => ({ png: Buffer.from('png'), svgStats: { renderedEntities: 1, skippedEntities: 0 } }),
    currentRevision: async () => ('revisionNow' in opts ? (opts.revisionNow ?? null) : 7),
    upload: async (ref) => {
      uploads.push(ref);
      return `https://cdn/${ref.path}`;
    },
    stamp: async (stamp) => {
      stamps.push(stamp);
      return opts.stampAllowed ?? true;
    },
    // Η σκηνή δεν έχει κείμενο ⇒ ο πυρήνας ΔΕΝ ζητά όψεις· αν τις ζητούσε, η απόδοση θα αποτύγχανε εδώ.
    fontBytesOf: async (url) => { throw new Error(`unexpected font read: ${url}`); },
  };
  return { ports, downloads, uploads, stamps };
}

describe('renderDxfThumbnailWith', () => {
  it('διαβάζει τη σκηνή του σχεδίου και σφραγίζει την έκδοση που απέδωσε', async () => {
    const h = harness();
    const outcome = await renderDxfThumbnailWith('file_1', RECORD, h.ports);

    expect(h.downloads).toEqual([{ path: `${DIR}file_1.scene.json`, home: 'client-default' }]);
    expect(h.uploads).toEqual([{ path: `${DIR}file_1.dxf.thumbnail.png`, home: 'beside-original' }]);
    expect(h.stamps).toEqual([
      {
        thumbnailUrl: `https://cdn/${DIR}file_1.dxf.thumbnail.png`,
        thumbnailStoragePath: `${DIR}file_1.dxf.thumbnail.png`,
        thumbnailMethod: DXF_THUMBNAIL_METHOD,
        thumbnailSourceRevision: 7,
      },
    ]);
    expect(outcome).toMatchObject({ status: 'rendered', sourceRevision: 7, pngBytes: 3 });
  });

  it('🔴 νεότερη αποθήκευση ⇒ superseded, ΚΑΝΕΝΑ ανέβασμα, καμία σφραγίδα', async () => {
    const h = harness({ revisionNow: 8 });
    await expect(renderDxfThumbnailWith('file_1', RECORD, h.ports)).resolves.toEqual({ status: 'superseded' });
    expect(h.uploads).toEqual([]);
    expect(h.stamps).toEqual([]);
  });

  it('εγγραφή χάθηκε στο μεταξύ ⇒ superseded', async () => {
    const h = harness();
    const gone: DxfThumbnailRenderPorts = { ...h.ports, currentRevision: async () => undefined };
    await expect(renderDxfThumbnailWith('file_1', RECORD, gone)).resolves.toEqual({ status: 'superseded' });
  });

  it('🔴 CAS αρνείται ⇒ stamp-refused', async () => {
    const h = harness({ stampAllowed: false });
    await expect(renderDxfThumbnailWith('file_1', RECORD, h.ports)).resolves.toEqual({ status: 'stamp-refused' });
  });

  it('ούτε πρωτότυπο ούτε σκηνή ⇒ ονομασμένο σφάλμα, κανένα I/O', async () => {
    const h = harness();
    await expect(renderDxfThumbnailWith('file_9', {}, h.ports)).rejects.toBeInstanceOf(NoDxfSceneToRenderError);
    expect(h.downloads).toEqual([]);
  });
});

describe('thumbnailStampFields', () => {
  const BASE = { thumbnailUrl: 'u', thumbnailStoragePath: 'p', thumbnailMethod: DXF_THUMBNAIL_METHOD };

  it('εισαγωγή: κανένα πεδίο έκδοσης (δεν σβήνει, δεν γράφει null)', () => {
    expect(thumbnailStampFields({ ...BASE, thumbnailSourceRevision: null })).toEqual(BASE);
  });

  it('με έκδοση ⇒ γράφεται', () => {
    expect(thumbnailStampFields({ ...BASE, thumbnailSourceRevision: 4 })).toEqual({ ...BASE, thumbnailSourceRevision: 4 });
  });
});
