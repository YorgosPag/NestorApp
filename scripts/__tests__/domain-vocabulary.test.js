/**
 * ΑΓΚΥΡΕΣ — CHECK 3.73 / ADR-812: πύλη λεξιλογίου τομέα.
 *
 * ⚠️ ΟΙ ΜΕΤΑΛΛΑΞΕΙΣ ΕΙΝΑΙ ΣΤΙΣ ΕΙΣΟΔΟΥΣ, όχι στην πύλη: μίνι-repo χτισμένο από
 * τα ΠΡΑΓΜΑΤΙΚΑ αρχεία του δέντρου, μία γραμμή αλλαγή τη φορά. Ένα fixture
 * γραμμένο στο χέρι θα αποδείκνυε ότι η πύλη διαβάζει σωστά ό,τι της έγραψα —
 * όχι ότι διαβάζει σωστά τον κώδικα που τρέχει.
 *
 * ⚠️ Ο μεταλλάκτης ΟΥΡΛΙΑΖΕΙ αν η μετάλλαξη δεν άλλαξε τίποτα (μάθημα CHECK
 * 3.44 Μ11): «RED» πάνω σε μετάλλαξη που δεν εφαρμόστηκε αποδεικνύει τίποτα.
 *
 * @jest-environment node
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const gate = require('../check-domain-vocabulary');
const { STATES } = require('../lib/domain-vocabulary/scan');

const REPO = path.resolve(__dirname, '..', '..');
const CONFIG = path.join(REPO, '.domain-vocabulary.json');

/** Τέλος γραμμής για τα fixtures που **γράφονται** εδώ (Μ12). Ο parser δέχεται και τα δύο. */
const EOL = '\n';

/** Τα αρχεία που συμμετέχουν, με τις ΠΡΑΓΜΑΤΙΚΕΣ διαδρομές τους. */
const REAL_FILES = [
  'src/constants/project-statuses.ts',
  'src/domain/cards/project/useProjectCardModel.ts',
  'src/config/project-mutation-impact.ts',
  'src/services/ai-pipeline/modules/uc-011-admin-project-status/project-status-formatter.ts',
];

/**
 * Το λεξιλόγιο που ΔΟΚΙΜΑΖΕΙ το μίνι-repo — και **μόνο** αυτό.
 *
 * 🔴 **ΓΙΑΤΙ ΦΙΛΤΡΑΡΕΤΑΙ ΤΟ ΜΗΤΡΩΟ** *(2026-09-02, ADR-841 Α9.4)*. Μέχρι σήμερα το
 * `miniRepo()` αντέγραφε **ολόκληρο** το `.domain-vocabulary.json` αλλά **μόνο τα
 * τέσσερα αρχεία** του `project-status`. Με **ένα** λεξιλόγιο στο μητρώο αυτό ήταν
 * αόρατο· με το **δεύτερο** (`registry-authority`) το μίνι-repo άρχισε να αναφέρει
 * **8 μπλοκάρουσες παραβιάσεις** — `root-drift` και `orphan-declaration` για μια
 * ρίζα που **υπάρχει στο δέντρο αλλά δεν αντιγράφηκε εδώ**. Δηλαδή τρία tests
 * κοκκίνιζαν για **τον λόγο που ο έλεγχός τους λέει ότι αποκλείει**.
 *
 * ⚠️ **Οι ισχυρισμοί είναι ενικοί, επίτηδες**: `tally[ROOT] === 1` ·
 * `tally[DECLARED_EXEMPT] === 1`. Ένα φιλτραρισμένο μητρώο τους κρατά **σταθερούς**
 * όσα λεξιλόγια κι αν αποκτήσει το έργο· η εναλλακτική *(προσθήκη των νέων αρχείων
 * στο `REAL_FILES`)* θα τους έκανε **κινούμενους αριθμούς** που κάθε μελλοντικό
 * λεξιλόγιο θα χρειαζόταν να ξαναμετρήσει.
 *
 * ⛔ **ΜΗΝ το επεκτείνεις σε «όλα τα λεξιλόγια».** Το **πραγματικό** δέντρο —
 * ολόκληρο το μητρώο, όλα τα αρχεία — το ελέγχει το **Μ0γ**, που καλεί
 * `gate.measure()` **χωρίς** ρίζα. Εδώ δοκιμάζεται η **μηχανή**, εκεί το **δέντρο**.
 */
const MINI_REPO_VOCABULARY = 'project-status';

let tmpRoot;

/** Μίνι-repo από τα πραγματικά αρχεία. Επιστρέφει τη ρίζα του. */
function miniRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'domvocab-'));
  for (const rel of REAL_FILES) {
    const src = path.join(REPO, rel);
    if (!fs.existsSync(src)) throw new Error(`ΦΡΟΥΡΟΣ: λείπει το πραγματικό αρχείο ${rel}`);
    const dest = path.join(root, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
  // Το ΠΡΑΓΜΑΤΙΚΟ μητρώο, περιορισμένο στο λεξιλόγιο που έχει αρχεία εδώ.
  const cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  const kept = cfg.vocabularies.filter(v => v.id === MINI_REPO_VOCABULARY);
  if (kept.length !== 1) {
    throw new Error(
      `ΦΡΟΥΡΟΣ: το «${MINI_REPO_VOCABULARY}» δεν βρέθηκε ΜΙΑ φορά στο μητρώο (${kept.length}) — ` +
        'μετονομάστηκε ή διαγράφηκε; Το μίνι-repo θα δοκίμαζε κενό μητρώο.',
    );
  }
  fs.writeFileSync(
    path.join(root, '.domain-vocabulary.json'),
    JSON.stringify({ ...cfg, vocabularies: kept }, null, 2),
  );
  return root;
}

const filesOf = root => REAL_FILES.map(r => path.join(root, r));

function run(root, extra = {}) {
  return gate.measure({
    root,
    files: filesOf(root),
    configPath: path.join(root, '.domain-vocabulary.json'),
    ...extra,
  });
}

/**
 * Μεταλλάσσει ΜΙΑ φορά και ΟΥΡΛΙΑΖΕΙ αν δεν άλλαξε τίποτα.
 *
 * 🔑 **Ο κανόνας ζει στο `./_mutate` (2026-08-30)**. Προσωρινή ρίζα ⇒ καμία επαναφορά ⇒
 * καλείται ο **καθαρός** κανόνας, όχι η τελετουργία του δίσκου. Το «ΜΙΑ φορά» παύει να είναι
 * **ελπίδα** και γίνεται **απαίτηση**: δύο εμφανίσεις πλέον ουρλιάζουν, αντί να χτυπηθεί
 * σιωπηλά η πρώτη.
 */
function mutate(root, rel, from, to) {
  const p = path.join(root, rel);
  fs.writeFileSync(p, mutateText(fs.readFileSync(p, 'utf8'), from, to, { label: rel }));
}

const { mutateText } = require('./_mutate');

function mutateConfig(root, fn) {
  const p = path.join(root, '.domain-vocabulary.json');
  const cfg = JSON.parse(fs.readFileSync(p, 'utf8'));
  const before = JSON.stringify(cfg);
  fn(cfg);
  if (JSON.stringify(cfg) === before) throw new Error('ΑΚΥΡΗ ΜΕΤΑΛΛΑΞΗ: το μητρώο δεν άλλαξε');
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2));
}

const blocking = result => result.findings.filter(f => gate.BLOCKING.includes(f.state));

beforeEach(() => { tmpRoot = miniRepo(); });
afterEach(() => { fs.rmSync(tmpRoot, { recursive: true, force: true }); });

describe('CHECK 3.73 — Μ0: το καθαρό δέντρο', () => {
  it('Μ0α ΠΑΡΟΝΟΜΑΣΤΗΣ — η πύλη ΚΟΙΤΑΖΕΙ: βρίσκει ρίζα και δεμένα σώματα', () => {
    const r = run(tmpRoot);
    expect(r.tally[STATES.ROOT]).toBe(1);
    expect(r.tally[STATES.BOUND]).toBeGreaterThanOrEqual(3);
  });

  it('Μ0β — καμία μπλοκάρουσα παραβίαση σε καθαρό δέντρο', () => {
    expect(blocking(run(tmpRoot))).toEqual([]);
  });

  it('Μ0γ — το ΠΡΑΓΜΑΤΙΚΟ δέντρο είναι πράσινο (όχι μόνο το μίνι-repo)', () => {
    expect(blocking(gate.measure())).toEqual([]);
  });
});

describe('CHECK 3.73 — μεταλλάξεις ΣΤΙΣ ΕΙΣΟΔΟΥΣ', () => {
  it('Μ1 — χαλαρός τύπος σε σώμα του λεξιλογίου ⇒ untyped-vocabulary', () => {
    mutate(tmpRoot, 'src/domain/cards/project/useProjectCardModel.ts',
      'Record<ProjectStatus, GridCardBadgeVariant>', 'Record<string, GridCardBadgeVariant>');
    const found = blocking(run(tmpRoot));
    expect(found.map(f => f.state)).toContain(STATES.UNTYPED_VOCABULARY);
    expect(found[0].file).toContain('useProjectCardModel');
  });

  it('Μ2 — χειρόγραφο literal union ⇒ untyped-vocabulary', () => {
    // ⚠️ Το pattern ΔΕΝ πιάνει νέα γραμμή: τα αρχεία είναι CRLF σε Windows
    // (core.autocrlf=true) και ένα «\n» δεν θα ταίριαζε ΠΟΤΕ. Ο φρουρός «ΑΚΥΡΗ
    // ΜΕΤΑΛΛΑΞΗ» το έπιασε — χωρίς αυτόν, μια μετάλλαξη που δεν εφαρμόστηκε θα
    // «αποδείκνυε» φρουρό που στην πραγματικότητα δεν δοκιμάστηκε ποτέ.
    // ⚠️ ΚΑΙ Η ΠΡΩΤΗ ΕΚΔΟΧΗ ΤΗΣ ΜΕΤΑΛΛΑΞΗΣ ΗΤΑΝ ΛΑΘΟΣ ΣΤΟΧΟΣ: άλλαζε το
    // `Extract<` σε `Exclude<`, που εξακολουθεί να αναφέρει τη ρίζα — άρα η
    // δήλωση παρέμενε ΣΩΣΤΑ δεμένη και η άγκυρα κοκκίνιζε χωρίς λόγο. Ο δεσμός
    // είναι το ΟΝΟΜΑ ΤΗΣ ΡΙΖΑΣ μέσα στον τύπο, όχι ο τελεστής γύρω του.
    mutate(tmpRoot, 'src/config/project-mutation-impact.ts', '  ProjectStatus,', '  string,');
    expect(blocking(run(tmpRoot)).map(f => f.state)).toContain(STATES.UNTYPED_VOCABULARY);
  });

  it('Μ3 — Partial<Record<…>> που χάνει τη ρίζα ⇒ untyped-vocabulary', () => {
    mutate(tmpRoot, 'src/services/ai-pipeline/modules/uc-011-admin-project-status/project-status-formatter.ts',
      'Partial<Record<ProjectStatus, string[]>>', 'Record<string, string[]>');
    expect(blocking(run(tmpRoot)).map(f => f.state)).toContain(STATES.UNTYPED_VOCABULARY);
  });

  it('Μ4 — η ρίζα χάνει τιμή ⇒ root-drift (ΟΧΙ σιωπηλά «καθαρό»)', () => {
    mutate(tmpRoot, 'src/constants/project-statuses.ts', "  'deleted',\n]", ']');
    const found = blocking(run(tmpRoot));
    expect(found.map(f => f.state)).toContain(STATES.ROOT_DRIFT);
  });

  it('Μ5 — η ρίζα αποκτά τιμή που το μητρώο δεν ξέρει ⇒ root-drift', () => {
    mutate(tmpRoot, 'src/constants/project-statuses.ts', "  'deleted',\n]", "  'deleted',\n  'review',\n]");
    expect(blocking(run(tmpRoot)).map(f => f.state)).toContain(STATES.ROOT_DRIFT);
  });

  it('Μ6 — η ρίζα λείπει τελείως ⇒ root-drift, ποτέ σιωπηλή παράλειψη', () => {
    fs.unlinkSync(path.join(tmpRoot, 'src/constants/project-statuses.ts'));
    const found = blocking(run(tmpRoot));
    expect(found.map(f => f.state)).toContain(STATES.ROOT_DRIFT);
  });
});

describe('CHECK 3.73 — το κλειστό σύνολο δηλώσεων', () => {
  it('Μ7 — δηλωμένη εξαίρεση για ανύπαρκτο αρχείο ⇒ orphan-declaration', () => {
    mutateConfig(tmpRoot, cfg => {
      cfg.vocabularies[0].exemptions = [{
        file: 'src/does/not/exist.ts',
        reason: 'λόγος αρκετά μακρύς ώστε να περάσει το κατώφλι των σαράντα χαρακτήρων',
      }];
    });
    expect(blocking(run(tmpRoot)).map(f => f.state)).toContain(STATES.ORPHAN_DECLARATION);
  });

  it('Μ8 — εξαίρεση χωρίς επαρκή λόγο ⇒ reasonless-declaration', () => {
    mutateConfig(tmpRoot, cfg => {
      cfg.vocabularies[0].exemptions = [{ file: 'src/constants/project-statuses.ts', reason: 'γιατί ναι' }];
    });
    expect(blocking(run(tmpRoot)).map(f => f.state)).toContain(STATES.REASONLESS_DECLARATION);
  });

  it('Μ9 — εξαίρεση ΜΕ λόγο σιωπά το εύρημα, χωρίς να το εξαφανίζει από τη λογιστική', () => {
    mutate(tmpRoot, 'src/domain/cards/project/useProjectCardModel.ts',
      'Record<ProjectStatus, GridCardBadgeVariant>', 'Record<string, GridCardBadgeVariant>');
    mutateConfig(tmpRoot, cfg => {
      cfg.vocabularies[0].exemptions = [{
        file: 'src/domain/cards/project/useProjectCardModel.ts',
        reason: 'δοκιμαστική εξαίρεση με λόγο αρκετά μακρύ για το κατώφλι των σαράντα χαρακτήρων',
      }];
    });
    const r = run(tmpRoot);
    expect(blocking(r)).toEqual([]);
    expect(r.tally[STATES.DECLARED_EXEMPT]).toBe(1);   // ΜΕΤΡΙΕΤΑΙ, δεν εξαφανίζεται
  });

  it('Μ10 — κενό μητρώο ⇒ ΑΡΝΗΣΗ, ποτέ «0 παραβιάσεις»', () => {
    mutateConfig(tmpRoot, cfg => { cfg.vocabularies = []; });
    expect(() => run(tmpRoot)).toThrow(/κενό vocabularies/);
  });

  it('Μ11 — λεξιλόγιο χωρίς λόγο ⇒ ΑΡΝΗΣΗ κατά τη φόρτωση', () => {
    mutateConfig(tmpRoot, cfg => { cfg.vocabularies[0].reason = 'λίγα'; });
    expect(() => run(tmpRoot)).toThrow(/λόγος είναι υποχρεωτικός/);
  });
});

describe('CHECK 3.73 — Μ12: το ΑΡΧΕΙΟ ΤΗΣ ΡΙΖΑΣ δεν είναι τυφλό σημείο', () => {
  /**
   * 🔴 **ΤΟ ΚΕΝΟ ΠΟΥ ΕΚΛΕΙΣΕ (2026-09-02, ADR-841 Α9.4).** Η πύλη έγραφε
   * `if (rel === vocab.root) continue;` και παρέκαμπτε **ΟΛΟΚΛΗΡΟ** το αρχείο της
   * ρίζας. Άρα μια δεύτερη απαρίθμηση γραμμένη **δίπλα** στη ρίζα — το πιο φυσικό
   * μέρος να τη γράψει κανείς — ήταν **αόρατη**: «πράσινο επειδή κανείς δεν
   * κοίταξε», δηλαδή ακριβώς η βλάβη που αυτή η πύλη υπάρχει για να κλείσει.
   *
   * Δεν φαινόταν επειδή το `project-statuses.ts` δεν έχει δεύτερο σώμα. Η άγκυρα
   * **φτιάχνει** ένα και απαιτεί να το δει.
   */
  it('Μ12α — αδέσμευτη απαρίθμηση ΜΕΣΑ στο αρχείο της ρίζας ΜΠΛΟΚΑΡΕΙ', () => {
    const rel = 'src/constants/project-statuses.ts';
    const p = path.join(tmpRoot, rel);
    fs.appendFileSync(
      p,
      [
        '',
        'export const STATUS_ICONS = {',
        "  planning: 'a', in_progress: 'b', completed: 'c', on_hold: 'd', cancelled: 'e',",
        '} as const;',
        '',
      ].join(EOL),
    );
    const found = blocking(run(tmpRoot));
    expect(found).toHaveLength(1);
    expect(found[0].name).toBe('STATUS_ICONS');
    expect(found[0].state).toBe(STATES.UNTYPED_VOCABULARY);
  });

  it('Μ12β ΠΑΡΟΝΟΜΑΣΤΗΣ — η ΙΔΙΑ η ρίζα ΔΕΝ μετριέται δεύτερη φορά ως αδέσμευτη', () => {
    // Η ρίζα δεν αναφέρει τον εαυτό της στον τύπο της· χωρίς ονομαστική εξαίρεση
    // θα κοκκίνιζε ως untyped-vocabulary σε κάθε καθαρό δέντρο.
    const r = run(tmpRoot);
    expect(blocking(r)).toEqual([]);
    expect(r.tally[STATES.ROOT]).toBe(1);
  });

  it('Μ12γ — δεμένη απαρίθμηση δίπλα στη ρίζα ΠΕΡΝΑ (καμία υπερ-ευαισθησία)', () => {
    const rel = 'src/constants/project-statuses.ts';
    fs.appendFileSync(
      path.join(tmpRoot, rel),
      [
        '',
        'export const STATUS_ICONS: Readonly<Record<ProjectStatus, string>> = {',
        "  planning: 'a', in_progress: 'b', completed: 'c', on_hold: 'd', cancelled: 'e',",
        "  deleted: 'f',",
        '} as const;',
        '',
      ].join(EOL),
    );
    expect(blocking(run(tmpRoot))).toEqual([]);
  });
});

describe('CHECK 3.73 — Μ13: λεξιλόγια-ΑΔΕΛΦΙΑ που μοιράζονται λέξεις', () => {
  /**
   * 🔴 **ΤΟ ΚΕΝΟ ΠΟΥ ΕΚΛΕΙΣΕ (2026-10-29, ADR-327 §8.5.4).** Ο τύπος email και ο τύπος τηλεφώνου μοιράζονται έξι
   * λέξεις (`work/support/department/sales/secretariat/other`). Η πύλη ρωτούσε μόνο «δεμένο στη ΔΙΚΗ μου ρίζα;» ⇒
   * κατήγγελλε την **ίδια τη ρίζα** του email ως «αδέσμευτο τηλέφωνο». Οι διέξοδοι που υπήρχαν τύφλωναν: εξαίρεση
   * ΟΛΟΚΛΗΡΟΥ αρχείου, ή κατώφλι τόσο ψηλό που χάνει πραγματικά σώματα.
   *
   * Το αδέλφι εδώ μοιράζεται **τέσσερις** λέξεις με το `project-status` (= το κατώφλι του).
   */
  const SIBLING_REL = 'src/lib/sibling-vocabulary.ts';
  const SIBLING = {
    id: 'sibling-stage',
    root: SIBLING_REL,
    rootSymbol: 'SIBLING_STAGES',
    typeName: 'SiblingStage',
    values: ['planning', 'in_progress', 'completed', 'on_hold', 'review'],
    threshold: 5,
    reason: 'Αδελφό λεξιλόγιο μόνο για την άγκυρα Μ13 — μοιράζεται τέσσερις λέξεις με το project-status.',
  };

  function writeSibling(extraLines = []) {
    const p = path.join(tmpRoot, SIBLING_REL);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, [
      "export const SIBLING_STAGES = ['planning', 'in_progress', 'completed', 'on_hold', 'review'] as const;",
      'export type SiblingStage = (typeof SIBLING_STAGES)[number];',
      'export const SIBLING_ICONS: Readonly<Record<SiblingStage, string>> = {',
      "  planning: 'a', in_progress: 'b', completed: 'c', on_hold: 'd', review: 'e',",
      '};',
      ...extraLines,
      '',
    ].join(EOL));
    return p;
  }

  const runWithSibling = () => run(tmpRoot, { files: [...filesOf(tmpRoot), path.join(tmpRoot, SIBLING_REL)] });

  it('Μ13α — ρίζα αδελφού + σώμα δεμένο στο αδελφό ⇒ bound-elsewhere, ΟΧΙ μπλοκ (και μετριούνται)', () => {
    writeSibling();
    mutateConfig(tmpRoot, cfg => { cfg.vocabularies.push(SIBLING); });
    const r = runWithSibling();
    expect(blocking(r)).toEqual([]);
    expect(r.tally[STATES.BOUND_ELSEWHERE]).toBe(2);
    const siblings = r.findings.filter(f => f.state === STATES.BOUND_ELSEWHERE);
    expect(siblings.map(f => f.name).sort()).toEqual(['SIBLING_ICONS', 'SIBLING_STAGES']);
    for (const f of siblings) expect(f.boundTo).toBe('sibling-stage');
  });

  it('Μ13β ΠΑΡΟΝΟΜΑΣΤΗΣ — τα ΙΔΙΑ αρχεία χωρίς εγγραφή του αδελφού ⇒ ΜΠΛΟΚ (ο κανόνας είναι που τα σώζει)', () => {
    writeSibling();
    const found = blocking(runWithSibling());
    expect(found.map(f => f.name).sort()).toEqual(['SIBLING_ICONS', 'SIBLING_STAGES']);
    for (const f of found) expect(f.state).toBe(STATES.UNTYPED_VOCABULARY);
  });

  it('Μ13γ — δίπλα σε εγγεγραμμένο αδελφό, σώμα δεμένο σε ΜΗ εγγεγραμμένο τύπο ΜΠΛΟΚΑΡΕΙ', () => {
    writeSibling([
      "type Loose = 'planning' | 'in_progress' | 'completed' | 'on_hold';",
      'export const LOOSE_ICONS: Readonly<Record<Loose, string>> = {',
      "  planning: 'a', in_progress: 'b', completed: 'c', on_hold: 'd',",
      '};',
    ]);
    mutateConfig(tmpRoot, cfg => { cfg.vocabularies.push(SIBLING); });
    const found = blocking(runWithSibling());
    expect(found.map(f => f.name).sort()).toEqual(['LOOSE_ICONS', 'Loose']);
  });

  /**
   * 🔑 **ΕΝΑ PARSE ΑΝΑ ΑΡΧΕΙΟ (2026-12-06, ADR-812).** Το πέρασμα έγινε αρχείο-εξωτερικό: ένα `SourceFile` κοινό για
   * όλα τα λεξιλόγια που κράτησε το προφίλτρο. Το fixture του αδελφού είναι το σωστό πεδίο δοκιμής: το ίδιο αρχείο
   * είναι υποψήφιο για ΔΥΟ λεξιλόγια, και υπάρχουν και μπλοκάρουσες (σειρά ευρημάτων ανά λεξιλόγιο).
   */
  const loadedWithSibling = () => {
    writeSibling([
      "type Loose = 'planning' | 'in_progress' | 'completed' | 'on_hold';",
      'export const LOOSE_ICONS: Readonly<Record<Loose, string>> = {',
      "  planning: 'a', in_progress: 'b', completed: 'c', on_hold: 'd',",
      '};',
    ]);
    mutate(tmpRoot, 'src/domain/cards/project/useProjectCardModel.ts',
      'Record<ProjectStatus, GridCardBadgeVariant>', 'Record<string, GridCardBadgeVariant>');
    mutateConfig(tmpRoot, cfg => { cfg.vocabularies.push(SIBLING); });
  };
  const runSiblingWith = extra => run(tmpRoot, { files: [...filesOf(tmpRoot), path.join(tmpRoot, SIBLING_REL)], ...extra });

  it('Κ9 — ένα parse ανά αρχείο ⇒ ΤΑΥΤΟΣΗΜΑ tally ΚΑΙ ευρήματα (μαζί η σειρά) με το parse ανά ζεύγος', () => {
    loadedWithSibling();
    const reference = runSiblingWith({ parsePerPair: true, noPrefilter: true });
    expect(blocking(reference).length).toBeGreaterThanOrEqual(3); // ΠΑΡΟΝΟΜΑΣΤΗΣ: υπάρχει σειρά να κριθεί
    for (const noPrefilter of [false, true]) {
      for (const parsePerPair of [false, true]) {
        const r = runSiblingWith({ noPrefilter, parsePerPair });
        expect(r.tally).toEqual(reference.tally);
        expect(r.findings).toEqual(reference.findings);
      }
    }
  });

  it('Κ10 — ΕΝΑ parse ανά υποψήφιο αρχείο, και το fixture ΕΧΕΙ αρχείο υποψήφιο για δύο λεξιλόγια', () => {
    loadedWithSibling();
    const { stats } = runSiblingWith({});
    expect(stats.pairs).toBeGreaterThan(stats.parses); // αλλιώς η άγκυρα δεν αποδεικνύει τίποτα
    expect(stats.parses).toBe(stats.candidates);
    const perPair = runSiblingWith({ parsePerPair: true }).stats;
    expect(perPair.parses).toBe(perPair.pairs);
    expect(perPair.pairs).toBe(stats.pairs);
  });

  it('Κ12 — λεξιλόγιο που ρίχνει στην ΑΝΑΛΥΣΗ παραλείπει ΜΟΝΟ τα δικά του ζεύγη, όχι το αρχείο για όλα', () => {
    const clean = runWithSibling();
    // `derivedTypes` μη επαναλήψιμο ⇒ το `scanParsed` ρίχνει για το «σπασμένο»· η ρίζα του όμως κρίνεται πράσινη.
    mutateConfig(tmpRoot, cfg => { cfg.vocabularies.unshift({ ...cfg.vocabularies[0], id: 'broken-probe', derivedTypes: 5 }); });
    const r = runWithSibling();
    expect(r.tally[STATES.ROOT]).toBe(clean.tally[STATES.ROOT] + 1);
    expect(r.tally[STATES.BOUND]).toBe(clean.tally[STATES.BOUND]);
    expect(r.tally[STATES.BOUND]).toBeGreaterThanOrEqual(3);
  });

  it('Κ9β — η ΣΚΙΑ κρίνεται ανά λεξιλόγιο ακόμη κι όταν το AST είναι κοινό (ίδιο αποτέλεσμα με parse ανά ζεύγος)', () => {
    // Το ίδιο αρχείο: σκιάζει τη ρίζα του `project-status` αλλά ΟΧΙ του αδελφού — άρα οι δύο κρίσεις ΠΡΕΠΕΙ να διαφέρουν.
    writeSibling();
    const probe = path.join(tmpRoot, 'src/lib/shadow-two-vocabularies.ts');
    fs.writeFileSync(probe, [
      "export type ProjectStatus = 'planning' | 'done';",
      'export const BOTH_ICONS: Readonly<Record<ProjectStatus, string>> = {',
      "  planning: 'a', in_progress: 'b', completed: 'c', on_hold: 'd', review: 'e', cancelled: 'f',",
      '};',
      '',
    ].join(EOL));
    mutateConfig(tmpRoot, cfg => { cfg.vocabularies.push(SIBLING); });
    const files = [...filesOf(tmpRoot), path.join(tmpRoot, SIBLING_REL), probe];
    const shared = run(tmpRoot, { files });
    const perPair = run(tmpRoot, { files, parsePerPair: true });
    const own = shared.findings.filter(f => f.name === 'BOTH_ICONS');
    expect(own.map(f => f.vocabulary).sort()).toEqual(['project-status', 'sibling-stage']); // ΠΑΡΟΝΟΜΑΣΤΗΣ
    expect(shared.tally).toEqual(perPair.tally);
    expect(shared.findings).toEqual(perPair.findings);
  });

  /**
   * 🔑 **ΕΝΑ REGEX ΑΝΤΙ ΓΙΑ `includes` (2026-12-06, ADR-812).** Το προφίλτρο επιτρέπεται μόνο να ΥΠΕΡ-εκτιμά· εδώ
   * απαιτείται κάτι αυστηρότερο: ΤΑΥΤΟΣΗΜΑ υποψήφια με τον παλιό βρόχο. Τα κείμενα στοχεύουν τις τρεις παγίδες:
   * τιμή-ΠΡΟΘΕΜΑ άλλης (`in` μέσα στο `in_progress`), ΕΠΙΚΑΛΥΠΤΟΜΕΝΕΣ τιμές (`aba`/`bab` στο `abab`) και
   * ειδικοί χαρακτήρες regex (`a.b` ≠ `aXb`, `c+`, `(x)`, `$`).
   */
  it('Κ14 — το regex-προφίλτρο κρατά ΤΑΥΤΟΣΗΜΑ υποψήφια με το `includes` (προθέματα · επικαλύψεις · ειδικοί χαρακτήρες)', () => {
    const vocabularies = [
      { id: 'prefix', values: ['in', 'in_progress', 'progress'], threshold: 3 },
      { id: 'overlap', values: ['aba', 'bab'], threshold: 2 },
      { id: 'special', values: ['a.b', 'c+', '(x)', '$'], threshold: 2 },
      { id: 'duplicate', values: ['progress', 'progress'], threshold: 2 }, // μετρά ανά εμφάνιση, όχι ανά σύνολο
      { id: 'greek', values: ['Σε εξέλιξη', 'Ολοκληρώθηκε'], threshold: 2 },
    ];
    const texts = {
      t1: 'const s = "in_progress";',          // in + in_progress + progress ΜΟΝΟ μέσω προθέματος/επικάλυψης
      t2: 'in progress',                        // in + progress, ΟΧΙ in_progress
      t3: 'abab',                               // aba + bab επικαλυπτόμενα
      t4: 'aba bab',
      t5: 'aXb cc (x)',                         // a.b ΔΕΝ υπάρχει ως κείμενο
      t6: 'a.b and c+ and $',
      t7: 'nothing here',
      t8: 'Σε εξέλιξη · Ολοκληρώθηκε',
      t9: 'σε εξέλιξη · ολοκληρώθηκε',
    };
    const files = Object.keys(texts);
    const ids = opts => Object.fromEntries(gate.readCandidates(files, f => texts[f], vocabularies, opts).entries
      .map(e => [e.abs, e.vocabs.map(v => v.id)]));
    const reference = ids({ includesPrefilter: true });
    expect(reference).toEqual({ // ΠΑΡΟΝΟΜΑΣΤΗΣ
      t1: ['prefix', 'duplicate'], t2: ['duplicate'], t3: ['overlap'], t4: ['overlap'], t6: ['special'], // t5: μόνο το `(x)` ⇒ κάτω από το κατώφλι
      t8: ['greek'], // t9: διαφέρει ΜΟΝΟ στα κεφαλαία ⇒ ΟΧΙ (φρουρός για μελλοντική σημαία i/u)
    });
    expect(ids({})).toEqual(reference);
  });

  it('Κ14β — κενή τιμή στο μητρώο ⇒ ΑΡΝΗΣΗ με όνομα (regex που ταιριάζει παντού = φίλτρο που δεν φιλτράρει)', () => {
    expect(() => gate.readCandidates(['f'], () => 'x', [{ id: 'empty', values: ['ok', ''], threshold: 1 }], {}))
      .toThrow(/ΠΡΟΦΙΛΤΡΟ: κενή/);
  });

  it('Κ14ε — `values` ως ΚΕΙΜΕΝΟ αντί για πίνακα ⇒ ΑΡΝΗΣΗ (αλλιώς το προφίλτρο μετρά χαρακτήρες = σιωπηλό πράσινο)', () => {
    mutateConfig(tmpRoot, cfg => { cfg.vocabularies[0].values = 'in_progress'; });
    expect(() => run(tmpRoot)).toThrow(/values πρέπει να είναι πίνακας/);
  });

  it('Κ14ζ — λάθος μητρώο (κενή τιμή) ⇒ η ΠΥΛΗ αποτυγχάνει με «❌ CHECK 3.73» και exit 1, όχι stack trace', () => {
    mutateConfig(tmpRoot, cfg => { cfg.vocabularies[0].values.push(''); });
    const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(gate.main([], { root: tmpRoot, files: filesOf(tmpRoot), configPath: path.join(tmpRoot, '.domain-vocabulary.json') }))
        .toBe(1);
      const out = spy.mock.calls.flat().join('\n');
      expect(out).toContain('❌ CHECK 3.73 ΑΠΕΤΥΧΕ');
      expect(out).toContain('ΜΗ ΚΕΝΑ');
    } finally {
      spy.mockRestore();
    }
  });

  it('Κ14δ — λεξιλόγια ΧΩΡΙΣ τιμές ⇒ ίδιο αποτέλεσμα με το `includes`, όχι regex `(?=())` που ταιριάζει παντού', () => {
    const vocabularies = [{ id: 'none', values: [], threshold: 0 }, { id: 'none-strict', values: [], threshold: 1 }];
    const ids = opts => gate.readCandidates(['f'], () => 'text', vocabularies, opts).entries.map(e => e.vocabs.map(v => v.id));
    expect(ids({ includesPrefilter: true })).toEqual([['none']]);
    expect(ids({})).toEqual([['none']]);
  });

  it('Κ14γ — ολόκληρη η πύλη: regex-προφίλτρο ⇒ ΤΑΥΤΟΣΗΜΑ tally ΚΑΙ ευρήματα με το `includesPrefilter`', () => {
    loadedWithSibling();
    const reference = runSiblingWith({ includesPrefilter: true });
    expect(blocking(reference).length).toBeGreaterThanOrEqual(3); // ΠΑΡΟΝΟΜΑΣΤΗΣ
    const r = runSiblingWith({});
    expect(r.stats.candidates).toBe(reference.stats.candidates);
    expect(r.tally).toEqual(reference.tally);
    expect(r.findings).toEqual(reference.findings);
  });

  it('Κ13 — ανά λεξιλόγιο, τα ευρήματα ΡΙΖΑΣ/ΕΞΑΙΡΕΣΕΩΝ προηγούνται των ευρημάτων ΣΩΜΑΤΟΣ (σειρά αναφοράς)', () => {
    mutate(tmpRoot, 'src/domain/cards/project/useProjectCardModel.ts',
      'Record<ProjectStatus, GridCardBadgeVariant>', 'Record<string, GridCardBadgeVariant>');
    mutateConfig(tmpRoot, cfg => {
      cfg.vocabularies[0].exemptions = [...(cfg.vocabularies[0].exemptions || []),
        { file: 'src/does-not-exist.ts', reason: 'Εξαίρεση-φάντασμα μόνο για την άγκυρα σειράς Κ13 του μέτρου Β.' }];
    });
    const states = run(tmpRoot).findings.map(f => f.state);
    const orphan = states.indexOf(STATES.ORPHAN_DECLARATION);
    const untyped = states.indexOf(STATES.UNTYPED_VOCABULARY);
    expect(orphan).toBeGreaterThanOrEqual(0);
    expect(untyped).toBeGreaterThan(orphan);
  });
});

describe('CHECK 3.73 — Μ15: δεσμός κατά ΤΑΥΤΟΤΗΤΑ, όχι κατά ορθογραφία', () => {
  /**
   * 🔴 **ΤΟ ΚΕΝΟ ΠΟΥ ΕΚΛΕΙΣΕ (2026-10-30, ADR-327 §8.5.4).** Ο δεσμός κρινόταν από το ΟΝΟΜΑ του τύπου. Το
   * `socialUrlGenerator.ts` δήλωνε ΔΙΚΟ του `type SocialPlatform = 'linkedin' | …` (7 τιμές, η ρίζα έχει 10) και οι
   * δύο πίνακες `Record<SocialPlatform, string>` δίπλα του μετριούνταν `bound` — σε τοπικό αντίγραφο, όχι στη ρίζα.
   */
  const REL = 'src/lib/shadow-probe.ts';
  const write = lines => {
    const p = path.join(tmpRoot, REL);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, [...lines, ''].join(EOL));
  };
  const runProbe = () => run(tmpRoot, { files: [...filesOf(tmpRoot), path.join(tmpRoot, REL)] });
  const TABLE = [
    'export const PROBE_ICONS: Readonly<Record<ProjectStatus, string>> = {',
    "  planning: 'a', in_progress: 'b', completed: 'c', on_hold: 'd', cancelled: 'e',",
    '};',
  ];

  it('Μ15α — ΤΟΠΙΚΟ ομώνυμο της ρίζας ΣΚΙΑΖΕΙ ⇒ ο πίνακας δίπλα του ΜΠΛΟΚΑΡΕΙ', () => {
    write(["export type ProjectStatus = 'planning' | 'done';", ...TABLE]);
    const found = blocking(runProbe());
    expect(found.map(f => f.name)).toEqual(['PROBE_ICONS']);
    expect(found[0].shadowed).toEqual(['ProjectStatus']);
  });

  it('Μ15β ΠΑΡΟΝΟΜΑΣΤΗΣ — ο ΙΔΙΟΣ πίνακας με εισαγωγή της ρίζας ΠΕΡΝΑ (ο κανόνας είναι που τον κόβει)', () => {
    write(["import type { ProjectStatus } from '@/constants/project-statuses';", ...TABLE]);
    expect(blocking(runProbe())).toEqual([]);
  });

  it('Μ15γ — ΠΑΡΑΓΩΓΟ που ορίζεται στο αρχείο του ΔΕΝ είναι σκιά (καμία υπερ-ευαισθησία)', () => {
    mutateConfig(tmpRoot, cfg => { cfg.vocabularies[0].derivedTypes = [...(cfg.vocabularies[0].derivedTypes || []), 'ProbeStatus']; });
    write([
      "import type { ProjectStatus } from '@/constants/project-statuses';",
      "export type ProbeStatus = Exclude<ProjectStatus, 'deleted'>;",
      'export const PROBE_ICONS: Readonly<Record<ProbeStatus, string>> = {',
      "  planning: 'a', in_progress: 'b', completed: 'c', on_hold: 'd', cancelled: 'e',",
      '};',
    ]);
    expect(blocking(runProbe())).toEqual([]);
  });
});

describe('CHECK 3.73 — συμβόλαια', () => {
  it('Κ1 — κλειστή λογιστική: άγνωστη κατάσταση ⇒ throw ΜΕ ΟΝΟΜΑ', () => {
    const r = run(tmpRoot);
    for (const state of Object.values(STATES)) expect(r.tally).toHaveProperty(state);
    expect(Object.keys(r.tally).sort()).toEqual(Object.values(STATES).sort());
  });

  it('Κ2 — ΟΛΕΣ οι μπλοκάρουσες τυπώνονται, ακόμα και στο μηδέν', () => {
    const lines = [];
    gate.report(run(tmpRoot), l => lines.push(l));
    const text = lines.join('\n');
    for (const s of gate.BLOCKING) expect(text).toContain(s);
  });

  it('Κ3 — η αναφορά ονομάζει τη ΘΕΡΑΠΕΙΑ, όχι μόνο το πρόβλημα', () => {
    mutate(tmpRoot, 'src/domain/cards/project/useProjectCardModel.ts',
      'Record<ProjectStatus, GridCardBadgeVariant>', 'Record<string, GridCardBadgeVariant>');
    const lines = [];
    gate.report(run(tmpRoot), l => lines.push(l));
    expect(lines.join('\n')).toContain('ΘΕΡΑΠΕΙΑ');
  });

  it('Κ4 — το προφίλτρο δίνει ΤΑΥΤΟΣΗΜΟ αποτέλεσμα με την πλήρη σάρωση', () => {
    mutate(tmpRoot, 'src/domain/cards/project/useProjectCardModel.ts',
      'Record<ProjectStatus, GridCardBadgeVariant>', 'Record<string, GridCardBadgeVariant>');
    const withPre = run(tmpRoot);
    const without = run(tmpRoot, { noPrefilter: true });
    expect(withPre.tally).toEqual(without.tally);
    expect(withPre.findings).toEqual(without.findings);
  });

  it('Κ5 — τα ΣΧΟΛΙΑ δεν γεννούν ευρήματα (το AST τα αγνοεί εξ ορισμού)', () => {
    const p = path.join(tmpRoot, 'src/domain/cards/project/useProjectCardModel.ts');
    fs.writeFileSync(p, fs.readFileSync(p, 'utf8') +
      "\n// planning in_progress completed on_hold cancelled deleted — τεκμηρίωση της βλάβης\n");
    expect(blocking(run(tmpRoot))).toEqual([]);
  });

  it('Κ6 — η ίδια η ρίζα ΔΕΝ κατηγορείται για το λεξιλόγιο που ορίζει', () => {
    const r = run(tmpRoot);
    expect(r.findings.filter(f => f.file && f.file.includes('project-statuses.ts'))).toEqual([]);
  });

  it('Κ7 — σάρωση χωρίς αρχεία ⇒ ΑΡΝΗΣΗ, ποτέ σιωπηλό πράσινο', () => {
    expect(() => gate.measure({ root: tmpRoot, configPath: path.join(tmpRoot, '.domain-vocabulary.json') }))
      .toThrow(/δεν κοίταξε/);
  });

  it('Κ8 — το SKIP_ είναι ρητό και τυπώνεται', () => {
    const prev = process.env.SKIP_DOMAIN_VOCABULARY;
    process.env.SKIP_DOMAIN_VOCABULARY = '1';
    const spy = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(gate.main()).toBe(0);
      expect(spy.mock.calls.flat().join(' ')).toContain('παραλείφθηκε');
    } finally {
      spy.mockRestore();
      if (prev === undefined) delete process.env.SKIP_DOMAIN_VOCABULARY;
      else process.env.SKIP_DOMAIN_VOCABULARY = prev;
    }
  });
});

/**
 * ADR-924 — Μ14: με `--index` η πύλη κρίνει ό,τι ΘΑ ΔΕΣΜΕΥΤΕΙ. Το μίνι-repo γίνεται git repo και η ΙΔΙΑ
 * μετάλλαξη ζει μία φορά ΜΟΝΟ στον δίσκο, μία ΜΟΝΟ στο ευρετήριο.
 * 🔴 Το περιστατικό (2026-10-29): ξένη αστάδιοποίητη δουλειά (δύο νέα λεξιλόγια) έκρινε commit που δεν την περιείχε.
 */
describe('CHECK 3.73 — Μ14: όψη του commit (ADR-924)', () => {
  const { spawnSync } = require('child_process');
  const UNBOUND = ['src/domain/cards/project/useProjectCardModel.ts',
    'Record<ProjectStatus, GridCardBadgeVariant>', 'Record<string, GridCardBadgeVariant>'];
  const git = (root, ...args) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  const stageAll = root => { git(root, 'init', '-q'); git(root, 'add', '-A'); };
  const fromIndex = root => gate.measure({ root, files: filesOf(root), source: gate.commitSource(root) });

  it('Μ14α — καθαρό ΣΤΑΔΙΟΠΟΙΗΜΕΝΟ + αδέσμευτη απαρίθμηση ΜΟΝΟ στον δίσκο ⇒ ΠΕΡΝΑ (ο δίσκος την πιάνει)', () => {
    stageAll(tmpRoot);
    mutate(tmpRoot, ...UNBOUND);
    expect(blocking(fromIndex(tmpRoot))).toEqual([]);
    expect(blocking(run(tmpRoot)).map(f => f.state)).toContain(STATES.UNTYPED_VOCABULARY);
  });

  it('Μ14β — αδέσμευτη απαρίθμηση ΣΤΑΔΙΟΠΟΙΗΜΕΝΗ + καθαρός δίσκος ⇒ ΜΠΛΟΚ (ο δίσκος δεν κρύβει πια το commit)', () => {
    const clean = fs.readFileSync(path.join(tmpRoot, UNBOUND[0]), 'utf8');
    mutate(tmpRoot, ...UNBOUND);
    stageAll(tmpRoot);
    fs.writeFileSync(path.join(tmpRoot, UNBOUND[0]), clean);
    expect(blocking(fromIndex(tmpRoot)).map(f => f.state)).toContain(STATES.UNTYPED_VOCABULARY);
    expect(blocking(run(tmpRoot))).toEqual([]);
  });

  it('Μ14γ ΠΑΡΟΝΟΜΑΣΤΗΣ — η όψη ΚΟΙΤΑΖΕΙ: ίδια λογιστική με τον δίσκο σε καθαρό δέντρο', () => {
    stageAll(tmpRoot);
    expect(fromIndex(tmpRoot).tally).toEqual(run(tmpRoot).tally);
  });
});
