/**
 * CHECK 3.107 — **ΤΟ ΣΤΑΤΙΚΟ ΣΚΕΛΟΣ ΤΗΣ ΑΠΟΔΕΙΞΗΣ** (ADR-924 Φ4, §8.11): πόσα ωμά σημεία ανάγνωσης `fs` ζουν σε κάθε
 * αρχείο της κλειστότητας των πυλών που κρίνουν το commit — και ratchet ανά αρχείο, ώστε να μη γεννιούνται νέα.
 *
 * 🔑 Ο ΡΟΛΟΣ ΤΟΥ: η ΑΠΟΔΕΙΞΗ είναι δυναμική (η παγίδα και το κατάστιχο του worker — §8.11) και πιάνει κάθε διαρροή που
 *    ΤΡΕΧΕΙ. Αυτό εδώ κρατά την πόρτα κλειστή σε ό,τι δεν έχει τρέξει ακόμη: ένα νέο `fs.readFileSync` σε βιβλιοθήκη πύλης
 *    μπλοκάρει στο commit που το φέρνει — περάσε την είσοδο, ή δήλωσε γιατί (ποτέ «θα το δει το CI»).
 * ⚠️ Δεν είναι κάθε ωμή ανάγνωση διαρροή: οι κλάδοι «χωρίς είσοδο ⇒ δίσκος» (σουίτες, γεννήτορες) είναι νόμιμοι. Γι' αυτό
 *    ratchet και όχι μηδενική ανοχή — το χρέος μετριέται και μόνο μειώνεται.
 *
 * @module scripts/lib/gate-commit-view/raw-reads
 */

'use strict';

const { importClosure } = require('../ts-import-closure');
const { countFsReadSites, findFsReadSites } = require('./fs-read-sites');

/** Οι ΑΥΘΕΝΤΙΕΣ — εδώ ζει, επίτηδες, η μία ανάγνωση του δίσκου πίσω από την είσοδο. */
const READ_AUTHORITIES = Object.freeze(new Set([
  'scripts/lib/environment-read.js', // περιβάλλον: ρίχνει αν η διαδρομή ανήκει στο commit (ADR-924 §8.13)
  'scripts/lib/gate-trap.js', // «κώδικας που τρέχει» (`readRunningCode` · `isRunningCodeFile`): εξαίρεση (β) του 3.107.md
  'scripts/lib/gate-input.js',
  'scripts/lib/git-index-snapshot.js',
  'scripts/lib/module-graph/scan-config.js',
  'scripts/lib/ts-module-loader.js',
  'scripts/lib/ts-import-closure.js',
]));

/**
 * Πόσα ωμά σημεία ανάγνωσης έχει ένα κείμενο κώδικα: μετρητής AST με ροή δεσμεύσεων του `fs` (`./fs-read-sites`).
 * ❌ ΑΠΟΡΡΙΦΘΗΚΕ (2026-12-06): το regex `readFileSync\s*\(`, που μετρούσε μόνο κλήση με το όνομα και άφηνε με 0 ψευδώνυμα,
 *    DI με προεπιλογή και `(… || require('node:fs').x)(…)`.
 */
const countRawReads = (text, fileName) => countFsReadSites(text, fileName);

/**
 * Η ΕΝΩΣΗ των κλειστοτήτων (μόνο `scripts/*.js`, χωρίς τις αυθεντίες), ταξινομημένη — ο παρονομαστής του ratchet.
 * @param {string[]} scripts τα scripts των πυλών που κρίνουν το commit
 * @param {{has: (rel: string) => boolean, readText: (rel: string) => ?string}} source δίσκος ή όψη commit
 */
function closureFiles(scripts, source) {
  const files = new Set();
  for (const entry of scripts) {
    for (const file of importClosure({ entries: [entry], readText: source.readText, has: source.has })) {
      if (file.startsWith('scripts/') && file.endsWith('.js') && !READ_AUTHORITIES.has(file)) files.add(file);
    }
  }
  return [...files].sort();
}

function countsOf(files, source) {
  const counts = {};
  for (const file of files) {
    const count = countRawReads(source.readText(file) || '', file);
    if (count > 0) counts[file] = count;
  }
  return counts;
}

/** `{ αρχείο: πλήθος }` πάνω στην κλειστότητα — μόνο αρχεία με > 0. */
const measureRawReads = (scripts, source) => countsOf(closureFiles(scripts, source), source);

/**
 * Το ratchet: `grown` = αρχείο με ΠΕΡΙΣΣΟΤΕΡΑ σημεία από τη baseline (ή νέο) ⇒ μπλοκάρει· `shrunk` = λιγότερα ⇒ κλείδωσέ το.
 * @returns {{grown: Array<{file: string, from: number, to: number}>, shrunk: Array<{file: string, from: number, to: number}>}}
 */
function compareRawReads(current, baseline) {
  const grown = [];
  const shrunk = [];
  for (const file of [...new Set([...Object.keys(current), ...Object.keys(baseline)])].sort()) {
    const from = baseline[file] || 0;
    const to = current[file] || 0;
    if (to > from) grown.push({ file, from, to });
    else if (to < from) shrunk.push({ file, from, to });
  }
  return { grown, shrunk };
}

/**
 * Η ΚΡΙΣΗ του ratchet, σε ΕΝΑ σημείο: την καλούν το CLI (`check-gate-commit-view.js`) ΚΑΙ η άγκυρα του ζωντανού δέντρου
 * (`gate-commit-view.test.js` Ζ3). Ratchet που ζει μόνο στο CLI είναι αόρατο σε κάθε jest (ADR-924 §8.14, M13 — η
 * χειρόγραφη λίστα «0 ωμά» δεν είχε το `inventory.js`).
 * `grown[].sites` = `αρχείο:γραμμή` κάθε ωμής ανάγνωσης, ώστε ο αναγνώστης να δει ΑΜΕΣΩΣ αν είναι δική του ή ξένη.
 * @param {Object<string, number>} baseline τα `rawReads` της baseline (`{}` αν δεν έχει οπλιστεί)
 */
function rawReadsVerdict(scripts, source, baseline) {
  const files = closureFiles(scripts, source);
  const current = countsOf(files, source);
  const { grown, shrunk } = compareRawReads(current, baseline);
  const sitesOf = file => findFsReadSites(source.readText(file) || '', file).map(site => `${file}:${site.line}`);
  return { files, current, grown: grown.map(row => ({ ...row, sites: sitesOf(row.file) })), shrunk };
}

module.exports = { READ_AUTHORITIES, countRawReads, closureFiles, measureRawReads, compareRawReads, rawReadsVerdict };
