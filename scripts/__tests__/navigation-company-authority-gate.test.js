/**
 * CHECK 3.120 — η πύλη του ενός γραφέα του `navigation_companies` (ADR-801 §2.22).
 *
 * Μ0 = πράσινη στο ΠΡΑΓΜΑΤΙΚΟ δέντρο, ΜΕ παρονομαστή (ο σαρωτής είδε τους κατόχους). Οι υπόλοιπες = κάθε κρίση κοκκινίζει σε
 * δικό της fixture, δίπλα σε δίδυμα που ΔΕΝ πρέπει να κοκκινίσουν (σχόλιο · ορισμός ψευδωνύμου · άλλη συλλογή).
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const { measure, STATES, BLOCKING, REGISTRY_FILE, MCP_ACCESS_CONTROL } = require('../check-navigation-company-authority');

const WRITER = 'src/server/navigation/navigation-company-writer.ts';
const ALIAS_HOME = 'src/services/nav-reader.ts';
const REASON = 'Ο ένας γραφέας: εμβέλεια από τον κριτή, συναλλαγή, ίχνος μετά το commit.';
const MCP_OK = `const WRITE_ALLOWED_COLLECTIONS = new Set([\n  'tasks', // navigation_companies σε σχόλιο δεν μετρά\n]);`;

const registryWith = (over = {}) => ({
  guards: [
    { kind: 'member', name: 'COLLECTIONS.NAVIGATION', owners: { [WRITER]: REASON, [ALIAS_HOME]: REASON } },
    { kind: 'reference', name: 'NAV_ALIAS', owners: { [ALIAS_HOME]: REASON } },
  ],
  ...over,
});

const HEALTHY = {
  [WRITER]: `export const add = (db, id) => db.collection(COLLECTIONS.NAVIGATION).doc(id).create({});`,
  [ALIAS_HOME]: `const NAV_ALIAS = COLLECTIONS.NAVIGATION;\nexport const read = (db) => db.collection(NAV_ALIAS).get();`,
  'src/server/other.ts': `// COLLECTIONS.NAVIGATION · NAV_ALIAS — σχόλιο, όχι χρήση
export const other = (db) => db.collection(COLLECTIONS.NAVIGATION_SETTINGS);`,
  [MCP_ACCESS_CONTROL]: MCP_OK,
};

function worldWith(files, registry) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-3-120-'));
  const codeFiles = Object.entries({ ...HEALTHY, ...files })
    .filter(([, text]) => text !== null)
    .map(([rel, text]) => {
      const abs = path.join(root, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, text);
      return abs;
    })
    .filter((abs) => abs.includes(`${path.sep}src${path.sep}`));
  fs.writeFileSync(path.join(root, REGISTRY_FILE), JSON.stringify(registry));
  return { root, codeFiles };
}

const blockers = (result) => result.findings.filter((finding) => BLOCKING.includes(finding.state));
const measured = (files, registry = registryWith()) => measure({ ...worldWith(files, registry), registry });

describe('CHECK 3.120', () => {
  it('Μ0: πράσινη στο πραγματικό δέντρο — και ο σαρωτής ΕΙΔΕ τον γραφέα και τους αναγνώστες', () => {
    const result = measure({});
    expect(blockers(result)).toEqual([]);
    const owners = result.findings.filter((finding) => finding.state === STATES.OWNER).map((finding) => finding.file);
    expect(owners).toEqual(expect.arrayContaining([
      WRITER,
      'src/app/api/projects/bootstrap/bootstrap-queries.ts',
      'src/services/navigation-companies.service.ts',
    ]));
  });

  it('υγιής κόσμος: οι κάτοχοι μετρούνται, σχόλιο · ορισμός ψευδωνύμου · άλλη συλλογή δεν είναι χρήση', () => {
    const result = measured({});
    expect(blockers(result)).toEqual([]);
    expect(result.tally[STATES.OWNER]).toBe(3);
  });

  it('Μ1: εγγραφή στη συλλογή έξω από τον γραφέα (η αυτόματη καταχώριση της δημιουργίας έργου, όπως ήταν)', () => {
    const rogue = `export const r = (db) => db.collection(COLLECTIONS.NAVIGATION).doc('x').set({ contactId: 'c' });`;
    const result = measured({ 'src/app/api/projects/list/rogue.handler.ts': rogue });
    expect(blockers(result)).toEqual([
      expect.objectContaining({ state: STATES.OUTSIDE, file: 'src/app/api/projects/list/rogue.handler.ts', line: 1 }),
    ]);
  });

  it('Μ2: το ψευδώνυμο δεν είναι παράκαμψη — χρήση του έξω από τον κάτοχό του', () => {
    const result = measured({ 'src/server/rogue.ts': `export const r = (db) => db.collection(NAV_ALIAS).doc('x').delete();` });
    expect(blockers(result).map((finding) => finding.state)).toEqual([STATES.OUTSIDE]);
  });

  it('Μ3: δηλωμένος κάτοχος που δεν αγγίζει πια τη συλλογή', () => {
    const result = measured({ [WRITER]: `export const add = () => null;` });
    expect(blockers(result)).toEqual([expect.objectContaining({ state: STATES.SILENT_DECLARATION, file: WRITER })]);
  });

  it('Μ4: δήλωση χωρίς λόγο · δηλωμένο αρχείο που δεν υπάρχει', () => {
    const noReason = registryWith({ guards: [{ kind: 'member', name: 'COLLECTIONS.NAVIGATION', owners: { [WRITER]: 'γιατί' } }] });
    expect(blockers(measured({ [ALIAS_HOME]: null }, noReason)).map((finding) => finding.state)).toEqual([STATES.NO_REASON]);
    const gone = registryWith({ guards: [{ kind: 'member', name: 'COLLECTIONS.NAVIGATION', owners: { 'src/gone.ts': REASON } }] });
    expect(blockers(measured({}, gone)).map((finding) => finding.state)).toContain(STATES.SOURCE_DRIFT);
  });

  it('Μ5: `navigation_companies` στη λίστα απευθείας εγγραφής του MCP', () => {
    const rogue = `const WRITE_ALLOWED_COLLECTIONS = new Set([\n  'tasks',\n  'navigation_companies',\n]);`;
    expect(blockers(measured({ [MCP_ACCESS_CONTROL]: rogue })))
      .toEqual([expect.objectContaining({ state: STATES.OUTSIDE, file: MCP_ACCESS_CONTROL })]);
  });

  it('Μ6: χωρίς λίστα MCP η πύλη ΑΡΝΕΙΤΑΙ — δεν λέει «καθαρό» στα τυφλά', () => {
    expect(blockers(measured({ [MCP_ACCESS_CONTROL]: 'export const nothing = 1;' })).map((finding) => finding.state))
      .toEqual([STATES.SOURCE_DRIFT]);
  });

  it('Μ7: το ΠΡΑΓΜΑΤΙΚΟ μητρώο φρουρεί τη συλλογή ΚΑΙ τα δύο ψευδώνυμα', () => {
    const real = JSON.parse(fs.readFileSync(path.join(process.cwd(), REGISTRY_FILE), 'utf8'));
    const rogue = {
      'src/server/rogue.ts': [
        `export const a = (db) => db.collection(COLLECTIONS.NAVIGATION).doc('x').set({});`,
        `export const b = (db) => db.collection(NAVIGATION_COLLECTION).doc('y').delete();`,
        `export const c = (db) => setDoc(doc(db, NAVIGATION_COMPANIES_COLLECTION, 'z'), {});`,
      ].join('\n'),
    };
    const outside = measure({ ...worldWith(rogue, real), registry: real }).findings
      .filter((finding) => finding.state === STATES.OUTSIDE && finding.file === 'src/server/rogue.ts');
    expect(outside.map((finding) => finding.line)).toEqual([1, 2, 3]);
  });
});
