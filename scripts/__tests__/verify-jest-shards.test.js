/**
 * @jest-environment node
 *
 * # ΑΓΚΥΡΕΣ — η ετυμηγορία των κομματιών (ADR-783 §7.1)
 *
 * Η στατική απόδειξη (CHECK 3.54, ομάδα Σ του `check-anchor-execution.test.js`) λέει ότι η ένωση
 * **μπορεί** να είναι το σύνολο. Αυτές λένε ότι, όταν δεν **είναι** στην εκτέλεση, η ετυμηγορία
 * κοκκινίζει — **με όνομα**. Κάθε Ε αφαιρεί ΕΝΑ γεγονός από μια πλήρη, πράσινη εκτέλεση.
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { executedFilesOf, judgeShards, parseArgs, readShards, shardFileName } = require('../verify-jest-shards');

const EXPECTED = ['t/a.rules.test.ts', 't/b.rules.test.ts', 't/c.rules.test.ts'];

/** Πλήρης, πράσινη εκτέλεση σε 2 κομμάτια — η βάση κάθε μετάλλαξης. */
const green = () => ({
  expected: [...EXPECTED],
  total: 2,
  missing: [],
  shards: [
    { index: 1, executed: ['t/a.rules.test.ts', 't/b.rules.test.ts'], failed: [] },
    { index: 2, executed: ['t/c.rules.test.ts'], failed: [] },
  ],
});

const kinds = (verdict) => verdict.problems.map((problem) => problem.kind);

describe('Ε — η ετυμηγορία ως καθαρή συνάρτηση', () => {
  it('Ε0 βάση: ένωση = παρονομαστής, καμία αποτυχία ⇒ πράσινο', () => {
    expect(judgeShards(green())).toEqual({ ok: true, executed: 3, expected: 3, problems: [] });
  });

  it('Ε1 ακυρωμένο κομμάτι (λείπει το JSON) ⇒ missing-shard ΚΑΙ unexecuted για ό,τι έτρεχε', () => {
    const input = green();
    input.missing = [2];
    input.shards = input.shards.filter((shard) => shard.index !== 2);
    const verdict = judgeShards(input);
    expect(verdict.ok).toBe(false);
    expect(kinds(verdict)).toEqual(['missing-shard', 'unexecuted']);
  });

  it('Ε2 αρχείο σε ΔΥΟ κομμάτια — το πλήθος θα έβγαινε «σωστό», η ταυτότητα όχι', () => {
    const input = green();
    input.shards[1].executed = ['t/a.rules.test.ts'];
    expect(kinds(judgeShards(input))).toEqual(['unexecuted', 'duplicated']);
  });

  it('Ε3 αρχείο εκτός παρονομαστή ⇒ unexpected', () => {
    const input = green();
    input.shards[1].executed.push('t/stray.rules.test.ts');
    expect(kinds(judgeShards(input))).toEqual(['unexpected']);
  });

  it('Ε4 αποτυχημένη σουίτα ⇒ failed, με το κομμάτι της (ZERO-TOL, καμία baseline)', () => {
    const input = green();
    input.shards[0].failed = ['t/b.rules.test.ts'];
    const verdict = judgeShards(input);
    expect(kinds(verdict)).toEqual(['failed']);
    expect(verdict.problems[0].detail).toContain('κομμάτι 1');
  });
});

describe('Δ — δίσκος και ορίσματα', () => {
  it('Δ1 τα JSON που λείπουν ΟΝΟΜΑΖΟΝΤΑΙ, δεν αγνοούνται', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shards-'));
    fs.writeFileSync(path.join(dir, shardFileName(1)), JSON.stringify({ testResults: [] }));
    fs.writeFileSync(path.join(dir, shardFileName(3)), JSON.stringify({ testResults: [] }));
    const { shards, missing } = readShards(dir, 4);
    expect(shards.map((shard) => shard.index)).toEqual([1, 3]);
    expect(missing).toEqual([2, 4]);
  });

  it('Δ2 διαδρομή εκτός ρίζας μένει απόλυτη ⇒ δεν «ταιριάζει» κατά λάθος στον παρονομαστή', () => {
    const root = path.resolve(os.tmpdir(), 'repo');
    const results = { testResults: [{ name: path.join(root, 't', 'a.rules.test.ts') }, { name: path.resolve(os.tmpdir(), 'elsewhere', 'a.rules.test.ts') }] };
    const [inside, outside] = executedFilesOf(results, root);
    expect(inside).toBe('t/a.rules.test.ts');
    expect(path.isAbsolute(outside)).toBe(true);
  });

  it('Δ3 λείπον ή άκυρο όρισμα ⇒ σφάλμα, ποτέ προεπιλογή', () => {
    expect(() => parseArgs(['--config', 'x.js', '--dir', 'd'])).toThrow();
    expect(() => parseArgs(['--config', 'x.js', '--shards', '0', '--dir', 'd'])).toThrow();
    expect(parseArgs(['--config', 'x.js', '--shards', '4', '--dir', 'd'])).toEqual({ config: 'x.js', shards: 4, dir: 'd' });
  });
});
