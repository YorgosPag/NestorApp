/**
 * Το περιβάλλον εκτέλεσης του knip — ΕΝΑ σημείο (`scripts/lib/knip/env.js`, 2026-12-08).
 *
 * Κ1  Windows ⇒ `KNIP_DISABLE_RAW_TRANSFER=1` (το 6 GiB `ArrayBuffer` του oxc-parser χρεώνεται
 *     στο όριο δέσμευσης και αποτυγχάνει υπό πίεση — https://knip.dev/reference/known-issues).
 * Κ2  Linux/macOS ⇒ η γρήγορη διαδρομή μένει (καμία μεταβλητή).
 * Κ3  Ρητή τιμή του ανθρώπου κερδίζει· το `process.env` του γονέα δεν μεταλλάσσεται.
 * Κ4  Το `readUnusedFiles` (CHECK 3.22) **παραδίδει** το περιβάλλον στο παιδί — εκτελείται, όχι grep.
 * Κ5  Κάθε spawn του knip στα `scripts/**` περνά `env: knipEnv()` — νέο spawn χωρίς αυτό κοκκινίζει.
 * Κ6  Το εγκατεστημένο knip **αναγνωρίζει** τη μεταβλητή (≥ 6.20.0) — υποβάθμιση ⇒ κόκκινο, όχι σιωπηλή αναποτελεσματικότητα.
 * Κ7  Το εγκατεστημένο knip **ΔΕΝ** εξαρτάται από `globster` (knip ≥ 6.50.0): στα Windows το globster 1.0.1 επιστρέφει
 *     0 αρχεία για ΚΑΘΕ μοτίβο που ξεκινά με διπλό αστερίσκο και κάθετο ⇒ τα jest tests παύουν να είναι σημεία εισόδου ⇒ 43 ψευδώς «νεκρά»
 *     αρχεία (μετρημένο 2026-12-08). Όταν διορθωθεί upstream: αναβάθμιση + επαλήθευση ότι το knip βρίσκει ΜΟΝΟ τη baseline.
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { knipEnv, DISABLE_RAW_TRANSFER_VAR } = require('../lib/knip/env');
const { readUnusedFiles } = require('../lib/knip/file-scope');

const ROOT = path.resolve(__dirname, '..', '..');
const SCRIPTS = path.join(ROOT, 'scripts');

describe('knipEnv — Κ1-Κ3', () => {
  it('Κ1: στα Windows κλείνει το raw transfer', () => {
    expect(knipEnv({ platform: 'win32', baseEnv: { PATH: 'x' } })).toEqual({ PATH: 'x', [DISABLE_RAW_TRANSFER_VAR]: '1' });
  });

  it.each(['linux', 'darwin'])('Κ2: στο %s η γρήγορη διαδρομή μένει', (platform) => {
    expect(knipEnv({ platform, baseEnv: { PATH: 'x' } })).toEqual({ PATH: 'x' });
  });

  it('Κ3: ρητή τιμή κερδίζει και ο γονέας δεν μεταλλάσσεται', () => {
    const baseEnv = { [DISABLE_RAW_TRANSFER_VAR]: '0' };
    expect(knipEnv({ platform: 'win32', baseEnv })[DISABLE_RAW_TRANSFER_VAR]).toBe('0');
    const parent = { PATH: 'x' };
    knipEnv({ platform: 'win32', baseEnv: parent });
    expect(parent).toEqual({ PATH: 'x' });
  });
});

describe('readUnusedFiles — Κ4', () => {
  let dir;
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-env-')); });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('το παιδί βλέπει το περιβάλλον του knipEnv', () => {
    const file = path.join(dir, 'echo-env.js');
    fs.writeFileSync(file, [
      `const v = process.env.${DISABLE_RAW_TRANSFER_VAR} ?? 'unset';`,
      "process.stdout.write(JSON.stringify({ issues: [{ file: 'env=' + v, files: [{}] }] }));",
    ].join('\n'), 'utf8');
    const invocation = { command: process.execPath, args: [file], shell: false };
    expect(readUnusedFiles(dir, { invocation, env: knipEnv({ platform: 'win32', baseEnv: {} }) })).toEqual(['env=1']);
    expect(readUnusedFiles(dir, { invocation, env: knipEnv({ platform: 'linux', baseEnv: {} }) })).toEqual(['env=unset']);
  });
});

describe('Κ5 — κάθε spawn του knip περνά από το knipEnv', () => {
  function jsFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === '__tests__' || entry.name === 'node_modules' ? [] : jsFiles(full);
      return entry.name.endsWith('.js') ? [full] : [];
    });
  }

  // Ένα spawnSync/execSync/execFileSync/spawn που ονομάζει το knip στα ορίσματά του, μέχρι το τέλος της κλήσης.
  const SPAWN_KNIP = /\b(?:spawnSync|spawn|execSync|execFileSync)\(\s*'npx'\s*,\s*\[\s*'knip'[\s\S]*?\}\s*\)/g;

  it('όλα τα spawn ζητούν `env: knipEnv()`, και τα γνωστά υπάρχουν', () => {
    const offenders = [];
    const users = [];
    for (const file of jsFiles(SCRIPTS)) {
      const source = fs.readFileSync(file, 'utf8');
      const rel = path.relative(ROOT, file).replace(/\\/g, '/');
      for (const call of source.match(SPAWN_KNIP) ?? []) {
        users.push(rel);
        if (!/\benv:\s*knipEnv\(\)/.test(call)) offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
    // Δεν επιτρέπεται να «περνά» επειδή ο σαρωτής δεν βρήκε τίποτα.
    expect(users.sort()).toEqual(['scripts/check-knip-deps-ratchet.js', 'scripts/delete-deadcode.js']);
    expect(fs.readFileSync(path.join(SCRIPTS, 'lib', 'knip', 'file-scope.js'), 'utf8')).toMatch(/env = knipEnv\(\)[\s\S]*spawnSync\([\s\S]*?\benv,/);
  });
});

describe('Κ6 — το εγκατεστημένο knip αναγνωρίζει τη μεταβλητή', () => {
  it(`το dist του knip διαβάζει το ${DISABLE_RAW_TRANSFER_VAR}`, () => {
    const dist = path.join(ROOT, 'node_modules', 'knip', 'dist', 'typescript', 'ast-nodes.js');
    expect(fs.readFileSync(dist, 'utf8')).toContain(`process.env.${DISABLE_RAW_TRANSFER_VAR}`);
  });
});

describe('Κ7 — όχι knip με globster (σφάλμα `**/` στα Windows)', () => {
  it('το εγκατεστημένο knip δεν δηλώνει εξάρτηση globster', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', 'knip', 'package.json'), 'utf8'));
    expect(Object.keys(manifest.dependencies ?? {})).not.toContain('globster');
  });
});
