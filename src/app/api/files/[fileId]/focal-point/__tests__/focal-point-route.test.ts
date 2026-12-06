/**
 * @jest-environment node
 *
 * @fileoverview 🎯 **Η ΠΡΟΤΑΣΗ ΣΗΜΕΙΟΥ ΕΣΤΙΑΣΗΣ ΠΕΡΝΑ ΑΠΟ ΤΗΝ ΙΔΙΑ ΑΛΥΣΙΔΑ ΜΕ ΤΗ ΛΗΨΗ** (ADR-880).
 *
 * Η αλυσίδα κατόχου/ορατότητας έχει τις δικές της άγκυρες (`owned-file-bytes.test`). Εδώ ρωτάμε μόνο:
 * *«σέβεται η διαδρομή την έκβασή της — και ΔΕΝ αγγίζει τον κινητήρα όταν αρνείται;»*.
 */

import sharp from 'sharp';

jest.mock('next/server', () => {
  class MockNextResponse {
    readonly status: number;
    private readonly body: unknown;
    constructor(body: unknown, init?: { status?: number }) {
      this.body = body;
      this.status = init?.status ?? 200;
    }
    async json(): Promise<unknown> { return this.body; }
    static json(body: unknown, init?: { status?: number }): MockNextResponse {
      return new MockNextResponse(body, init);
    }
  }
  return { NextResponse: MockNextResponse, NextRequest: class {} };
});

jest.mock('@/lib/middleware/with-rate-limit', () => ({ withHeavyRateLimit: <T>(h: T) => h }));

const CALLER = { custody: 'company', ctx: { uid: 'u1', companyId: 'c1' } };
jest.mock('../../../_shared/file-custody-route', () => ({
  withFileCustodyAuth:
    (callback: (...args: unknown[]) => Promise<unknown>) =>
    async (request: unknown, segment: unknown) => callback(request, CALLER, segment),
}));

const mockLoad = jest.fn();
const mockRecord = jest.fn();
const mockDeliver = jest.fn();
jest.mock('../../../_shared/owned-file-bytes', () => ({
  loadOwnedFileBytes: (...args: unknown[]) => mockLoad(...args),
  loadOwnedFileRecord: (...args: unknown[]) => mockRecord(...args),
  deliverRecordBytes: (...args: unknown[]) => mockDeliver(...args),
}));

jest.mock('../../../_shared/container-route-responses', () => ({
  fileNotFoundResponse: () => ({ status: 404, json: async () => ({ error: 'not-found' }) }),
  authorityUnavailableResponse: () => ({ status: 503, json: async () => ({ error: 'authority-unavailable' }) }),
}));

const mockDetect = jest.fn();
jest.mock('@/services/listings/public-shelf-focal-point', () => ({
  detectFocalPointInBytes: (bytes: Buffer) => mockDetect(bytes),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { GET } = require('../route') as typeof import('../route');

interface Reply {
  readonly status: number;
  json(): Promise<unknown>;
}

const call = async (fileId: string): Promise<Reply> =>
  (await GET({} as never, { params: Promise.resolve({ fileId }) } as never)) as unknown as Reply;

const STORED = { storagePath: 'companies/c1/files/a.png' } as const;
const recordWith = (extra: Record<string, unknown>) => ({ outcome: 'record', data: { ...STORED, ...extra } });

/** «Κατέβηκαν bytes;» — από οποιαδήποτε από τις δύο πόρτες (η νέα ουρά ή η παλιά ολόκληρη αλυσίδα). */
const bytesWereFetched = (): boolean => mockDeliver.mock.calls.length + mockLoad.mock.calls.length > 0;

beforeEach(() => {
  mockLoad.mockReset();
  mockRecord.mockReset();
  mockDeliver.mockReset();
  mockDetect.mockReset();
  // Η ΠΑΛΙΑ ολόκληρη αλυσίδα, πιστή: ίδιοι φρουροί, και μετά ΚΑΤΕΒΑΖΕΙ. Αν η διαδρομή χάσει το `fromRecord` (μετάλλαξη),
  // περνά από εδώ — και το κόκκινο λέει «κατέβηκαν bytes», όχι «500 από άδειο mock».
  mockLoad.mockImplementation(async (query: unknown) => {
    const owned = await mockRecord(query);
    if (owned.outcome !== 'record') return owned;
    return { outcome: 'bytes', buffer: Buffer.from('bytes'), contentType: 'image/png', filename: 'a.png', record: owned.data };
  });
  mockDetect.mockResolvedValue({ x: 0.5, y: 0.5 });
});

describe('focal-point route — φρουροί', () => {
  it('ρωτά την αλυσίδα με ΤΗΝ ΙΔΙΑ ικανότητα με τη λήψη', async () => {
    mockRecord.mockResolvedValue({ outcome: 'refused' });
    await call('file_a');
    expect(mockRecord).toHaveBeenCalledWith(
      expect.objectContaining({ fileId: 'file_a', caller: CALLER, capability: 'dxf:files:view' }),
    );
  });

  it('🔴 άρνηση ⇒ 404 ΚΑΙ ούτε bytes ούτε κινητήρας', async () => {
    mockRecord.mockResolvedValue({ outcome: 'refused' });
    expect((await call('file_a')).status).toBe(404);
    expect(bytesWereFetched()).toBe(false);
    expect(mockDetect).not.toHaveBeenCalled();
  });

  it('η αυθεντία δεν απάντησε ⇒ 503, ποτέ «δεν επιτρέπεσαι»', async () => {
    mockRecord.mockResolvedValue({ outcome: 'unavailable' });
    expect((await call('file_a')).status).toBe(503);
  });

  it.each([
    ['διαγραμμένο', { isDeleted: true }],
    ['χωρίς storagePath', { storagePath: '' }],
  ])('🔴 %s ⇒ 404 ΑΚΟΜΗ κι αν το έγγραφο έχει σημείο (καμία απάντηση από άλλη πόρτα)', async (_label, extra) => {
    mockRecord.mockResolvedValue(recordWith({ imageFocalPoint: { x: 0.2, y: 0.8 }, ...extra }));
    expect((await call('file_a')).status).toBe(404);
    expect(bytesWereFetched()).toBe(false);
  });
});

describe('focal-point route — πρώτα το γεγονός του asset (ADR-880 §6 #4)', () => {
  it('🔑 σημείο στο έγγραφο ⇒ αυτό, ΧΩΡΙΣ λήψη και ΧΩΡΙΣ κινητήρα', async () => {
    mockRecord.mockResolvedValue(recordWith({ imageFocalPoint: { x: 0.2, y: 0.8 } }));
    const reply = await call('file_a');
    expect(bytesWereFetched()).toBe(false);
    expect(reply.status).toBe(200);
    expect(await reply.json()).toEqual({ focalPoint: { x: 0.2, y: 0.8 } });
    expect(mockDetect).not.toHaveBeenCalled();
  });

  it('🔑 null στο έγγραφο ⇒ null (κέντρο), ΧΩΡΙΣ να ξαναρωτηθεί ο κινητήρας', async () => {
    mockRecord.mockResolvedValue(recordWith({ imageFocalPoint: null }));
    const reply = await call('file_a');
    expect(bytesWereFetched()).toBe(false);
    expect(await reply.json()).toEqual({ focalPoint: null });
    expect(mockDetect).not.toHaveBeenCalled();
  });

  it.each([
    ['απόν', {}],
    ['σκουπίδι', { imageFocalPoint: { x: 'μισό', y: 7 } }],
  ])('%s ⇒ bytes + ο ΙΔΙΟΣ κινητήρας με το ράφι, όπως πριν', async (_label, extra) => {
    const buffer = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#888' } }).png().toBuffer();
    const record = recordWith(extra);
    mockRecord.mockResolvedValue(record);
    mockDeliver.mockResolvedValue({ outcome: 'bytes', buffer, contentType: 'image/png', filename: 'a.png', record: record.data });
    mockDetect.mockResolvedValue({ x: 0.3, y: 0.6 });

    const reply = await call('file_a');
    expect(reply.status).toBe(200);
    expect(await reply.json()).toEqual({ focalPoint: { x: 0.3, y: 0.6 } });
    expect(mockDeliver).toHaveBeenCalledWith(record.data, 'file_a');
    expect(mockDetect).toHaveBeenCalledWith(buffer);
  });
});
