/**
 * @fileoverview 🖼️ **ADR-922 — το δίχτυ ασφαλείας της δημοσίευσης, και το όριο του βραδινού κριτή (§3.9)**.
 * @related services/property-dossier/dossier-publish-rasters.server.ts
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | αποδίδεται αδήλωτο DXF | «μόνο δηλωμένα» |
 * | το όριο αγνοείται (ο κριτής αποδίδει τα πάντα σε ένα πέρασμα) | «όριο» |
 * | χωρίς όριο (γραφέας) κάτι μένει χωρίς απόδοση | «γραφέας» |
 * | βλάβη υποδομής ρίχνει τη δημοσίευση | «υποδομή» |
 */

jest.mock('server-only', () => ({}));

const mockEnsure = jest.fn();
jest.mock('@/services/floorplans/publish-raster.service', () => ({
  ensurePublishRaster: (...args: unknown[]) => mockEnsure(...args),
}));

import { createDerivativeRenderBudget } from '@/lib/listings/listing-recipe-backfill';
import { PUBLISH_RASTER_METHOD } from '@/services/floorplans/publish-raster';

import type { DossierMediaCandidate, DossierMediaRead } from '../dossier-media-publication';
import { withDossierPublishRasters } from '../dossier-publish-rasters.server';

const DB = {} as never;
const READY = {
  status: 'ready', width: 10, height: 10, renderedAt: 'x', method: PUBLISH_RASTER_METHOD.dxf,
  sourceFrame: { space: 'dxf-world', minX: 0, minY: 0, maxX: 10, maxY: 10 },
} as const;

const dxf = (id: string): DossierMediaCandidate => ({ id, ext: 'dxf', storagePath: `p/${id}.dxf` }) as DossierMediaCandidate;
const readOf = (...files: DossierMediaCandidate[]): DossierMediaRead =>
  ({ dossier: { id: 'pdos_a' }, files }) as unknown as DossierMediaRead;
const rendered = (read: DossierMediaRead | null) => read?.files.map((file) => file.publishRaster?.status ?? null);

beforeEach(() => {
  jest.clearAllMocks();
  mockEnsure.mockResolvedValue(READY);
});

describe('withDossierPublishRasters', () => {
  it('μόνο δηλωμένα — αδήλωτο DXF δεν αποδίδεται ποτέ', async () => {
    const out = await withDossierPublishRasters(DB, readOf(dxf('a'), dxf('b')), ['a']);
    expect(rendered(out)).toEqual(['ready', null]);
    expect(mockEnsure).toHaveBeenCalledTimes(1);
  });

  it('γραφέας (χωρίς όριο) ⇒ αποδίδεται ΚΑΘΕ δηλωμένο που το χρειάζεται', async () => {
    const out = await withDossierPublishRasters(DB, readOf(dxf('a'), dxf('b'), dxf('c')), ['a', 'b', 'c']);
    expect(rendered(out)).toEqual(['ready', 'ready', 'ready']);
  });

  it('🔴 §3.9 — ο κριτής ξοδεύει ΕΝΑ όριο: πέρα από αυτό τα αρχεία μένουν όπως είναι (αναβολή)', async () => {
    const budget = createDerivativeRenderBudget(1);
    const first = await withDossierPublishRasters(DB, readOf(dxf('a'), dxf('b')), ['a', 'b'], budget);
    const second = await withDossierPublishRasters(DB, readOf(dxf('c')), ['c'], budget);
    expect(rendered(first)).toEqual(['ready', null]);
    expect(rendered(second)).toEqual([null]);
    expect(mockEnsure).toHaveBeenCalledTimes(1);
    expect(budget.usage()).toEqual({ taken: 1, deferred: 2 });
  });

  it('τίποτα να αποδοθεί ⇒ το όριο ΔΕΝ ξοδεύεται', async () => {
    const budget = createDerivativeRenderBudget(1);
    const done = { ...dxf('a'), publishRaster: READY };
    await withDossierPublishRasters(DB, readOf(done), ['a'], budget);
    expect(budget.usage()).toEqual({ taken: 0, deferred: 0 });
  });

  it('υποδομή — βλάβη απόδοσης αφήνει το αρχείο όπως ήταν, χωρίς να πετά', async () => {
    mockEnsure.mockRejectedValueOnce(new Error('storage down'));
    const out = await withDossierPublishRasters(DB, readOf(dxf('a')), ['a']);
    expect(rendered(out)).toEqual([null]);
  });
});
