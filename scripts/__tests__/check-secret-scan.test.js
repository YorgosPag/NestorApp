/**
 * CHECK 10 — Secret scan: άγκυρες του κριτηρίου «η ΤΙΜΗ κρίνει, όχι μόνο το όνομα».
 *
 * 🔴 Πληρώθηκε 2026-09-11: το `resetPassword: 'action.titles.resetPassword'` (κλειδί i18n,
 * ADR-850) μπλόκαρε ως «hardcoded secret», επειδή το κριτήριο κοίταζε μόνο το όνομα.
 * Οι άγκυρες φυλάνε ΚΑΙ τις δύο πλευρές: το κλειδί περνά, ο κωδικός ΔΕΝ περνά.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { scanFile, isSkippedPath } = require('../check-secret-scan');

let dir;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-scan-')); });
afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); });

function scan(line) {
  const file = path.join(dir, `f${Math.random().toString(36).slice(2)}.ts`);
  fs.writeFileSync(file, `${line}\n`);
  return scanFile(file);
}

describe('CHECK 10 — secret scan', () => {
  test('Σ1 — κλειδί i18n ως τιμή ΔΕΝ είναι μυστικό (το περιστατικό του ADR-850)', () => {
    expect(scan("  resetPassword: 'action.titles.resetPassword',")).toEqual([]);
    expect(scan("  resetPassword: 'action.messages.passwordChanged',")).toEqual([]);
  });

  test('Σ2 — πραγματικός κωδικός ΠΙΑΝΕΤΑΙ, και σε σύνθετο όνομα', () => {
    expect(scan("const password = 'hunter22xyz';")).toHaveLength(1);
    expect(scan("  adminPassword: 'Sup3rS3cret!',")).toHaveLength(1);
  });

  test('Σ3 — τιμή με τελεία που ΔΕΝ είναι διαδρομή αναγνωριστικών ΠΙΑΝΕΤΑΙ', () => {
    expect(scan("  password: 'summer.2024',")).toHaveLength(1);
    expect(scan("  password: 'my secret.pass',")).toHaveLength(1);
  });

  test('Σ4 — τα μοτίβα κλειδιών API δεν επηρεάζονται', () => {
    expect(scan(`const k = "ghp_${'a'.repeat(36)}";`)).toHaveLength(1);
  });
});

/**
 * Κλειδί FCM (legacy server key): το ΑΚΡΙΒΕΣ σχήμα, όχι «μακριά σειρά που αρχίζει με AAAA».
 *
 * 🔴 Πληρώθηκε 2026-12-06: ο κλάδος `AAAA[a-zA-Z0-9_-]{100,}` ΔΕΝ έπιανε κανένα πραγματικό
 * κλειδί (το `:` μετά τους 11 χαρακτήρες κόβει τη σειρά) και έπιανε ΜΟΝΟ base64 δεδομένων που
 * αρχίζει με μηδενικά bytes: γραμματοσειρά (ADR-805), golden εικόνας (ADR-929). Σχήμα:
 * `AAAA` + 7 + `:` + 140 (secrets-patterns-db «FCM Server Key» · GitHub
 * `firebase_cloud_messaging_server_key`). Το base64 δεν περιέχει ποτέ `:`.
 *
 * Τα δείγματα χτίζονται σε χρόνο εκτέλεσης, ποτέ ως literal: αλλιώς θα τα έπιανε ο ίδιος ο σαρωτής.
 */
const fcmKey = (tailLength) =>
  `AAAA${'Bc3dE5f'}:APA91b${'xY7_-kQ2'.repeat(20).slice(0, tailLength - 6)}`;

describe('CHECK 10 — κλειδί FCM: ακριβές σχήμα', () => {
  test('Σ5 — κλειδί πραγματικού σχήματος ΠΙΑΝΕΤΑΙ', () => {
    expect(scan(`const serverKey = "${fcmKey(140)}";`)).toHaveLength(1);
  });

  test('Σ6 — base64 δεδομένων που αρχίζει με μηδενικά bytes ΔΕΝ είναι κλειδί', () => {
    expect(scan(`  "pixels": "AAAA${'AQEBAAAA'.repeat(150)}",`)).toEqual([]);
    // Ακριβώς 4 + 147 χαρακτήρες (= το μήκος του κλειδιού χωρίς το `:`): εδώ φρουρός είναι ΜΟΝΟ το `:`, όχι το lookahead.
    expect(scan(`  "pixels": "AAAA${'AQEBAAAA'.repeat(19).slice(0, 147)}",`)).toEqual([]);
  });

  test('Σ7 — το μήκος της ουράς είναι ακριβές (139 / 141 δεν πιάνονται)', () => {
    expect(scan(`const k = "${fcmKey(139)}";`)).toEqual([]);
    expect(scan(`const k = "${fcmKey(141)}";`)).toEqual([]);
  });

  test('Σ8 — η γραμματοσειρά δεν εξαιρείται πια ολόκληρη, και είναι καθαρή', () => {
    const rel = 'src/services/gantt-export/roboto-bold-font-data.ts';
    expect(isSkippedPath(rel)).toBe(false);
    expect(scanFile(path.join(__dirname, '..', '..', rel))).toEqual([]);
  });
});
