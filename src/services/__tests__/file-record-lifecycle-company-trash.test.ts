/**
 * @fileoverview 🗑️ **ΤΟ ΕΤΑΙΡΙΚΟ ΑΡΧΕΙΟ ΤΟ ΠΕΤΑ Ο ΔΙΑΚΟΜΙΣΤΗΣ** — η πλευρά του πελάτη (ADR-845 §7.17 Α2).
 * @related services/file-record-lifecycle.ts · services/filesystem/file-trash.client.ts
 *
 * 🔴 **ΤΙ ΦΥΛΑΕΙ**: (α) ο browser **δεν** γράφει πια τον κάδο εταιρικού αρχείου — ούτε `updateDoc`
 * ούτε δέσμη· (β) τα γεγονότα `FILE_TRASHED` / `FILE_RESTORED` εκπέμπονται **μετά** την απάντηση
 * και **μόνο** για ό,τι άλλαξε πραγματικά — οι συνδρομητές αδειάζουν καμβά και λίστες, άρα γεγονός
 * για αρχείο που ο διακομιστής αρνήθηκε θα έσβηνε από την οθόνη κάτι που υπάρχει· (γ) η μαζική
 * πράξη είναι **ένα** αίτημα, όχι ένα ανά αρχείο.
 */

const clientWrites: string[] = [];
const dispatch = jest.fn();
const requestFileTrash = jest.fn();

jest.mock('@/lib/firebase', () => ({ db: {} }));
jest.mock('@/services/realtime', () => ({ RealtimeService: { dispatch: (...args: unknown[]) => dispatch(...args) } }));
jest.mock('@/services/filesystem/file-trash.client', () => ({
  requestFileTrash: (...args: unknown[]) => requestFileTrash(...args),
}));
jest.mock('firebase/firestore', () => {
  const actual = jest.requireActual('firebase/firestore');
  return {
    ...actual,
    doc: (_db: unknown, collection: string, id: string) => ({ path: `${collection}/${id}`, id }),
    getDoc: async () => { clientWrites.push('getDoc'); return { exists: () => false, data: () => undefined }; },
    updateDoc: async () => { clientWrites.push('updateDoc'); },
    writeBatch: () => { clientWrites.push('writeBatch'); return { set: jest.fn(), update: jest.fn(), commit: jest.fn() }; },
  };
});

const { moveToTrash, restoreFromTrash, moveManyToTrash } =
  require('@/services/file-record-lifecycle') as typeof import('@/services/file-record-lifecycle');
const { FileTrashRefusedError } =
  require('@/services/filesystem/file-trash-refusal') as typeof import('@/services/filesystem/file-trash-refusal');
const { isDomainRefusal } = require('@/lib/errors/domain-refusal') as typeof import('@/lib/errors/domain-refusal');

const answer = (files: unknown[], errors: string[] = [], proofsInUse: unknown[] = []) => ({
  success: true, processedCount: files.length, errors, listings: [], files, proofsInUse,
});

/** Η ρίψη μιας υπόσχεσης — για να κριθούν τα ΠΕΔΙΑ της, όχι μόνο το κείμενο. */
async function refusalOf(pending: Promise<unknown>): Promise<unknown> {
  try { await pending; } catch (error) { return error; }
  throw new Error('expected a refusal');
}

beforeEach(() => {
  clientWrites.length = 0;
  dispatch.mockReset();
  requestFileTrash.mockReset();
});

describe('ADR-845 §7.17 Α2 — ο πελάτης ΖΗΤΑ, δεν γράφει', () => {
  it('🏆 Π1 — κάδος εταιρικού: ΕΝΑ αίτημα, ΚΑΜΙΑ ανάγνωση/γραφή από τον browser', async () => {
    requestFileTrash.mockResolvedValue(answer([{ fileId: 'f1', purgeAt: '2026-11-07T00:00:00.000Z' }]));

    await moveToTrash('f1', 'company', 'u_alpha');

    expect(requestFileTrash).toHaveBeenCalledWith(['f1'], 'trash', 'company');
    expect(clientWrites).toEqual([]);
  });

  it('🔑 Π2 — το `FILE_TRASHED` φέρει ό,τι ΕΓΡΑΨΕ ο διακομιστής, και εκπέμπεται ΜΕΤΑ την απάντηση', async () => {
    let dispatchedBeforeAnswer = false;
    requestFileTrash.mockImplementation(async () => {
      dispatchedBeforeAnswer = dispatch.mock.calls.length > 0;
      return answer([{ fileId: 'f1', purgeAt: 'P', displayName: 'Κάτοψη', entityId: 'prop_1', entityType: 'property' }]);
    });

    await moveToTrash('f1', 'company', 'u_alpha');

    expect(dispatchedBeforeAnswer).toBe(false);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith('FILE_TRASHED', expect.objectContaining({
      fileId: 'f1', trashedBy: 'u_alpha', purgeAt: 'P', displayName: 'Κάτοψη', entityId: 'prop_1', entityType: 'property',
    }));
  });

  it('🔴 Π3 — ΑΡΝΗΣΗ: ρίψη με όνομα, και ΚΑΝΕΝΑ γεγονός για το αρχείο που έμεινε', async () => {
    requestFileTrash.mockResolvedValue(answer([], ['f1: not-owner']));

    await expect(moveToTrash('f1', 'company', 'u_alpha')).rejects.toThrow('FILE_TRASH_REFUSED: f1: not-owner');
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('Π4 — ήδη στον κάδο (ιδεμποτία του διακομιστή) ⇒ ούτε γεγονός ούτε ρίψη', async () => {
    requestFileTrash.mockResolvedValue(answer([]));

    await expect(moveToTrash('f1', 'company', 'u_alpha')).resolves.toBeUndefined();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('♻️ Π5 — επαναφορά εταιρικού: αίτημα `restore`, `FILE_RESTORED` μετά· άρνηση ⇒ ρίψη', async () => {
    requestFileTrash.mockResolvedValueOnce(answer([{ fileId: 'f1', purgeAt: null }]));
    await restoreFromTrash('f1', 'company', 'u_alpha');

    expect(requestFileTrash).toHaveBeenCalledWith(['f1'], 'restore', 'company');
    expect(dispatch).toHaveBeenCalledWith('FILE_RESTORED', expect.objectContaining({ fileId: 'f1', restoredBy: 'u_alpha' }));
    expect(clientWrites).toEqual([]);

    requestFileTrash.mockResolvedValueOnce(answer([], ['f1: not-in-trash']));
    await expect(restoreFromTrash('f1', 'company', 'u_alpha')).rejects.toThrow('FILE_RESTORE_REFUSED: f1: not-in-trash');
  });
});

describe('ADR-845 §7.17 Α2 — η μαζική πράξη είναι ΕΝΑ αίτημα', () => {
  it('🔑 Π6 — Ν εταιρικά ⇒ ΜΙΑ κλήση με όλα τα ids (όχι μία ανά αρχείο)', async () => {
    requestFileTrash.mockResolvedValue(answer([
      { fileId: 'f1', purgeAt: 'P' }, { fileId: 'f2', purgeAt: 'P' }, { fileId: 'f3', purgeAt: 'P' },
    ]));

    await moveManyToTrash(
      [{ id: 'f1', custody: 'company' }, { id: 'f2', custody: 'company' }, { id: 'f3', custody: 'company' }],
      'u_alpha',
    );

    expect(requestFileTrash).toHaveBeenCalledTimes(1);
    expect(requestFileTrash).toHaveBeenCalledWith(['f1', 'f2', 'f3'], 'trash', 'company');
    expect(dispatch).toHaveBeenCalledTimes(3);
  });

  it('Π7 — μερική άρνηση: γεγονός για όσα ΑΛΛΑΞΑΝ, και μετά ρίψη για τα υπόλοιπα', async () => {
    requestFileTrash.mockResolvedValue(answer([{ fileId: 'f1', purgeAt: 'P' }], ['f2: not-owner']));

    await expect(
      moveManyToTrash([{ id: 'f1', custody: 'company' }, { id: 'f2', custody: 'company' }], 'u_alpha'),
    ).rejects.toThrow('FILE_TRASH_REFUSED: f2: not-owner');
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith('FILE_TRASHED', expect.objectContaining({ fileId: 'f1' }));
  });

  it('Π8 — κανένα εταιρικό στη δέσμη ⇒ κανένα αίτημα', async () => {
    await moveManyToTrash([], 'u_alpha');

    expect(requestFileTrash).not.toHaveBeenCalled();
  });
});

describe('ADR-920 §14.11 Ζ3b — και ο ΠΡΟΣΩΠΙΚΟΣ κάδος είναι αίτημα', () => {
  it('🔑 Π9 — μεικτή δέσμη ⇒ ΕΝΑ αίτημα ανά διαμέρισμα, με το είδος του', async () => {
    requestFileTrash.mockResolvedValue(answer([]));

    await moveManyToTrash(
      [{ id: 'f1', custody: 'company' }, { id: 'p1', custody: 'personal' }, { id: 'p2', custody: 'personal' }],
      'u_alpha',
    );

    expect(requestFileTrash).toHaveBeenCalledTimes(2);
    expect(requestFileTrash).toHaveBeenCalledWith(['f1'], 'trash', 'company');
    expect(requestFileTrash).toHaveBeenCalledWith(['p1', 'p2'], 'trash', 'personal');
    expect(clientWrites).toEqual([]);
  });

  it('♻️ Π10 — επαναφορά προσωπικού: αίτημα `restore` με `personal`, `FILE_RESTORED` μετά την απάντηση', async () => {
    requestFileTrash.mockResolvedValueOnce(answer([{ fileId: 'p1', purgeAt: null }]));

    await restoreFromTrash('p1', 'personal', 'u_alpha');

    expect(requestFileTrash).toHaveBeenCalledWith(['p1'], 'restore', 'personal');
    expect(dispatch).toHaveBeenCalledWith('FILE_RESTORED', expect.objectContaining({ fileId: 'p1', restoredBy: 'u_alpha' }));
  });
});

// ADR-963 §4.10 — η άρνηση είναι ΤΥΠΟΠΟΙΗΜΕΝΗ (`ErrorInfo`, AIP-193): σταθερό κείμενο για logs, είδος απόδειξης ως πεδίο.
// Μεταλλάξεις: ο πελάτης ξαναγίνεται `new Error(...)` (το hook χάνει το είδος) · το είδος δένεται στο ΠΡΩΤΟ στοιχείο του
// `proofsInUse` αντί για το πρώτο ΑΡΝΗΜΕΝΟ αρχείο · άγνωστο είδος από το σύρμα περνά ανέλεγκτο.
describe('ADR-963 §4.10 — η άρνηση του κάδου κουβαλά ΠΟΙΑ διαδικασία κρατά το αρχείο', () => {
  it('🔴 Ρ1 — αρχείο-απόδειξη ⇒ `FileTrashRefusedError` (αποφασισμένη άρνηση) με το είδος του, κείμενο αμετάβλητο', async () => {
    requestFileTrash.mockResolvedValue(answer([], ['f1: in-use-as-proof'], [{ fileId: 'f1', proofKind: 'bank-attestation' }]));

    const error = await refusalOf(moveToTrash('f1', 'company', 'u_alpha'));

    expect(error).toBeInstanceOf(FileTrashRefusedError);
    expect(isDomainRefusal(error)).toBe(true);
    expect(error).toMatchObject({ message: 'FILE_TRASH_REFUSED: f1: in-use-as-proof', proofKind: 'bank-attestation' });
  });

  it('🔴 Ρ2 — το είδος είναι του ΠΡΩΤΟΥ ΑΡΝΗΜΕΝΟΥ αρχείου, όχι του πρώτου στη λίστα ειδών', async () => {
    requestFileTrash.mockResolvedValue(answer([], ['f2: in-use-as-proof', 'f1: in-use-as-proof'], [
      { fileId: 'f1', proofKind: 'ownership-verification' },
      { fileId: 'f2', proofKind: 'bank-attestation' },
    ]));

    expect(await refusalOf(moveToTrash('f2', 'company', 'u_alpha'))).toMatchObject({ proofKind: 'bank-attestation' });
  });

  it('Ρ3 — άλλη αιτία · άγνωστο είδος · απάντηση χωρίς το πεδίο ⇒ `proofKind: null`, ποτέ ρίψη πάνω στη ρίψη', async () => {
    requestFileTrash.mockResolvedValueOnce(answer([], ['f1: not-owner']));
    expect(await refusalOf(moveToTrash('f1', 'company', 'u_alpha'))).toMatchObject({ proofKind: null });

    requestFileTrash.mockResolvedValueOnce(answer([], ['f1: in-use-as-proof'], [{ fileId: 'f1', proofKind: 'mars-proof' }]));
    expect(await refusalOf(moveToTrash('f1', 'company', 'u_alpha'))).toMatchObject({ proofKind: null });

    requestFileTrash.mockResolvedValueOnce({ success: true, processedCount: 0, errors: ['f1: in-use-as-proof'], listings: [], files: [] });
    expect(await refusalOf(moveToTrash('f1', 'company', 'u_alpha'))).toMatchObject({ proofKind: null });
  });
});
