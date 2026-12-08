#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { toPosix } = require('./posix-path');


/**
 * Υπάρχει το κλειδί; — **Η ΜΟΝΗ ΑΠΑΝΤΗΣΗ** (ADR-777 §8.41).
 *
 * 🔴 ΗΤΑΝ ΔΥΟ, ΚΑΙ ΔΕΝ ΔΙΑΦΩΝΟΥΣΑΝ ΣΤΗ ΜΟΡΦΗ ΑΛΛΑ ΣΤΟ ΚΡΙΤΗΡΙΟ: η πύλη ήταν
 * plural-aware, ο γεννήτορας της baseline **όχι**. Ένα κλειδί ορισμένο μόνο ως
 * `foo_other` μετριόταν **υπαρκτό** από τη μία μηχανή και **λείπον** από την άλλη
 * ⇒ φουσκωμένη baseline ⇒ σιωπηλή χαλάρωση του ratchet, στην ίδια κατεύθυνση με
 * το compat. Το έπιασε ο **N.18 / jscpd** — όχι σκέψη: οι δύο υλοποιήσεις έμοιαζαν
 * αρκετά ώστε ένας άνθρωπος να τις προσπεράσει, και **αρκετά διαφορετικές ώστε να
 * δίνουν άλλο αριθμό**.
 *
 * 🔴 **ΚΑΙ ΤΟ ΕΝΙΑΙΟ ΚΡΙΤΗΡΙΟ ΗΤΑΝ ΤΟΥ ΛΑΘΟΣ RUNTIME** (ADR-867, 2026-09-22): δεχόταν το `foo_other` ως
 * «υπαρκτό `foo`» — το μοντέλο του **σκέτου** i18next. Ο runtime μας είναι **i18next-icu**, που τα επιθήματα
 * **δεν** τα λύνει (μετρημένο: ωμό κλειδί στην οθόνη). Έτσι το `MissingFontBanner` — που η πύλη είχε **σωστά**
 * πιάσει — βγήκε από τη baseline ως «θεραπευμένο» ενώ έδειχνε `missingBanner.title` στον χρήστη. Πλέον:
 * υπάρχει **μόνο** ό,τι λύνει ο runtime — το **ίδιο** κλειδί (`scripts/lib/i18n-runtime-dialect.js`).
 */
function keyExists(obj, dottedKey) {
  if (!obj) return false;
  const parts = String(dottedKey).split('.');
  const last = parts.pop();
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') return false;
    if (!(part in current)) return false;
    current = current[part];
  }
  if (current === null || current === undefined || typeof current !== 'object') return false;
  return last in current;
}

/** Φορτωτής locale με cache — ένας, ώστε οι δύο καταναλωτές να διαβάζουν το ίδιο. */
function makeLocaleReader(localeDir, input = null) {
  const cache = new Map();
  // `input` (ADR-924): η είσοδος της πύλης — με `--index` τα locale ΤΟΥ COMMIT· χωρίς αυτήν ο δίσκος
  const readText = input ? input.read : (filePath) => (fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null);
  return function loadLocaleJson(namespace) {
    if (cache.has(namespace)) return cache.get(namespace);
    let data = null;
    try {
      const text = readText(path.join(localeDir, `${namespace}.json`));
      if (text !== null) data = JSON.parse(text);
    } catch {
      data = null;
    }
    cache.set(namespace, data);
    return data;
  };
}

/**
 * «ΠΟΙΑ NAMESPACES ΔΗΛΩΝΕΙ ΑΥΤΟ ΤΟ ΑΡΧΕΙΟ;» — ο ΙΔΙΟΣ αναγνώστης με τη CHECK 3.34 (ADR-744 §27).
 *
 * 🔴 ΤΟ ΤΥΦΛΟ ΣΗΜΕΙΟ, ΜΕΤΡΗΜΕΝΟ (2026-12-08, ADR-777 §8.41). Ο κοινός εξαγωγέας (regex) διαβάζει κυριολεκτικά
 * και ονόματα bundle — τίποτε άλλο. Στο `useTranslation([...COMMON_NAMESPACES, 'parking'])` κρατούσε **μόνο**
 * το `'parking'` και ανέφερε «λείπει» για 17 κλειδιά του `common-sales` που η εφαρμογή **λύνει** (ψευδώς θετικό
 * που μπλόκαρε commit)· στο `useTranslation([...NS])` / `useTranslation(SPATIAL_TOUR_NS)` έβλεπε **μηδέν**
 * namespaces ⇒ το αρχείο **δεν κρινόταν καθόλου** (31 κλήσεις με εξάπλωση στο `src/`). Ο σωστός αναγνώστης
 * (AST: τοπικό `const`, εισαγωγή, αλυσίδα re-export, εξάπλωση) υπήρχε ήδη — τον χρησιμοποιούσε μόνο η 3.34.
 *
 * ⚡ Ο γράφος ανοίγει **μόνο** αν κάποιο αρχείο χρειαστεί AST· τα αρχεία με σκέτες μορφές τα κρίνει ο εξαγωγέας.
 * ⚠️ Ό,τι δεν αποτιμάται στατικά (prop, παράμετρος) μένει **αδιαφανές** — όπως πριν, δεν το μαντεύουμε.
 *
 * @returns {(file: string) => {namespaces: string[], opaque: object[]}}  `file` σχετικό ή απόλυτο
 */
function makeDeclarationReader(repoRoot, bundles, input) {
  let read = null;
  return function readDeclarations(file) {
    if (read === null) {
      // lazy: το `typescript` (~490ms) το πληρώνει μόνο όποιος κρίνει αρχείο
      const { createNamespaceDeclarationReader } = require('./i18n-shell-slice/namespace-declarations');
      const { openInputGraph } = require('./i18n/input-graph');
      const { openGateInput } = require('./gate-input');
      const view = input || openGateInput({ root: repoRoot });
      read = createNamespaceDeclarationReader({
        graph: () => openInputGraph(view).graph,
        bundles,
        readText: (abs) => view.read(abs),
      });
    }
    const root = input ? input.root : repoRoot;
    return read(toPosix(path.resolve(root, file)));
  };
}

/**
 * Η ΚΑΛΩΔΙΩΣΗ, ΜΙΑ ΦΟΡΑ.
 *
 * 🔑 Ο τελευταίος κλώνος που έμεινε μετά την ενοποίηση της μέτρησης ήταν το **στήσιμο**
 * — ίδιο `DEPS` γραμμένο σε δύο αρχεία. Το έπιασε ο N.18 (jscpd), και δεν είναι
 * αισθητική: αν αύριο η πύλη μάθει νέα πηγή (π.χ. δεύτερη γλώσσα) και ο γεννήτορας
 * όχι, η baseline ξαναγίνεται «άλλη μηχανή» — **τρίτη φορά το ίδιο σχήμα** στο ίδιο
 * commit (compat · plural · καλωδίωση).
 *
 * ⚠️ Το ADR-280 compat ΔΕΝ είναι λεπτομέρεια: το runtime hook φορτώνει
 * `declared + splits` και ψάχνει το κλειδί σε ΟΛΑ (`useTranslation.ts`). Πύλη που
 * δεν ρωτά το ίδιο, αναφέρει «λείπει» για κλειδιά που η εφαρμογή **λύνει** — και ο
 * μόνος τρόπος να την ικανοποιήσεις θα ήταν να ΑΝΤΙΓΡΑΨΕΙΣ τα κλειδιά πίσω στο
 * γονικό namespace, ακυρώνοντας τη διάσπαση του ADR-280.
 *
 * @param {string} repoRoot
 * @param {object} extract  το `scripts/lib/i18n-namespace-extract` SSoT
 */
function makeDeps(repoRoot, extract, input = null) {
  const bundles = extract.loadNamespaceBundles(repoRoot, input);
  return {
    bundles,
    compat: extract.loadCompatNamespaces(repoRoot, input),
    readDeclarations: makeDeclarationReader(repoRoot, bundles, input),
    loadLocale: makeLocaleReader(path.join(repoRoot, 'src', 'i18n', 'locales', 'el'), input),
    extractNamespaces: extract.extractNamespaces,
    extractTCalls: extract.extractTCalls,
    extractExplicitTCalls: extract.extractExplicitTCalls,
    withCompatNamespaces: extract.withCompatNamespaces,
    keyExists,
  };
}

/**
 * Η κρίση του ratchet της CHECK 3.8, **κατά κάδο** (ADR-777 §8.41).
 *
 * 🔑 ΓΙΑΤΙ ΞΕΧΩΡΙΣΤΟ MODULE. Το `check-i18n-missing-keys.js` είναι **CLI**: το σώμα
 * του σαρώνει και τελειώνει με `process.exit()`. Ένα `module.exports` εκεί μέσα
 * σημαίνει ότι κάθε `require()` — δηλαδή κάθε test — θα **σκότωνε τον runner**.
 * Η κρίση («παλινδρόμησε;») είναι ούτως ή άλλως άλλη ευθύνη από τη σάρωση.
 *
 * 🔴 ΔΥΟ ΚΑΔΟΙ, ΟΧΙ ΕΝΑΣ ΑΡΙΘΜΟΣ. Με άθροισμα, η **ανταλλαγή** περνά αθόρυβα:
 * διορθώνεις ένα σκέτο κλειδί, προσθέτεις ένα ρητό `ns:key`, το σύνολο δεν
 * κουνιέται — και το ρητό ξαναγίνεται αόρατο, δηλαδή ακριβώς η βλάβη που η
 * επέκταση υπάρχει για να κλείσει (δόγμα ADR-749: **ταυτότητα, όχι πλήθος**).
 *
 * ⚠️ ΔΕΧΕΤΑΙ ΤΟ ΠΑΛΙΟ ΣΧΗΜΑ (σκέτος αριθμός): τότε ο αριθμός είναι το επιτρεπόμενο
 * των **σκέτων** και τα ρητά ξεκινούν από **μηδενική ανοχή** — μια μπαγιάτικη
 * baseline δεν επιτρέπεται να δώσει σιωπηλή άδεια σε ό,τι δεν είχε ποτέ μετρηθεί.
 */

/**
 * @param {Array<{key:string,line:number,bucket:'bare'|'explicit'}>} missingKeys
 * @param {number|{bare:number,explicit:number}} rawBaseline
 */
function judgeAgainstBaseline(missingKeys, rawBaseline) {
  const allow = typeof rawBaseline === 'number'
    ? { bare: rawBaseline, explicit: 0 }
    : { bare: (rawBaseline && rawBaseline.bare) || 0, explicit: (rawBaseline && rawBaseline.explicit) || 0 };
  const of = (b) => missingKeys.filter(k => k.bucket === b);
  const current = { bare: of('bare').length, explicit: of('explicit').length };
  const blocked = current.bare > allow.bare || current.explicit > allow.explicit;
  const overflow = [...of('bare').slice(allow.bare), ...of('explicit').slice(allow.explicit)];
  return { allow, current, blocked, overflow };
}

/**
 * ΤΟ ΜΟΝΑΔΙΚΟ ΣΗΜΕΙΟ ΠΟΥ ΑΠΑΝΤΑ «ΠΟΙΑ ΚΛΕΙΔΙΑ ΛΕΙΠΟΥΝ ΑΠΟ ΑΥΤΟ ΤΟ ΑΡΧΕΙΟ;»
 *
 * 🔴 ΓΙΑΤΙ ΕΝΑ ΚΑΙ ΟΧΙ ΔΥΟ ΚΛΗΣΕΙΣ. Η πύλη και ο γεννήτορας της baseline έκαναν
 * **την ίδια** μέτρηση σε δύο θέσεις, και απέκλιναν: ο γεννήτορας δεν εφάρμοζε
 * `withCompatNamespaces` και είχε δικό του `extractTCalls` ⇒ **114 έναντι 6** στο
 * ίδιο δέντρο την ίδια μέρα, δηλαδή baseline φουσκωμένη ⇒ **χαλάρωση** (αρχείο
 * μπορούσε να κερδίσει παραβιάσεις και να περάσει).
 *
 * ⚠️ ΤΟ ΕΠΙΑΣΕ ΜΕΤΑΛΛΑΞΗ, ΟΧΙ ΣΚΕΨΗ. Πρώτη γραφή: δύο κλήσεις + άγκυρα που έκρινε
 * το **κείμενο** του γεννήτορα («αναφέρει `withCompatNamespaces`;»). Η μετάλλαξη
 * `Μ6` έσβησε τη **χρήση** κρατώντας την εισαγωγή και η άγκυρα έμεινε **πράσινη**.
 * Μια πύλη που ελέγχει λέξεις αντί για συμπεριφορά είναι σχόλιο με assertions.
 *
 * 🔑 Το ρητό `t('ns:key')` κρίνεται **μόνο** στο namespace που ονομάζει: εκεί ο
 * προγραμματιστής έχει ήδη απαντήσει, και το `src/i18n/config.ts` δεν ορίζει
 * `fallbackNS`, άρα δεν υπάρχει δεύτερη ευκαιρία.
 *
 * @param {string} content
 * @param {{bundles: Map, compat: Map, loadLocale: (ns: string) => object|null,
 *          extractNamespaces: Function, extractTCalls: Function,
 *          extractExplicitTCalls: Function, withCompatNamespaces: Function,
 *          keyExists: Function}} deps
 * @returns {?{missingKeys: Array<{key:string,index:number,bucket:string}>,
 *            namespaces: string[]}}  null όταν το αρχείο δεν δηλώνει namespace
 * @param {string} [file]  το αρχείο του `content` — με αυτό τα namespaces τα δίνει ο αναγνώστης AST
 *   (`readDeclarations`)· χωρίς αυτό (fixtures) μόνο ο εξαγωγέας regex
 */
function collectMissingKeys(content, deps, file) {
  const declared = file && deps.readDeclarations
    ? deps.readDeclarations(file).namespaces
    : deps.extractNamespaces(content, deps.bundles);
  if (declared.length === 0) return null;
  const namespaces = deps.withCompatNamespaces(declared, deps.compat);

  const tCalls = deps.extractTCalls(content);
  const explicitCalls = deps.extractExplicitTCalls(content);
  if (tCalls.length === 0 && explicitCalls.length === 0) return null;

  const missingKeys = [];
  for (const { ns, key, index } of explicitCalls) {
    const json = deps.loadLocale(ns);
    if (json && deps.keyExists(json, key)) continue;
    missingKeys.push({ key: ns + ':' + key, index, bucket: 'explicit' });
  }
  for (const { key, index } of tCalls) {
    const found = namespaces.some(ns => {
      const json = deps.loadLocale(ns);
      return Boolean(json) && deps.keyExists(json, key);
    });
    if (!found) missingKeys.push({ key, index, bucket: 'bare' });
  }
  return { missingKeys, namespaces };
}

module.exports = {
  judgeAgainstBaseline,
  collectMissingKeys,
  makeDeps,
  keyExists,
  makeLocaleReader,
};
