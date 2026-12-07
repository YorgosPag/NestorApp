/**
 * @jest-environment node
 *
 * @fileoverview **Ο πυρήνας του αποτυπώματος περιεχομένου** (ADR-899 §3.7.4) — κοινός σε trigger και συμπλήρωση.
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Μ1: άκυρο σχήμα (κεφαλαία · 63 χαρακτήρες · αριθμός) διαβάζεται ως αποτύπωμα ⇒ ψευδές «ίδιο».
 * - Μ2: εγγραφή με έγκυρο αποτύπωμα ξαναμετριέται · εγγραφή χωρίς μονοπάτι μετριέται.
 * - Μ3: η μέτρηση γράφεται σε εγγραφή που δείχνει ΑΛΛΟ αντικείμενο (συνοδευτικό · αντικατάσταση).
 * - Μ4: ίδιο αποτύπωμα ξαναγράφεται (σπάει την ιδεμποτία) · διαφορετικό δεν γράφεται.
 */

import {
  contentSha256Of,
  contentSha256RecordUpdate,
  contentSha256RecordVerdict,
  needsContentSha256,
} from '../stored-content-sha256';

const NAME = 'companies/c1/entities/property/p1/domains/sales/categories/photos/files/file_a.jpg';
const SHA_A = 'a'.repeat(64);
const SHA_B = '0123456789abcdef'.repeat(4);

describe('contentSha256Of — ο ΕΝΑΣ αναγνώστης', () => {
  it('έγκυρο 64 lowercase hex ⇒ το αποτύπωμα', () => {
    expect(contentSha256Of({ contentSha256: SHA_B })).toBe(SHA_B);
  });

  it.each([
    ['απόν', undefined],
    ['κεφαλαία', SHA_B.toUpperCase()],
    ['63 χαρακτήρες', SHA_B.slice(1)],
    ['αριθμός', 42],
    ['null', null],
  ])('🔴 Μ1 %s ⇒ null (ποτέ «ίδιο» με τίποτα)', (_label, value) => {
    expect(contentSha256Of({ contentSha256: value })).toBeNull();
  });
});

describe('needsContentSha256', () => {
  it('μονοπάτι χωρίς αποτύπωμα ⇒ χρειάζεται', () => {
    expect(needsContentSha256({ storagePath: NAME })).toBe(true);
    expect(needsContentSha256({ storagePath: NAME, contentSha256: 'XYZ' })).toBe(true);
  });

  it('🔴 Μ2 έγκυρο αποτύπωμα ⇒ δεν ξαναμετριέται · χωρίς μονοπάτι ⇒ τίποτα να μετρηθεί', () => {
    expect(needsContentSha256({ storagePath: NAME, contentSha256: SHA_A })).toBe(false);
    expect(needsContentSha256({ contentSha256: undefined })).toBe(false);
    expect(needsContentSha256({ storagePath: '' })).toBe(false);
  });
});

describe('contentSha256RecordVerdict — ιδιοκτησία + ιδεμποτία', () => {
  it('καμία εγγραφή ⇒ no-record', () => {
    expect(contentSha256RecordVerdict(null, NAME, SHA_A)).toBe('no-record');
  });

  it('🔴 Μ3 εγγραφή που δείχνει άλλο αντικείμενο ⇒ not-this-object', () => {
    expect(contentSha256RecordVerdict({ storagePath: `${NAME}_thumb.webp` }, NAME, SHA_A)).toBe('not-this-object');
    expect(contentSha256RecordVerdict({ storagePath: NAME.replace('file_a', 'file_b') }, NAME, SHA_A)).toBe('not-this-object');
  });

  it('🔴 Μ4 ίδιο ⇒ already-recorded · διαφορετικό ή απόν ⇒ write', () => {
    expect(contentSha256RecordVerdict({ storagePath: NAME, contentSha256: SHA_A }, NAME, SHA_A)).toBe('already-recorded');
    expect(contentSha256RecordVerdict({ storagePath: NAME, contentSha256: SHA_B }, NAME, SHA_A)).toBe('write');
    expect(contentSha256RecordVerdict({ storagePath: NAME }, NAME, SHA_A)).toBe('write');
  });

  it('το πεδίο που γράφεται είναι ΕΝΑ', () => {
    expect(contentSha256RecordUpdate(SHA_A)).toEqual({ contentSha256: SHA_A });
  });
});
