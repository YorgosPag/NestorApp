/**
 * @fileoverview ADR-922 §3.12 · §3.15 — ο ΕΝΑΣ πυρήνας απόδοσης της μικρογραφίας (Functions + Next self-heal), με ψεύτικες θύρες.
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | διαβάζει άλλο αντικείμενο από το σχέδιο | «διαβάζει τη σκηνή του σχεδίου» |
 * | χωρίς επανέλεγχο έκδοσης πριν το ανέβασμα | «νεότερη αποθήκευση ⇒ superseded, ΚΑΝΕΝΑ ανέβασμα» |
 * | σφραγίδα χωρίς έκδοση / λάθος έκδοση | «σφραγίζει την έκδοση που απέδωσε» |
 * | αγνοεί την άρνηση του CAS | «CAS αρνείται ⇒ stamp-refused» |
 * | το `null` της έκδοσης γράφεται ως πεδίο | «εισαγωγή: κανένα πεδίο έκδοσης» |
 * | (§3.15) χωρίς επανέλεγχο όψης πριν το ανέβασμα | «άλλαξε η όψη ενώ αποδίδαμε ⇒ superseded» |
 * | (§3.15) σφραγίδα χωρίς / με λάθος αποτύπωμα όψης | «σφραγίζει την έκδοση που απέδωσε» |
 * | (§3.15) ο ραστεροποιητής δεν παίρνει την όψη | «ο ραστεροποιητής παίρνει την όψη του επιπέδου» |
 * | (§3.15) αλλαγή μόνο 3D/οθόνης μετρά ως αλλαγή όψης | «αλλαγή μόνο οθόνης δεν είναι αλλαγή όψης» |
 * | (§3.15) ο κριτής διαβάζει όψη χωρίς λόγο | «καμία ανάγνωση όψης όταν δεν έχει νόημα» |
 */

import {
  NoDxfSceneToRenderError,
  isThumbnailCurrentNow,
  renderDxfThumbnailWith,
  thumbnailStampFields,
  type DxfThumbnailRenderPorts,
  type DxfThumbnailStamp,
} from '../dxf-thumbnail-render-core';
import { DXF_THUMBNAIL_METHOD, type ThumbnailObjectRef } from '../dxf-thumbnail-recipe';
import { DEFAULT_PLAN_VIEW_DIGEST, planViewOf, type PlanView, type PlanViewSources } from '../plan-view';

const DIR = 'companies/c/files/';
const RECORD = {
  storagePath: `${DIR}file_1.dxf`,
  revision: 7,
  processedData: { processedDataPath: `${DIR}file_1.scene.json` },
};
const SCENE_JSON = JSON.stringify({ entities: [{ type: 'line', layer: '0', start: { x: 0, y: 0 }, end: { x: 10, y: 5 } }] });

const NEUTRAL: PlanViewSources = { levelSettings: null, penOverrides: null };
const SCALE_200: PlanViewSources = { levelSettings: { drawingScale: 200 }, penOverrides: null };
const SCREEN_ONLY: PlanViewSources = { levelSettings: { backgroundMode: 'dark' }, penOverrides: null };

interface Harness {
  readonly ports: DxfThumbnailRenderPorts;
  readonly downloads: ThumbnailObjectRef[];
  readonly uploads: ThumbnailObjectRef[];
  readonly stamps: DxfThumbnailStamp[];
  readonly views: PlanView[];
}

interface HarnessOptions {
  readonly revisionNow?: number | null;
  readonly stampAllowed?: boolean;
  /** Η όψη σε κάθε ανάγνωση, με τη σειρά (η τελευταία επαναλαμβάνεται). */
  readonly viewReads?: ReadonlyArray<PlanViewSources>;
}

function harness(opts: HarnessOptions = {}): Harness {
  const downloads: ThumbnailObjectRef[] = [];
  const uploads: ThumbnailObjectRef[] = [];
  const stamps: DxfThumbnailStamp[] = [];
  const views: PlanView[] = [];
  const reads = opts.viewReads ?? [NEUTRAL];
  let read = 0;
  const ports: DxfThumbnailRenderPorts = {
    download: async (ref) => {
      downloads.push(ref);
      return Buffer.from(SCENE_JSON, 'utf8');
    },
    rasterize: (_scene, view) => {
      views.push(view);
      return { png: Buffer.from('png'), svgStats: { renderedEntities: 1, skippedEntities: 0, skippedByType: {} } };
    },
    currentRevision: async () => ('revisionNow' in opts ? (opts.revisionNow ?? null) : 7),
    viewSources: async () => reads[Math.min(read++, reads.length - 1)],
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
  return { ports, downloads, uploads, stamps, views };
}

describe('renderDxfThumbnailWith', () => {
  it('διαβάζει τη σκηνή του σχεδίου και σφραγίζει την έκδοση που απέδωσε', async () => {
    const h = harness({ viewReads: [SCALE_200] });
    const outcome = await renderDxfThumbnailWith('file_1', RECORD, h.ports);
    const digest = planViewOf(SCALE_200).digest;

    expect(h.downloads).toEqual([{ path: `${DIR}file_1.scene.json`, home: 'client-default' }]);
    expect(h.uploads).toEqual([{ path: `${DIR}file_1.dxf.thumbnail.png`, home: 'beside-original' }]);
    expect(h.stamps).toEqual([
      {
        thumbnailUrl: `https://cdn/${DIR}file_1.dxf.thumbnail.png`,
        thumbnailStoragePath: `${DIR}file_1.dxf.thumbnail.png`,
        thumbnailMethod: DXF_THUMBNAIL_METHOD,
        thumbnailSourceRevision: 7,
        thumbnailViewDigest: digest,
      },
    ]);
    expect(outcome).toMatchObject({ status: 'rendered', sourceRevision: 7, pngBytes: 3, viewDigest: digest });
  });

  it('ο ραστεροποιητής παίρνει την όψη του επιπέδου, όχι τις προεπιλογές', async () => {
    const h = harness({ viewReads: [SCALE_200] });
    await renderDxfThumbnailWith('file_1', RECORD, h.ports);
    expect(h.views.map((v) => v.settings.drawingScale)).toEqual([200]);
    expect(h.views[0].digest).not.toBe(DEFAULT_PLAN_VIEW_DIGEST);
  });

  it('🔴 νεότερη αποθήκευση ⇒ superseded, ΚΑΝΕΝΑ ανέβασμα, καμία σφραγίδα', async () => {
    const h = harness({ revisionNow: 8 });
    await expect(renderDxfThumbnailWith('file_1', RECORD, h.ports)).resolves.toEqual({ status: 'superseded' });
    expect(h.uploads).toEqual([]);
    expect(h.stamps).toEqual([]);
  });

  it('🔴 άλλαξε η όψη ενώ αποδίδαμε ⇒ superseded, ΚΑΝΕΝΑ ανέβασμα, καμία σφραγίδα', async () => {
    const h = harness({ viewReads: [NEUTRAL, SCALE_200] });
    await expect(renderDxfThumbnailWith('file_1', RECORD, h.ports)).resolves.toEqual({ status: 'superseded' });
    expect(h.uploads).toEqual([]);
    expect(h.stamps).toEqual([]);
  });

  it('αλλαγή μόνο οθόνης (φόντο) δεν είναι αλλαγή όψης ⇒ σφραγίζει κανονικά', async () => {
    const h = harness({ viewReads: [NEUTRAL, SCREEN_ONLY] });
    await expect(renderDxfThumbnailWith('file_1', RECORD, h.ports)).resolves.toMatchObject({ status: 'rendered' });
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
  const BASE = { thumbnailUrl: 'u', thumbnailStoragePath: 'p', thumbnailMethod: DXF_THUMBNAIL_METHOD, thumbnailViewDigest: 'd' };

  it('εισαγωγή: κανένα πεδίο έκδοσης (δεν σβήνει, δεν γράφει null) — το αποτύπωμα όψης γράφεται πάντα', () => {
    expect(thumbnailStampFields({ ...BASE, thumbnailSourceRevision: null })).toEqual(BASE);
  });

  it('με έκδοση ⇒ γράφεται', () => {
    expect(thumbnailStampFields({ ...BASE, thumbnailSourceRevision: 4 })).toEqual({ ...BASE, thumbnailSourceRevision: 4 });
  });
});

describe('isThumbnailCurrentNow — ο ΕΝΑΣ κριτής των τριών εισόδων', () => {
  const SERVER = { thumbnailUrl: 'u', thumbnailStoragePath: 'p', thumbnailMethod: DXF_THUMBNAIL_METHOD };

  function counted(sources: PlanViewSources) {
    const calls = { n: 0 };
    const read = async (): Promise<PlanViewSources> => {
      calls.n += 1;
      return sources;
    };
    return { calls, read };
  }

  it('ίδιο αποτύπωμα ⇒ τρέχουσα · άλλο ⇒ μπαγιάτικη', async () => {
    const record = { ...SERVER, thumbnailViewDigest: planViewOf(SCALE_200).digest };
    await expect(isThumbnailCurrentNow(record, counted(SCALE_200).read)).resolves.toBe(true);
    await expect(isThumbnailCurrentNow(record, counted(NEUTRAL).read)).resolves.toBe(false);
  });

  it('χωρίς σφραγίδα όψης (πριν το §3.15) ⇒ αποδόθηκε με την ουδέτερη όψη', async () => {
    await expect(isThumbnailCurrentNow(SERVER, counted(NEUTRAL).read)).resolves.toBe(true);
    await expect(isThumbnailCurrentNow(SERVER, counted(SCALE_200).read)).resolves.toBe(false);
  });

  it('καμία ανάγνωση όψης όταν δεν έχει νόημα: μπαγιάτικη συνταγή · μικρογραφία του browser', async () => {
    const stale = counted(NEUTRAL);
    await expect(isThumbnailCurrentNow({ ...SERVER, thumbnailMethod: 1 }, stale.read)).resolves.toBe(false);
    const browser = counted(SCALE_200);
    await expect(isThumbnailCurrentNow({ thumbnailUrl: 'u' }, browser.read)).resolves.toBe(true);
    expect([stale.calls.n, browser.calls.n]).toEqual([0, 0]);
  });
});
