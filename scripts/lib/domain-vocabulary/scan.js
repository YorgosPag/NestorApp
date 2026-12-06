/**
 * ΣΑΡΩΤΗΣ ΛΕΞΙΛΟΓΙΟΥ ΤΟΜΕΑ (ADR-812 / CHECK 3.73)
 *
 * Το ερώτημα ΔΕΝ είναι «σε πόσα αρχεία επαναλαμβάνεται το λεξιλόγιο;» — η
 * επανάληψη είναι συχνά ΝΟΜΙΜΗ: ένα έργο χρειάζεται χάρτη badge variants, χάρτη
 * κανόνων μετάβασης, χάρτη λέξεων-κλειδιών NLU. Καθένας τους απαριθμεί τις ίδιες
 * τιμές για ΑΛΛΟ λόγο, και η συγχώνευσή τους θα ήταν λάθος.
 *
 * Το ερώτημα είναι: **ΕΙΝΑΙ ΔΕΜΕΝΟ ΣΤΗ ΡΙΖΑ;** Δηλαδή έχει τύπο που παράγεται
 * από το SSoT (`Record<ProjectStatus, …>` · `Partial<Record<ProjectStatus, …>>` ·
 * `Extract<ProjectStatus, …>` · `satisfies readonly ProjectStatus[]`), ώστε μια
 * έβδομη κατάσταση — ή ένα typo — να σπάει τη ΜΕΤΑΓΛΩΤΤΙΣΗ αντί να ξεθωριάζει
 * σιωπηλά στην οθόνη.
 *
 * 🏆 ΠΟΥ ΞΕΠΕΡΝΑΜΕ ΤΟ ΟΙΚΟΣΥΣΤΗΜΑ (ερευνήθηκε 2026-08-26): οι δύο σχετικοί
 * κανόνες του typescript-eslint (`no-duplicate-enum-values`,
 * `no-duplicate-type-constituents`) είναι **ΑΝΑ ΑΡΧΕΙΟ** — «σε πόσα αρχεία ζει
 * αυτό το σύνολο τιμών;» δεν είναι εκφράσιμο εκεί. Και το CHECK 3.59 (ADR-792)
 * ρωτά «ένα ΟΝΟΜΑ → ένα σπίτι»: εδώ τα δεκατρία σώματα είχαν **δεκατρία
 * διαφορετικά ονόματα** και ένα κοινό σύνολο τιμών, άρα ήταν δομικά τυφλό.
 * Δεν είναι επέκτασή του — είναι άλλο ερώτημα, με άλλη θεραπεία (CHECK 3.41).
 *
 * ⚠️ ΤΑ ΣΧΟΛΙΑ ΚΟΒΟΝΤΑΙ ΑΠΟ ΤΟ AST ΕΞ ΟΡΙΣΜΟΥ: τα ίδια τα αρχεία που
 * ΔΙΟΡΘΩΘΗΚΑΝ γράφουν τις παλιές τιμές σε σχόλιο ως τεκμηρίωση της βλάβης.
 * Ένας σαρωτής κειμένου θα κοκκίνιζε πάνω στη ΘΕΡΑΠΕΙΑ (σχήμα Κ7β του 3.50).
 */
'use strict';
const path = require('path');
const fs = require('fs');
const ts = require(path.join(process.cwd(), 'node_modules', 'typescript'));

/** Κάθε ρητή κατάσταση. Καμία σιωπηλή απόρριψη. */
const STATES = {
  ROOT: 'root',
  BOUND: 'bound',
  BOUND_ELSEWHERE: 'bound-elsewhere',
  DECLARED_EXEMPT: 'declared-exempt',
  UNTYPED_VOCABULARY: 'untyped-vocabulary',
  ORPHAN_DECLARATION: 'orphan-declaration',
  REASONLESS_DECLARATION: 'reasonless-declaration',
  ROOT_DRIFT: 'root-drift',
  BELOW_THRESHOLD: 'below-threshold',
};
/** ⛔ Οι μπλοκάρουσες. Τυπώνονται ΠΑΝΤΑ, ακόμα και στο μηδέν. */
const BLOCKING = [
  STATES.UNTYPED_VOCABULARY, STATES.ORPHAN_DECLARATION,
  STATES.REASONLESS_DECLARATION, STATES.ROOT_DRIFT,
];
const MIN_REASON = 40;

/** Ταυτοποιητές μέσα σε type annotation. Regex LITERAL — ποτέ χτισμένο από συμβολοσειρά. */
const IDENTIFIER = /[A-Za-z_$][\w$]*/g;

/** Ονόματα τύπων που «δένουν» μια δήλωση στη ρίζα. */
function bindingNames(vocab) {
  return new Set([vocab.typeName, ...(vocab.derivedTypes || [])]);
}

/** Το κείμενο του type annotation + τυχόν `satisfies`, ως ένα string. */
function typeSurfaceOf(node) {
  const parts = [];
  if (node.type) parts.push(node.type.getText());
  let init = node.initializer;
  while (init && (ts.isAsExpression(init) || ts.isSatisfiesExpression(init))) {
    if (init.type) parts.push(init.type.getText());
    init = init.expression;
  }
  return parts.join(' ');
}

function unwrap(expr) {
  let e = expr;
  while (e && (ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isParenthesizedExpression(e))) {
    e = e.expression;
  }
  return e;
}

/** Οι τιμές που απαριθμεί μια δήλωση — κλειδιά αντικειμένου, στοιχεία πίνακα, μέλη union. */
function enumeratedValues(node) {
  if (ts.isTypeAliasDeclaration(node)) {
    // ⚠️ ΟΧΙ μόνο `A | B | C`. Το `Extract<ProjectStatus, 'a' | 'b'>` κρύβει τις
    // τιμές του μέσα σε TypeReference, και ένας έλεγχος `isUnionTypeNode` τις
    // περνούσε ΑΟΡΑΤΕΣ — σιωπηλή απόρριψη ακριβώς στο ιδίωμα που είναι το
    // ΣΩΣΤΟ (δεμένο υποσύνολο). Μαζεύουμε κάθε string literal type του δέντρου.
    const out = [];
    const walk = t => {
      if (ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal)) out.push(t.literal.text);
      ts.forEachChild(t, walk);
    };
    walk(node.type);
    return out;
  }
  if (!ts.isVariableDeclaration(node) || !node.initializer) return [];
  const init = unwrap(node.initializer);
  if (!init) return [];
  if (ts.isArrayLiteralExpression(init)) {
    return init.elements.filter(ts.isStringLiteral).map(e => e.text);
  }
  if (ts.isObjectLiteralExpression(init)) {
    return init.properties
      .filter(p => p.name && (ts.isStringLiteral(p.name) || ts.isIdentifier(p.name)))
      .map(p => p.name.text);
  }
  return [];
}

/**
 * Σε ΠΟΙΟ άλλο εγγεγραμμένο λεξιλόγιο ανήκει μια δήλωση που είναι αδέσμευτη για το λεξιλόγιο που σαρώνεται· `null` αν σε κανένα.
 *
 * 🔴 **ΓΙΑΤΙ (2026-10-29, ADR-327 §8.5.4)**: λεξιλόγια του ίδιου τομέα μοιράζονται λέξεις — ο τύπος email και ο
 * τύπος τηλεφώνου έχουν έξι κοινές (`work/support/department/sales/secretariat/other`). Χωρίς αυτή την ερώτηση η
 * πύλη κατήγγελλε την **ίδια τη ρίζα** του email ως «αδέσμευτο τηλέφωνο», και κάθε `Record<EmailType, …>` μαζί. Οι
 * δύο διέξοδοι που υπήρχαν τύφλωναν: εξαίρεση **ολόκληρου αρχείου**, ή κατώφλι τόσο ψηλό που χάνει πραγματικά σώματα.
 *
 * Δεμένη σε αδελφό = ο μεταγλωττιστής την ελέγχει ήδη απέναντι σε ΜΙΑ ρίζα — η απόκλιση είναι ήδη μη εκφράσιμη.
 * Δεμένη σε τύπο που **δεν** είναι εγγεγραμμένος δεν σώζεται εδώ: μένει `untyped-vocabulary`.
 */
function boundToSibling(hit, vocabularies) {
  const shadowed = new Set(hit.shadowed || []);
  const identifiers = new Set(((hit.typeSurface || '').match(IDENTIFIER) || []).filter(id => !shadowed.has(id)));
  // Χωρίς `if (other.id === selfId) continue`: εύρημα αδέσμευτο για το σαρωμένο λεξιλόγιο δεν μπορεί να είναι δεμένο σε αυτό
  // (θα ήταν `bound`), και η ρίζα του παρακάμπτεται πριν — η γραμμή ήταν ισοδύναμη μετάλλαξη (M11, 2026-10-29).
  for (const other of vocabularies) {
    if (hit.file === other.root && hit.name === other.rootSymbol) return other.id;
    if ([...bindingNames(other)].some(b => identifiers.has(b))) return other.id;
  }
  return null;
}

/**
 * Τα ονόματα-δεσμοί που το ίδιο το αρχείο ΣΚΙΑΖΕΙ: δηλώνει ομώνυμο (type · interface · enum · class) που ΔΕΝ
 * παράγεται από άλλο δεσμό. Το `type NamedX = Exclude<X, 'other'>` στο αρχείο που το ορίζει ΕΙΝΑΙ το παράγωγο,
 * όχι σκιά· το `type X = 'a' | 'b' | …` είναι τοπικό αντίγραφο.
 */
function shadowedBinders(sf, binders) {
  const shadowed = [];
  const visit = node => {
    const declares = ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)
      || ts.isEnumDeclaration(node) || ts.isClassDeclaration(node);
    if (declares && node.name && binders.has(node.name.text)) {
      const own = node.name.text;
      const derived = ts.isTypeAliasDeclaration(node)
        && (node.type.getText().match(IDENTIFIER) || []).some(id => id !== own && binders.has(id));
      if (!derived) shadowed.push(own);
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  return shadowed;
}

/**
 * ΕΝΑ parse ανά αρχείο, κοινό για ΟΛΑ τα λεξιλόγια (2026-12-06, ADR-812 · μοντέλο ESLint/Semgrep).
 * Το `scanParsed` ΔΙΑΒΑΖΕΙ μόνο το AST (καμία μετάλλαξη), άρα το ίδιο `SourceFile` μοιράζεται με ασφάλεια.
 */
function parseSource(file, text) {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true,
    /\.tsx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** Σάρωση ενός αρχείου έναντι ενός λεξιλογίου (περιτύλιγμα: parse + σάρωση). */
function scanFile(file, text, vocab, relPath) {
  return scanParsed(parseSource(file, text), vocab, relPath);
}

/** Σάρωση ενός ΗΔΗ παρσαρισμένου αρχείου έναντι ενός λεξιλογίου. */
function scanParsed(sf, vocab, relPath) {
  const values = new Set(vocab.values);
  // 🔴 ΔΕΣΜΟΣ ΚΑΤΑ ΤΑΥΤΟΤΗΤΑ, ΟΧΙ ΚΑΤΑ ΟΡΘΟΓΡΑΦΙΑ (2026-10-30, ADR-327 §8.5.4). Ο δεσμός κρίνεται από το ΟΝΟΜΑ
  // του τύπου, άρα ένα αρχείο που δηλώνει ΔΙΚΟ του ομώνυμο (`type SocialPlatform = 'linkedin' | …`) έκανε κάθε
  // `Record<SocialPlatform, …>` δίπλα του «δεμένο» — σε τοπικό αντίγραφο, όχι στη ρίζα. Μετρήθηκε ζωντανά στο
  // `socialUrlGenerator.ts`: δύο πίνακες 7 τιμών μετριούνταν `bound` ενώ η ρίζα είχε 10. Ομώνυμο δηλωμένο ΕΔΩ
  // σκιάζει τη ρίζα ⇒ δεν δένει (η ίδια η ρίζα εξαιρείται: εκεί το όνομα ΕΙΝΑΙ η ρίζα).
  const shadowed = relPath === vocab.root ? [] : shadowedBinders(sf, bindingNames(vocab));
  const binders = new Set([...bindingNames(vocab)].filter(n => !shadowed.includes(n)));
  const found = [];

  const consider = (node, name) => {
    const enumerated = enumeratedValues(node);
    if (!enumerated.length) return;
    const hits = enumerated.filter(v => values.has(v));
    if (hits.length < vocab.threshold) return;
    // Για type alias η «επιφάνεια τύπου» είναι ΟΛΟΣ ο τύπος — εκεί ζει το
    // `Extract<ProjectStatus, …>` που τον δένει στη ρίζα.
    const surface = ts.isTypeAliasDeclaration(node) ? node.type.getText() : typeSurfaceOf(node);
    // «Δεμένο» = ο τύπος αναφέρει ονομαστικά τη ρίζα ή παράγωγό της.
    // ⚠️ ΧΩΡΙΣ RegExp ΕΠΙΤΗΔΕΣ. Η πρώτη γραφή έχτιζε το pattern μέσα σε
    // **template literal**, όπου το \b είναι ο χαρακτήρας BACKSPACE (U+0008)
    // και ΟΧΙ word boundary — το ίδιο ελάττωμα που τεκμηριώνει το CHECK 3.56,
    // ξαναγραμμένο εδώ. Αποτέλεσμα: η πύλη ανέφερε ως αδέσμευτο ένα
    // Record<ProjectStatus, …> που ΕΙΝΑΙ δεμένο, με τον κάδο των δεμένων ΚΕΝΟ.
    // Το έπιασε ο ΠΑΡΟΝΟΜΑΣΤΗΣ, όχι η ανάγνωση.
    const identifiers = new Set(surface.match(IDENTIFIER) || []);
    const bound = [...binders].some(b => identifiers.has(b));
    found.push({
      file: relPath,
      name,
      line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      hits: hits.length,
      enumerated: enumerated.length,
      values: enumerated,
      typeSurface: surface,
      shadowed,
      state: bound ? STATES.BOUND : STATES.UNTYPED_VOCABULARY,
    });
  };

  const visit = node => {
    if (ts.isTypeAliasDeclaration(node)) consider(node, node.name.text);
    else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) consider(node, node.name.text);
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  return found;
}

/** Ορίζει η ρίζα ακόμη το λεξιλόγιο, τιμή προς τιμή; */
function verifyRoot(rootText, rootFile, vocab) {
  const sf = ts.createSourceFile(rootFile, rootText, ts.ScriptTarget.Latest, true);
  let declared = null;
  const visit = node => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === vocab.rootSymbol) {
      const vals = enumeratedValues(node);
      if (vals.length) declared = vals;
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  if (!declared) return { ok: false, reason: `το σύμβολο «${vocab.rootSymbol}» δεν βρέθηκε ως απαρίθμηση` };
  const expected = [...vocab.values].sort().join(',');
  const actual = [...declared].sort().join(',');
  if (expected !== actual) {
    return { ok: false, reason: `η ρίζα δηλώνει [${actual}] ενώ το μητρώο [${expected}]` };
  }
  return { ok: true, declared };
}

/** Η έκδοση του typescript που ΟΝΤΩΣ φορτώθηκε: μπαίνει στο αλάτι της μνήμης (`scan-cache.js`). */
const TS_VERSION = ts.version;

module.exports = { TS_VERSION, STATES, BLOCKING, MIN_REASON, parseSource, scanFile, scanParsed, verifyRoot, enumeratedValues, typeSurfaceOf, boundToSibling };
