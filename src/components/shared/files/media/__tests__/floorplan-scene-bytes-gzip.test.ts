/**
 * @jest-environment node
 */
/**
 * 🧭 Η ΑΓΚΥΡΑ ΤΟΥ ΠΕΡΙΤΥΛΙΓΜΑΤΟΣ gzip στον ΕΝΑ αναγνώστη bytes (ADR-922 §3.11).
 *
 * Το πρωτότυπο DXF αποθηκεύεται gzip ΧΩΡΙΣ `Content-Encoding` ⇒ ο browser δίνει συμπιεσμένα bytes. Πριν: `unknown` ⇒
 * «σφάλμα σκηνής» μέχρι να τελειώσει η επεξεργασία στον server.
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Γ1: δεν αποσυμπιέζεται (gzip DXF/JSON ⇒ `UnreadableScenePayloadError`).
 * - Γ2: η αποσυμπίεση γίνεται ΜΕΤΑ την ταξινόμηση (η κεφαλή κρίνεται συμπιεσμένη).
 * - Γ3: ό,τι ΔΕΝ είναι gzip αλλοιώνεται (ασυμπίεστη σκηνή παύει να διαβάζεται).
 * - Γ4: gzip σκουπιδιών γίνεται «άδεια σκηνή» αντί για ονομασμένο σφάλμα.
 */

import pako from 'pako';

const importDxfFile = jest.fn();
jest.mock('@/subapps/dxf-viewer/io/dxf-import', () => ({
  dxfImportService: { importDxfFile: (...args: unknown[]) => importDxfFile(...args) },
}));
jest.mock('@/services/floorplans/dxf-scene-data-projection', () => ({
  toDxfSceneData: (scene: unknown) => ({ projected: scene }),
}));

import { isGzipHead } from '@/lib/dxf-scene/scene-payload-kind';
import { loadSceneFromBytes, UnreadableScenePayloadError } from '../floorplan-scene-bytes';

const DXF_TEXT = '0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n';
const SCENE_JSON = JSON.stringify({ entities: [{ id: 'e1' }], layersById: {} });

function serve(bytes: Uint8Array | string): void {
  global.fetch = jest.fn(async () => new Response(bytes)) as unknown as typeof fetch;
}

const request = { url: 'https://storage.test/file_1', fileName: 'Ισόγειο.dxf' };

describe('isGzipHead — η σφραγίδα 1f 8b', () => {
  it('αναγνωρίζει gzip και μόνο gzip', () => {
    expect(isGzipHead(pako.gzip('x'))).toBe(true);
    expect(isGzipHead(new TextEncoder().encode(DXF_TEXT))).toBe(false);
    expect(isGzipHead(new Uint8Array([0x1f]))).toBe(false);
    expect(isGzipHead(new Uint8Array([]))).toBe(false);
  });
});

describe('loadSceneFromBytes — gzip είναι περιτύλιγμα, όχι μορφή', () => {
  beforeEach(() => {
    importDxfFile.mockReset();
    importDxfFile.mockResolvedValue({ success: true, scene: { entities: ['parsed'] } });
  });

  it('Γ1/Γ2: gzip πρωτότυπο DXF ⇒ ο αναλυτής DXF παίρνει τα ΑΠΟΣΥΜΠΙΕΣΜΕΝΑ bytes', async () => {
    serve(pako.gzip(DXF_TEXT));
    const scene = await loadSceneFromBytes(request);
    expect(scene).toEqual({ projected: { entities: ['parsed'] } });
    const file = importDxfFile.mock.calls[0][0] as File;
    expect(file.name).toBe('Ισόγειο.dxf');
    expect(await file.text()).toBe(DXF_TEXT);
  });

  it('Γ1/Γ2: gzip σκηνή JSON (`gzip-json`) ⇒ διαβάζεται ως σκηνή, χωρίς αναλυτή DXF', async () => {
    serve(pako.gzip(SCENE_JSON));
    await expect(loadSceneFromBytes(request)).resolves.toEqual(JSON.parse(SCENE_JSON));
    expect(importDxfFile).not.toHaveBeenCalled();
  });

  it('Γ3: ασυμπίεστη σκηνή JSON και ασυμπίεστο DXF διαβάζονται όπως πριν', async () => {
    serve(SCENE_JSON);
    await expect(loadSceneFromBytes(request)).resolves.toEqual(JSON.parse(SCENE_JSON));
    serve(DXF_TEXT);
    await loadSceneFromBytes(request);
    expect(await (importDxfFile.mock.calls[0][0] as File).text()).toBe(DXF_TEXT);
  });

  it('Γ4: gzip που δεν είναι ούτε σκηνή ούτε DXF ⇒ ονομασμένο σφάλμα', async () => {
    serve(pako.gzip('PK\u0003\u0004 not a drawing'));
    await expect(loadSceneFromBytes(request)).rejects.toBeInstanceOf(UnreadableScenePayloadError);
  });
});
