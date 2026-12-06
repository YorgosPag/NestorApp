#!/usr/bin/env node
/**
 * CHECK 3.73 — Πύλη λεξιλογίου τομέα (ADR-812)
 *
 * «Είναι κάθε δήλωση που απαριθμεί το λεξιλόγιο ΔΕΜΕΝΗ στη ρίζα του;»
 *
 * 🔴 Η ΑΙΤΙΑ, μετρημένη 2026-08-26 με AST σε 15.344 αρχεία: το ADR-287 δήλωσε
 * SSoT «ProjectStatus» και υπήρχαν ΔΕΚΑΤΡΙΑ σώματα με ΤΕΣΣΕΡΑ ασύμβατα σύνολα
 * τιμών, συν ΔΥΟ ομώνυμα PROJECT_STATUSES (το ένα λεξιλόγιο, το άλλο πίνακας
 * χρωμάτων badge). Το χειρότερο δεν ήταν η ασυμφωνία αλλά ότι ΚΑΝΕΙΣ δεν
 * μπορούσε να τη δει: το types/validation/schemas.ts έκανε Object.keys() πάνω
 * στον πίνακα ΧΡΩΜΑΤΩΝ και το έδινε σε Zod — τα κλειδιά ενός πίνακα
 * παρουσίασης γίνονταν κανόνας εγκυρότητας του API. Από πάνω, το σχόλιο έγραφε
 * «Use centralized status constants (NO MORE DUPLICATES)»: η περιγραφή της
 * διόρθωσης ΗΤΑΝ η απόκλιση (σχήμα CHECK 3.34 · 3.37 · 3.57).
 *
 * 🔑 ΤΟ ΚΡΙΤΗΡΙΟ ΔΕΝ ΕΙΝΑΙ «ΠΟΣΑ ΣΩΜΑΤΑ», ΚΑΙ ΤΟ ΑΠΟΦΑΣΙΣΕ Η ΜΕΤΡΗΣΗ.
 * Η επανάληψη είναι συχνά ΝΟΜΙΜΗ: ένα έργο χρειάζεται χάρτη badge variants
 * (Record<ProjectStatus, GridCardBadgeVariant>), υποσύνολο στόχων μετάβασης
 * (Extract<ProjectStatus, …>) και λεξικό λέξεων-κλειδιών NLU
 * (Partial<Record<ProjectStatus, string[]>>). Καθένας απαριθμεί τις ίδιες τιμές
 * για ΑΛΛΟ λόγο, και η συγχώνευσή τους θα ήταν λάθος. Πύλη που μετρούσε πλήθος
 * θα μπλόκαρε τη ΣΩΣΤΗ αρχιτεκτονική.
 *
 * Το ερώτημα είναι αν η δήλωση είναι ΔΕΜΕΝΗ: αν ο τύπος της αναφέρει τη ρίζα, ο
 * μεταγλωττιστής πιάνει την απόκλιση — μια έβδομη κατάσταση, ή ένα typo, σπάει
 * το build αντί να ξεθωριάσει στην οθόνη. Η απόκλιση γίνεται ΜΗ ΕΚΦΡΑΣΙΜΗ, όχι
 * απλώς ανιχνεύσιμη.
 *
 * 🏆 ΠΟΥ ΞΕΠΕΡΝΑΜΕ (ερευνήθηκε 2026-08-26):
 *  · typescript-eslint — οι δύο σχετικοί κανόνες (no-duplicate-enum-values,
 *    no-duplicate-type-constituents) είναι ΑΝΑ ΑΡΧΕΙΟ. Το «σε πόσα αρχεία ζει
 *    αυτό το σύνολο τιμών, και δείχνουν όλα στο ίδιο;» δεν είναι εκφράσιμο.
 *  · ISO 19650 — ορίζει σωστά ότι το «suitable for review» (S3) ανήκει στο
 *    information container και όχι στο έργο, αλλά είναι πρότυπο σε PDF: κανένας
 *    μηχανισμός δεν το επιβάλλει σε κώδικα.
 *  · Revit / Figma — κρατούν τους δύο άξονες χωριστά εκ σχεδιασμού, αλλά είναι
 *    κλειστά προϊόντα: δεν φυλάνε τον κώδικα κανενός.
 *  · CHECK 3.59 (ADR-792) ρωτά «ένα ΟΝΟΜΑ → ένα σπίτι». Εδώ τα δεκατρία σώματα
 *    είχαν δεκατρία ΔΙΑΦΟΡΕΤΙΚΑ ονόματα και ένα κοινό σύνολο τιμών, άρα ήταν
 *    δομικά τυφλό. Άλλο ερώτημα, άλλη θεραπεία (μάθημα CHECK 3.41) — αλλά ΚΑΜΙΑ
 *    νέα μηχανή: επαναχρησιμοποιεί collectSourceFiles, resolve-specifier και
 *    ts.createSourceFile parse-only (N.17).
 *
 * ⚠️ ΤΟ ΚΛΕΙΣΤΟ ΣΥΝΟΛΟ ΦΥΛΑΕΙ ΚΑΙ ΤΗ ΣΩΣΤΗ ΠΡΑΞΗ: νέο λεξιλόγιο ή νέα εξαίρεση
 * ΜΠΛΟΚΑΡΕΙ ακόμα κι αν είναι σωστή, ώστε να τη δει άνθρωπος. Ένα σύνολο που
 * εγκρίνει σιωπηλά τη δεύτερη σωστή πράξη δεν θα έβλεπε ποτέ την τρίτη.
 *
 * ⚠️ ΜΗΝ το κάνεις ratchet: δεν υπάρχει «λιγότερα αδέσμευτα λεξιλόγια από
 * χθες» — ένα αρκεί για να δεχτεί το API τιμή που η οθόνη δεν ξέρει να
 * ζωγραφίσει. Είναι εφικτό ως zero-tolerance επειδή το ίδιο ρεύμα δουλειάς
 * μηδένισε τους παραβάτες, ΜΕΤΡΗΜΕΝΑ (ήταν 2, έγιναν 0) — όχι ελπιζόμενα.
 *
 * ⚠️ ΜΗΝ λύσεις κόκκινο σβήνοντας λεξιλόγιο από το μητρώο: βγαίνει από την
 * ΕΜΒΕΛΕΙΑ και κάθε δεύτερο σώμα του γίνεται ΑΟΡΑΤΟ — «πράσινο επειδή κανείς
 * δεν κοίταξε». Το orphan-declaration υπάρχει ακριβώς για να μην πληρώνεται
 * αυτό σιωπηλά (μάθημα CHECK 3.59 Κ2).
 *
 * Escape: SKIP_DOMAIN_VOCABULARY=1
 */
'use strict';
const fs = require('fs');
const path = require('path');
const PROJECT_ROOT = path.resolve(__dirname, '..');
const { STATES, BLOCKING, MIN_REASON, parseSource, scanParsed, verifyRoot, boundToSibling } = require('./lib/domain-vocabulary/scan');
const { collectSourceFiles, isAnalysedSourcePath } = require('./lib/module-graph/scan-config');
const { toPosix } = require('./lib/module-graph/resolve-specifier');
const { createCommitView } = require('./lib/git-index-snapshot');
const { gitBlobSha } = require('./lib/cache/content-pack');
const { toLf } = require('./lib/text-eol');
const { runCached, formatCacheLine, printCacheReport } = require('./lib/domain-vocabulary/scan-cache');

const CONFIG_REL = '.domain-vocabulary.json';
const CONFIG_PATH = path.join(PROJECT_ROOT, CONFIG_REL);
const SCANNED_ROOTS = /^(src|packages)\//;

/** Η πηγή του ΔΙΣΚΟΥ — η προεπιλογή (σουίτα, `npm run`). */
function diskSource(root) {
  const readText = abs => {
    try {
      return fs.readFileSync(abs, 'utf8');
    } catch {
      return null;
    }
  };
  return {
    files: collectSourceFiles(root),
    readText,
    // Κλειδί της μνήμης (ADR-812 §9): blob sha του κειμένου ΜΕ LF (ίδιο με το ευρετήριο υπό autocrlf) + μονοπάτι.
    keyOf(abs) {
      const text = readText(abs);
      return text === null ? null : `${gitBlobSha(toLf(text))} ${toPosix(path.relative(root, abs))}`;
    },
  };
}

/**
 * Η ΟΨΗ ΤΟΥ COMMIT (`--index`, ADR-924) — ό,τι θα δεσμευτεί, όχι ό,τι τυχαίνει να είναι στον δίσκο.
 * 🔴 Μετρημένο 2026-10-29: με τον δίσκο, ξένη αστάδιοποίητη δουλειά (νέο λεξιλόγιο στο μητρώο, αρχεία
 * που δεν είχαν σταδιοποιηθεί) έκρινε commits που δεν την περιείχαν — και αντίστροφα, ένα αρχείο
 * σταδιοποιημένο με αδέσμευτη απαρίθμηση θα περνούσε αν ο δίσκος είχε ήδη τη διόρθωση.
 */
function commitSource(root) {
  const view = createCommitView({
    repoRoot: root,
    include: rel => rel === CONFIG_REL || (SCANNED_ROOTS.test(rel) && isAnalysedSourcePath(rel)),
  });
  const relOf = abs => toPosix(path.relative(root, abs));
  return {
    files: view.files.filter(rel => rel !== CONFIG_REL).map(rel => toPosix(path.join(root, rel))),
    readText: abs => view.readText(relOf(abs)),
    // Κλειδί της μνήμης (ADR-812 §9): το blob sha του ΕΥΡΕΤΗΡΙΟΥ, δωρεάν (`ls-files -s`), χωρίς ανάγνωση κειμένου.
    keyOf(abs) {
      const rel = relOf(abs);
      return view.has(rel) ? `${view.entries.get(rel)} ${rel}` : null;
    },
  };
}

function loadConfig(configPath = CONFIG_PATH) {
  return parseConfig(fs.readFileSync(configPath, 'utf8'));
}

function parseConfig(text) {
  if (text === null) throw new Error(`${CONFIG_REL} λείπει από την πηγή — το μητρώο είναι μέρος της πύλης`);
  const cfg = JSON.parse(text);
  if (!Array.isArray(cfg.vocabularies) || cfg.vocabularies.length === 0) {
    throw new Error('.domain-vocabulary.json: κενό vocabularies — φρουρός χωρίς πληθυσμό δεν είναι φρουρός');
  }
  for (const v of cfg.vocabularies) {
    for (const field of ['id', 'root', 'rootSymbol', 'typeName', 'values', 'threshold', 'reason']) {
      if (v[field] === undefined) throw new Error(`λεξιλόγιο «${v.id || '?'}»: λείπει το πεδίο ${field}`);
    }
    if (String(v.reason).trim().length < MIN_REASON) {
      throw new Error(`λεξιλόγιο «${v.id}»: ο λόγος είναι υποχρεωτικός (≥${MIN_REASON} χαρακτήρες)`);
    }
    // 🔴 Κείμενο αντί για πίνακα (`"in_progress"`) θα γινόταν ΣΙΩΠΗΛΟ ΠΡΑΣΙΝΟ: το προφίλτρο θα μετρούσε ΧΑΡΑΚΤΗΡΕΣ.
    if (!Array.isArray(v.values) || !v.values.every(x => typeof x === 'string' && x.length > 0)) {
      throw new Error(`λεξιλόγιο «${v.id}»: το values πρέπει να είναι πίνακας από ΜΗ ΚΕΝΑ κείμενα`);
    }
  }
  return cfg;
}

/**
 * ΜΙΑ ανάγνωση ανά αρχείο, για ΟΛΑ τα λεξιλόγια (2026-10-29).
 *
 * 🔴 Μέχρι σήμερα ο βρόχος ξαναδιάβαζε ΟΛΟ το δέντρο από τον δίσκο μία φορά ΑΝΑ
 * λεξιλόγιο: 18 × 21.580 = ~388.000 αναγνώσεις, 104s μόνη της ⇒ timeout 120s
 * δίπλα στις άλλες πύλες. Το κόστος μεγάλωνε γραμμικά με το μητρώο, άρα κάθε νέο
 * λεξιλόγιο έφερνε την πύλη πιο κοντά στο SKIP_ (μάθημα CHECK 3.52).
 * Εδώ το προφίλτρο κρίνεται για όλα τα λεξιλόγια στο ΙΔΙΟ πέρασμα και κρατιούνται
 * μόνο οι υποψήφιοι (~2.200 αρχεία). Η σειρά αρχείων ανά λεξιλόγιο μένει ίδια.
 *
 * Επιστρέφει υποψήφιους ΣΤΗ ΣΕΙΡΑ ΤΩΝ ΑΡΧΕΙΩΝ, ο καθένας με τα λεξιλόγια που τον κράτησαν (σειρά μητρώου)·
 * με `noPrefilter` κάθε αρχείο κρατιέται για όλα· με `includesPrefilter` κρίνει ο παλιός βρόχος (μόνο για την Κ14).
 */
function readCandidates(files, readText, vocabularies, opts = {}) {
  const keep = opts.noPrefilter ? () => vocabularies
    : opts.includesPrefilter ? includesPrefilter(vocabularies) : regexPrefilter(vocabularies);
  const { memo } = opts;
  const byId = new Map(vocabularies.map(v => [v.id, v]));
  const entries = [];
  let prefilterMs = 0;
  for (const abs of files) {
    // Μνήμη (ADR-812 §9): γνωστό κλειδί ⇒ ούτε ανάγνωση ούτε προφίλτρο· το κείμενο διαβάζεται ΜΟΝΟ αν χρειαστεί parse.
    const known = memo ? memo.pre(abs) : undefined;
    if (known !== undefined) {
      if (known.length) entries.push({ abs, text: null, vocabs: known.map(id => byId.get(id)) });
      continue;
    }
    const text = readText(abs);
    if (text === null) continue;
    const t0 = process.hrtime.bigint();
    const vocabs = keep(text);
    prefilterMs += elapsed(t0);
    if (memo) memo.setPre(abs, vocabs.map(v => v.id));
    if (vocabs.length) entries.push({ abs, text, vocabs });
  }
  return { entries, prefilterMs };
}

const elapsed = t0 => Number(process.hrtime.bigint() - t0) / 1e6;

/**
 * Σημαία ΑΝΑΦΟΡΑΣ `includesPrefilter`: ο παλιός βρόχος, ένα `includes` ανά (αρχείο × λεξιλόγιο × τιμή) — 42,2s στην
 * όψη του commit (ίδια εκτέλεση με το regex: 5,5s). Υπάρχει ΜΟΝΟ για την άγκυρα ισοδυναμίας Κ14 (όπως το `noPrefilter` / `parsePerPair`) — ποτέ στην πύλη.
 */
function includesPrefilter(vocabularies) {
  return text => vocabularies.filter(vocab => {
    let seen = 0;
    for (const value of vocab.values) {
      if (text.includes(value) && ++seen >= vocab.threshold) break;
    }
    return seen >= vocab.threshold;
  });
}

const escapeRegExp = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * ΠΡΟΦΙΛΤΡΟ: ΕΝΑ regex για ΟΛΕΣ τις μοναδικές τιμές, κτισμένο ΜΙΑ φορά ανά εκτέλεση (2026-12-06, ADR-812) — 42,2s → 5,5s.
 * ΑΚΡΙΒΗΣ σημασιολογία του `includes`, όχι προσέγγιση:
 *  · lookahead `(?=(…))` ⇒ ταίριασμα σε ΚΑΘΕ θέση, άρα και τα ΕΠΙΚΑΛΥΠΤΟΜΕΝΑ (ένα `/(…)/g` θα τα κατανάλωνε).
 *  · ΜΑΚΡΥΤΕΡΗ ΠΡΩΤΗ + επέκταση ΠΡΟΘΕΜΑΤΩΝ: κάθε τιμή v που ξεκινά στη θέση p είναι πρόθεμα της μακρύτερης w που
 *    ταιριάζει στο p (και οι δύο είναι προθέματα του κειμένου από το p, |w| ≥ |v|). Άρα «προθέματα του w» = ΟΛΕΣ
 *    οι τιμές που ξεκινούν στο p — π.χ. το `in_progress` φέρνει και το `in`.
 * ⚠️ ΟΧΙ ripgrep: διαβάζει τον δίσκο, όχι την όψη του commit (ADR-924), και το Aho-Corasick του δεν δίνει
 * επικαλυπτόμενα ⇒ θα ΥΠΟ-εκτιμούσε. Το προφίλτρο επιτρέπεται μόνο να ΥΠΕΡ-εκτιμά. Άγκυρα: Κ14.
 */
function regexPrefilter(vocabularies) {
  const distinct = [...new Set(vocabularies.flatMap(v => v.values))];
  for (const v of distinct) {
    if (typeof v !== 'string' || v.length === 0) {
      throw new Error(`ΠΡΟΦΙΛΤΡΟ: κενή ή μη-κειμενική τιμή ${JSON.stringify(v)} στο μητρώο — θα ταίριαζε ΠΑΝΤΟΥ (fail-closed)`);
    }
  }
  const byLen = [...distinct].sort((a, b) => b.length - a.length);
  // Μηδέν τιμές ⇒ `(?=())` θα ταίριαζε παντού με `m[1] === ''` — κανένα regex, κανένα ταίριασμα (όπως το `includes`).
  const re = distinct.length ? new RegExp(`(?=(${byLen.map(escapeRegExp).join('|')}))`, 'g') : null;
  const prefixes = new Map(distinct.map(w => [w, distinct.filter(x => w.startsWith(x))]));
  return text => {
    const has = new Set();
    if (re) for (const m of text.matchAll(re)) for (const p of prefixes.get(m[1])) has.add(p);
    return vocabularies.filter(vocab => {
      let seen = 0; // ανά ΕΜΦΑΝΙΣΗ στο `values`, όχι τομή συνόλων — διπλή τιμή μετρά δύο φορές, όπως στο `includes`
      for (const value of vocab.values) if (has.has(value)) seen += 1;
      return seen >= vocab.threshold;
    });
  };
}

/**
 * Βήμα 1: Η ΡΙΖΑ ΟΡΙΖΕΙ ΑΚΟΜΗ ΤΟ ΛΕΞΙΛΟΓΙΟ, και οι δηλωμένες εξαιρέσεις υπάρχουν με λόγο; Χωρίς αυτό κάθε
 * άλλη ετυμηγορία κρίνεται έναντι μητρώου που δεν αντιστοιχεί σε κώδικα — fail-closed. Επιστρέφει ανά
 * λεξιλόγιο `{ head, exemptions }`· `exemptions === null` ⇒ το λεξιλόγιο ΔΕΝ σαρώνεται.
 */
function verifyVocabularies(vocabularies, source, root, bump) {
  const verified = new Map();
  for (const vocab of vocabularies) {
    const head = [];
    const drift = detail => {
      bump(STATES.ROOT_DRIFT);
      head.push({ state: STATES.ROOT_DRIFT, vocabulary: vocab.id, file: vocab.root, detail });
      verified.set(vocab, { head, exemptions: null });
    };
    const rootAbs = path.join(root, vocab.root);
    const rootText = source.readText(rootAbs);
    if (rootText === null) { drift('η ρίζα δεν υπάρχει'); continue; }
    const verdict = verifyRoot(rootText, rootAbs, vocab);
    if (!verdict.ok) { drift(verdict.reason); continue; }
    bump(STATES.ROOT);
    const exemptions = new Map((vocab.exemptions || []).map(e => [e.file, e]));
    for (const [file, entry] of exemptions) {
      if (source.readText(path.join(root, file)) === null) {
        bump(STATES.ORPHAN_DECLARATION);
        head.push({ state: STATES.ORPHAN_DECLARATION, vocabulary: vocab.id, file,
          detail: 'δηλωμένη εξαίρεση για αρχείο που δεν υπάρχει' });
      } else if (!entry.reason || String(entry.reason).trim().length < MIN_REASON) {
        bump(STATES.REASONLESS_DECLARATION);
        head.push({ state: STATES.REASONLESS_DECLARATION, vocabulary: vocab.id, file,
          detail: `ο λόγος είναι υποχρεωτικός (≥${MIN_REASON} χαρακτήρες)` });
      }
    }
    verified.set(vocab, { head, exemptions });
  }
  return verified;
}

/**
 * Κατάσταση κάθε εύρηματος ενός ζεύγους (αρχείο × λεξιλόγιο) — δεμένο σε αδελφό · δηλωμένη εξαίρεση · ως έχει.
 *
 * 🔴 ΤΟ ΑΡΧΕΙΟ ΤΗΣ ΡΙΖΑΣ ΣΑΡΩΝΕΤΑΙ ΚΙ ΑΥΤΟ — ΔΙΟΡΘΩΘΗΚΕ 2026-09-02 (ADR-841 Α9.4). Μέχρι τότε η γραμμή ήταν
 * `if (rel === vocab.root) continue;` και παρέκαμπτε ΟΛΟΚΛΗΡΟ το αρχείο, όχι μόνο τη ρίζα: κάθε ΔΕΥΤΕΡΗ
 * απαρίθμηση γραμμένη ΔΙΠΛΑ στη ρίζα ήταν ΑΟΡΑΤΗ. ⚠️ Παρακάμπτεται ΜΟΝΟ ο κόμβος της ρίζας, ονομαστικά — το
 * `verifyRoot` την έχει ήδη κρίνει, και χωρίς αυτή την εξαίρεση θα μετριόταν δεύτερη φορά ως `untyped-vocabulary`.
 */
function classifyHits(hits, rel, vocab, ctx) {
  const skipSymbol = rel === vocab.root ? vocab.rootSymbol : null;
  const { exemptions } = ctx.verified.get(vocab);
  const body = ctx.body.get(vocab);
  for (const hit of hits) {
    if (hit.name === skipSymbol) continue; // η ίδια η ρίζα — κρίθηκε από το verifyRoot
    const sibling = hit.state === STATES.UNTYPED_VOCABULARY ? boundToSibling(hit, ctx.vocabularies) : null;
    const state = sibling !== null
      ? STATES.BOUND_ELSEWHERE
      : hit.state === STATES.UNTYPED_VOCABULARY && exemptions.has(rel)
        ? STATES.DECLARED_EXEMPT
        : hit.state;
    ctx.bump(state);
    if (state !== STATES.BOUND) body.push({ ...hit, state, vocabulary: vocab.id, ...(sibling ? { boundTo: sibling } : {}) });
  }
}

/** Ένα parse· `null` = μη αναλύσιμο αρχείο (το φυλά το CHECK 3.70, όχι αυτό). */
function parseEntry(entry, ctx) {
  const t0 = process.hrtime.bigint();
  ctx.stats.parses += 1;
  try {
    return parseSource(entry.abs, entry.text === null ? ctx.readText(entry.abs) : entry.text);
  } catch {
    return null;
  } finally {
    ctx.stats.ms.parse += elapsed(t0);
  }
}

/** Ένα ζεύγος (αρχείο × λεξιλόγιο) πάνω σε ΗΔΗ παρσαρισμένο αρχείο. Αποτυχία ανάλυσης ⇒ παραλείπεται ΜΟΝΟ το ζεύγος. */
function scanPair(sf, entry, vocab, ctx) {
  ctx.stats.pairs += 1;
  const rel = toPosix(path.relative(ctx.root, entry.abs));
  const t0 = process.hrtime.bigint();
  let hits;
  try {
    hits = scanParsed(sf, vocab, rel);
  } catch {
    return;
  } finally {
    ctx.stats.ms.scan += elapsed(t0);
  }
  if (ctx.memo) ctx.memo.setHits(entry.abs, vocab.id, hits);
  classifyHits(hits, rel, vocab, ctx);
}

const scanned = (vocab, ctx) => ctx.verified.get(vocab).exemptions !== null;

/**
 * Βήμα 2 (προεπιλογή): πέρασμα ΑΡΧΕΙΟ-εξωτερικό — ΕΝΑ parse ανά υποψήφιο, κοινό για όλα τα λεξιλόγια που τον
 * κράτησε το προφίλτρο (μοντέλο ESLint/Semgrep). Το `sf` αφήνεται αμέσως: ΟΧΙ Map όλων των AST (κίνδυνος OOM
 * δίπλα στους άλλους workers). Κάθε λεξιλόγιο γράφει στο ΔΙΚΟ του `body`, στη σειρά των αρχείων — άρα η σειρά
 * ευρημάτων ανά λεξιλόγιο είναι ίδια με το πέρασμα ανά ζεύγος.
 */
function scanPerFile(entries, ctx) {
  for (const entry of entries) {
    const live = entry.vocabs.filter(v => scanned(v, ctx));
    let sf; // parse ΜΟΝΟ αν κάποιο ζεύγος λείπει από τη μνήμη (ADR-812 §9)
    for (const vocab of live) {
      const cached = ctx.memo ? ctx.memo.hits(entry.abs, vocab.id) : undefined;
      if (cached !== undefined) {
        ctx.stats.pairs += 1;
        classifyHits(cached, toPosix(path.relative(ctx.root, entry.abs)), vocab, ctx);
        continue;
      }
      if (sf === undefined) sf = parseEntry(entry, ctx);
      if (sf === null) break; // μη αναλύσιμο: κανένα ζεύγος του (στη μνήμη γράφονται μόνο επιτυχίες)
      scanPair(sf, entry, vocab, ctx);
    }
  }
}

/**
 * Σημαία ΑΝΑΦΟΡΑΣ `parsePerPair`: ο παλιός βρόχος ΛΕΞΙΛΟΓΙΟ-εξωτερικός, ένα parse ανά ζεύγος. Υπάρχει ΜΟΝΟ για την
 * άγκυρα ισοδυναμίας Κ9 (όπως το `noPrefilter` για την Κ4) — ποτέ στην πύλη.
 */
function scanPerPair(entries, ctx) {
  for (const vocab of ctx.vocabularies) {
    if (!scanned(vocab, ctx)) continue;
    for (const entry of entries) {
      if (!entry.vocabs.includes(vocab)) continue;
      const sf = parseEntry(entry, ctx);
      if (sf !== null) scanPair(sf, entry, vocab, ctx);
    }
  }
}

function measure(opts = {}) {
  const root = opts.root || PROJECT_ROOT;
  const source = opts.source || diskSource(root);
  const cfg = opts.config || (opts.source ? parseConfig(source.readText(path.join(root, CONFIG_REL))) : loadConfig(opts.configPath));
  const files = opts.files || source.files;
  if (!opts.files && files.length < 1000) {
    throw new Error(`ΦΡΟΥΡΟΣ: μόνο ${files.length} αρχεία σαρώθηκαν — η σάρωση δεν κοίταξε`);
  }
  const tally = Object.fromEntries(Object.values(STATES).map(s => [s, 0]));
  const bump = s => {
    if (!(s in tally)) throw new Error(`ΑΓΝΩΣΤΗ ΚΑΤΑΣΤΑΣΗ: ${s}`);
    tally[s] += 1;
  };

  // ⚠️ ΠΡΟΦΙΛΤΡΟ ΚΕΙΜΕΝΟΥ — 17,9s → ~2s. Είναι ΑΣΦΑΛΕΣ και ο λόγος είναι δομικός, όχι εμπειρικός: μια δήλωση
  // που απαριθμεί ≥threshold τιμές του λεξιλογίου ΠΡΕΠΕΙ να περιέχει τουλάχιστον τόσες από αυτές ως κείμενο στο
  // αρχείο — το AST δεν μπορεί να δει ταυτοποιητή που δεν υπάρχει στα bytes. Το φίλτρο ΥΠΕΡ-εκτιμά (περνά και
  // σχόλια, που το AST μετά αγνοεί) και ποτέ δεν υπο-εκτιμά. Επαληθευμένο ζωντανά (άγκυρα Κ4).
  // ⚠️ Πύλη που κοστίζει 18s δεν είναι αυστηρότερη — είναι ανενεργή, γιατί ο επόμενος βάζει SKIP_ (μάθημα CHECK 3.52).
  const tRead = process.hrtime.bigint();
  const { entries, prefilterMs } = readCandidates(files, source.readText, cfg.vocabularies, opts);
  const stats = { files: files.length, candidates: entries.length, pairs: 0, parses: 0,
    ms: { read: elapsed(tRead) - prefilterMs, prefilter: prefilterMs, parse: 0, scan: 0 } };

  // Βήμα 1: ρίζες + εξαιρέσεις ανά λεξιλόγιο. Βήμα 2: σάρωση. Βήμα 3: συναρμολόγηση ΑΝΑ ΛΕΞΙΛΟΓΙΟ
  // (`head` πριν από `body`) ⇒ ίδια σειρά ευρημάτων με τον παλιό βρόχο λεξιλόγιο-εξωτερικό (άγκυρα Κ9).
  const verified = verifyVocabularies(cfg.vocabularies, source, root, bump);
  const ctx = { root, bump, stats, verified, vocabularies: cfg.vocabularies, memo: opts.memo, readText: source.readText,
    body: new Map(cfg.vocabularies.map(v => [v, []])) };
  (opts.parsePerPair ? scanPerPair : scanPerFile)(entries, ctx);
  const findings = cfg.vocabularies.flatMap(v => [...verified.get(v).head, ...ctx.body.get(v)]);
  const candidateList = entries.map(e => [toPosix(path.relative(root, e.abs)), e.vocabs.map(v => v.id)]);
  return { findings, tally, vocabularies: cfg.vocabularies.length, stats, candidateList };
}

function report(result, log = console.log) {
  const { tally, findings } = result;
  log('');
  log('🏷️  CHECK 3.73 — Πύλη λεξιλογίου τομέα (ADR-812)');
  log('');
  log(`   λεξιλόγια στο μητρώο: ${result.vocabularies}`);
  if (result.stats) {
    const { stats: s } = result;
    const ms = n => `${Math.round(n)}ms`;
    log(`   σάρωση: ${s.files} αρχεία → ${s.candidates} υποψήφια · ${s.parses} parse για ${s.pairs} ζεύγη ` +
      `(ανάγνωση ${ms(s.ms.read)} · προφίλτρο ${ms(s.ms.prefilter)} · parse ${ms(s.ms.parse)} · ανάλυση ${ms(s.ms.scan)})`);
  }
  log('');
  // ⚠️ Οι μπλοκάρουσες τυπώνονται ΠΑΝΤΑ, ακόμα και στο μηδέν: ένα «0» που δεν
  // τυπώνεται διαβάζεται ως «δεν υπάρχει τέτοιος έλεγχος» (μάθημα CHECK 3.48).
  for (const s of BLOCKING) log(`   ⛔ ${s.padEnd(24)} ${tally[s]}`);
  log('');
  for (const s of [STATES.ROOT, STATES.BOUND, STATES.BOUND_ELSEWHERE, STATES.DECLARED_EXEMPT]) {
    log(`   ✅ ${s.padEnd(24)} ${tally[s]}`);
  }
  const blocking = findings.filter(f => BLOCKING.includes(f.state));
  if (blocking.length) {
    log('');
    log('   ── ΕΥΡΗΜΑΤΑ ──');
    for (const f of blocking) {
      log(`   ⛔ ${f.state}  ${f.file}${f.line ? ':' + f.line : ''}  ${f.name || ''}`);
      if (f.typeSurface !== undefined) {
        log(`        τύπος: «${(f.typeSurface || '—').replace(/\s+/g, ' ')}»`);
        log(`        τιμές: ${f.values.join(' · ')}`);
        log('        ΘΕΡΑΠΕΙΑ: δώσε του τύπο που αναφέρει τη ρίζα —');
        log('                  Record<ProjectStatus, …> · Partial<Record<…>> ·');
        log('                  Extract<ProjectStatus, …> · satisfies readonly ProjectStatus[]');
      } else if (f.detail) {
        log(`        ${f.detail}`);
      }
    }
  }
  return blocking.length;
}

/** `measureOpts` μόνο για τα tests (μίνι-repo, `cacheArgs` για τη μνήμη)· η πύλη το καλεί χωρίς. */
function main(argv = process.argv.slice(2), measureOpts = {}) {
  if (process.env.SKIP_DOMAIN_VOCABULARY === '1') {
    console.log('⏭️  CHECK 3.73 παραλείφθηκε (SKIP_DOMAIN_VOCABULARY=1)');
    return 0;
  }
  // Αναφορά της μνήμης (ADR-812 §9): ημερολόγιο + κριτήριο εξόδου από τη σκιά. ΑΝΑΦΟΡΑ, όχι πύλη ⇒ πάντα 0.
  if (argv.includes('--cache-report')) return printCacheReport({ root: PROJECT_ROOT, cfg: loadConfig() });
  let result;
  let cache;
  try {
    const root = measureOpts.root || PROJECT_ROOT;
    const source = measureOpts.source || (argv.includes('--index') ? commitSource(root) : diskSource(root));
    const cfg = measureOpts.config || parseConfig(source.readText(path.join(root, CONFIG_REL)));
    const opts = { ...measureOpts, root, source, config: cfg };
    ({ result, cache } = runCached({ measure, opts, cfg, source, root, ...(measureOpts.cacheArgs || {}) }));
  } catch (err) {
    // Fail-closed ΜΕ ΟΝΟΜΑ: λάθος μητρώο (π.χ. κενή τιμή) ⇒ αποτυχία της πύλης, όχι stack trace.
    console.log('');
    console.log(`❌ CHECK 3.73 ΑΠΕΤΥΧΕ — ${err.message}`);
    console.log('');
    return 1;
  }
  const blocking = report(result);
  console.log(formatCacheLine(cache));
  if (blocking > 0) {
    console.log('');
    console.log(`❌ CHECK 3.73 ΑΠΕΤΥΧΕ — ${blocking} μπλοκάρουσα(ες) παραβίαση(εις)`);
    console.log('');
    return 1;
  }
  console.log('');
  console.log('✅ CHECK 3.73 — κάθε δήλωση του λεξιλογίου είναι δεμένη στη ρίζα της');
  console.log('');
  return 0;
}

if (require.main === module) process.exit(main());
module.exports = { measure, report, main, loadConfig, diskSource, commitSource, readCandidates, STATES, BLOCKING };
