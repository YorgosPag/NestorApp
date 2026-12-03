/**
 * @jest-environment node
 *
 * @fileoverview ADR-777 §8.94 — **ο γραφέας του ενεργειακού πιστοποιητικού του ιδιώτη**: το μπλοκ και η αξίωση
 * νομιμότητας στην **ίδια** εγγραφή, και ό,τι από αυτά φτάνει στη δημόσια αγγελία.
 * @related services/owner-property/owner-property-energy-certificate.service.ts ·
 *   lib/energy-certificate/energy-certificate-claim.ts
 */

import '@/test-utils/public-shelf-double';
import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

type RecordCall = Record<string, unknown>;

const recordChange = jest.fn<Promise<string | null>, [RecordCall]>();

jest.mock('@/services/entity-audit.service', () => {
  const actual = jest.requireActual('@/services/entity-audit.service');
  class RecordingAuditService extends actual.EntityAuditService {
    static override recordChange(params: RecordCall): Promise<string | null> {
      return recordChange(params);
    }
  }
  return { ...actual, EntityAuditService: RecordingAuditService };
});
jest.mock('@/services/mandate/showcase-presence.service', () => ({
  refreshShowcasePresence: async () => undefined,
}));

/* eslint-disable @typescript-eslint/no-require-imports */
const { COLLECTIONS } = require('@/config/firestore-collections') as typeof import('@/config/firestore-collections');
const { FakeFirestore } = require('@/test-utils/fake-firestore/fake-firestore') as
  typeof import('@/test-utils/fake-firestore/fake-firestore');
const { validOwnerProperty } = require('@/lib/owner-property/__tests__/owner-property-fixtures') as
  typeof import('@/lib/owner-property/__tests__/owner-property-fixtures');
const { setOwnerPropertyEnergyCertificate: setEnergy, judgeOwnerEnergy } =
  require('../owner-property-energy-certificate.service') as typeof import('../owner-property-energy-certificate.service');
const { UNDECLARED_ENERGY_CERTIFICATE } = require('@/lib/energy-certificate/energy-certificate') as
  typeof import('@/lib/energy-certificate/energy-certificate');
/* eslint-enable @typescript-eslint/no-require-imports */

const OWNER = { uid: 'user-1', companyId: null };
const STRANGER = { uid: 'user-2', companyId: null };

interface StoredSignal { readonly kind: string; readonly state: string; readonly value?: string | null }
interface StoredClaim { readonly kind: string; readonly tier: string; readonly value: string | null; readonly validUntil: string | null }

function seeded(overrides: Parameters<typeof validOwnerProperty>[0] = {}) {
  const property = validOwnerProperty(overrides);
  const db = new FakeFirestore();
  db.seed(COLLECTIONS.OWNER_PROPERTIES, property.id, property);
  return { property, db, adminDb: db as unknown as AdminFirestore };
}

function docOf(db: InstanceType<typeof FakeFirestore>, collection: string, id: string): Record<string, unknown> | undefined {
  return db.all<Record<string, unknown>>(collection).find((doc) => doc.id === id);
}

function energySignalOf(listing: Record<string, unknown> | undefined): StoredSignal | undefined {
  return (listing?.legality as readonly StoredSignal[] | undefined)?.find((signal) => signal.kind === 'energy-performance');
}

beforeEach(() => {
  recordChange.mockReset();
  recordChange.mockResolvedValue('eaud_test');
});

describe('Ε1 — θεματοφυλακή και εγγραφή', () => {
  it('ο κάτοχος δηλώνει κλάση · φτάνει στο έγγραφο ΚΑΙ στη δημόσια αγγελία', async () => {
    const { property, db, adminDb } = seeded();

    const result = await setEnergy(adminDb, property.id, { class: 'B+' }, OWNER);

    expect(result.kind).toBe('saved');
    expect(docOf(db, COLLECTIONS.OWNER_PROPERTIES, property.id)?.energy).toMatchObject({ class: 'B+', primaryEnergy: null });
    const listing = docOf(db, COLLECTIONS.PUBLIC_LISTINGS, property.id);
    expect(listing?.energyClass).toBe('B+');
    expect(listing?.energyCertificate).toEqual({ primaryEnergy: null, co2Emissions: null, usefulArea: null, finalEnergy: null, scope: null, absence: null, projection: null });
  });

  it('ξένος ή ανύπαρκτη αγγελία ⇒ `absent` — και τίποτα δεν γράφεται', async () => {
    const { property, db, adminDb } = seeded();

    expect(await setEnergy(adminDb, property.id, { class: 'A' }, STRANGER)).toEqual({ kind: 'absent' });
    expect(await setEnergy(adminDb, 'ownp_missing', { class: 'A' }, OWNER)).toEqual({ kind: 'absent' });

    expect(docOf(db, COLLECTIONS.OWNER_PROPERTIES, property.id)?.energy).toEqual(property.energy);
    expect(recordChange).not.toHaveBeenCalled();
  });
});

describe('Ε2 — 🔴 μερική διόρθωση: καμία απάντηση δεν σβήνει την άλλη', () => {
  it('κλάση, αριθμοί και ημερομηνία σε χωριστές απαντήσεις επιβιώνουν όλα', async () => {
    const { property, db, adminDb } = seeded();

    await setEnergy(adminDb, property.id, { class: 'C' }, OWNER);
    await setEnergy(adminDb, property.id, { primaryEnergy: 180.5 }, OWNER);
    await setEnergy(adminDb, property.id, { co2Emissions: 52 }, OWNER);
    await setEnergy(adminDb, property.id, { issuedOn: '2023-05-02' }, OWNER);

    expect(docOf(db, COLLECTIONS.OWNER_PROPERTIES, property.id)?.energy).toEqual({
      class: 'C',
      primaryEnergy: 180.5,
      co2Emissions: 52,
      issuedOn: '2023-05-02',
      usefulArea: null,
      finalEnergy: null,
      scope: null,
      sourceFileId: null,
      absence: null,
      projection: null,
    });
    expect(docOf(db, COLLECTIONS.PUBLIC_LISTINGS, property.id)?.energyCertificate).toEqual({
      primaryEnergy: 180.5,
      co2Emissions: 52,
      usefulArea: null,
      finalEnergy: null,
      scope: null,
      absence: null,
      projection: null,
    });
  });

  // ADR-777 §8.94.11 — η πύλη του ΠΕΑ: σε κατοικία δημοσιεύεται μόνο κλάση ή «εξαιρείται».
  it('⛔ κατοικία: «υπό έκδοση» χωρίς κλάση ⇒ `energy-class-missing` — ΤΙΠΟΤΑ δεν γράφεται', async () => {
    const { property, db, adminDb } = seeded();

    const result = await setEnergy(adminDb, property.id, { class: null, absence: 'pending' }, OWNER);

    expect(result).toEqual({ kind: 'invalid', violations: ['energy-class-missing'] });
    expect(docOf(db, COLLECTIONS.OWNER_PROPERTIES, property.id)?.energy).toEqual(property.energy);
    expect(recordChange).not.toHaveBeenCalled();
  });

  it('κατοικία: «εξαιρείται» φτάνει στην αγγελία ως λόγος απουσίας· δήλωση κλάσης το σβήνει', async () => {
    const { property, db, adminDb } = seeded();

    expect((await setEnergy(adminDb, property.id, { class: null, absence: 'exempt' }, OWNER)).kind).toBe('saved');
    expect(docOf(db, COLLECTIONS.PUBLIC_LISTINGS, property.id)?.energyCertificate).toMatchObject({ absence: 'exempt' });

    await setEnergy(adminDb, property.id, { class: 'D' }, OWNER);
    expect(docOf(db, COLLECTIONS.PUBLIC_LISTINGS, property.id)?.energyCertificate).toMatchObject({ absence: null });
  });

  it('οικόπεδο: η ερώτηση δεν τίθεται ⇒ «υπό έκδοση» χωρίς κλάση γίνεται δεκτό', async () => {
    const { property, db, adminDb } = seeded({ type: 'plot' });

    const result = await setEnergy(adminDb, property.id, { class: null, absence: 'pending' }, OWNER);

    expect(result.kind).toBe('saved');
    expect(docOf(db, COLLECTIONS.OWNER_PROPERTIES, property.id)?.energy).toMatchObject({ class: null, absence: 'pending' });
  });

  it('⛔ η ημερομηνία έκδοσης ΔΕΝ φτάνει στη δημόσια αγγελία ως πεδίο', async () => {
    const { property, db, adminDb } = seeded();

    await setEnergy(adminDb, property.id, { class: 'C', issuedOn: '2023-05-02' }, OWNER);

    expect(JSON.stringify(docOf(db, COLLECTIONS.PUBLIC_LISTINGS, property.id)?.energyCertificate)).not.toContain('2023');
  });
});

describe('Ε3 — η αξίωση νομιμότητας γράφεται στην ΙΔΙΑ εγγραφή', () => {
  it('κλάση με ημερομηνία ⇒ αυτοδηλωμένη αξίωση με ισχύ +10 έτη · η αγγελία απαντά `declared`', async () => {
    const { property, db, adminDb } = seeded();

    await setEnergy(adminDb, property.id, { class: 'B', issuedOn: '2023-05-02' }, OWNER);

    const claims = docOf(db, COLLECTIONS.OWNER_PROPERTIES, property.id)?.legality as readonly StoredClaim[];
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({ kind: 'energy-performance', tier: 'self-declared', value: 'B', validUntil: '2033-05-02' });
    expect(energySignalOf(docOf(db, COLLECTIONS.PUBLIC_LISTINGS, property.id))).toMatchObject({ state: 'declared', value: 'B' });
  });

  it('κλάση χωρίς ημερομηνία ⇒ `expiry-unknown` — ποτέ «ισχύει»', async () => {
    const { property, db, adminDb } = seeded();

    await setEnergy(adminDb, property.id, { class: 'B' }, OWNER);

    expect(energySignalOf(docOf(db, COLLECTIONS.PUBLIC_LISTINGS, property.id))?.state).toBe('expiry-unknown');
  });

  it('🔴 ληγμένο πιστοποιητικό ⇒ `expired`', async () => {
    const { property, db, adminDb } = seeded();

    await setEnergy(adminDb, property.id, { class: 'E', issuedOn: '2012-01-10' }, OWNER);

    expect(energySignalOf(docOf(db, COLLECTIONS.PUBLIC_LISTINGS, property.id))?.state).toBe('expired');
  });

  it('⛔ κατοικία: σβήσιμο κλάσης ⇒ άρνηση· αξίωση και σήμα μένουν ως είχαν', async () => {
    const { property, db, adminDb } = seeded();
    await setEnergy(adminDb, property.id, { class: 'B', issuedOn: '2023-05-02' }, OWNER);
    recordChange.mockClear();

    const result = await setEnergy(adminDb, property.id, { class: null }, OWNER);

    expect(result).toEqual({ kind: 'invalid', violations: ['energy-class-missing'] });
    expect(docOf(db, COLLECTIONS.OWNER_PROPERTIES, property.id)?.legality).toHaveLength(1);
    expect(energySignalOf(docOf(db, COLLECTIONS.PUBLIC_LISTINGS, property.id))?.state).toBe('declared');
    expect(recordChange).not.toHaveBeenCalled();
  });

  it('οικόπεδο: σβήσιμο κλάσης ⇒ η αξίωση φεύγει', async () => {
    const { property, db, adminDb } = seeded({ type: 'plot' });
    await setEnergy(adminDb, property.id, { class: 'B', issuedOn: '2023-05-02' }, OWNER);

    expect((await setEnergy(adminDb, property.id, { class: null }, OWNER)).kind).toBe('saved');

    expect(docOf(db, COLLECTIONS.OWNER_PROPERTIES, property.id)?.legality).toEqual([]);
  });
});

describe('Ε4 — το ίχνος', () => {
  it('ΕΝΑ ίχνος, με το πεδίο που άλλαξε', async () => {
    const { property, adminDb } = seeded();

    await setEnergy(adminDb, property.id, { class: 'C' }, OWNER);

    expect(recordChange).toHaveBeenCalledTimes(1);
    const changes = recordChange.mock.calls[0][0].changes as ReadonlyArray<{ readonly field: string }>;
    expect(changes.map((change) => change.field)).toEqual(['energy.class']);
  });
});

describe('Ε5 — ADR-915 Φ3β-2: η δήλωση διαβάζεται απέναντι στο ΠΕΑ του φακέλου', () => {
  const FILE = {
    userId: 'user-1', entityType: 'property_dossier', entityId: 'pdos_1', status: 'ready', contentType: 'application/pdf',
    storagePath: 'people/user-1/x.pdf',
    documentFacts: {
      kind: 'energy-certificate', issuedOn: '2023-05-02', printedValidUntil: '2033-04-30',
      source: { kind: 'document-text', reader: 'pea-text' }, recordedBy: 'user-1', recordedAt: '2026-10-14T09:00:00.000Z',
    },
  };
  const FROM_PEA = { class: 'B' as const, issuedOn: '2023-05-02', sourceFileId: 'file_pea_1' };

  function seededWithFile(file: Record<string, unknown> = FILE) {
    const property = validOwnerProperty({ dossierId: 'pdos_1' });
    const db = new FakeFirestore();
    db.seed(COLLECTIONS.OWNER_PROPERTIES, property.id, property);
    db.seed(COLLECTIONS.FILES_PERSONAL, 'file_pea_1', file);
    return { property, db, adminDb: db as unknown as AdminFirestore };
  }
  const claimOf = (db: InstanceType<typeof FakeFirestore>, id: string) =>
    (docOf(db, COLLECTIONS.OWNER_PROPERTIES, id)?.legality as readonly StoredClaim[])[0];

  it('🔴 η αξίωση παίρνει την τυπωμένη λήξη του αρχείου (Α4)', async () => {
    const { property, db, adminDb } = seededWithFile();

    expect((await setEnergy(adminDb, property.id, FROM_PEA, OWNER)).kind).toBe('saved');
    expect(claimOf(db, property.id).validUntil).toBe('2033-04-30');
  });

  it('🔴 Α3: δήλωση χωρίς ημερομηνία, αρχείο που την ξέρει ⇒ ΟΧΙ `expiry-unknown`', async () => {
    const { property, db, adminDb } = seededWithFile();

    await setEnergy(adminDb, property.id, { ...FROM_PEA, issuedOn: null }, OWNER);

    expect(claimOf(db, property.id).validUntil).toBe('2033-04-30');
    expect(energySignalOf(docOf(db, COLLECTIONS.PUBLIC_LISTINGS, property.id))?.state).toBe('declared');
  });

  it('🔒 αρχείο ΑΛΛΟΥ χρήστη ⇒ τα γεγονότα του αγνοούνται', async () => {
    const { property, db, adminDb } = seededWithFile({ ...FILE, userId: 'user-2' });

    await setEnergy(adminDb, property.id, FROM_PEA, OWNER);

    expect(claimOf(db, property.id).validUntil).toBe('2033-05-02');
  });

  it('🔴 πλαστό σώμα (πηγή + ημερομηνία ≠ ανάγνωσης) ⇒ άρνηση με όνομα, ΤΙΠΟΤΑ δεν γράφεται', async () => {
    const { property, db, adminDb } = seededWithFile();

    const result = await setEnergy(adminDb, property.id, { ...FROM_PEA, issuedOn: '2023-05-01' }, OWNER);

    expect(result).toEqual({ kind: 'invalid-energy-certificate', violations: ['issued-on-contradicts-document'] });
    expect(docOf(db, COLLECTIONS.OWNER_PROPERTIES, property.id)?.energy).toEqual(property.energy);
    expect(recordChange).not.toHaveBeenCalled();
  });

  it('τίμιος πελάτης που αλλάζει την ημερομηνία ⇒ η πηγή σβήνει, καμία άρνηση', async () => {
    const { property, db, adminDb } = seededWithFile();
    await setEnergy(adminDb, property.id, FROM_PEA, OWNER);

    const result = await setEnergy(adminDb, property.id, { issuedOn: '2023-05-01' }, OWNER);

    expect(result.kind).toBe('saved');
    expect(docOf(db, COLLECTIONS.OWNER_PROPERTIES, property.id)?.energy).toMatchObject({ sourceFileId: null, issuedOn: '2023-05-01' });
    expect(claimOf(db, property.id).validUntil).toBe('2033-05-01');
  });
});

describe('Ε6 — ο ΕΝΑΣ κριτής `judgeOwnerEnergy` (ADR-777 §8.94.11): ίδια κρίση για γέννηση, φόρμα και διόρθωση', () => {
  const AT = '2026-12-03T10:00:00.000Z';
  const FACTS = {
    kind: 'energy-certificate' as const, issuedOn: '2023-05-02', printedValidUntil: '2033-04-30',
    source: { kind: 'document-text' as const, reader: 'pea-text' as const },
  };
  const NO_EVIDENCE = { facts: null, projectionAccepted: true };
  const FROM_FILE = { ...UNDECLARED_ENERGY_CERTIFICATE, class: 'B' as const, issuedOn: '2023-05-02', sourceFileId: 'file_pea_1' };

  it('🔴 ημερομηνία που αντιφάσκει με το έγγραφο-πηγή ⇒ άρνηση με όνομα', () => {
    const verdict = judgeOwnerEnergy(validOwnerProperty(), { ...FROM_FILE, issuedOn: '2023-05-01' }, { facts: FACTS, projectionAccepted: true }, AT);

    expect(verdict).toEqual({ kind: 'refuse', result: { kind: 'invalid-energy-certificate', violations: ['issued-on-contradicts-document'] } });
  });

  it('🔴 εκτίμηση ΜΕΑ με παραπομπή που δεν στέκει ⇒ άρνηση με όνομα', () => {
    const verdict = judgeOwnerEnergy(validOwnerProperty(), FROM_FILE, { facts: null, projectionAccepted: false }, AT);

    expect(verdict).toEqual({ kind: 'refuse', result: { kind: 'invalid-energy-certificate', violations: ['projection-source-not-in-project'] } });
  });

  it.each([
    ['χωρίς απάντηση', UNDECLARED_ENERGY_CERTIFICATE],
    ['«υπό έκδοση»', { ...UNDECLARED_ENERGY_CERTIFICATE, absence: 'pending' as const }],
  ])('⛔ κατοικία %s ⇒ `energy-class-missing`', (_label, energy) => {
    expect(judgeOwnerEnergy(validOwnerProperty(), energy, NO_EVIDENCE, AT))
      .toEqual({ kind: 'refuse', result: { kind: 'invalid', violations: ['energy-class-missing'] } });
  });

  it('οικόπεδο χωρίς απάντηση ⇒ γράφεται (η ερώτηση δεν τίθεται)', () => {
    const verdict = judgeOwnerEnergy(validOwnerProperty({ type: 'plot' }), UNDECLARED_ENERGY_CERTIFICATE, NO_EVIDENCE, AT);

    expect(verdict).toEqual({ kind: 'amend', fields: { energy: UNDECLARED_ENERGY_CERTIFICATE, legality: [] } });
  });

  it('✅ επιτυχία ⇒ μπλοκ ΚΑΙ αξίωση στην ΙΔΙΑ κρίση, με την τυπωμένη λήξη του αρχείου', () => {
    const verdict = judgeOwnerEnergy(validOwnerProperty(), FROM_FILE, { facts: FACTS, projectionAccepted: true }, AT);

    expect(verdict.kind).toBe('amend');
    if (verdict.kind !== 'amend') return;
    expect(verdict.fields.energy).toEqual(FROM_FILE);
    expect(verdict.fields.legality).toMatchObject([
      { kind: 'energy-performance', tier: 'self-declared', value: 'B', validUntil: '2033-04-30', assertedAt: AT },
    ]);
  });
});
