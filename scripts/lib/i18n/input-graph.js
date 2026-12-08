/**
 * =============================================================================
 * Ο ΓΡΑΦΟΣ ΤΗΣ ΕΙΣΟΔΟΥ — on-demand γράφος module πάνω στην είσοδο μιας πύλης (ADR-744 §31 · ADR-924)
 * =============================================================================
 *
 * «Ποια αρχεία υπάρχουν, τι εισάγουν, και από ποια ΟΨΗ διαβάζονται;» — μία απάντηση για κάθε i18n πύλη
 * που χρειάζεται γράφο: CHECK 3.13 (`resolver-config-scope`) και CHECK 3.8 (`i18n-missing-keys-ratchet`,
 * ADR-777 §8.41 — τα namespaces που δηλώνονται με σταθερά ή εξάπλωση).
 *
 * 🔑 Κάθε ανάγνωση περνά από την **είσοδο** (`input.read`): με `--index` το κείμενο ΤΟΥ COMMIT, ποτέ `fs`.
 * Μετρημένο: το κόστος είναι η ΑΝΑΓΝΩΣΗ, όχι το parse — κάθε κείμενο διαβάζεται μία φορά (μνήμη ανά γράφο).
 *
 * @module scripts/lib/i18n/input-graph
 */

'use strict';

const path = require('node:path');

const MG = require('../module-graph');
const { TS_PATH_ALIAS_CONFIG } = require('../i18n-shell-slice/global-inputs');

/** Πηγαίο αρχείο ΠΑΡΑΓΩΓΗΣ: `.ts`/`.tsx` χωρίς tests, stories, δηλώσεις τύπων. */
const PRODUCTION_SOURCE = (rel) => /\.(ts|tsx)$/.test(rel) && !/(__tests__|\.test\.|\.spec\.|\.stories\.|\.d\.ts$)/.test(rel);

/**
 * @param {object} input  η είσοδος της πύλης (`openGateInput` / `commitInput`)
 * @returns {{root: string, files: string[], graph: object}}  `root`/`files` = απόλυτα posix
 */
function openInputGraph(input) {
  const root = MG.toPosix(path.resolve(input.root));
  const files = input.files(['src'], { accept: PRODUCTION_SOURCE }).map(MG.toPosix);
  const texts = new Map();
  const readText = (abs) => {
    if (!texts.has(abs)) texts.set(abs, input.read(abs));
    return texts.get(abs);
  };
  const graph = MG.createOnDemandGraph({
    projectRoot: root,
    // Το tsconfig κι αυτό από την ΕΙΣΟΔΟ (ADR-924 · άγκυρα Δ1 του `gate-input.test.js`).
    aliases: MG.readTsPathAliases(root, TS_PATH_ALIAS_CONFIG, (abs) => input.read(abs)),
    files,
    readText,
    onParseError: () => {},
  });
  return { root, files, graph };
}

module.exports = { PRODUCTION_SOURCE, openInputGraph };
