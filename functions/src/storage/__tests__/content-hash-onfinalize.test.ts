/**
 * ADR-899 §3.7.4 — ο ΕΝΑΣ γραφέας του αποτυπώματος περιεχομένου (`contentSha256`) στο ανέβασμα.
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Α1: ανάγνωση χωρίς καρφωμένη γενιά (ή ολόκληρο αρχείο στη μνήμη αντί για ροή).
 * - Α2: συνοδευτικό / αντικείμενο χωρίς εγγραφή μετριέται.
 * - Α3: γενιά που χάθηκε (404) γράφει αποτύπωμα ή ρίχνει σφάλμα· άλλη βλάβη «καταπίνεται».
 * - Α4: εγγραφή για άλλο αντικείμενο ή σε άλλο κάδο · ίδιο αποτύπωμα ξαναγράφεται (σπάει η ιδεμποτία).
 * - Α5: κομμένη ροή (λιγότερα bytes από το μέγεθος του γεγονότος) γράφει αποτύπωμα μισού αρχείου.
 */

import { createHash } from 'crypto';
import { Readable } from 'stream';

import * as functionsV1 from 'firebase-functions/v1';

jest.mock('firebase-functions/v1', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
  runWith: () => ({ storage: { object: () => ({ onFinalize: (f: unknown) => f }) } }),
}));

const fileSpy = jest.fn();
const createReadStream = jest.fn();
const download = jest.fn();
const txGet = jest.fn();
const txUpdate = jest.fn();
const docSpy = jest.fn();

jest.mock('firebase-admin', () => ({
  firestore: () => ({
    collection: (name: string) => ({ doc: (id: string) => docSpy(name, id) }),
    runTransaction: (fn: (tx: unknown) => Promise<unknown>) => fn({ get: txGet, update: txUpdate }),
  }),
  storage: () => ({
    bucket: (name?: string) => ({
      name: name ?? 'default-bucket',
      file: (path: string, options: unknown) => {
        fileSpy(path, options);
        return { createReadStream, download };
      },
    }),
  }),
}));

jest.mock('../file-record-bucket', () => ({
  fileStorageBucketNames: () => ({ 'legacy-default': 'default-bucket', 'eu-originals': 'eu-bucket' }),
}));

import { recordContentHashOnFinalize } from '../content-hash-onfinalize';
import type { FinalizedObject } from '../finalized-object';

const NAME = 'companies/comp_1/entities/property/prop_1/domains/sales/categories/photos/files/file_a.jpg';
const GENERATION = '1727000000123456789';
const BYTES = Buffer.from('the same photo, twice');
const SHA = createHash('sha256').update(BYTES).digest('hex');

function object(overrides: Partial<FinalizedObject> = {}): FinalizedObject {
  return {
    bucket: 'default-bucket',
    placement: 'legacy-default',
    name: NAME,
    contentType: 'image/jpeg',
    size: BYTES.length,
    generation: GENERATION,
    metadata: {},
    ...overrides,
  };
}

function recordSnapshot(data: Record<string, unknown> | null) {
  txGet.mockResolvedValue({ exists: data !== null, data: () => data ?? undefined });
}

const notFound = () => new Readable({
  read() {
    this.destroy(Object.assign(new Error('No such object'), { code: 404 }));
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  docSpy.mockImplementation((collection: string, id: string) => ({ collection, id }));
  createReadStream.mockImplementation(() => Readable.from([BYTES.subarray(0, 5), BYTES.subarray(5)]));
  recordSnapshot({ storagePath: NAME });
});

describe('recordContentHashOnFinalize', () => {
  it('🔴 Α1 ροή της ΚΑΡΦΩΜΕΝΗΣ γενιάς ⇒ το αποτύπωμα στην εγγραφή', async () => {
    await recordContentHashOnFinalize(object());
    expect(fileSpy).toHaveBeenCalledWith(NAME, { generation: GENERATION });
    expect(createReadStream).toHaveBeenCalledTimes(1);
    expect(download).not.toHaveBeenCalled();
    expect(txUpdate).toHaveBeenCalledWith({ collection: 'files', id: 'file_a' }, { contentSha256: SHA });
  });

  it('και τα προσωπικά (`people/…`) ⇒ `files_personal`', async () => {
    const personal = NAME.replace('companies/comp_1', 'people/u_1');
    recordSnapshot({ storagePath: personal });
    await recordContentHashOnFinalize(object({ name: personal }));
    expect(txUpdate).toHaveBeenCalledWith({ collection: 'files_personal', id: 'file_a' }, { contentSha256: SHA });
  });

  it.each([
    ['συνοδευτικό', NAME.replace('file_a.jpg', 'file_a_thumb.webp')],
    ['avatar χωρίς εγγραφή αρχείου', 'avatars/u_1/photo.jpg'],
  ])('🔴 Α2 %s ⇒ καμία ανάγνωση', async (_label, name) => {
    await recordContentHashOnFinalize(object({ name }));
    expect(createReadStream).not.toHaveBeenCalled();
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('γεγονός χωρίς όνομα ή γενιά ⇒ τίποτα', async () => {
    await recordContentHashOnFinalize(object({ name: null }));
    await recordContentHashOnFinalize(object({ generation: null }));
    expect(createReadStream).not.toHaveBeenCalled();
  });

  it('🔴 Α3 η γενιά χάθηκε (404) ⇒ έξοδος χωρίς γραφή, χωρίς σφάλμα', async () => {
    createReadStream.mockImplementation(notFound);
    await expect(recordContentHashOnFinalize(object())).resolves.toBeUndefined();
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('🔴 Α3 άλλη βλάβη ανεβαίνει (το γεγονός δεν «πετυχαίνει» σιωπηλά)', async () => {
    createReadStream.mockImplementation(() => new Readable({
      read() {
        this.destroy(Object.assign(new Error('backend'), { code: 503 }));
      },
    }));
    await expect(recordContentHashOnFinalize(object())).rejects.toMatchObject({ code: 503 });
  });

  it('🔴 Α4 εγγραφή που δείχνει άλλο αντικείμενο · σε άλλο κάδο ⇒ καμία γραφή', async () => {
    recordSnapshot({ storagePath: `${NAME}.old` });
    await recordContentHashOnFinalize(object());
    recordSnapshot({ storagePath: NAME, storagePlacement: 'eu-originals' });
    await recordContentHashOnFinalize(object());
    expect(txUpdate).not.toHaveBeenCalled();
  });

  it('🔴 Α4 επανάληψη γεγονότος (ίδιο αποτύπωμα) ⇒ καμία γραφή, log «already up to date»', async () => {
    recordSnapshot({ storagePath: NAME, contentSha256: SHA });
    await recordContentHashOnFinalize(object());
    expect(txUpdate).not.toHaveBeenCalled();
    expect(functionsV1.logger.info).toHaveBeenCalledWith(
      'Content hash: measured, record already up to date',
      expect.objectContaining({ verdict: 'already-recorded' }),
    );
  });

  it('εγγραφή που δεν υπάρχει ακόμη ⇒ no-record (τη γεμίζει η συμπλήρωση)', async () => {
    recordSnapshot(null);
    await recordContentHashOnFinalize(object());
    expect(txUpdate).not.toHaveBeenCalled();
    expect(functionsV1.logger.info).toHaveBeenCalledWith(
      'Content hash: measured, no file record yet',
      expect.objectContaining({ verdict: 'no-record' }),
    );
  });

  it('🔴 Α5 κομμένη ροή ⇒ ρίψη, ποτέ αποτύπωμα μισού αρχείου', async () => {
    await expect(recordContentHashOnFinalize(object({ size: BYTES.length + 1 }))).rejects.toThrow(/expected/);
    expect(txUpdate).not.toHaveBeenCalled();
  });
});
