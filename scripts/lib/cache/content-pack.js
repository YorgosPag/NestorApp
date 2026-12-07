'use strict';
/**
 * =============================================================================
 * ΜΝΗΜΗ ΚΑΤΑ ΠΕΡΙΕΧΟΜΕΝΟ: Η ΜΙΑ «ΣΥΣΚΕΥΑΣΙΑ» ΤΩΝ ΠΥΛΩΝ (ADR-744 §31 · ADR-812 §9)
 * =============================================================================
 *
 * Μεταφέρθηκε αυτούσια από το `i18n-shell-slice/source-cache.js` (2026-12-06) ώστε να τη μοιράζονται
 * πύλες χωρίς διασταυρούμενη εξάρτηση: CHECK 3.34 (γράφος του κελύφους) · CHECK 3.73 (λεξιλόγιο τομέα).
 *
 * 🏆 Το σχήμα της αγοράς: Turborepo/Nx/ESLint `--cache-strategy content`: κλειδί = ΠΕΡΙΕΧΟΜΕΝΟ (git blob sha),
 * ΠΟΤΕ `mtime` (μάθημα CHECK 3.33). Ο χώρος ονομάτων (`namespace`) τον ορίζει ο καταναλωτής και πρέπει να
 * περιέχει ΟΛΑ όσα αλλάζουν το αποτέλεσμα πέρα από το κλειδί: κώδικα που τρέχει, εκδόσεις, config.
 * ⚠️ Καμία αποτυχία της μνήμης δεν είναι σφάλμα: αστοχία ⇒ ο καταναλωτής ξαναϋπολογίζει. Μόνο ταχύτητα, ποτέ ορθότητα.
 *
 * @module scripts/lib/cache/content-pack
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { writeFileAtomic } = require('../fs/atomic-write');
const { readEnvironmentText, listEnvironmentDir, ENVIRONMENT_KINDS } = require('../environment-read');

/** Η μνήμη ζει έξω από το commit και δεν αλλάζει ποτέ το αποτέλεσμα (CHECK 3.107 · ADR-924 §8.13). */
const CACHE_READ = ENVIRONMENT_KINDS.SPEED_ONLY;

/** Το git blob sha ενός κειμένου: ίδιο με το `git hash-object` για τα ίδια bytes. */
function gitBlobSha(text) {
  const body = Buffer.from(text, 'utf8');
  return crypto.createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex');
}

function loadRecords(file, schema) {
  const text = readEnvironmentText(file, CACHE_READ);
  if (text === null) return {};
  try {
    const stored = JSON.parse(text);
    if (stored && stored.schema === schema && stored.records) return stored.records;
  } catch { /* αστοχία μνήμης: ξαναχτίζουμε */ }
  return {};
}

/**
 * Μία «συσκευασία» ανά χώρο ονομάτων: `{ schema, records: { κλειδί: { μέρος: τιμή } } }`.
 * Ένα αρχείο αντί για χιλιάδες (Windows: το άνοιγμα αρχείου είναι το ακριβό, όχι τα bytes).
 * Mark-and-sweep: γράφεται ΜΟΝΟ ό,τι άγγιξε αυτό το πέρασμα ⇒ η μνήμη = το σύνολο εργασίας, ποτέ η ιστορία
 * του repo. ⚠️ Το `persist` σβήνει κάθε ΑΛΛΟ `.json` του φακέλου (παλιοί χώροι ονομάτων): ένας φάκελος ανά πύλη.
 *
 * @param {?string} dir  `null` ⇒ καμία μνήμη (κρύο πέρασμα)
 * @param {string} namespace
 * @param {number} schema  αλλάζει όταν αλλάζει το ΣΧΗΜΑ των records
 */
function openPack(dir, namespace, schema) {
  const file = dir ? path.join(dir, `${namespace}.json`) : null;
  const records = file ? loadRecords(file, schema) : {};
  const counts = { hits: 0, misses: 0, records: Object.keys(records).length };
  const touched = new Set();
  let dirty = false;
  return {
    counts,
    read(key, part) {
      const value = key && records[key] ? records[key][part] : undefined;
      counts[value === undefined ? 'misses' : 'hits'] += 1;
      if (value !== undefined) touched.add(key);
      return value;
    },
    write(key, part, value) {
      if (!key || !file) return;
      records[key] = { ...records[key], [part]: value };
      touched.add(key);
      dirty = true;
    },
    persist() {
      if (!file || (!dirty && touched.size === counts.records)) return;
      // ΕΞΩ από το `try`: η κατάχρηση της αυθεντίας ΔΕΝ καταπίνεται (το όνομα του ίδιου του πακέτου παρακάμπτεται παρακάτω).
      const siblings = listEnvironmentDir(dir, CACHE_READ);
      try {
        const kept = Object.fromEntries([...touched].sort().map(key => [key, records[key]]));
        writeFileAtomic(file, JSON.stringify({ schema, records: kept }));
        for (const other of siblings) {
          if (other !== path.basename(file) && other.endsWith('.json')) fs.rmSync(path.join(dir, other), { force: true });
        }
      } catch { /* μόνο ταχύτητα, ποτέ ορθότητα */ }
    },
  };
}

module.exports = { gitBlobSha, openPack, writeFileAtomic };
