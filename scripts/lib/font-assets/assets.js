/**
 * CHECK 3.69 — ΤΟ ΜΗΤΡΩΟ ΤΩΝ ΓΡΑΜΜΑΤΟΣΕΙΡΩΝ ΠΟΥ ΔΙΑΝΕΜΟΥΜΕ (ADR-805).
 *
 * «Έχει κάθε δυαδικό γραμματοσειράς που **διανέμουμε** δηλωμένη, **επιτρεπόμενη** άδεια — και
 * το επιβεβαιώνει το **ίδιο το αρχείο**;»
 *
 * ## 🔴 Το τυφλό σημείο, μετρημένο
 *
 * Ο **license gate** (ADR-598 G13, CHECK 12) κρίνει την απογραφή **πακέτων** του pnpm
 * (`pnpm licenses list --prod`· ως 2026-09-16 `license-checker`). Ένα `.ttf` μέσα στο `public/`
 * **δεν είναι πακέτο** ⇒ είναι **δομικά αόρατο** εκεί. Μετρημένο 2026-08-25, το έργο διένειμε **τρία** σύνολα bytes γραμματοσειράς με
 * **μηδενική** δηλωμένη άδεια και **κανένα** αρχείο απόδοσης πουθενά στο δέντρο:
 *
 * | bytes | ταξιδεύει |
 * |---|---|
 * | `public/fonts/Roboto-Regular.ttf` (515 KB) | στον browser |
 * | `public/fonts/helvetiker_regular.typeface.json` (63 KB) | στον browser |
 * | `src/services/gantt-export/roboto-font-data.ts` (**687 KB base64**) | **ενσωματώνεται σε ΚΑΘΕ PDF πελάτη** |
 *
 * Και το τρίτο έδειξε ότι το ερώτημα **δεν** είναι ακαδημαϊκό: το `helvetiker` κουβαλά
 * `license_url = ellak.gr/fonts/MgOpen/license.html` — **προσαρμοσμένη άδεια, εκτός SPDX, που
 * δεν ενέκρινε ποτέ κανείς**.
 *
 * ## 🏆 Πού ξεπερνάμε τους μεγάλους
 *
 * AutoCAD / Revit / Figma **δεν επαληθεύουν ούτε την άδεια ούτε τις μετρικές** της
 * γραμματοσειράς που φορτώνουν — και τους είναι εύκολο, γιατί οι όψεις τους είναι **του
 * συστήματος** ή του χρήστη, όχι δικές τους να διανείμουν. Ένα web CAD **διανέμει** τα bytes,
 * άρα η ερώτηση **υπάρχει** εδώ και **δεν υπάρχει** εκεί. Η απάντηση παίρνεται από την πηγή που
 * δεν μπορεί να λέει ψέματα: το `name` table του **ίδιου του αρχείου**.
 *
 * ⚠️ **ΜΙΑ πολιτική αδειών** (2026-09-16): η απόφαση «επιτρέπεται;» είναι το
 * `decideAsset` του `lib/license-policy/policy.js` πάνω στο `.license-policy.json` — η **ίδια**
 * συνάρτηση και το **ίδιο** αρχείο που κρίνουν τα npm πακέτα. Η OFL-1.1 είναι
 * BY_EXCEPTION_ONLY (Google) ⇒ οι Liberation περνούν με **ρητή** `assetExceptions`, όχι επειδή
 * «είναι στη λίστα». Δεύτερη λίστα εδώ θα ήταν ADR-749 σε μικρογραφία.
 *
 * 🔑 **ΤΟ ΕΙΔΟΣ `font` ΤΗΣ ΜΗΧΑΝΗΣ** (`lib/product-assets/engine.js`). Η απογραφή, η κρίση
 * «επιτρέπεται;», η απόδοση και η λογιστική ζουν στη μηχανή, κοινά για κάθε είδος· εδώ μένει
 * μόνο ό,τι είναι **γραμματοσειρά**: ποια αρχεία είναι γραμματοσειρές (δυαδικά + base64 modules),
 * η απόδειξη από το `name` table, η απόκλιση δήλωσης και οι απομακρυσμένες πηγές. Τα exports
 * μένουν τα ίδια — αυτά εισάγουν το CLI και η σουίτα.
 *
 * @module scripts/lib/font-assets/assets
 */

'use strict';

const E = require('./evidence');
const { idsOf } = require('../gate-ledger');
const engine = require('../product-assets/engine');
const { stripComments } = require('../source-text');

const REGISTRY_FILE = '.font-assets.json';
const { POLICY_FILE, CORE_STATES, inputOf, tracked } = engine;

// 🔑 **«ΑΠΑΙΤΕΙ Η ΑΔΕΙΑ ΝΑ ΤΑΞΙΔΕΥΕΙ ΤΟ ΚΕΙΜΕΝΟ ΤΗΣ;» — ΤΟ ΡΩΤΑΜΕ, ΔΕΝ ΤΟ ΛΕΜΕ.**
//    Ως το ADR-863 ζούσε εδώ ως χειρόγραφο `new Set(['Apache-2.0','OFL-1.1'])` — δεύτερη λίστα
//    αδειών δίπλα στην πολιτική, δηλαδή ADR-749 σε μικρογραφία. Ήταν **και νομικά στενή**: η
//    MIT απαιτεί επίσης απόδοση («in all copies or substantial portions») και **έλειπε**.
//    Πλέον η απάντηση είναι το `LP.requiresAttribution` πάνω στο `.license-policy.json` — η
//    **ίδια** αυθεντία που λέει «επιτρέπεται;», και η ίδια που ρωτά το CHECK 3.84.

/**
 * Οι καταστάσεις του είδους, **σε σειρά αναφοράς**: ο πυρήνας της μηχανής + τρεις δικές του
 * (η απόδειξη του αρχείου δεν αναγνωρίζεται · διαφωνεί με το μητρώο · φόρτωση από τρίτον).
 */
const STATES = {
  DECLARED_ALLOWED: CORE_STATES.DECLARED_ALLOWED,
  UNDECLARED_ASSET: CORE_STATES.UNDECLARED_ASSET,
  ORPHAN_DECLARATION: CORE_STATES.ORPHAN_DECLARATION,
  UNREADABLE_ASSET: CORE_STATES.UNREADABLE_ASSET,
  LICENSE_UNVERIFIABLE: 'license-unverifiable',
  LICENSE_DRIFT: 'license-drift',
  LICENSE_NOT_ALLOWED: CORE_STATES.LICENSE_NOT_ALLOWED,
  UNATTRIBUTED: CORE_STATES.UNATTRIBUTED,
  DECLARED_NOT_TRACKED: CORE_STATES.DECLARED_NOT_TRACKED,
  REMOTE_FONT_SOURCE: 'remote-font-source',
};

/**
 * ⛔ **ΔΕΝ μπαίνουν ΠΟΤΕ σε baseline** — ένα zero-tol που κλειδώνεται με ένα `--write-baseline`
 * δεν είναι zero-tol (πρότυπο CHECK 3.44).
 */
const BLOCKING = [
  ...engine.CORE_BLOCKING,
  STATES.LICENSE_UNVERIFIABLE,
  STATES.LICENSE_DRIFT,
  STATES.REMOTE_FONT_SOURCE,
];

/** 🔴 Ratchet κατά ταυτότητα — εκστρατείες που τελειώνουν στο μηδέν. */
const RATCHETED = [...engine.CORE_RATCHETED];

// ─── Απογραφή ─────────────────────────────────────────────────────────────────

/** Δυαδικά γραμματοσειράς που είναι **στο ευρετήριο του git** — δηλαδή θα φύγουν στο commit. */
function binaryAssets(files) {
  return files.filter((f) => E.FONT_EXTENSIONS.test(f) || E.TYPEFACE_JSON.test(f));
}

/**
 * Modules που **ΕΙΝΑΙ** γραμματοσειρά σε base64.
 *
 * 🔑 **Το κριτήριο ακολουθεί τον ΚΑΤΑΝΑΛΩΤΗ, και μετρήθηκε πριν γραφτεί.** Δύο ευρετικά
 * απορρίφθηκαν: «αρχείο που εξάγει `*_BASE64`» ⇒ **50% ψευδώς θετικά** (το `logo-data.ts` είναι
 * **εικόνα**)· «όνομα αρχείου που περιέχει font» ⇒ εύθραυστο. Κρατήθηκε το ακριβές: **ο
 * ταυτοποιητής που περνιέται ως τα BYTES σε `addFileToVFS('<κάτι>.ttf', X)`** — μετρημένα
 * **3 σημεία κλήσης, 1 ταυτοποιητής, 0 ψευδώς θετικά**.
 *
 * ⚠️ Η προέλευση βρίσκεται με `export const <X>` πάνω σε **tracked** αρχεία, **όχι** με επίλυση
 * ψευδωνύμων μονοπατιού: οι κλήσεις χρησιμοποιούν **και** στατικό `import` **και** δυναμικό
 * `await import()`, και ένας δεύτερος resolver θα ήταν δεύτερη μηχανή για κάτι που το
 * **όνομα** ήδη απαντά μονοσήμαντα.
 */
const SOURCE_PATHSPECS = ['*.ts', '*.tsx', '*.js', '*.mjs'];

/** ADR-924 Φ2 — το κείμενο ΤΗΣ ΟΨΗΣ: με `--index` ψάχνει το ευρετήριο (`git grep --cached`), όχι τον δίσκο. */
function gitGrepFiles(input, needle, pathspecs = SOURCE_PATHSPECS) {
  return input.grep(needle, pathspecs);
}

function base64FontModules(rootOrInput) {
  const input = inputOf(rootOrInput);
  const idents = new Set();
  for (const rel of gitGrepFiles(input, 'addFileToVFS')) {
    // 🔴 ΤΑ ΣΧΟΛΙΑ ΚΟΒΟΝΤΑΙ, ΚΑΙ ΤΟ ΠΛΗΡΩΣΕ ΑΥΤΟ ΤΟ ΙΔΙΟ ΑΡΧΕΙΟ: το docblock από πάνω γράφει
    //    το κριτήριο ως παράδειγμα, οπότε η πύλη διάβαζε τη ΔΙΚΗ ΤΗΣ τεκμηρίωση, εξήγαγε
    //    «ταυτοποιητή» και ανέφερε 11 αδήλωτες γραμματοσειρές αντί για 1 (σχήμα `Κ7β`, 3.50).
    const text = stripComments(input.read(rel) ?? '');
    const re = /addFileToVFS\(\s*['"][^'"]+\.(?:ttf|otf|woff2?)['"]\s*,\s*([A-Za-z_$][\w$]*)/g;
    for (const m of text.matchAll(re)) idents.add(m[1]);
  }
  const owners = new Set();
  for (const ident of idents) {
    for (const rel of gitGrepFiles(input, `export const ${ident}`)) owners.add(rel);
  }
  return [...owners].sort();
}

/**
 * 🔴 **Η ΔΙΑΝΟΜΗ ΠΟΥ ΤΟ ΜΗΤΡΩΟ ΔΕΝ ΜΠΟΡΟΥΣΕ ΝΑ ΔΕΙ** (ADR-805 §10, ως τότε «δηλωμένο όριο» §9.2).
 *
 * Το `next/font/google` κατεβάζει γραμματοσειρά **στο build** και τη σερβίρει από το
 * `.next/static/media`: bytes που διανέμουμε, χωρίς να είναι ποτέ checked-in ⇒ **αόρατα** στην
 * απογραφή δυαδικών. Μετρημένο 2026-10-10: το ADR έγραφε γι' αυτά «είναι Apache-2.0», ενώ το
 * `name` table τους έλεγε **OFL-1.1** (η Roboto 3 άλλαξε άδεια) — και η εκκίνηση του dev server
 * εξαρτιόταν από το τι θα απαντήσει η Google εκείνη τη στιγμή.
 *
 * Μια φόρτωση από τρίτον δεν «δηλώνεται»: **αντικαθίσταται** από αρχείο στο μητρώο. Γι' αυτό
 * είναι ⛔ zero-tolerance και όχι γραμμή του `.font-assets.json`.
 */
const REMOTE_FONT_NEEDLES = ['next/font/google', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const SHIPPED_CODE_PATHSPECS = [...SOURCE_PATHSPECS, '*.cjs', '*.css', '*.scss', '*.html'];

/**
 * ⚠️ Τα εργαλεία του `scripts/` **ονομάζουν** τις βελόνες (αυτό το αρχείο, η σουίτα του) χωρίς
 * να φορτώνουν τίποτα, και δεν φτάνουν ποτέ σε χρήστη. Εξαιρούνται κατά φάκελο, όχι κατά όνομα.
 */
const TOOLING_PREFIX = 'scripts/';

/** Ποιες βελόνες εμφανίζονται στον **κώδικα** ενός κειμένου — τα σχόλια δεν φορτώνουν τίποτα. */
function remoteNeedlesIn(sourceText) {
  const code = stripComments(sourceText);
  return REMOTE_FONT_NEEDLES.filter((needle) => code.includes(needle));
}

function remoteFontSources(rootOrInput) {
  const input = inputOf(rootOrInput);
  const candidates = new Set();
  for (const needle of REMOTE_FONT_NEEDLES) {
    for (const rel of gitGrepFiles(input, needle, SHIPPED_CODE_PATHSPECS)) candidates.add(rel);
  }
  const found = [];
  for (const rel of [...candidates].sort()) {
    if (rel.startsWith(TOOLING_PREFIX)) continue;
    const [needle] = remoteNeedlesIn(input.read(rel) ?? '');
    if (needle) found.push({ file: rel, needle });
  }
  return found;
}

// ─── Η απόδειξη του είδους ────────────────────────────────────────────────────

/**
 * Η δήλωση του μητρώου απέναντι στο **ίδιο το αρχείο**: χωρίς αναγνωρίσιμη άδεια μέσα του, η
 * δήλωση δεν επαληθεύεται από τίποτα· με άλλη άδεια μέσα του, η δήλωση λέει ψέματα.
 */
function verifyDeclared(ev, entry) {
  if (!ev.spdx) {
    return [STATES.LICENSE_UNVERIFIABLE,
      'το αρχείο ΔΕΝ κουβαλά αναγνωρίσιμη άδεια — η δήλωση δεν επαληθεύεται από τίποτα'];
  }
  if (ev.spdx !== entry.spdx) {
    return [STATES.LICENSE_DRIFT,
      `το μητρώο λέει «${entry.spdx}», το ΑΡΧΕΙΟ λέει «${ev.spdx}»`];
  }
  return { spdx: ev.spdx, label: ev.family };
}

/** Το είδος `font` — ό,τι η μηχανή δεν μπορεί να ξέρει για τις γραμματοσειρές. */
const FONT_KIND = Object.freeze({
  gate: '3.69',
  registryFile: REGISTRY_FILE,
  states: STATES,
  undeclaredDetail: 'διανέμεται γραμματοσειρά που ΚΑΝΕΙΣ δεν δήλωσε — ο license gate δεν τη βλέπει ποτέ',
  shippedOf: (files, input) => [...binaryAssets(files), ...base64FontModules(input)],
  readEvidence: E.readEvidence,
  verifyDeclared,
  // Συνθετικός κόσμος (`shipped` δοσμένο) ⇒ δεν σαρώνεται το πραγματικό δέντρο πίσω από την πλάτη του.
  extraInventory: (input, override) => ({
    remote: override.remote ?? (override.shipped ? [] : remoteFontSources(input)),
  }),
  extraRows: (inv) => inv.remote.map(({ file, needle }) => ({
    state: STATES.REMOTE_FONT_SOURCE, id: file,
    detail: `φορτώνει γραμματοσειρά από τρίτον («${needle}») — bytes που διανέμουμε χωρίς να είναι στο μητρώο· φιλοξένησέ τη τοπικά (ADR-805 §10)`,
  })),
});

// ─── Πρόσοψη (το API που εισάγουν το CLI και η σουίτα) ────────────────────────

/** Η απογραφή. Το `override` υπάρχει **μόνο** για τη σουίτα· `input` = η είσοδος της πύλης (ADR-924). */
const takeInventory = (repoRoot, override = {}, input = inputOf(repoRoot)) =>
  engine.takeInventory(FONT_KIND, repoRoot, override, input);

/** Κρίνει τα πάντα — ακριβώς μία κατάσταση ανά στοιχείο, άγνωστη ⇒ `throw` με όνομα. */
const judge = (inv) => engine.judge(FONT_KIND, inv);

/** Κλειστή λογιστική (SSoT `gate-ledger`). */
const tallyOf = (rows) => engine.tallyOf(FONT_KIND, rows);

module.exports = {
  REGISTRY_FILE, POLICY_FILE,
  STATES, BLOCKING, RATCHETED,
  tracked, binaryAssets, base64FontModules, gitGrepFiles,
  REMOTE_FONT_NEEDLES, remoteNeedlesIn, remoteFontSources,
  takeInventory, judge, tallyOf, idsOf,
};
