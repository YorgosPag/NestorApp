#!/usr/bin/env node
'use strict';

/**
 * =============================================================================
 * ADR-783 §7.1 — Η ΕΤΥΜΗΓΟΡΙΑ ΤΩΝ ΚΟΜΜΑΤΙΩΝ: η ένωση τους ΕΙΝΑΙ ο παρονομαστής;
 * =============================================================================
 *
 * Το μοίρασμα (`jest --shard=i/N`) απορρίφθηκε αρχικά από το ADR-783 §7 για **σωστό** λόγο:
 * σπάει τον παρονομαστή του §5.2 σε N κομμάτια, και ένα κομμάτι που ακυρώθηκε, κράσαρε ή
 * δεν ξεκίνησε ποτέ θα διαβαζόταν «όλα πέρασαν». Το Bazel απαντά μόνο ότι κάθε κομμάτι
 * **αποδέχτηκε** το συμβόλαιο (`TEST_SHARD_STATUS_FILE`) — όχι ότι η **ένωση** είναι το σύνολο.
 *
 * Εδώ η ερώτηση γίνεται **κατά ταυτότητα**, με δύο αποδείξεις που δεν υποκαθιστούν η μία την άλλη:
 *   · **στατική** — το CHECK 3.54 δέχεται `--shard` ΜΟΝΟ όταν το matrix είναι ακριβώς `[1..N]`
 *     και υπάρχει αυτή η ετυμηγορία με `if: always()` (`scripts/lib/anchor-execution/census.js`)·
 *   · **χρόνου εκτέλεσης** — αυτό το script: η ένωση των αρχείων που **εκτελέστηκαν** συγκρίνεται
 *     με τη λίστα που **οφείλει** να τρέξει το config, κατά την απογραφή του CHECK 3.47.
 *
 * ## Κόκκινο όταν (καθένα με όνομα — ποτέ ένα σκέτο «απέτυχε»)
 *   `missing-shard`   — λείπει το JSON ενός κομματιού (ακυρώθηκε · crash · OOM · δεν ξεκίνησε)
 *   `unexecuted`      — αρχείο του παρονομαστή που κανένα κομμάτι δεν έτρεξε
 *   `duplicated`      — αρχείο που έτρεξε σε δύο κομμάτια (το πλήθος θα έβγαινε «σωστό»)
 *   `unexpected`      — εκτελέστηκε αρχείο εκτός παρονομαστή (ή εκτός ρίζας)
 *   `failed`          — σουίτα που απέτυχε (ZERO-TOL: καμία baseline, όπως πριν το μοίρασμα)
 *
 * Χρήση: `node scripts/verify-jest-shards.js --config <jest config> --shards <N> --dir <φάκελος>`
 * Ο φάκελος περιέχει `shard-1.json … shard-N.json` (έξοδος `--json --outputFile`).
 *
 * @module scripts/verify-jest-shards
 */

const fs = require('node:fs');
const path = require('node:path');

const { expectedFilesFor } = require('./lib/jest-partition/census');
const { failedFilesOf } = require('./run-jest-suite');

/** Το όνομα του JSON του κομματιού `index` — το ΙΔΙΟ μοτίβο γράφει το workflow. */
const shardFileName = (index) => `shard-${index}.json`;

/** `--config x --shards 4 --dir d` ⇒ αντικείμενο· λείπον ή άκυρο όρισμα ⇒ `throw` με όνομα. */
function parseArgs(argv) {
  const value = (flag) => {
    const index = argv.indexOf(flag);
    return index === -1 ? undefined : argv[index + 1];
  };
  const config = value('--config');
  const shards = Number(value('--shards'));
  const dir = value('--dir');
  if (!config || !dir || !Number.isInteger(shards) || shards < 1) {
    throw new Error('χρήση: --config <jest config> --shards <N ≥ 1> --dir <φάκελος με shard-i.json>');
  }
  return { config, shards, dir };
}

/** Τα JSON των κομματιών: όσα υπάρχουν διαβάζονται, όσα λείπουν **ονομάζονται**. */
function readShards(dir, total) {
  const shards = [];
  const missing = [];
  for (let index = 1; index <= total; index += 1) {
    const file = path.join(dir, shardFileName(index));
    if (fs.existsSync(file)) shards.push({ index, results: JSON.parse(fs.readFileSync(file, 'utf8')) });
    else missing.push(index);
  }
  return { shards, missing };
}

/** Τα αρχεία που εκτέλεσε ένα κομμάτι, σχετικά με τη ρίζα· εκτός ρίζας ⇒ μένουν απόλυτα (άρα `unexpected`). */
function executedFilesOf(results, projectRoot) {
  return (results.testResults || []).map((suite) => {
    const relative = path.relative(projectRoot, suite.name);
    return relative.startsWith('..') || path.isAbsolute(relative) ? suite.name : relative.replace(/\\/g, '/');
  });
}

/**
 * Η κρίση — **καθαρή** συνάρτηση, χωρίς δίσκο, ώστε οι άγκυρες μετάλλαξης να την εκτελούν απευθείας.
 * @param {{expected:string[], total:number, missing:number[], shards:{index:number, executed:string[], failed:string[]}[]}} input
 */
function judgeShards({ expected, total, missing, shards }) {
  const runs = new Map();
  for (const shard of shards) {
    for (const file of shard.executed) runs.set(file, [...(runs.get(file) || []), shard.index]);
  }
  const wanted = new Set(expected);
  const problems = [
    ...missing.map((index) => ({ kind: 'missing-shard', detail: `${index}/${total}` })),
    ...expected.filter((file) => !runs.has(file)).map((file) => ({ kind: 'unexecuted', detail: file })),
    ...[...runs].filter(([, at]) => at.length > 1).map(([file, at]) => ({ kind: 'duplicated', detail: `${file} (κομμάτια ${at.join(', ')})` })),
    ...[...runs.keys()].filter((file) => !wanted.has(file)).map((file) => ({ kind: 'unexpected', detail: file })),
    ...shards.flatMap((shard) => shard.failed.map((file) => ({ kind: 'failed', detail: `${file} (κομμάτι ${shard.index})` }))),
  ];
  return { ok: problems.length === 0, executed: runs.size, expected: expected.length, problems };
}

/** Πίνακας ανά κομμάτι + ετυμηγορία, για το `$GITHUB_STEP_SUMMARY` (αν υπάρχει) και την κονσόλα. */
function report(config, verdict, shards) {
  const lines = [
    `### ${verdict.ok ? '✅' : '❌'} ${config}: ${verdict.executed}/${verdict.expected} αρχεία (ένωση ${shards.length} κομματιών)`,
    '',
    '| Κομμάτι | Αρχεία | Αποτυχίες |',
    '|---|---|---|',
    ...shards.map((shard) => `| ${shard.index} | ${shard.executed.length} | ${shard.failed.length} |`),
    '',
    ...verdict.problems.map((problem) => `- \`${problem.kind}\` — ${problem.detail}`),
  ];
  const text = `${lines.join('\n')}\n`;
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
}

function main(argv = process.argv.slice(2), projectRoot = process.cwd()) {
  const { config, shards: total, dir } = parseArgs(argv);
  const expected = expectedFilesFor(projectRoot, config);
  if (expected.length === 0) {
    throw new Error(`η απογραφή 3.47 δεν δίνει κανένα αρχείο για το «${config}» — παρονομαστής 0 δεν είναι «καθαρό».`);
  }
  const { shards: raw, missing } = readShards(dir, total);
  const shards = raw.map(({ index, results }) => ({
    index,
    executed: executedFilesOf(results, projectRoot),
    failed: failedFilesOf(results, projectRoot),
  }));
  const verdict = judgeShards({ expected, total, missing, shards });
  report(config, verdict, shards);
  return verdict.ok ? 0 : 1;
}

module.exports = { executedFilesOf, judgeShards, main, parseArgs, readShards, shardFileName };

if (require.main === module) {
  try {
    process.exit(main());
  } catch (error) {
    console.error(`❌ [verify-jest-shards] ${error.message}`);
    process.exit(1);
  }
}
