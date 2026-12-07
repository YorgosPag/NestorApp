/**
 * @jest-environment node
 *
 * @fileoverview **`sha256OfStream` — ο ΕΝΑΣ δρόμος «διάβασε, μέτρα, πέτα»** (ADR-899 §3.7.4 · ADR-916). Κοινός σε
 * `object-sha256.server` (εφαρμογή) και `content-hash-onfinalize` (Functions, μέσω προβολής).
 *
 * Μεταλλάξεις που πρέπει να πιάσει:
 * - Π1: λάθος αλγόριθμος/κωδικοποίηση (γνωστό διάνυσμα NIST «abc»).
 * - Π2: ροή σε πολλά κομμάτια δίνει άλλο αποτύπωμα από ένα κομμάτι.
 * - Π3: κομμένη ροή (λιγότερα bytes από το δηλωμένο μέγεθος) δίνει αποτύπωμα μισού αρχείου.
 * - Π4: σφάλμα της πηγής (π.χ. 404) «καταπίνεται».
 */

import { createHash } from 'crypto';
import { Readable } from 'stream';

import { sha256OfStream } from '../sha256-pass-through';

const ABC_SHA256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

describe('sha256OfStream', () => {
  it('🔴 Π1 γνωστό διάνυσμα: sha256("abc")', async () => {
    await expect(sha256OfStream(Readable.from([Buffer.from('abc')]), 3)).resolves.toEqual({ sha256: ABC_SHA256, size: 3 });
  });

  it('🔴 Π2 πολλά κομμάτια = ίδιο αποτύπωμα με το node:crypto σε όλο το buffer', async () => {
    const whole = Buffer.alloc(300_000, 7);
    const chunks = [whole.subarray(0, 1), whole.subarray(1, 65_537), whole.subarray(65_537)];
    const expected = createHash('sha256').update(whole).digest('hex');
    await expect(sha256OfStream(Readable.from(chunks), whole.length)).resolves.toEqual({ sha256: expected, size: whole.length });
  });

  it('άγνωστο μέγεθος (`null`) ⇒ κανένας έλεγχος μεγέθους', async () => {
    await expect(sha256OfStream(Readable.from([Buffer.from('abc')]), null)).resolves.toEqual({ sha256: ABC_SHA256, size: 3 });
  });

  it('🔴 Π3 κομμένη ροή ⇒ ρίψη, ποτέ αποτύπωμα μισού αρχείου', async () => {
    await expect(sha256OfStream(Readable.from([Buffer.from('abc')]), 4)).rejects.toThrow(/after 3 bytes, expected 4/);
  });

  it('🔴 Π4 σφάλμα πηγής ανεβαίνει αυτούσιο (ο καλών ερμηνεύει το 404)', async () => {
    const source = new Readable({
      read() {
        this.destroy(Object.assign(new Error('No such object'), { code: 404 }));
      },
    });
    await expect(sha256OfStream(source, 10)).rejects.toMatchObject({ code: 404 });
  });
});
