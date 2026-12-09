/**
 * @jest-environment node
 *
 * ADR-963 §4.10 — το HTTP της βεβαίωσης τράπεζας: ανάγνωση multipart, δράστης, απάντηση συνδέσμου.
 * Καθαρή λογική — χωρίς Firestore. Κάθε test δηλώνει τη μετάλλαξη που πιάνει.
 */

jest.mock('server-only', () => ({}));

import type { NextRequest } from 'next/server';

import { BANK_ATTESTATION_FORM_FIELDS } from '@/config/banking/bank-account-verification';
import { FILE_TYPE_CONFIG } from '@/config/file-upload-config';
import type { AuthContext } from '@/lib/auth';
import { BANK_ACCOUNT_VERIFICATION_POLICY } from '../bank-account-verification-policy';
import { ADMINISTRATIVE_ROLES } from '@/lib/auth/roles';
import { attestationActorOf, attestationUrlResponse, readAttestationUpload } from '../bank-account-attestation-http.server';

const requestWith = (form: FormData | null): NextRequest =>
  ({ formData: async () => { if (form === null) throw new Error('not multipart'); return form; } }) as unknown as NextRequest;

function formOf(fields: { file?: Blob; issuedOn?: string }): FormData {
  const form = new FormData();
  if (fields.file !== undefined) form.set(BANK_ATTESTATION_FORM_FIELDS.file, fields.file, 'whatever.pdf');
  if (fields.issuedOn !== undefined) form.set(BANK_ATTESTATION_FORM_FIELDS.issuedOn, fields.issuedOn);
  return form;
}

const PDF_BLOB = new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2])], { type: 'text/plain' });

describe('readAttestationUpload', () => {
  it('έγκυρο multipart ⇒ bytes του αρχείου + issuedOn χωρίς περιθώρια κενών (μετάλλαξη: ξεχνά το trim)', async () => {
    const upload = await readAttestationUpload(requestWith(formOf({ file: PDF_BLOB, issuedOn: ' 2026-11-01 ' })));
    expect(upload.issuedOn).toBe('2026-11-01');
    expect(Array.from(upload.bytes)).toEqual([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2]);
  });

  it('δεν εμπιστεύεται τη δήλωση τύπου του browser — τα bytes περνούν αυτούσια, η κρίση γίνεται αλλού (μετάλλαξη: φίλτρο στο MIME)', async () => {
    const upload = await readAttestationUpload(requestWith(formOf({ file: new Blob([new Uint8Array([1, 2, 3])], { type: 'application/pdf' }), issuedOn: '2026-11-01' })));
    expect(Array.from(upload.bytes)).toEqual([1, 2, 3]);
  });

  it.each([
    ['όχι multipart', null],
    ['λείπει το αρχείο', formOf({ issuedOn: '2026-11-01' })],
    ['το αρχείο είναι κείμενο, όχι Blob', (() => { const f = new FormData(); f.set('file', 'text'); f.set('issuedOn', '2026-11-01'); return f; })()],
    ['λείπει η ημερομηνία', formOf({ file: PDF_BLOB })],
    ['κενή ημερομηνία', formOf({ file: PDF_BLOB, issuedOn: '   ' })],
  ])('%s ⇒ 400', async (_label, form) => {
    await expect(readAttestationUpload(requestWith(form))).rejects.toMatchObject({ statusCode: 400 });
  });

  it('πάνω από το όριο ⇒ 422 AttestationFileRejected «too-large» ΠΡΙΝ διαβαστούν τα bytes (μετάλλαξη: arrayBuffer() πρώτα)', async () => {
    const arrayBuffer = jest.fn(async () => new ArrayBuffer(0));
    const huge = { size: FILE_TYPE_CONFIG['bank-attestation'].maxSize + 1, arrayBuffer } as unknown as Blob;
    const form = { get: (name: string) => (name === BANK_ATTESTATION_FORM_FIELDS.file ? huge : '2026-11-01') } as unknown as FormData;
    Object.setPrototypeOf(huge, Blob.prototype);
    await expect(readAttestationUpload(requestWith(form))).rejects.toMatchObject({ name: 'AttestationFileRejectedError', defect: 'too-large', httpStatus: 422 });
    expect(arrayBuffer).not.toHaveBeenCalled();
  });
});

describe('attestationUrlResponse', () => {
  it('url ⇒ 200 {success, data:{url}}', async () => {
    const response = attestationUrlResponse({ url: 'https://signed.example/x' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { url: 'https://signed.example/x' } });
  });

  it('NOT_FOUND ⇒ 404 (μετάλλαξη: 503 ή 200 ⇒ ο πελάτης νομίζει ότι «δεν μπόρεσα»)', () => {
    expect(() => attestationUrlResponse({ error: 'NOT_FOUND' })).toThrow(expect.objectContaining({ statusCode: 404 }));
  });

  it('UNAVAILABLE ⇒ 503, ποτέ «δεν υπάρχει»', () => {
    expect(() => attestationUrlResponse({ error: 'UNAVAILABLE' })).toThrow(expect.objectContaining({ statusCode: 503 }));
  });
});

describe('attestationActorOf', () => {
  it('uid → performedBy, email → performedByName, companyId αυτούσιο', () => {
    const auth = { uid: 'uid_1', email: 'a@example.test', companyId: 'comp_1' } as AuthContext;
    expect(attestationActorOf(auth)).toEqual({ companyId: 'comp_1', performedBy: 'uid_1', performedByName: 'a@example.test' });
  });
});

describe('BANK_ACCOUNT_VERIFICATION_POLICY — μία πόρτα, μόνο διοικητικοί ρόλοι', () => {
  it('requiredGlobalRoles = ADMINISTRATIVE_ROLES και κανένα extra claim/δικαίωμα που θα την χαλάρωνε', () => {
    expect(BANK_ACCOUNT_VERIFICATION_POLICY).toEqual({ requiredGlobalRoles: ADMINISTRATIVE_ROLES });
    expect(ADMINISTRATIVE_ROLES.length).toBeGreaterThan(0);
  });
});
