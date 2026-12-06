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

// ΠΡΟΧΕΙΡΟ: προσάρτηση στο τέλος του scripts/__tests__/domain-vocabulary.test.js (χρησιμοποιεί miniRepo/filesOf/mutate/mutateConfig/blocking).

const SC = require('../lib/domain-vocabulary/scan-cache');

const cacheDirOf = root => path.join(root, SC.CACHE_REL);

/** Μία εκτέλεση μέσω της μνήμης, με ΡΗΤΟ περιβάλλον (ποτέ το `CI` του runner) και ρητό toolchain digest. */
function runCache(root, { mode = 'shadow', every = 20, toolchain = 'T1', logDir = null } = {}) {
  const cfg = { ...gate.loadConfig(path.join(root, '.domain-vocabulary.json')), cache: { mode, sampleEvery: every } };
  const source = gate.diskSource(root);
  const opts = { root, files: filesOf(root), source, config: cfg };
  const out = SC.runCached({ measure: gate.measure, opts, cfg, source, root, env: {}, toolchain, divergenceDir: logDir });
  return { ...out, cold: gate.measure(opts) };
}

/** Το μικρότερο N ≥ 2 που ΔΕΝ δειγματίζει αυτή την όψη (η δειγματοληψία είναι ντετερμινιστική). */
function unsampledEvery(root) {
  const source = gate.diskSource(root);
  for (let n = 2; n < 100; n += 1) if (!SC.isSampled(filesOf(root), source.keyOf, n)) return n;
  throw new Error('ΦΡΟΥΡΟΣ: κανένα N < 100 χωρίς δείγμα');
}

const sameAsCold = ({ result, cold }) => {
  expect(result.candidateList).toEqual(cold.candidateList);
  expect(result.tally).toEqual(cold.tally);
  expect(result.findings).toEqual(cold.findings);
};

function tamperPack(root, fn) {
  const dir = cacheDirOf(root);
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
  expect(files).toHaveLength(1); // ΠΑΡΟΝΟΜΑΣΤΗΣ: υπάρχει μνήμη να αλλοιωθεί
  const file = path.join(dir, files[0]);
  const pack = JSON.parse(fs.readFileSync(file, 'utf8'));
  fn(pack);
  fs.writeFileSync(file, JSON.stringify(pack));
}

describe('CHECK 3.73 — Κ15: μνήμη σάρωσης κατά περιεχόμενο (ADR-812 §9)', () => {
  it('Κ15α — σκιά με κρύα μνήμη ⇒ ίδιο με την κρύα· μετά `cache` ⇒ ΤΑΥΤΟΣΗΜΟ αποτέλεσμα από τη μνήμη', () => {
    const first = runCache(tmpRoot);
    expect(first.cache.mode).toBe('shadow');
    expect(first.cache.diffs).toBe(0);
    expect(blocking(first.cold).length + first.cold.tally[STATES.BOUND]).toBeGreaterThan(0); // ΠΑΡΟΝΟΜΑΣΤΗΣ
    const warm = runCache(tmpRoot, { mode: 'cache', every: unsampledEvery(tmpRoot) });
    expect(warm.cache.sampled).toBe(false);
    sameAsCold(warm);
  });

  it('Κ15θ ΠΑΡΟΝΟΜΑΣΤΗΣ — η ζεστή εκτέλεση ΟΝΤΩΣ παρακάμπτει: 0 parse, 0 misses (η κρύα κάνει parse)', () => {
    runCache(tmpRoot);
    const warm = runCache(tmpRoot, { mode: 'cache', every: unsampledEvery(tmpRoot) });
    expect(warm.cold.stats.parses).toBeGreaterThan(0);
    expect(warm.result.stats.parses).toBe(0);
    expect(warm.cache.counts.misses).toBe(0);
  });

  it('Κ15β — αλλαγή ΕΝΟΣ byte σε υποψήφιο ⇒ parse ΜΟΝΟ αυτού, αποτέλεσμα = κρύα', () => {
    runCache(tmpRoot);
    const rel = 'src/domain/cards/project/useProjectCardModel.ts';
    fs.appendFileSync(path.join(tmpRoot, rel), '\n// x\n');
    const warm = runCache(tmpRoot, { mode: 'cache', every: unsampledEvery(tmpRoot) });
    expect(warm.result.stats.parses).toBe(1);
    sameAsCold(warm);
  });

  it('Κ15γ — αλλαγή ΜΗΤΡΩΟΥ ⇒ νέος χώρος ονομάτων: κανένα hit, αποτέλεσμα = κρύα', () => {
    runCache(tmpRoot);
    mutateConfig(tmpRoot, cfg => { cfg.vocabularies[0].reason += ' (αλλαγμένο για την Κ15γ)'; });
    const r = runCache(tmpRoot);
    expect(r.cache.counts.hits).toBe(0);
    expect(r.cache.diffs).toBe(0);
  });

  it('Κ15δ — αλλαγή TOOLCHAIN ⇒ νέος χώρος ονομάτων: κανένα hit', () => {
    runCache(tmpRoot, { toolchain: 'T1' });
    expect(runCache(tmpRoot, { toolchain: 'T1' }).cache.counts.hits).toBeGreaterThan(0); // ΠΑΡΟΝΟΜΑΣΤΗΣ
    expect(runCache(tmpRoot, { toolchain: 'T2' }).cache.counts.hits).toBe(0);
  });

  it('Κ15ε — κατεστραμμένη μνήμη ή ΑΛΛΟ σχήμα ⇒ πλήρης σάρωση, σωστό αποτέλεσμα, ξαναγράφεται', () => {
    runCache(tmpRoot);
    tamperPack(tmpRoot, pack => {
      pack.schema = 999;
      for (const k of Object.keys(pack.records)) pack.records[k] = { pre: [] };
    });
    const r = runCache(tmpRoot);
    expect(r.cache.counts.hits).toBe(0);
    expect(r.cache.diffs).toBe(0);
    for (const f of fs.readdirSync(cacheDirOf(tmpRoot))) fs.writeFileSync(path.join(cacheDirOf(tmpRoot), f), '{σκουπίδι');
    const again = runCache(tmpRoot);
    expect(again.cache.diffs).toBe(0);
    sameAsCold(again);
    tamperPack(tmpRoot, pack => expect(pack.schema).toBe(SC.SCHEMA));
  });

  it('Κ15ζ — ΙΔΙΟ κείμενο σε άλλο μονοπάτι (αντίγραφο της ρίζας) ⇒ χωριστή εγγραφή, αποτέλεσμα = κρύα', () => {
    const cfg = gate.loadConfig(path.join(tmpRoot, '.domain-vocabulary.json'));
    const rootRel = cfg.vocabularies[0].root;
    const copyRel = 'src/zz-copy-of-root.ts';
    fs.copyFileSync(path.join(tmpRoot, rootRel), path.join(tmpRoot, copyRel));
    const source = gate.diskSource(tmpRoot);
    const [a, b] = [rootRel, copyRel].map(r => source.keyOf(path.join(tmpRoot, r)));
    expect(a.split(' ')[0]).toBe(b.split(' ')[0]); // ίδιο blob
    expect(a).not.toBe(b);                          // άλλο κλειδί
    const files = [...filesOf(tmpRoot), path.join(tmpRoot, copyRel)];
    const opts = { root: tmpRoot, files, source, config: cfg };
    const args = { measure: gate.measure, opts, cfg, source, root: tmpRoot, env: {}, toolchain: 'T1', divergenceDir: null };
    SC.runCached(args);
    const second = SC.runCached(args);
    expect(second.cache.counts.hits).toBeGreaterThan(0);
    expect(second.cache.diffs).toBe(0);
    expect(blocking(second.result).some(f => f.file === copyRel)).toBe(true); // ΠΑΡΟΝΟΜΑΣΤΗΣ: το αντίγραφο κρίνεται
  });

  it('Κ15η — σκιά: αλλοιωμένη μνήμη ⇒ ΑΠΟΚΛΙΣΗ στο jsonl, ετυμηγορία από την κρύα, μνήμη πετιέται, ΚΑΝΕΝΑ μπλοκ', () => {
    runCache(tmpRoot);
    tamperPack(tmpRoot, pack => {
      for (const rec of Object.values(pack.records)) for (const k of Object.keys(rec)) if (k.startsWith('h:')) rec[k] = [];
    });
    const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domvocab-log-'));
    const r = runCache(tmpRoot, { logDir });
    expect(r.cache.diffs).toBeGreaterThan(0);
    expect(r.result.findings).toEqual(r.cold.findings);
    expect(fs.existsSync(cacheDirOf(tmpRoot))).toBe(false);
    const line = JSON.parse(fs.readFileSync(path.join(logDir, SC.DIVERGENCE_FILE), 'utf8').trim());
    // Το μίνι-repo είναι καθαρό (findings = []), άρα η αλλοίωση φαίνεται στο tally· τα findings τα ελέγχει η
    // γραμμή `r.result.findings` === κρύα πιο πάνω.
    expect(line.diffs.map(d => d.field)).toContain('tally');
    expect(SC.formatCacheLine(r.cache)).toContain('ΑΠΟΚΛΙΣΗ');
    fs.rmSync(logDir, { recursive: true, force: true });
  });

  it('Κ15η′ — σκιά: αλλοιωμένη μνήμη σε fixture ΜΕ παράβαση ⇒ η απόκλιση φαίνεται ΚΑΙ στα findings (μ31)', () => {
    // Αντίγραφο της ρίζας σε άλλο μονοπάτι (όπως στο Κ15ζ), μέσα στο ΑΝΤΙΓΡΑΦΟ του μίνι-repo ⇒ η κρύα βγάζει finding.
    const cfg = { ...gate.loadConfig(path.join(tmpRoot, '.domain-vocabulary.json')), cache: { mode: 'shadow', sampleEvery: 20 } };
    const copyRel = 'src/zz-copy-of-root.ts';
    fs.copyFileSync(path.join(tmpRoot, cfg.vocabularies[0].root), path.join(tmpRoot, copyRel));
    const source = gate.diskSource(tmpRoot);
    const opts = { root: tmpRoot, files: [...filesOf(tmpRoot), path.join(tmpRoot, copyRel)], source, config: cfg };
    const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domvocab-log-'));
    const args = { measure: gate.measure, opts, cfg, source, root: tmpRoot, env: {}, toolchain: 'T1', divergenceDir: logDir };
    const cold = gate.measure(opts);
    expect(cold.findings.length).toBeGreaterThan(0); // ΠΑΡΟΝΟΜΑΣΤΗΣ: υπάρχει finding να χαθεί
    SC.runCached(args);
    tamperPack(tmpRoot, pack => {
      for (const rec of Object.values(pack.records)) for (const k of Object.keys(rec)) if (k.startsWith('h:')) rec[k] = [];
    });
    const r = SC.runCached(args);
    expect(r.result.findings).toEqual(cold.findings);
    const lines = fs.readFileSync(path.join(logDir, SC.DIVERGENCE_FILE), 'utf8').trim().split('\n').map(l => JSON.parse(l));
    expect(lines[lines.length - 1].diffs.map(d => d.field)).toContain('findings');
    fs.rmSync(logDir, { recursive: true, force: true });
  });

  it('Κ15ι — δειγματοληψία ΝΤΕΤΕΡΜΙΝΙΣΤΙΚΗ: ίδια όψη ⇒ ίδια απόφαση· N=1 ⇒ πάντα· αλλαγή αρχείου ⇒ άλλο αποτύπωμα', () => {
    const source = gate.diskSource(tmpRoot);
    const decisions = n => SC.isSampled(filesOf(tmpRoot), source.keyOf, n);
    const sweep = () => Array.from({ length: 30 }, (_, i) => decisions(i + 1));
    expect(sweep()).toEqual(sweep());
    expect(decisions(1)).toBe(true);
    expect(sweep().filter(Boolean).length).toBeLessThan(30); // ΠΑΡΟΝΟΜΑΣΤΗΣ: ΔΕΝ δειγματίζει πάντα
  });

  it('Κ15κ — `cache` με ΔΕΙΓΜΑ που αποκλίνει ⇒ ΑΥΤΟΜΑΤΗ επιστροφή σε σκιά (και στην επόμενη εκτέλεση), χωρίς μπλοκ', () => {
    runCache(tmpRoot);
    tamperPack(tmpRoot, pack => {
      for (const rec of Object.values(pack.records)) for (const k of Object.keys(rec)) if (k.startsWith('h:')) rec[k] = [];
    });
    const sampled = runCache(tmpRoot, { mode: 'cache', every: 1 });
    expect(sampled.cache.sampled).toBe(true);
    expect(sampled.cache.diffs).toBeGreaterThan(0);
    expect(sampled.result.findings).toEqual(sampled.cold.findings);
    const next = runCache(tmpRoot, { mode: 'cache', every: unsampledEvery(tmpRoot) });
    expect(next.cache.mode).toBe('shadow');
    expect(next.cache.demoted).toBe(true);
    expect(SC.formatCacheLine(next.cache)).toContain('ΕΠΙΣΤΡΟΦΗ');
  });

  it('Κ15λ — λάθος ρύθμιση ⇒ άρνηση ΜΕ ΟΝΟΜΑ· `CI` ή `DOMAIN_VOCAB_NO_CACHE=1` ⇒ ΠΑΝΤΑ κρύα', () => {
    expect(() => SC.cacheSettings({ cache: { mode: 'fast' } })).toThrow('cache.mode');
    expect(() => SC.cacheSettings({ cache: { sampleEvery: 0 } })).toThrow('sampleEvery');
    const cfg = gate.loadConfig(path.join(tmpRoot, '.domain-vocabulary.json'));
    const source = gate.diskSource(tmpRoot);
    const opts = { root: tmpRoot, files: filesOf(tmpRoot), source, config: cfg };
    for (const env of [{ CI: 'true' }, { DOMAIN_VOCAB_NO_CACHE: '1' }]) {
      const r = SC.runCached({ measure: gate.measure, opts, cfg, source, root: tmpRoot, env, toolchain: 'T1' });
      expect(r.cache.mode).toBe('off');
    }
    expect(fs.existsSync(cacheDirOf(tmpRoot))).toBe(false);
  });

  it('Κ15μ — το τμήμα `cache` του μητρώου ΔΕΝ αλλάζει τον χώρο ονομάτων (ρυθμίζει πότε, όχι τι)', () => {
    const cfg = gate.loadConfig(path.join(tmpRoot, '.domain-vocabulary.json'));
    expect(SC.namespaceOf({ ...cfg, cache: { mode: 'cache' } }, 'T')).toBe(SC.namespaceOf(cfg, 'T'));
    expect(SC.namespaceOf(cfg, 'T')).not.toBe(SC.namespaceOf(cfg, 'U'));
  });
});

// ΜΕΤΑΛΛΑΞΕΙΣ (mutate373.js, επαναφορά στο finally + cmp):
// μ7  namespaceOf χωρίς toolchain            ⇒ Κ15δ
// μ8  namespaceOf χωρίς registry             ⇒ Κ15γ
// μ9  diskSource.keyOf = μόνο rel            ⇒ Κ15β (μπαγιάτικα hits, 0 parse)
// μ10 diskSource.keyOf = μόνο sha            ⇒ Κ15ζ (το αντίγραφο παίρνει hits με file=ρίζα)
// μ11 (υπάγεται στο μ8: τα ταξινομημένα hits είναι επικίνδυνα μόνο αν το μητρώο λείπει από το αλάτι)
// μ12 compareResults ⇒ []                    ⇒ Κ15η
// μ13 content-pack: χωρίς έλεγχο schema      ⇒ Κ15ε
// μ14 δείγμα χωρίς σύγκριση (`mode==='cache'` χωρίς `!sampled`) ⇒ Κ15κ
// μ15 χωρίς εγγραφή κατάστασης επιστροφής    ⇒ Κ15κ

// ΠΡΟΧΕΙΡΟ (c3c, 2026-12-06): tests που ΛΕΙΠΟΥΝ από το παλιό SP\k15-tests.js. Προσάρτηση ΜΕΤΑ το k15-tests.js στο
// scripts/__tests__/domain-vocabulary.test.js. Χρησιμοποιούν: miniRepo/filesOf/mutate/mutateConfig/tmpRoot/gate/runCache/
// tamperPack/cacheDirOf/unsampledEvery/SC/os.
// Ομάδα Α = μόνο με τον ΗΔΗ εγκεκριμένο κώδικα (εκτός από το viewFingerprint στο Α1, που είναι εξαγωγή μιας γραμμής).
// Ομάδα Β = ΕΓΚΡΙΘΗΚΕ (87, 2026-12-06). Κώδικας: c3c-wip2/scripts/lib/domain-vocabulary/scan-cache.js.

const { spawnSync: spawnSyncK16 } = require('child_process');
const gitK16 = (root, ...args) => spawnSyncK16('git', ['-C', root, ...args], { encoding: 'utf8' });
const stageAllK16 = root => {
  gitK16(root, 'init', '-q');
  gitK16(root, 'add', '-A');
};

describe('CHECK 3.73 — Κ16: δειγματοληψία, επιστροφή σε σκιά, ημερολόγιο (ADR-812 §9)', () => {
  // ── Α. με τον εγκεκριμένο κώδικα ────────────────────────────────────────────────────────────────────────────────

  it('Κ16α — το αποτύπωμα ΑΚΟΛΟΥΘΕΙ το περιεχόμενο: ένα byte ⇒ άλλο· αφαίρεση και επαναφορά ⇒ ίδιο (καλύπτει το κενό του Κ15ι)', () => {
    const fp = () => SC.viewFingerprint(filesOf(tmpRoot), gate.diskSource(tmpRoot).keyOf);
    const before = fp();
    const rel = 'src/domain/cards/project/useProjectCardModel.ts';
    const abs = path.join(tmpRoot, rel);
    const original = fs.readFileSync(abs, 'utf8');
    fs.writeFileSync(abs, `${original}\n`);
    expect(fp()).not.toBe(before);
    fs.writeFileSync(abs, original);
    expect(fp()).toBe(before);
  });

  it('Κ16β — με `--index` το αποτύπωμα βγαίνει από το ΕΥΡΕΤΗΡΙΟ: αλλαγή μόνο στον δίσκο ΔΕΝ το αλλάζει, σταδιοποίηση ΤΟ αλλάζει', () => {
    stageAllK16(tmpRoot);
    const fp = () => {
      const src = gate.commitSource(tmpRoot);
      return SC.viewFingerprint(src.files, src.keyOf);
    };
    const staged = fp();
    const rel = 'src/domain/cards/project/useProjectCardModel.ts';
    fs.appendFileSync(path.join(tmpRoot, rel), '\n// μόνο στον δίσκο\n');
    expect(fp()).toBe(staged);
    gitK16(tmpRoot, 'add', rel);
    expect(fp()).not.toBe(staged);
    // ΠΑΡΟΝΟΜΑΣΤΗΣ: το κλειδί είναι το blob sha του index (40 hex), όχι κενό ή null
    const src = gate.commitSource(tmpRoot);
    expect(src.keyOf(path.join(tmpRoot, rel))).toMatch(/^[0-9a-f]{40} src\//);
  });

  it('Κ16γ — συχνότητα ≈ 1/N σε 600 διακριτές όψεις (N=20 ⇒ αναμενόμενα 30, ζώνη 12–55)', () => {
    let sampled = 0;
    for (let i = 0; i < 600; i += 1) if (SC.isSampled(['a', 'b'], abs => `${abs}:${i}`, 20)) sampled += 1;
    expect(sampled).toBeGreaterThanOrEqual(12);
    expect(sampled).toBeLessThanOrEqual(55);
  });

  it('Κ16δ — `cache` ΧΩΡΙΣ δείγμα ΔΕΝ τρέχει κρύα (το κέρδος υπάρχει) και ΔΕΝ γράφει στο jsonl', () => {
    runCache(tmpRoot);
    const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domvocab-log-'));
    let calls = 0;
    const cfg = { ...gate.loadConfig(path.join(tmpRoot, '.domain-vocabulary.json')),
      cache: { mode: 'cache', sampleEvery: unsampledEvery(tmpRoot) } };
    const source = gate.diskSource(tmpRoot);
    const opts = { root: tmpRoot, files: filesOf(tmpRoot), source, config: cfg };
    const measure = o => { calls += 1; return gate.measure(o); };
    SC.runCached({ measure, opts, cfg, source, root: tmpRoot, env: {}, toolchain: 'T1', divergenceDir: logDir });
    expect(calls).toBe(1);
    expect(fs.existsSync(path.join(logDir, SC.DIVERGENCE_FILE))).toBe(false);
    fs.rmSync(logDir, { recursive: true, force: true });
  });

  it('Κ16ε — απόκλιση ΔΕΙΓΜΑΤΟΣ σε `cache` ⇒ γραμμή jsonl με mode=cache, sampled=true, και state ΑΠΟΚΛΙΣΗΣ', () => {
    runCache(tmpRoot);
    tamperPack(tmpRoot, pack => {
      for (const rec of Object.values(pack.records)) for (const k of Object.keys(rec)) if (k.startsWith('h:')) rec[k] = [];
    });
    const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domvocab-log-'));
    runCache(tmpRoot, { mode: 'cache', every: 1, logDir });
    const lines = fs.readFileSync(path.join(logDir, SC.DIVERGENCE_FILE), 'utf8').trim().split('\n').map(JSON.parse);
    const bad = lines.filter(l => l.diffs.length > 0);
    expect(bad).toHaveLength(1);
    expect(bad[0]).toMatchObject({ mode: 'cache', effective: 'cache', sampled: true });
    expect(fs.existsSync(path.join(tmpRoot, SC.STATE_REL))).toBe(true);
    fs.rmSync(logDir, { recursive: true, force: true });
  });

  it('Κ16ζ — απόκλιση σε ΣΚΙΑ ⇒ ΚΑΝΕΝΑ state (δεν έχει πού να επιστρέψει)', () => {
    runCache(tmpRoot);
    tamperPack(tmpRoot, pack => {
      for (const rec of Object.values(pack.records)) for (const k of Object.keys(rec)) if (k.startsWith('h:')) rec[k] = [];
    });
    const r = runCache(tmpRoot);
    expect(r.cache.diffs).toBeGreaterThan(0); // ΠΑΡΟΝΟΜΑΣΤΗΣ: υπήρξε απόκλιση
    expect(fs.existsSync(path.join(tmpRoot, SC.STATE_REL))).toBe(false);
  });

  it('Κ16η — η επιστροφή σε σκιά ΚΡΑΤΑ μέχρι να σβήσει άνθρωπος το state· μετά ⇒ ξανά `cache`', () => {
    runCache(tmpRoot);
    tamperPack(tmpRoot, pack => {
      for (const rec of Object.values(pack.records)) for (const k of Object.keys(rec)) if (k.startsWith('h:')) rec[k] = [];
    });
    runCache(tmpRoot, { mode: 'cache', every: 1 });
    const every = unsampledEvery(tmpRoot);
    for (let i = 0; i < 3; i += 1) expect(runCache(tmpRoot, { mode: 'cache', every }).cache.mode).toBe('shadow');
    fs.rmSync(path.join(tmpRoot, SC.STATE_REL));
    const back = runCache(tmpRoot, { mode: 'cache', every });
    expect(back.cache.mode).toBe('cache');
    expect(back.cache.demoted).toBe(false);
  });

  // ── Β. προϋποθέτει την ΠΡΟΤΑΣΗ (ημερολόγιο ΚΑΘΕ σύγκρισης + shadowExitReport) ───────────────────────────────────

  const rec = (day, view, { registry = 'R1', toolchain = 'T1', diffs = [] } = {}) =>
    ({ at: new Date(Date.UTC(2026, 11, 1) + day * 864e5).toISOString(), view, registry, toolchain, diffs });
  const fullWindow = () => Array.from({ length: 30 }, (_, i) =>
    rec(i * 0.25, `v${i}`, { registry: i < 10 ? 'R1' : 'R2', toolchain: i < 20 ? 'T1' : 'T2' }));

  it('Κ16θ — πλήρες παράθυρο ⇒ ready· ΠΑΡΟΝΟΜΑΣΤΗΣ: κενό ημερολόγιο ⇒ ΟΧΙ ready (το «0 αποκλίσεις» χωρίς εκτελέσεις δεν μετρά)', () => {
    const ok = SC.shadowExitReport(fullWindow());
    expect(ok).toMatchObject({ ready: true, commits: 30, registryChanges: 1, toolchainChanges: 1 });
    expect(ok.days).toBeGreaterThanOrEqual(7);
    const empty = SC.shadowExitReport([]);
    expect(empty.ready).toBe(false);
    expect(empty.missing.join(' ')).toContain('commits 0/30');
  });

  it('Κ16ι — κάθε όρος ΜΟΝΟΣ του κόβει την έξοδο, ΜΕ ΟΝΟΜΑ', () => {
    const cases = {
      'commits 29/30': w => w.slice(1),
      'ημέρες': w => w.map((r, i) => ({ ...r, at: rec(i * 0.2, r.view).at })),
      'αλλαγές μητρώου 0/1': w => w.map(r => ({ ...r, registry: 'R1' })),
      'αλλαγές toolchain 0/1': w => w.map(r => ({ ...r, toolchain: 'T1' })),
    };
    for (const [label, fn] of Object.entries(cases)) {
      const r = SC.shadowExitReport(fn(fullWindow()));
      expect(r.ready).toBe(false);
      expect(r.missing.join(' | ')).toContain(label);
      expect(r.missing).toHaveLength(1);
    }
  });

  it('Κ16κ — η ΙΔΙΑ όψη ξανά (επανάληψη hook) ΔΕΝ μετρά ως νέο commit', () => {
    const w = fullWindow().map((r, i) => ({ ...r, view: `v${i % 29}` }));
    expect(SC.shadowExitReport(w).commits).toBe(29);
  });

  it('Κ16λ — απόκλιση ΜΗΔΕΝΙΖΕΙ το ρολόι: μετριούνται μόνο οι εκτελέσεις ΜΕΤΑ από αυτήν', () => {
    const w = fullWindow();
    w[15] = { ...w[15], diffs: [{ field: 'findings' }] };
    const r = SC.shadowExitReport(w);
    expect(r.ready).toBe(false);
    expect(r.commits).toBe(14);
    expect(r.lastDivergenceAt).toBe(w[15].at);
  });

  it('Κ16μ — άτακτη σειρά στο αρχείο (δύο worktrees) ⇒ ίδια αναφορά με την ταξινομημένη', () => {
    const w = fullWindow();
    w[15] = { ...w[15], diffs: [{ field: 'tally' }] };
    expect(SC.shadowExitReport([...w].reverse())).toEqual(SC.shadowExitReport(w));
  });

  it('Κ16ν — κάθε ΣΥΓΚΡΙΣΗ γράφει γραμμή (ok ΚΑΙ απόκλιση)· η `cache` χωρίς δείγμα όχι· κατεστραμμένη γραμμή ΜΕΤΡΙΕΤΑΙ', () => {
    const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domvocab-log-'));
    runCache(tmpRoot, { logDir });                                                    // σκιά, ok
    runCache(tmpRoot, { mode: 'cache', every: unsampledEvery(tmpRoot), logDir });    // χωρίς δείγμα
    const file = path.join(logDir, SC.DIVERGENCE_FILE);
    fs.appendFileSync(file, '{σπασμένο\n');
    const { records, skipped } = SC.readRunLog(file);
    expect(records).toHaveLength(1);
    expect(records[0].diffs).toEqual([]);
    expect(records[0].registry).toMatch(/^[0-9a-f]{16}$/);
    expect(skipped).toBe(1);
    fs.rmSync(logDir, { recursive: true, force: true });
  });

  it('Κ16ξ — ΟΡΙΟ μεγέθους: πάνω από maxBytes ⇒ εναλλαγή σε `.1`, ΠΟΤΕ `.2`· ο δίσκος φράσσεται· η ανάγνωση βλέπει ΚΑΙ τα δύο', () => {
    const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domvocab-log-'));
    const file = path.join(logDir, SC.DIVERGENCE_FILE);
    const line = i => ({ at: new Date(Date.UTC(2026, 11, 1) + i * 1000).toISOString(), view: `v${i}`, registry: 'R', toolchain: 'T', diffs: [] });
    const MAX = 300;
    for (let i = 0; i < 60; i += 1) SC.appendRun(logDir, line(i), MAX);
    const lineBytes = Buffer.byteLength(`${JSON.stringify(line(59))}\n`);
    expect(fs.existsSync(`${file}.1`)).toBe(true);                       // ΠΑΡΟΝΟΜΑΣΤΗΣ: η εναλλαγή ΕΓΙΝΕ
    expect(fs.readdirSync(logDir).sort()).toEqual([SC.DIVERGENCE_FILE, `${SC.DIVERGENCE_FILE}.1`]);
    for (const f of [file, `${file}.1`]) expect(fs.statSync(f).size).toBeLessThan(MAX + lineBytes);
    const { records } = SC.readRunLog(file);
    expect(records.length).toBeGreaterThan(fs.readFileSync(file, 'utf8').trim().split('\n').length);
    expect(records[records.length - 1].view).toBe('v59');
    // Μέσα από την runCached: το όριο ΠΕΡΝΑ ως τη γραφή
    const viaGate = fs.mkdtempSync(path.join(os.tmpdir(), 'domvocab-log-'));
    for (let i = 0; i < 2; i += 1) {
      const cfg = gate.loadConfig(path.join(tmpRoot, '.domain-vocabulary.json'));
      const source = gate.diskSource(tmpRoot);
      const opts = { root: tmpRoot, files: filesOf(tmpRoot), source, config: cfg };
      SC.runCached({ measure: gate.measure, opts, cfg, source, root: tmpRoot, env: {}, toolchain: 'T1', divergenceDir: viaGate, logMaxBytes: 1 });
    }
    expect(fs.existsSync(path.join(viaGate, `${SC.DIVERGENCE_FILE}.1`))).toBe(true);
    expect(SC.LOG_MAX_BYTES).toBeGreaterThanOrEqual(64 * 1024);           // όριο ΔΗΛΩΜΕΝΟ, όχι αόριστο
    for (const d of [logDir, viaGate]) fs.rmSync(d, { recursive: true, force: true });
  });

  it('Κ16ο — `cache.exit`: τιμή < 1 ή άγνωστο πεδίο ⇒ άρνηση ΜΕ ΟΝΟΜΑ· το exit ΔΕΝ αλλάζει τον χώρο ονομάτων', () => {
    expect(() => SC.cacheSettings({ cache: { exit: { minCommits: 0 } } })).toThrow('cache.exit.minCommits');
    expect(() => SC.cacheSettings({ cache: { exit: { minDayz: 7 } } })).toThrow('cache.exit.minDayz');
    expect(SC.cacheSettings({ cache: { exit: { minDays: 14 } } }).exit).toEqual({ ...SC.EXIT_DEFAULTS, minDays: 14 });
    expect(SC.EXIT_DEFAULTS).toEqual({ minCommits: 30, minDays: 7, minRegistryChanges: 1, minToolchainChanges: 1 });
    const cfg = gate.loadConfig(path.join(tmpRoot, '.domain-vocabulary.json'));
    expect(SC.namespaceOf({ ...cfg, cache: { exit: { minDays: 99 } } }, 'T')).toBe(SC.namespaceOf(cfg, 'T'));
  });

  it('Κ16π — η εγγραφή φέρει registry ΧΩΡΙΣ `cache` και toolchain: αλλαγή μητρώου ⇒ άλλο registry, αλλαγή `cache.mode` ⇒ ίδιο', () => {
    const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domvocab-log-'));
    runCache(tmpRoot, { logDir });
    runCache(tmpRoot, { mode: 'cache', every: 1, logDir });
    mutateConfig(tmpRoot, c => { c.vocabularies[0].threshold += 1; });
    runCache(tmpRoot, { logDir, toolchain: 'T2' });
    const { records } = SC.readRunLog(path.join(logDir, SC.DIVERGENCE_FILE));
    expect(records).toHaveLength(3);
    expect(records[1].registry).toBe(records[0].registry);
    expect(records[2].registry).not.toBe(records[0].registry);
    expect(records.map(r => r.toolchain)).toEqual(['T1', 'T1', 'T2']);
    fs.rmSync(logDir, { recursive: true, force: true });
  });

  it('Κ16ρ — `--cache-report`: «0 εκτελέσεις» ΔΙΑΚΡΙΤΟ από «0 αποκλίσεις» (το κενό ημερολόγιο ΔΕΝ είναι απόδειξη)', () => {
    const empty = SC.formatExitReport({ records: [], skipped: 0 }).join('\n');
    expect(empty).toContain('0 εκτελέσεις');
    expect(empty).not.toContain('0 αποκλίσεις');
    expect(empty).toContain('έξοδος από τη σκιά: ΟΧΙ');
    const clean = SC.formatExitReport({ records: [rec(0, 'v0')], skipped: 0 }).join('\n');
    expect(clean).toContain('1 εκτελέσεις · 0 αποκλίσεις');
    // Από άκρη σε άκρη: η printCacheReport διαβάζει το ΙΔΙΟ αρχείο που γράφει η runCached, και επιστρέφει 0 (αναφορά)
    const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'domvocab-log-'));
    const cfg = gate.loadConfig(path.join(tmpRoot, '.domain-vocabulary.json'));
    const out = [];
    expect(SC.printCacheReport({ root: tmpRoot, cfg, dir: logDir, log: l => out.push(l) })).toBe(0);
    expect(out.join('\n')).toContain('0 εκτελέσεις');
    runCache(tmpRoot, { logDir });
    out.length = 0;
    SC.printCacheReport({ root: tmpRoot, cfg, dir: logDir, log: l => out.push(l) });
    expect(out.join('\n')).toContain('1 εκτελέσεις · 0 αποκλίσεις');
    fs.rmSync(logDir, { recursive: true, force: true });
  });
});

// ΜΕΤΑΛΛΑΞΕΙΣ: ΟΛΕΣ (μ7–μ29) στο mutate-k16.js αυτού του scratchpad, με anchors ΕΛΕΓΜΕΝΑ μία-εμφάνιση στο c3c-wip2.
