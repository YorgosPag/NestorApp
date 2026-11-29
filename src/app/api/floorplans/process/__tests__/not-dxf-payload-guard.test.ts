/**
 * ADR-922 §3.10 — ο parser DXF κρίνει τα **bytes**, όχι την κατάληξη.
 *
 * 🔴 Μετρημένο 2026-11-29 (`file_dfd2582b…`): JSON σκηνής 2 MB αποθηκευμένο ως `.dxf` περνούσε από τον parser και
 * έβγαινε «επιτυχία με 0 οντότητες» ⇒ κενό `processedData` στην παραγωγή. Ο φρουρός ρωτά τον ΙΔΙΟ κριτή με τον
 * φορτωτή του πελάτη (`classifyScenePayloadHead`, ADR-899 §9 θέμα 8).
 */

import {
  assertDxfPayload,
  NotDxfPayloadError,
  parseDxfScene,
} from '../floorplan-process.service';

const ascii = (text: string): Buffer => Buffer.from(text, 'utf8');

function refusalOf(bytes: Buffer): NotDxfPayloadError | null {
  try {
    assertDxfPayload(bytes);
    return null;
  } catch (error) {
    if (error instanceof NotDxfPayloadError) return error;
    throw error;
  }
}

describe('φρουρός bytes του parser DXF (ADR-922 §3.10)', () => {
  describe('DXF ⇒ περνά', () => {
    it.each([
      ['ASCII DXF με CRLF', ascii('  0\r\nSECTION\r\n  2\r\nHEADER\r\n')],
      ['ASCII DXF με LF', ascii('0\nSECTION\n2\nENTITIES\n')],
      ['ASCII DXF που ανοίγει με σχόλιο 999', ascii('999\nexported by tool\n  0\nSECTION\n')],
      ['ASCII DXF με BOM UTF-8', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), ascii('  0\r\nSECTION\r\n')])],
      ['δυαδικό DXF (σφραγίδα AutoCAD)', Buffer.concat([ascii('AutoCAD Binary DXF\r\n'), Buffer.from([0x1a, 0x00])])],
      ['DXF σε UTF-16LE με BOM', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('  0\r\nSECTION\r\n', 'utf16le')])],
    ])('%s', (_label, bytes) => {
      expect(refusalOf(bytes)).toBeNull();
    });
  });

  describe('ΟΧΙ DXF ⇒ ονομασμένη άρνηση', () => {
    it.each([
      ['JSON σκηνής (η περίπτωση της παραγωγής)', 'scene-json', ascii('{"entities":[{"id":"line_0","type":"line"}],"layersById":{}}')],
      ['JSON σκηνής με BOM και κενά', 'scene-json', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), ascii('\n  {"entities":[]}')])],
      ['κείμενο που δεν είναι τίποτα από τα δύο', 'unknown', ascii('hello world\n')],
      ['PNG', 'unknown', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      ['gzip χωρίς δήλωση συμπίεσης', 'unknown', Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0x00])],
      ['κενό αρχείο', 'unknown', Buffer.alloc(0)],
    ])('%s ⇒ %s', (_label, kind, bytes) => {
      const refusal = refusalOf(bytes);
      expect(refusal).toBeInstanceOf(NotDxfPayloadError);
      expect(refusal?.payloadKind).toBe(kind);
    });
  });

  it('κρίνει την ΚΕΦΑΛΗ: DXF μεγάλο με «{» μέσα στο σώμα περνά', () => {
    const body = ascii(`  0\nSECTION\n  1\n${'{'.repeat(4096)}\n`);
    expect(refusalOf(body)).toBeNull();
  });

  it('ο parser αρνείται JSON σκηνής ΠΡΙΝ αναλύσει — ποτέ «επιτυχία με 0 οντότητες»', async () => {
    const sceneJson = ascii(JSON.stringify({ entities: [{ id: 'line_0', type: 'line' }], layersById: {} }));
    await expect(parseDxfScene(sceneJson, undefined)).rejects.toBeInstanceOf(NotDxfPayloadError);
  });
});
