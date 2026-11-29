/**
 * ⚓ ADR-951 Β3 — **η επαφή που ΕΙΝΑΙ ο χώρος δεν αποσύρεται**
 *
 * Ο δεσμός ζει στο `companies/{companyId}.selfContact` — σε **άλλο** έγγραφο από την επαφή. Αυτό το αρχείο κλειδώνει:
 * (1) την κρίση (`isWorkspaceSelfContactStored`: ο χώρος από το `companyId` ΤΗΣ ΕΠΑΦΗΣ, όχι του αιτήματος)·
 * (2) τη δήλωση του μητρώου (η επαφή είναι προστατευμένη, τα άλλα είδη όχι)·
 * (3) την πόρτα του κάδου (`softDelete`) που αρνείται με 409 `DELETION_PROTECTED` **πριν** γράψει.
 *
 * @see ADR-951 §6 · §4.9
 */

jest.mock('server-only', () => ({}));

jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ warn: jest.fn(), error: jest.fn(), info: jest.fn(), debug: jest.fn() }),
}));

/** Ο engine εισάγει τον φύλακα διαγραφής, που σέρνει `next/server`. */
jest.mock('../deletion-guard', () => ({
  executeDeletion: jest.fn(async () => ({ success: true, entityId: 'x' })),
}));

jest.mock('@/services/entity-audit.service', () => ({
  EntityAuditService: { recordChange: jest.fn(async () => undefined) },
  resolveUserDisplayName: jest.fn(async () => 'Tester'),
}));

import { COLLECTIONS } from '@/config/firestore-collections';
import { ApiError } from '@/lib/api/api-error-types';
import { isWorkspaceSelfContactStored } from '@/server/company/self-contact-guard.server';
import { deletionProtectionMessage, hasDeletionProtections } from '../deletion-protections';
import { softDelete } from '../soft-delete-engine';

const WORKSPACE = 'comp_ws';
const SELF = 'cont_self';
const OTHER = 'cont_other';
const LINK = { contactId: SELF, linkedAt: '2026-11-29T00:00:00Z', linkedBy: 'u1' };

type Store = Record<string, Record<string, unknown> | undefined>;

/** Ελάχιστο Firestore: `collection(c).doc(id)` → έγγραφο από τον χάρτη `c/id`· καταγράφει κάθε `update`. */
function fakeDb(store: Store) {
  const update = jest.fn(async () => undefined);
  const db = {
    collection: (collection: string) => ({
      doc: (id: string) => {
        const data = store[`${collection}/${id}`];
        return { get: async () => ({ exists: data !== undefined, data: () => data }), update };
      },
    }),
  } as unknown as FirebaseFirestore.Firestore;
  return { db, update };
}

const contact = (companyId: string) => ({ companyId, status: 'active', type: 'company' });

describe('isWorkspaceSelfContactStored — η κρίση', () => {
  it('ο χώρος της επαφής δείχνει αυτή την επαφή ⇒ ναι', async () => {
    const { db } = fakeDb({ [`${COLLECTIONS.COMPANIES}/${WORKSPACE}`]: { selfContact: LINK } });
    await expect(isWorkspaceSelfContactStored(db, SELF, contact(WORKSPACE))).resolves.toBe(true);
  });

  it('άλλη επαφή · χωρίς δεσμό · χωρίς έγγραφο χώρου · άκυρο σχήμα ⇒ όχι', async () => {
    const linked = fakeDb({ [`${COLLECTIONS.COMPANIES}/${WORKSPACE}`]: { selfContact: LINK } });
    await expect(isWorkspaceSelfContactStored(linked.db, OTHER, contact(WORKSPACE))).resolves.toBe(false);
    const unlinked = fakeDb({ [`${COLLECTIONS.COMPANIES}/${WORKSPACE}`]: { name: 'W' } });
    await expect(isWorkspaceSelfContactStored(unlinked.db, SELF, contact(WORKSPACE))).resolves.toBe(false);
    await expect(isWorkspaceSelfContactStored(fakeDb({}).db, SELF, contact(WORKSPACE))).resolves.toBe(false);
    const broken = fakeDb({ [`${COLLECTIONS.COMPANIES}/${WORKSPACE}`]: { selfContact: { contactId: SELF } } });
    await expect(isWorkspaceSelfContactStored(broken.db, SELF, contact(WORKSPACE))).resolves.toBe(false);
  });

  it('ο χώρος βγαίνει από την ΕΠΑΦΗ: επαφή άλλου χώρου δεν κρίνεται από τον δεσμό αυτού', async () => {
    const { db } = fakeDb({ [`${COLLECTIONS.COMPANIES}/${WORKSPACE}`]: { selfContact: LINK } });
    await expect(isWorkspaceSelfContactStored(db, SELF, contact('comp_other'))).resolves.toBe(false);
  });

  it('επαφή χωρίς companyId ⇒ όχι (καμία ανάγνωση χώρου)', async () => {
    const { db } = fakeDb({});
    await expect(isWorkspaceSelfContactStored(db, SELF, { status: 'active' })).resolves.toBe(false);
    await expect(isWorkspaceSelfContactStored(db, SELF, undefined)).resolves.toBe(false);
  });
});

describe('μητρώο — ποιος είναι προστατευμένος', () => {
  it('η επαφή δηλώνει προστασία· τα άλλα είδη όχι', () => {
    expect(hasDeletionProtections('contact')).toBe(true);
    for (const other of ['property', 'floor', 'project', 'building', 'company', 'parking', 'storage'] as const) {
      expect(hasDeletionProtections(other)).toBe(false);
    }
  });

  it('συνδεδεμένη ⇒ μήνυμα· άλλη ⇒ null', async () => {
    const { db } = fakeDb({ [`${COLLECTIONS.COMPANIES}/${WORKSPACE}`]: { selfContact: LINK } });
    await expect(deletionProtectionMessage(db, 'contact', SELF, contact(WORKSPACE))).resolves.toEqual(expect.any(String));
    await expect(deletionProtectionMessage(db, 'contact', OTHER, contact(WORKSPACE))).resolves.toBeNull();
  });
});

describe('softDelete — η πόρτα του κάδου', () => {
  it('συνδεδεμένη ⇒ 409 DELETION_PROTECTED και καμία εγγραφή', async () => {
    const { db, update } = fakeDb({
      [`${COLLECTIONS.CONTACTS}/${SELF}`]: contact(WORKSPACE),
      [`${COLLECTIONS.COMPANIES}/${WORKSPACE}`]: { selfContact: LINK },
    });
    const attempt = softDelete(db, 'contact', SELF, 'u1', WORKSPACE);
    await expect(attempt).rejects.toBeInstanceOf(ApiError);
    await expect(attempt).rejects.toMatchObject({ statusCode: 409, errorCode: 'DELETION_PROTECTED' });
    expect(update).not.toHaveBeenCalled();
  });
});
