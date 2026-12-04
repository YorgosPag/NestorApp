/**
 * CHECK 3.69 / ADR-805 · ADR-957 §3.19 — ΟΙ ΑΓΚΥΡΕΣ ΤΟΥ ΕΙΔΟΥΣ `music`.
 *
 * ⚠️ Οι μεταλλάξεις γίνονται στις **ΕΙΣΟΔΟΥΣ** (συνθετικά bytes / συνθετικό μητρώο), όχι στην
 * πύλη: μια πύλη που κρίνει **περιεχόμενο** πρέπει να αποδείξει ότι ξεχωρίζει περιεχόμενο. Η
 * πολιτική αδειών είναι η **ΠΡΑΓΜΑΤΙΚΗ** — δεύτερη λίστα εδώ θα δοκίμαζε κάτι που δεν τρέχει.
 *
 * Η είσοδος είναι ψεύτικη αλλά με το **ίδιο συμβόλαιο** με το `gate-input` (`tracked` · `read` ·
 * `readBytes` · `exists`), ώστε να ασκείται η **πραγματική** διαδρομή ανάγνωσης της μηχανής.
 */

'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const M = require('../lib/music-assets/assets');
const LP = require('../lib/license-policy/policy');

const REPO_ROOT = path.join(__dirname, '..', '..');
const REAL_POLICY = (() => {
  const raw = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, LP.POLICY_FILE_NAME), 'utf8'));
  const compiled = LP.compilePolicy(raw);
  if (!compiled.ok) throw new Error(compiled.error);
  return compiled.policy;
})();

const TRACK = 'public/audio/music/calm-piano.mp3';
/** Ένα «MP3»: κεφαλίδα ID3 + σταθερό σώμα. Η πύλη δεν αποκωδικοποιεί — κρίνει μορφή και αποτύπωμα. */
const MP3 = Buffer.concat([Buffer.from('ID3\x04\x00\x00', 'latin1'), Buffer.alloc(2048, 7)]);
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** Η «πηγή» από την οποία παράχθηκε το παράγωγο — ΑΛΛΑ bytes, άρα άλλο αποτύπωμα. */
const SOURCE = Buffer.concat([Buffer.from('fLaC', 'latin1'), Buffer.alloc(4096, 3)]);
const RECIPE = Object.freeze({
  tool: 'Windows Media Foundation AAC',
  windowsBuild: '10.0.19045',
  script: 'scripts/transcode-music-m4a.ps1',
  args: ['-Bitrate', '128000'],
});

const entryFor = (buf, over = {}) => ({
  id: 'calm-piano',
  title: 'Calm Piano',
  artist: 'Some Composer',
  performer: 'Some Pianist',
  credit: 'Some Label',
  sourceUrl: 'https://example.org/track/calm-piano',
  spdx: 'CC0-1.0',
  licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  licenseText: '{{CC0}}',
  licenseTextRendered: 'Calm Piano by Some Pianist is licensed under a CC0 1.0 Universal License.',
  checkedOn: '2026-12-04',
  sourceSha256: sha256(SOURCE),
  sourceBytes: SOURCE.length,
  transcode: { ...RECIPE, args: [...RECIPE.args] },
  sha256: sha256(buf),
  bytes: buf.length,
  durationSec: 152.4,
  sampleRate: 44100,
  contentIdRisk: 'none-known',
  curated: false,
  ...over,
});

/** Ψεύτικη είσοδος πάνω σε χάρτη αρχείων· `onDiskOnly` = υπάρχει στον δίσκο αλλά όχι στο ευρετήριο. */
function fakeInput(filesMap, { onDiskOnly = [] } = {}) {
  const tracked = Object.keys(filesMap).sort();
  return {
    tracked: () => tracked,
    readBytes: (rel) => (rel in filesMap ? Buffer.from(filesMap[rel]) : null),
    read: (rel) => (rel in filesMap ? Buffer.from(filesMap[rel]).toString('utf8') : null),
    exists: (rel) => rel in filesMap || onDiskOnly.includes(rel),
  };
}

/** Ο συνθετικός κόσμος: μητρώο + αρχεία, πραγματική πολιτική, πραγματική ανάγνωση της μηχανής. */
function world({ files = { [TRACK]: MP3 }, registry, onDiskOnly } = {}) {
  const reg = registry ?? { [TRACK]: entryFor(MP3) };
  const input = fakeInput({ ...files, [M.REGISTRY_FILE]: JSON.stringify({ assets: reg }) }, { onDiskOnly });
  return M.judge(M.takeInventory(REPO_ROOT, { policy: REAL_POLICY }, input));
}

const stateOf = (verdict, id) => verdict.rows.find((r) => r.id === id)?.state;

describe('CHECK 3.69 — είδος music: η απόδειξη άδειας καρφωμένη στα bytes', () => {
  test('Μ0: πλήρης απόδειξη + ίδια bytes + CC0 ⇒ declared-allowed, κλειστή λογιστική', () => {
    const v = world();
    expect(v.rows).toEqual([expect.objectContaining({ state: M.STATES.DECLARED_ALLOWED, id: TRACK })]);
    expect(v.rows[0].detail).toMatch(/^CC0-1\.0 · Some Composer — Calm Piano \(Some Pianist\) · /);
    expect(Object.values(v.tally).reduce((a, b) => a + b, 0)).toBe(v.rows.length);
  });

  test('Μ1: ΕΝΑ αλλαγμένο byte ⇒ content-drift (η απόδειξη δεν αφορά πια αυτά τα bytes)', () => {
    const mutated = Buffer.from(MP3);
    mutated[mutated.length - 1] ^= 0xff;
    const v = world({ files: { [TRACK]: mutated } });
    expect(stateOf(v, TRACK)).toBe(M.STATES.CONTENT_DRIFT);
  });

  test('Μ1β: ίδιο sha256 στο μητρώο αλλά άλλο μέγεθος ⇒ content-drift', () => {
    const v = world({ registry: { [TRACK]: entryFor(MP3, { bytes: MP3.length + 1 }) } });
    expect(stateOf(v, TRACK)).toBe(M.STATES.CONTENT_DRIFT);
  });

  test.each(Object.keys(M.PROOF_FIELDS))('Μ2: λείπει το «%s» ⇒ proof-incomplete που το ΟΝΟΜΑΖΕΙ', (field) => {
    const entry = entryFor(MP3);
    delete entry[field];
    const v = world({ registry: { [TRACK]: entry } });
    const row = v.rows.find((r) => r.id === TRACK);
    expect(row.state).toBe(M.STATES.PROOF_INCOMPLETE);
    expect(row.detail).toContain(field);
  });

  test.each([
    ['sha256', 'ABC'],
    ['sourceUrl', 'http://example.org/insecure'],
    ['licenseUrl', 'not a url'],
    ['checkedOn', '04/12/2026'],
    ['contentIdRisk', 'unknown'],
    ['curated', 'no'],
    ['bytes', 0],
    ['durationSec', -1],
    ['sampleRate', 44100.5],
    ['licenseText', '   '],
    ['id', 'Calm Piano'],
    ['spdx', 'CC0 1.0'],
    ['performer', ''],
    ['credit', '  '],
    ['licenseTextRendered', ''],
    ['sourceSha256', 'ABC'],
    ['sourceBytes', 0],
    ['transcode', {}],
    ['transcode', { ...RECIPE, args: [] }],
    ['transcode', { ...RECIPE, windowsBuild: 'win10' }],
    ['transcode', { ...RECIPE, script: 'C:/Users/x/scratch/t.ps1' }],
    ['transcode', { ...RECIPE, tool: '' }],
    ['transcode', [RECIPE]],
  ])('Μ3: άκυρη τιμή στο «%s» ⇒ proof-incomplete', (field, value) => {
    const v = world({ registry: { [TRACK]: entryFor(MP3, { [field]: value }) } });
    const row = v.rows.find((r) => r.id === TRACK);
    expect(row.state).toBe(M.STATES.PROOF_INCOMPLETE);
    expect(row.detail).toContain(field);
  });

  test('Μ4: αρχείο ήχου ΟΠΟΥΔΗΠΟΤΕ στο ευρετήριο (όχι μόνο στο public/audio) χωρίς δήλωση ⇒ undeclared-asset', () => {
    const beep = 'src/sounds/notify.wav';
    const wav = Buffer.concat([Buffer.from('RIFF\x00\x00\x00\x00WAVE', 'latin1'), Buffer.alloc(64)]);
    const v = world({ files: { [TRACK]: MP3, [beep]: wav } });
    expect(stateOf(v, beep)).toBe(M.STATES.UNDECLARED_ASSET);
    expect(stateOf(v, TRACK)).toBe(M.STATES.DECLARED_ALLOWED);
  });

  test('Μ5: δήλωση χωρίς αρχείο ⇒ orphan-declaration · αρχείο μόνο στον δίσκο ⇒ declared-not-tracked', () => {
    expect(stateOf(world({ files: {} }), TRACK)).toBe(M.STATES.ORPHAN_DECLARATION);
    expect(stateOf(world({ files: {}, onDiskOnly: [TRACK] }), TRACK)).toBe(M.STATES.DECLARED_NOT_TRACKED);
  });

  test('Μ6: «.mp3» που είναι σελίδα HTML (αποτυχημένη λήψη) ⇒ unreadable-asset, όχι πράσινο', () => {
    const html = Buffer.from('<!DOCTYPE html><html><body>Please sign in</body></html>');
    const v = world({ files: { [TRACK]: html }, registry: { [TRACK]: entryFor(html) } });
    expect(stateOf(v, TRACK)).toBe(M.STATES.UNREADABLE_ASSET);
  });

  test('Μ7: άδεια εκτός πολιτικής ⇒ license-not-allowed (η ΜΙΑ πολιτική, όχι δεύτερη λίστα)', () => {
    const v = world({ registry: { [TRACK]: entryFor(MP3, { spdx: 'GPL-3.0-only' }) } });
    expect(stateOf(v, TRACK)).toBe(M.STATES.LICENSE_NOT_ALLOWED);
  });

  test('Μ8: μη-ηχητικά αρχεία δεν απογράφονται', () => {
    const v = world({ files: { [TRACK]: MP3, 'public/img/a.png': Buffer.from([0x89, 0x50]) } });
    expect(v.rows.map((r) => r.id)).toEqual([TRACK]);
  });

  test('Μ9: proof-incomplete + content-drift είναι ⛔ (ποτέ baseline)· οι εκστρατείες μόνο 🔴', () => {
    expect(M.BLOCKING).toEqual(expect.arrayContaining([M.STATES.PROOF_INCOMPLETE, M.STATES.CONTENT_DRIFT]));
    expect(M.RATCHETED).not.toEqual(expect.arrayContaining([M.STATES.PROOF_INCOMPLETE]));
    expect(M.RATCHETED).not.toEqual(expect.arrayContaining([M.STATES.CONTENT_DRIFT]));
  });

  test('Μ10: το μητρώο που λείπει ⇒ σφάλμα ΜΕ ΟΝΟΜΑ, ποτέ «καμία παραβίαση»', () => {
    const input = fakeInput({ [TRACK]: MP3 });
    expect(() => M.takeInventory(REPO_ROOT, { policy: REAL_POLICY }, input))
      .toThrow(/music-assets\.json λείπει/);
  });

  test('Μ12: transcode null (διανέμεται η ΠΗΓΗ αυτούσια) ⇒ η πηγή ΠΡΕΠΕΙ να είναι τα ίδια bytes', () => {
    const same = { transcode: null, sourceSha256: sha256(MP3), sourceBytes: MP3.length };
    expect(stateOf(world({ registry: { [TRACK]: entryFor(MP3, same) } }), TRACK)).toBe(M.STATES.DECLARED_ALLOWED);

    const v = world({ registry: { [TRACK]: entryFor(MP3, { transcode: null }) } });
    const row = v.rows.find((r) => r.id === TRACK);
    expect(row.state).toBe(M.STATES.PROOF_INCOMPLETE);
    expect(row.detail).toContain('transcode');

    const wrongSize = { ...same, sourceBytes: MP3.length + 1 };
    expect(stateOf(world({ registry: { [TRACK]: entryFor(MP3, wrongSize) } }), TRACK)).toBe(M.STATES.PROOF_INCOMPLETE);
  });

  test('Μ13: το content-drift κρίνει το ΠΑΡΑΓΩΓΟ — η πηγή είναι τεκμήριο, όχι τα bytes που διανέμουμε', () => {
    const otherSource = { sourceSha256: 'f'.repeat(64), sourceBytes: 1 };
    expect(stateOf(world({ registry: { [TRACK]: entryFor(MP3, otherSource) } }), TRACK)).toBe(M.STATES.DECLARED_ALLOWED);
    const declaredAsSource = { sha256: sha256(SOURCE), bytes: SOURCE.length };
    expect(stateOf(world({ registry: { [TRACK]: entryFor(MP3, declaredAsSource) } }), TRACK)).toBe(M.STATES.CONTENT_DRIFT);
  });

  /**
   * 🔑 Η ΚΑΛΩΔΙΩΣΗ (ADR-957 §3.19). Τα ⛔ του είδους είναι διακοσμητικά αν το CLI της 3.69 δεν
   * μετρά το είδος — το Μ1–Μ13 θα έμεναν πράσινα με την πύλη τυφλή στη μουσική.
   */
  test('Μ14: το CLI της 3.69 μετρά το είδος music — και τα ⛔ του φτάνουν στον φρουρό', () => {
    const cli = require('../check-font-assets.js');
    expect(cli.KINDS.map((k) => k.key)).toEqual(['font', 'music']);
    expect(cli.KINDS.find((k) => k.key === 'music').lib).toBe(M);

    const policyText = fs.readFileSync(path.join(REPO_ROOT, LP.POLICY_FILE_NAME), 'utf8');
    const broken = entryFor(MP3);
    delete broken.credit;
    const input = fakeInput({
      [TRACK]: MP3,
      [M.REGISTRY_FILE]: JSON.stringify({ assets: { [TRACK]: broken } }),
      [LP.POLICY_FILE_NAME]: policyText,
    });
    const m = cli.measureKinds(input, cli.KINDS.filter((k) => k.key === 'music'));
    expect(m.blocking).toEqual([expect.objectContaining({ state: M.STATES.PROOF_INCOMPLETE, id: TRACK })]);
    expect(m.violationIds).toEqual([]);
    expect(m.declarations).toEqual([TRACK]);
  });

  /**
   * Δ49 — η μουσική πιστώνεται από το TASL του μητρώου, όχι από αρχείο. Πριν από τη διόρθωση, ένα CC-BY με ΠΛΗΡΕΣ TASL έβγαινε
   * ψευδώς `unattributed`: η μηχανή έψαχνε `entry.attribution`, ένα αρχείο που η μουσική δεν έχει.
   */
  const CC_BY = { spdx: 'CC-BY-4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' };

  test('Μ15: CC-BY με πλήρες TASL ⇒ declared-allowed — η αναφορά παράγεται, δεν ζητείται αρχείο', () => {
    const v = world({ registry: { [TRACK]: entryFor(MP3, CC_BY) } });
    expect(stateOf(v, TRACK)).toBe(M.STATES.DECLARED_ALLOWED);
  });

  test('Μ16: CC-BY χωρίς πηγή ⇒ ΔΕΝ περνά — πιάνεται ως ⛔ proof-incomplete, αυστηρότερα από το unattributed', () => {
    const v = world({ registry: { [TRACK]: entryFor(MP3, { ...CC_BY, sourceUrl: undefined }) } });
    expect(stateOf(v, TRACK)).toBe(M.STATES.PROOF_INCOMPLETE);
  });

  test('Μ17: hasCompleteTasl — κάθε πεδίο TASL χωριστά, με τον ελεγκτή του PROOF_FIELDS', () => {
    expect(M.hasCompleteTasl(entryFor(MP3, CC_BY))).toBe(true);
    for (const field of M.TASL_FIELDS) {
      expect([field, M.hasCompleteTasl(entryFor(MP3, { ...CC_BY, [field]: undefined }))]).toEqual([field, false]);
    }
    expect(M.hasCompleteTasl(entryFor(MP3, { ...CC_BY, sourceUrl: 'http://insecure.example' }))).toBe(false);
  });

  test('Μ18: TASL ⊂ PROOF_FIELDS — αν βγει πεδίο από την απόδειξη, το δίχτυ ΠΡΕΠΕΙ να ξαναδοκιμαστεί', () => {
    for (const field of M.TASL_FIELDS) expect(Object.keys(M.PROOF_FIELDS)).toContain(field);
  });

  test('Μ11: κάθε μορφή που υπόσχεται η απογραφή αναγνωρίζεται από τα bytes της', () => {
    const samples = {
      'a.mp3': Buffer.from([0xff, 0xfb, 0x90, 0x00]),
      'a.ogg': Buffer.from('OggS\x00', 'latin1'),
      'a.flac': Buffer.from('fLaC\x00', 'latin1'),
      'a.m4a': Buffer.from('\x00\x00\x00\x20ftypM4A ', 'latin1'),
      'a.weba': Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
    };
    for (const [rel, buf] of Object.entries(samples)) {
      expect(M.readEvidence(REPO_ROOT, rel, fakeInput({ [rel]: buf }))).toEqual({ sha256: sha256(buf), bytes: buf.length });
    }
  });
});
