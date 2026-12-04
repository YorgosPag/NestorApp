/**
 * Η ΜΗΧΑΝΗ ΤΟΥ ΜΗΤΡΩΟΥ ΠΡΟΪΟΝΤΙΚΩΝ ΣΤΟΙΧΕΙΩΝ — CHECK 3.69 (ADR-805).
 *
 * «Έχει κάθε δυαδικό που **διανέμουμε** δηλωμένη, **επιτρεπόμενη** άδεια — και την επιβεβαιώνει
 * η **απόδειξη του είδους του**;»
 *
 * 🔑 **ΤΙ ΕΙΝΑΙ ΚΟΙΝΟ ΚΑΙ ΤΙ ΟΧΙ.** Η ερώτηση είναι ΜΙΑ για κάθε bytes που ταξιδεύουν στον
 * browser ή σε έγγραφο πελάτη· αλλάζει μόνο **πού ζει η απόδειξη**: η γραμματοσειρά την κουβαλά
 * στο `name` table της, ένα ηχητικό αρχείο όχι. Άρα εδώ ζουν όσα **δεν** εξαρτώνται από το
 * είδος — απογραφή από το ευρετήριο git (ADR-924), η **ΜΙΑ** πολιτική αδειών
 * (`decideAsset`/`requiresAttribution` πάνω στο `.license-policy.json`), οι καταστάσεις του
 * πυρήνα και η κλειστή λογιστική — και το **είδος** δίνει μόνο ό,τι είναι δικό του.
 *
 * ## Το συμβόλαιο ενός είδους
 *
 * | πεδίο | τι δίνει |
 * |---|---|
 * | `gate` | ο αριθμός πύλης για τα μηνύματα της λογιστικής |
 * | `registryFile` | το μητρώο JSON `{ assets: { "<path>": { spdx, attribution, … } } }` |
 * | `states` | **όλες** οι καταστάσεις του, σε σειρά αναφοράς — περιέχουν τις `CORE_STATES` |
 * | `undeclaredDetail` | το μήνυμα του αδήλωτου στοιχείου, στη γλώσσα του είδους |
 * | `shippedOf(files, input)` | ποια tracked αρχεία είναι στοιχεία του είδους |
 * | `readEvidence(root, rel, input)` | `{ missing }` · `{ unreadable }` · ή η απόδειξη |
 * | `verifyDeclared(ev, entry)` | `[κατάσταση, λεπτομέρεια]` αν αποτυγχάνει, αλλιώς `{ spdx, label }` |
 * | `attributed?(entry)` | «υπάρχει η αναφορά που ζητά η άδεια;» — απουσία ⇒ αρχείο `entry.attribution` στην είσοδο |
 * | `unattributedDetail?` | η αιτία του `unattributed`, στη γλώσσα του είδους — απουσία ⇒ «δεν βρέθηκε αρχείο απόδοσης» |
 * | `extraInventory?(input, override)` | πρόσθετες σαρώσεις του είδους (π.χ. απομακρυσμένες πηγές) |
 * | `extraRows?(inv)` | οι γραμμές που παράγουν αυτές οι σαρώσεις |
 *
 * ⚠️ **ΤΙΠΟΤΑ ΠΑΡΑΠΑΝΩ.** Η μηχανή **επιτρέπει** νέο είδος· δεν αποφασίζει ποιο θα μπει.
 *
 * @module scripts/lib/product-assets/engine
 */

'use strict';

const { closedTally } = require('../gate-ledger');
const LP = require('../license-policy/policy');

const POLICY_FILE = LP.POLICY_FILE_NAME;

/** Οι καταστάσεις που ισχύουν για **κάθε** είδος. */
const CORE_STATES = Object.freeze({
  DECLARED_ALLOWED: 'declared-allowed',
  UNDECLARED_ASSET: 'undeclared-asset',
  ORPHAN_DECLARATION: 'orphan-declaration',
  UNREADABLE_ASSET: 'unreadable-asset',
  LICENSE_NOT_ALLOWED: 'license-not-allowed',
  UNATTRIBUTED: 'unattributed',
  DECLARED_NOT_TRACKED: 'declared-not-tracked',
});

/** ⛔ Δομικές — **ΔΕΝ μπαίνουν ΠΟΤΕ σε baseline** (πρότυπο CHECK 3.44). */
const CORE_BLOCKING = Object.freeze([
  CORE_STATES.UNDECLARED_ASSET,
  CORE_STATES.ORPHAN_DECLARATION,
  CORE_STATES.DECLARED_NOT_TRACKED,
  CORE_STATES.UNREADABLE_ASSET,
]);

/** 🔴 Ratchet κατά ταυτότητα — εκστρατείες που τελειώνουν στο μηδέν. */
const CORE_RATCHETED = Object.freeze([CORE_STATES.LICENSE_NOT_ALLOWED, CORE_STATES.UNATTRIBUTED]);

/** Ρίζα (σουίτες, παλιό API) ή είσοδος — ό,τι κι αν δοθεί, οι αναγνώσεις περνούν από την ΕΙΣΟΔΟ. */
const inputOf = (rootOrInput) => (typeof rootOrInput === 'string'
  ? require('../gate-input').openGateInput({ root: rootOrInput }) : rootOrInput);

/** Το ευρετήριο — τα αρχεία που θα φύγουν στο commit (η είσοδος: `git ls-files` και στις δύο όψεις). */
function tracked(input) {
  return input.tracked();
}

function readJson(input, rel, what) {
  const text = input.read(rel);
  if (text === null) {
    throw new Error(`${rel} λείπει — ${what} χωρίς αυθεντία, και «καμία παραβίαση» θα ήταν ψέμα.`);
  }
  return JSON.parse(text);
}

/** Η πολιτική που λείπει ή είναι άκυρη ⇒ σφάλμα ΜΕ ΟΝΟΜΑ, ποτέ «καμία παραβίαση». */
function loadPolicyOrThrow(input) {
  const loaded = LP.loadPolicy(POLICY_FILE, input);
  if (!loaded.ok) throw new Error(`${POLICY_FILE} — η πολιτική αδειών δεν διαβάζεται: ${loaded.error}`);
  return loaded.policy;
}

/**
 * Η απογραφή ενός είδους. Το `override` υπάρχει **μόνο** για τις σουίτες. `input` = η είσοδος της
 * πύλης (ADR-924): προεπιλογή ο δίσκος, ο εκτελεστής δίνει την όψη του commit.
 */
function takeInventory(kind, repoRoot, override = {}, input = inputOf(repoRoot)) {
  // ⚠️ **Η ΑΥΘΕΝΤΙΑ ΔΙΑΒΑΖΕΤΑΙ ΠΡΩΤΗ.** Αν το μητρώο λείπει, το σφάλμα πρέπει να **ονομάζει το
  //    μητρώο** — όχι να σκάει πρώτα το `git` με «spawnSync ENOENT» (άγκυρα `Κ12`).
  const registry = override.registry ?? readJson(input, kind.registryFile, 'το μητρώο').assets;
  const policy = override.policy ?? loadPolicyOrThrow(input);
  const files = override.files ?? tracked(input);
  const shipped = override.shipped ?? [...kind.shippedOf(files, input)].sort();

  return {
    repoRoot,
    files,
    shipped,
    registry: registry || {},
    policy,
    now: override.now ?? Date.now(),
    evidenceOf: override.evidenceOf ?? ((rel) => kind.readEvidence(repoRoot, rel, input)),
    attributionExists: override.attributionExists
      ?? ((rel) => !!rel && input.exists(rel)),
    existsOnDisk: override.existsOnDisk ?? ((rel) => input.exists(rel)),
    ...(kind.extraInventory ? kind.extraInventory(input, override) : {}),
  };
}

/**
 * «Υπάρχει η αναφορά που ζητά η άδεια;». Η ΑΠΟΔΕΙΞΗ είναι του είδους: η γραμματοσειρά ταξιδεύει με ΑΡΧΕΙΟ κειμένου άδειας,
 * ενώ η μουσική πιστώνεται στο συνοδευτικό κείμενο από τα πεδία TASL του μητρώου (ADR-957 Δ49). Αν το είδος δεν απαντά ⇒ αρχείο.
 */
function isAttributed(kind, inv, entry) {
  return kind.attributed ? kind.attributed(entry) : inv.attributionExists(entry.attribution);
}

/** Κρίνει **ένα** δηλωμένο στοιχείο. Επιστρέφει τη ΜΙΑ κατάστασή του. */
function judgeDeclared(kind, inv, rel, entry) {
  const ev = inv.evidenceOf(rel);
  if (ev.missing) return [CORE_STATES.ORPHAN_DECLARATION, 'δηλώθηκε αλλά το ΑΡΧΕΙΟ δεν υπάρχει'];
  if (ev.unreadable) return [CORE_STATES.UNREADABLE_ASSET, `δεν διαβάζεται: ${ev.unreadable}`];
  const proof = kind.verifyDeclared(ev, entry);
  if (Array.isArray(proof)) return proof;
  const decision = LP.decideAsset(inv.policy, rel, proof.spdx, inv.now);
  if (!LP.isPermitted(decision)) {
    return [CORE_STATES.LICENSE_NOT_ALLOWED,
      `${decision.detail} — ${POLICY_FILE}, απόφαση N.5`];
  }
  if (LP.requiresAttribution(inv.policy, proof.spdx) && !isAttributed(kind, inv, entry)) {
    return [CORE_STATES.UNATTRIBUTED,
      `η «${proof.spdx}» απαιτεί αναφορά δημιουργού· ${kind.unattributedDetail ?? 'δεν βρέθηκε αρχείο απόδοσης'}`];
  }
  const verdict = decision.state === 'allowed' ? decision.category : decision.detail;
  return [CORE_STATES.DECLARED_ALLOWED, `${proof.spdx} · ${proof.label ?? '—'} · ${verdict}`];
}

/**
 * Οι δηλώσεις χωρίς διανεμόμενο αρχείο.
 *
 * ⚠️ **Η ΑΥΘΕΝΤΙΑ ΕΙΝΑΙ ΤΟ ΕΥΡΕΤΗΡΙΟ ΤΟΥ GIT, ΟΧΙ Ο ΔΙΣΚΟΣ** (πρότυπο CHECK 3.49): ο δίσκος
 * βλέπει untracked προσχέδια ⇒ **άλλο αποτέλεσμα ανά πράκτορα**. Γι' αυτό όμως η απουσία έχει
 * **ΔΥΟ αιτίες** με **αντίθετη** θεραπεία, και ένα μήνυμα για τις δύο θα έλεγε ψέματα στη μία:
 *   · το αρχείο **υπάρχει** στον δίσκο ⇒ ξεχάστηκε το `git add` (η δήλωση είναι ΣΩΣΤΗ)
 *   · το αρχείο **δεν υπάρχει**      ⇒ σάπια δήλωση (η δήλωση πρέπει να ΣΒΗΣΤΕΙ)
 */
function unshippedDeclarationRows(inv, declared) {
  const rows = [];
  for (const rel of [...declared].sort()) {
    if (inv.shipped.includes(rel)) continue;
    rows.push(inv.existsOnDisk(rel)
      ? { state: CORE_STATES.DECLARED_NOT_TRACKED, id: rel,
        detail: 'δηλώθηκε και ΥΠΑΡΧΕΙ στον δίσκο, αλλά ΔΕΝ είναι στο ευρετήριο του git — κάνε `git add`, αλλιώς δεν θα φύγει στο commit' }
      : { state: CORE_STATES.ORPHAN_DECLARATION, id: rel,
        detail: 'δήλωση για αρχείο που ΔΕΝ υπάρχει — σβήσε τη δήλωση' });
  }
  return rows;
}

/**
 * Κρίνει τα πάντα. Κάθε διανεμόμενο στοιχείο και κάθε δήλωση παίρνει **ακριβώς μία** κατάσταση·
 * άγνωστη ⇒ `throw` **με όνομα**.
 */
function judge(kind, inv) {
  const rows = [];
  const declared = new Set(Object.keys(inv.registry));

  for (const rel of inv.shipped) {
    if (!declared.has(rel)) {
      rows.push({ state: CORE_STATES.UNDECLARED_ASSET, id: rel, detail: kind.undeclaredDetail });
      continue;
    }
    const [state, detail] = judgeDeclared(kind, inv, rel, inv.registry[rel]);
    rows.push({ state, id: rel, detail });
  }

  rows.push(...unshippedDeclarationRows(inv, declared));
  if (kind.extraRows) rows.push(...kind.extraRows(inv));

  return { rows, tally: tallyOf(kind, rows) };
}

/** Κλειστή λογιστική (SSoT `gate-ledger`) πάνω στις καταστάσεις του είδους. */
const tallyOf = (kind, rows) => closedTally(rows, kind.states, kind.gate);

module.exports = {
  POLICY_FILE,
  CORE_STATES, CORE_BLOCKING, CORE_RATCHETED,
  inputOf, tracked,
  takeInventory, judge, tallyOf,
};
