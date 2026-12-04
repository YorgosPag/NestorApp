/**
 * CHECK 3.22 — κατάρρευση knip ≠ εύρημα νεκρού κώδικα (2026-12-04, ADR-598).
 * Συνθετικό «knip» (node script) μέσα από την ΙΔΙΑ διαδρομή spawn του `readUnusedFiles`:
 * αν το stderr ξαναγίνει `ignore`, ή αν η κατάρρευση ξαναπάρει exit 1, κοκκινίζει.
 */
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  readUnusedFiles, knipFailureReport, KnipCrashError, KNIP_CRASH_EXIT, STDERR_TAIL_LINES,
} = require('../lib/knip/file-scope');

let dir;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-knip-')); });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

function fakeKnip(name, body) {
  const file = path.join(dir, `${name}.js`);
  fs.writeFileSync(file, body, 'utf8');
  return { command: process.execPath, args: [file], shell: false };
}

function crashOf(invocation) {
  try {
    readUnusedFiles(dir, { invocation });
  } catch (error) {
    return error;
  }
  throw new Error('αναμενόταν κατάρρευση');
}

describe('readUnusedFiles — κατάρρευση knip (CHECK 3.22)', () => {
  it('κρατά exit status και ουρά stderr όταν δεν υπάρχει JSON', () => {
    const error = crashOf(fakeKnip('oom', [
      "process.stdout.write('npm info using npm@10\\n');",
      "process.stderr.write('<--- Last few GCs --->\\nFATAL ERROR: Reached heap limit\\n');",
      'process.exit(134);',
    ].join('\n')));
    expect(error).toBeInstanceOf(KnipCrashError);
    expect(error.status).toBe(134);
    expect(error.stderrTail).toEqual(['<--- Last few GCs --->', 'FATAL ERROR: Reached heap limit']);
  });

  it('κόβει την ουρά στις τελευταίες STDERR_TAIL_LINES μη κενές γραμμές', () => {
    const error = crashOf(fakeKnip('long', [
      'for (let i = 1; i <= 100; i++) process.stderr.write(`line ${i}\\n\\n`);',
      'process.exit(1);',
    ].join('\n')));
    expect(error.stderrTail).toHaveLength(STDERR_TAIL_LINES);
    expect(error.stderrTail[STDERR_TAIL_LINES - 1]).toBe('line 100');
  });

  it('έγκυρο JSON (με πρόθεμα npm info) ⇒ λίστα αρχείων, όχι κατάρρευση', () => {
    const report = { issues: [{ file: 'src/b.ts', files: [{ name: 'src/b.ts' }] }, { file: 'src/a.ts', files: [] }] };
    const files = readUnusedFiles(dir, { invocation: fakeKnip('ok', [
      "process.stdout.write('npm info using npm@10\\n');",
      `process.stdout.write(${JSON.stringify(JSON.stringify(report))});`,
    ].join('\n')) });
    expect(files).toEqual(['src/b.ts']);
  });
});

describe('knipFailureReport — «καμία ετυμηγορία» ≠ «εύρημα»', () => {
  it('κατάρρευση ⇒ KNIP_CRASH_EXIT (2), ποτέ 0 ή 1, με την ουρά στο μήνυμα', () => {
    const { exitCode, lines } = knipFailureReport(new KnipCrashError({ status: null, signal: 'SIGKILL', stderrTail: ['killed'] }));
    expect(KNIP_CRASH_EXIT).toBe(2);
    expect(exitCode).toBe(2);
    expect(lines.join('\n')).toContain('ΚΑΜΙΑ ετυμηγορία');
    expect(lines.join('\n')).toContain('SIGKILL');
    expect(lines.join('\n')).toContain('│ killed');
    expect(lines.join('\n')).not.toMatch(/new dead code/i);
  });

  it('κενό stderr λέγεται ρητά, όχι σιωπηλά', () => {
    const { lines } = knipFailureReport(new KnipCrashError({ status: 1, signal: null, stderrTail: [] }));
    expect(lines.join('\n')).toContain('(κενό stderr)');
  });

  it('άλλο σφάλμα ⇒ exit 1, όπως πριν', () => {
    expect(knipFailureReport(new Error('baseline χαλασμένη')).exitCode).toBe(1);
  });
});
