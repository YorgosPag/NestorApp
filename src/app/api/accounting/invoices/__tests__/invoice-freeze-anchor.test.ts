/**
 * ADR-963 §4.4 — άγκυρα του παγώματος: **κάθε** γραφή `mydata` σε αμετάβλητη κατάσταση (`IMMUTABLE_STATUSES`) γίνεται
 * από αρχείο που καλεί τον ΕΝΑ γραφέα `freezeIssuerSnapshot` — αλλιώς ένα εκδομένο παραστατικό θα κρατούσε τους
 * λογαριασμούς της τελευταίας ανάγνωσης χωρίς RF/αναφορές, και η μελλοντική διαβίβαση myDATA θα μπορούσε να το ξεχάσει.
 *
 * Στατικός έλεγχος (όπως `contact-writer-performer-stamp`): σαρώνει το `src/`, κρίνει **χωρίς σχόλια**, και
 * αποδεικνύει ότι ο ίδιος ο ανιχνευτής πιάνει τη μορφή που ψάχνει (αλλιώς πράσινο = «δεν κοίταξα»).
 */

import fs from 'fs';
import path from 'path';

import { IMMUTABLE_STATUSES } from '../invoice-schemas';

const SRC = path.resolve(__dirname, '../../../../..');
const FREEZE_CALL = /\bfreezeIssuerSnapshot\(/;
const statuses = [...IMMUTABLE_STATUSES].join('|');
/** `mydata: { …, status: 'sent' }` — η κατάσταση γράφεται μέσα στο αντικείμενο `mydata`. */
const IMMUTABLE_MYDATA_WRITE = new RegExp(`mydata\\s*:\\s*\\{[^}]*status\\s*:\\s*'(?:${statuses})'`);
/** `'mydata.status': 'sent'` — γραφή διαδρομής πεδίου. */
const IMMUTABLE_FIELD_PATH_WRITE = new RegExp(`['"]mydata\\.status['"]\\s*:\\s*'(?:${statuses})'`);

const stripComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules' || entry.name === 'testing') continue;
      sourceFiles(full, out);
    } else if (/\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const writesImmutableStatus = (text: string): boolean =>
  IMMUTABLE_MYDATA_WRITE.test(text) || IMMUTABLE_FIELD_PATH_WRITE.test(text);

describe('ADR-963 §4.4 — κάθε μετάβαση σε αμετάβλητη κατάσταση παγώνει τις οδηγίες πληρωμής', () => {
  it('ο ανιχνευτής πιάνει και τις δύο μορφές γραφής (αυτοέλεγχος)', () => {
    expect(writesImmutableStatus("update({ mydata: { ...m, status: 'sent' } })")).toBe(true);
    expect(writesImmutableStatus("update({ 'mydata.status': 'accepted' })")).toBe(true);
    expect(writesImmutableStatus("update({ mydata: { status: 'draft' } })")).toBe(false);
  });

  it('κάθε αρχείο που γράφει `mydata` σε IMMUTABLE_STATUSES καλεί το `freezeIssuerSnapshot`', () => {
    const offenders = sourceFiles(SRC)
      .map((file) => ({ file, text: stripComments(fs.readFileSync(file, 'utf8')) }))
      .filter(({ text }) => writesImmutableStatus(text) && !FREEZE_CALL.test(text))
      .map(({ file }) => path.relative(SRC, file).replace(/\\/g, '/'));
    expect(offenders).toEqual([]);
  });

  it('υπάρχει τουλάχιστον ένας τέτοιος γραφέας (η άγκυρα δεν σαρώνει κενό)', () => {
    const writers = sourceFiles(SRC).filter((file) => writesImmutableStatus(stripComments(fs.readFileSync(file, 'utf8'))));
    expect(writers.length).toBeGreaterThan(0);
  });
});
