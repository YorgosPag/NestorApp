/**
 * @jest-environment node
 *
 * @fileoverview ADR-777 §8.94.11 — **η εισαγωγή ΠΕΑ στον φάκελο του ιδιώτη** (`POST /api/property-dossiers/[id]/
 * energy-certificate-import`). Εκτελεί την πραγματική διαδρομή → σχήμα σώματος → εμβέλεια → HTTP· μοκάρονται μόνο η
 * ταυτότητα, το όριο ρυθμού και η ίδια η ανάγνωση του PDF (η υπηρεσία έχει δική της σουίτα).
 *
 * | Μετάλλαξη | Αποτέλεσμα |
 * |---|---|
 * | `.strict()` φεύγει από το σχήμα | «`userId` στο σώμα ⇒ 400» ⇒ 🔴 |
 * | ο κάτοχος της εμβέλειας από το σώμα / όχι το `uid` | «ο κάτοχος = ο καλών» ⇒ 🔴 |
 * | το «τρέχον» από αλλού (π.χ. κενό μπλοκ) | «η πρόταση συγκρίνεται με το ΠΕΑ της φόρμας» ⇒ 🔴 |
 */

import { COLLECTIONS } from '@/config/firestore-collections';
import { ENTITY_TYPES } from '@/config/domain-constants';
import { UNDECLARED_ENERGY_CERTIFICATE } from '@/lib/energy-certificate/energy-certificate';
import type { PeaImportOutcome } from '@/lib/energy-certificate/pea-import-outcome';

const OWNER = 'user-1';
const DOSSIER = 'pdos_3f1c2d90-4a8b-4c77-9e21-5b6d7a8f0c13';
const propose = jest.fn<Promise<PeaImportOutcome>, [unknown, string, Record<string, unknown>, unknown]>();

jest.mock('@/lib/firebaseAdmin', () => ({ getAdminFirestore: () => ({}) }));
jest.mock('@/services/pdf/pdf-rasterize.service', () => ({ extractPdfText: jest.fn() }));
jest.mock('@/services/energy-certificate/energy-certificate-import.service', () => ({
  proposeEnergyCertificateImport: (...args: [unknown, string, Record<string, unknown>, unknown]) => propose(...args),
}));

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

jest.mock('@/lib/middleware/with-rate-limit', () => ({ withSensitiveRateLimit: <T>(h: T) => h }));

jest.mock('@/lib/auth/personal-scope-middleware', () => ({
  withPersonalOrOrgAuth:
    (callback: (...args: unknown[]) => Promise<unknown>) =>
    async (request: unknown, context: unknown) => callback(request, { scope: 'personal', ctx: { uid: OWNER } }, context),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { POST } = require('../[dossierId]/energy-certificate-import/route') as
  typeof import('../[dossierId]/energy-certificate-import/route');

type Reply = { status: number; json: () => Promise<Record<string, unknown>> };

const FORM_PEA = { ...UNDECLARED_ENERGY_CERTIFICATE, class: 'C' as const, issuedOn: '2022-04-01' };
const VALID = { fileId: 'file_pea_1', current: FORM_PEA, areaSqm: 84 };

async function post(dossierId: string, body: unknown): Promise<Reply> {
  const request = { json: async () => body };
  const context = { params: Promise.resolve({ dossierId }) };
  return (await (POST as unknown as (r: unknown, c: unknown) => Promise<Reply>)(request, context));
}

beforeEach(() => {
  propose.mockReset();
  propose.mockResolvedValue({ kind: 'refused', reason: 'not-a-certificate' });
});

describe('ΦΠ1 — η εμβέλεια: ο κάτοχος είναι ΠΑΝΤΑ ο καλών, ο φάκελος από τη διαδρομή', () => {
  it('🔒 ψάχνει ΜΟΝΟ σε files_personal του καλούντος, σε ΑΥΤΟΝ τον φάκελο', async () => {
    await post(DOSSIER, VALID);

    expect(propose).toHaveBeenCalledTimes(1);
    const [, fileId, target] = propose.mock.calls[0];
    expect(fileId).toBe('file_pea_1');
    expect(target).toMatchObject({
      fileCollection: COLLECTIONS.FILES_PERSONAL,
      container: { owner: { kind: 'personal', userId: OWNER }, entityType: ENTITY_TYPES.PROPERTY_DOSSIER, entityId: DOSSIER },
      actorUid: OWNER,
    });
  });

  it('🔴 η πρόταση συγκρίνεται με το ΠΕΑ ΚΑΙ το εμβαδόν ΤΗΣ ΦΟΡΜΑΣ (η αγγελία ίσως δεν υπάρχει ακόμη)', async () => {
    await post(DOSSIER, VALID);

    expect(propose.mock.calls[0][2]).toMatchObject({ current: FORM_PEA, propertyArea: 84 });
  });

  it('εμβαδόν άγνωστο (`null`) ⇒ περνά ως `null`, ποτέ ως 0', async () => {
    await post(DOSSIER, { ...VALID, areaSqm: null });

    expect(propose.mock.calls[0][2]).toMatchObject({ propertyArea: null });
  });
});

describe('ΦΠ2 — το σώμα', () => {
  it.each([
    ['χωρίς `current`', { fileId: 'file_pea_1', areaSqm: 84 }],
    ['χωρίς `areaSqm`', { fileId: 'file_pea_1', current: FORM_PEA }],
    ['κενό `fileId`', { ...VALID, fileId: '  ' }],
    ['🔒 ξένος κάτοχος στο σώμα', { ...VALID, userId: 'user-2' }],
    ['κλάση εκτός κλίμακας', { ...VALID, current: { ...FORM_PEA, class: 'H' } }],
    ['εμβαδόν μηδέν', { ...VALID, areaSqm: 0 }],
    ['όχι αντικείμενο', 'file_pea_1'],
  ])('%s ⇒ 400 MALFORMED — καμία ανάγνωση', async (_label, body) => {
    const reply = await post(DOSSIER, body);

    expect(reply.status).toBe(400);
    expect(await reply.json()).toEqual({ error: 'MALFORMED' });
    expect(propose).not.toHaveBeenCalled();
  });
});

describe('ΦΠ3 — οι εκβάσεις', () => {
  it('άκυρη ταυτότητα φακέλου ⇒ 404 — καμία ανάγνωση', async () => {
    const reply = await post('../../etc/passwd', VALID);

    expect(reply.status).toBe(404);
    expect(propose).not.toHaveBeenCalled();
  });

  it('πρόταση ⇒ 200 με την πρόταση', async () => {
    const proposal = { fileId: 'file_pea_1' };
    propose.mockResolvedValue({ kind: 'proposal', proposal } as unknown as PeaImportOutcome);

    const reply = await post(DOSSIER, VALID);

    expect(reply.status).toBe(200);
    expect(await reply.json()).toEqual({ proposal });
  });

  it('άρνηση με όνομα ⇒ 422 · βλάβη ⇒ 503', async () => {
    expect((await post(DOSSIER, VALID)).status).toBe(422);

    propose.mockRejectedValue(new Error('down'));
    expect((await post(DOSSIER, VALID)).status).toBe(503);
  });
});
