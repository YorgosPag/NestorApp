/**
 * @jest-environment node
 *
 * ADR-963 §4.10 — τα ΚΟΙΝΑ σώματα POST/DELETE της βεβαίωσης τράπεζας (Λογιστικό + Επαφές).
 * Η μηχανή της βεβαίωσης (Firestore/OCR) είναι mock· το HTTP (multipart, δράστης) τρέχει αληθινό.
 * Κάθε test δηλώνει τη μετάλλαξη που πιάνει.
 */

jest.mock('server-only', () => ({}));

const mockAttach = jest.fn();
const mockWithdraw = jest.fn();
jest.mock('../bank-account-attestation.server', () => ({
  attachBankAccountAttestation: (...args: unknown[]) => mockAttach(...args),
  withdrawBankAccountAttestation: (...args: unknown[]) => mockWithdraw(...args),
}));

import type { NextRequest } from 'next/server';

import { BANK_ATTESTATION_FORM_FIELDS } from '@/config/banking/bank-account-verification';
import type { AuthContext } from '@/lib/auth';
import type { BankAccountOwnerLocator } from '../bank-account-attestation.server';
import { uploadAttestationResponse, withdrawAttestationResponse } from '../bank-account-attestation-routes.server';

const AUTH = { uid: 'usr_1', email: 'a@example.test', companyId: 'comp_1' } as unknown as AuthContext;
const ACTOR = { companyId: 'comp_1', performedBy: 'usr_1', performedByName: 'a@example.test' };
const COMPANY: BankAccountOwnerLocator = { kind: 'company' };
const CONTACT: BankAccountOwnerLocator = { kind: 'contact', contactId: 'cont_9' };

const requestWith = (form: FormData | null): NextRequest =>
  ({ formData: async () => { if (form === null) throw new Error('not multipart'); return form; } }) as unknown as NextRequest;

function validForm(): FormData {
  const form = new FormData();
  form.set(BANK_ATTESTATION_FORM_FIELDS.file, new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])]), 'x.pdf');
  form.set(BANK_ATTESTATION_FORM_FIELDS.issuedOn, '2026-11-01');
  return form;
}

beforeEach(() => {
  mockAttach.mockReset();
  mockWithdraw.mockReset();
});

describe('uploadAttestationResponse', () => {
  it.each([
    ['Λογιστικό', COMPANY],
    ['Επαφές', CONTACT],
  ])('%s ⇒ ο κάτοχος, ο λογαριασμός και ο δράστης περνούν αυτούσια στη μηχανή (μετάλλαξη: σταθερός κάτοχος / auth αντί δράστη)', async (_label, owner) => {
    mockAttach.mockResolvedValue({ marker: 'attached' });
    await uploadAttestationResponse(AUTH, requestWith(validForm()), owner, 'bacc_7');
    expect(mockAttach).toHaveBeenCalledTimes(1);
    const [actor, passedOwner, accountId, upload] = mockAttach.mock.calls[0];
    expect(actor).toEqual(ACTOR);
    expect(passedOwner).toBe(owner);
    expect(accountId).toBe('bacc_7');
    expect(upload.issuedOn).toBe('2026-11-01');
    expect(Array.from(upload.bytes)).toEqual([0x25, 0x50, 0x44, 0x46]);
  });

  it('απάντηση 200 με φάκελο { success, data } = το αποτέλεσμα της μηχανής (μετάλλαξη: άλλο σχήμα/κωδικός)', async () => {
    mockAttach.mockResolvedValue({ marker: 'attached' });
    const res = await uploadAttestationResponse(AUTH, requestWith(validForm()), COMPANY, 'bacc_7');
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, data: { marker: 'attached' } });
  });

  it('άκυρο multipart ⇒ 400 ΠΡΙΝ αγγιχτεί η μηχανή (μετάλλαξη: κλήση μηχανής πριν την ανάγνωση)', async () => {
    await expect(uploadAttestationResponse(AUTH, requestWith(null), COMPANY, 'bacc_7')).rejects.toMatchObject({ statusCode: 400 });
    expect(mockAttach).not.toHaveBeenCalled();
  });

  it('άρνηση της μηχανής ανεβαίνει αυτούσια στον καλούντα — τη μεταφράζει το withBankAccountErrors (μετάλλαξη: catch εδώ)', async () => {
    const refusal = Object.assign(new Error('refused'), { name: 'BankAccountNotFoundError' });
    mockAttach.mockRejectedValue(refusal);
    await expect(uploadAttestationResponse(AUTH, requestWith(validForm()), CONTACT, 'bacc_7')).rejects.toBe(refusal);
  });
});

describe('withdrawAttestationResponse', () => {
  it.each([
    ['Λογιστικό', COMPANY],
    ['Επαφές', CONTACT],
  ])('%s ⇒ δράστης, κάτοχος, λογαριασμός στη μηχανή + φάκελος 200 (μετάλλαξη: σταθερός κάτοχος / άλλο σχήμα)', async (_label, owner) => {
    mockWithdraw.mockResolvedValue({ marker: 'withdrawn' });
    const res = await withdrawAttestationResponse(AUTH, owner, 'bacc_7');
    expect(mockWithdraw).toHaveBeenCalledWith(ACTOR, owner, 'bacc_7');
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, data: { marker: 'withdrawn' } });
  });

  it('άρνηση της μηχανής ανεβαίνει αυτούσια (μετάλλαξη: catch εδώ)', async () => {
    const refusal = Object.assign(new Error('refused'), { name: 'BankAccountNotFoundError' });
    mockWithdraw.mockRejectedValue(refusal);
    await expect(withdrawAttestationResponse(AUTH, COMPANY, 'bacc_7')).rejects.toBe(refusal);
  });
});
