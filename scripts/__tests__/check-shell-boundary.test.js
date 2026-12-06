/**
 * CHECK 3.52 — ADR-777 §8.12. Άγκυρες της πύλης του συνόρου κελύφους.
 *
 * ⚠️ **ΟΙ ΜΕΤΑΛΛΑΞΕΙΣ ΕΙΝΑΙ ΣΤΙΣ ΕΙΣΟΔΟΥΣ, ΟΧΙ ΣΤΗΝ ΠΥΛΗ** (μάθημα CHECK 3.44):
 * χτίζεται μίνι-repo με **πραγματικό `git init`** — ο κανόνας Κ2 ρωτά το ευρετήριο
 * του git, οπότε προσομοίωση θα δοκίμαζε την πύλη σε κόσμο που δεν υπάρχει
 * (μάθημα CHECK 3.47). Κάθε μετάλλαξη αλλάζει **μία** γραμμή ή **ένα** μονοπάτι, και
 * το `mutate()` **ουρλιάζει** αν η μετάλλαξη δεν άλλαξε τίποτα (μάθημα CHECK 3.50:
 * μια μετάλλαξη που δεν αλλάζει συμπεριφορά δεν αποδεικνύει τίποτα).
 *
 * @jest-environment node
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const GATE = require('../check-shell-boundary');
const TREE = require('../lib/shell-boundary/tree');

const REPO = path.resolve(__dirname, '..', '..');

// ---------------------------------------------------------------------------
// Το μίνι-repo
// ---------------------------------------------------------------------------

const HOOKS_MODULE = 'src/services/realtime/hooks/usePublicListings.ts';
const CREDENTIAL_MODULE = 'src/lib/tokens/credential-link-page.ts';
const CREDENTIAL_IMPORT = "import { CREDENTIAL_LINK_PAGE_METADATA } from '@/lib/tokens/credential-link-page';\n";
/** Σελίδα που δηλώνει ΜΟΝΗ της «η διεύθυνση είναι κλειδί» (το σχήμα των 14 σελίδων του `(auth)`). */
const SELF_DECLARING_PAGE =
  CREDENTIAL_IMPORT +
  'export const metadata = CREDENTIAL_LINK_PAGE_METADATA;\n' +
  'export default function P() { return null; }\n';

/** Το ελάχιστο δέντρο που εκφράζει ΚΑΘΕ ερώτηση της πύλης — και τίποτα παραπάνω. */
function baseFiles() {
  return {
    'tsconfig.base.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['src/*'] } } }),
    '.shell-boundary.json': JSON.stringify({
      owner: 'src/app/(app)/layout.tsx',
      shellSymbols: ['@/components/app-sidebar', '@/components/app-header'],
      groups: {
        '(app)': { wearsShell: true, why: 'η εφαρμογή' },
        '(light)': { wearsShell: false, why: 'οι δημόσιες οθόνες' },
        '(bare)': { wearsShell: false, why: 'golden-image' },
        '(link)': { wearsShell: false, why: 'σελίδες με κλειδί' },
      },
      publicDataHooks: [{ module: HOOKS_MODULE, names: ['usePublicListings', 'useListingLedger'] }],
      credentialLinkMetadata: { module: CREDENTIAL_MODULE, names: ['CREDENTIAL_LINK_PAGE_METADATA'] },
    }, null, 2),
    [CREDENTIAL_MODULE]: "export const CREDENTIAL_LINK_PAGE_METADATA = { referrer: 'no-referrer' };\n",

    // Το σχήμα του πραγματικού `(link)`: η δήλωση στο LAYOUT της ομάδας, η σελίδα την κληρονομεί.
    'src/app/(link)/layout.tsx':
      CREDENTIAL_IMPORT +
      'export const metadata = CREDENTIAL_LINK_PAGE_METADATA;\n' +
      'export default function K({ children }) { return children; }\n',
    'src/app/(link)/shared/[token]/page.tsx': 'export default function P() { return null; }\n',

    'src/components/app-sidebar.tsx': 'export const AppSidebar = () => null;\n',
    'src/components/app-header.tsx': 'export const AppHeader = () => null;\n',
    [HOOKS_MODULE]:
      'export function usePublicListings() { return []; }\n' +
      'export function useListingLedger() { return {}; }\n' +
      'export function computeListingLedger() { return {}; }\n',

    'src/components/search/SearchLandingContent.tsx':
      "import { usePublicListings } from '@/services/realtime/hooks/usePublicListings';\n" +
      'export const SearchLandingContent = () => usePublicListings();\n',
    'src/components/internal/LedgerPanel.tsx':
      "import { computeListingLedger } from '@/services/realtime/hooks/usePublicListings';\n" +
      'export const LedgerPanel = () => computeListingLedger();\n',

    'src/app/layout.tsx': 'export default function Root({ children }) { return children; }\n',
    'src/app/(app)/layout.tsx':
      "import { AppSidebar } from '@/components/app-sidebar';\n" +
      "import { AppHeader } from '@/components/app-header';\n" +
      'export default function AppLayout({ children }) { return [AppSidebar, AppHeader, children]; }\n',
    'src/app/(app)/projects/page.tsx': 'export default function P() { return null; }\n',
    'src/app/(app)/ledger/page.tsx':
      "import { LedgerPanel } from '@/components/internal/LedgerPanel';\n" +
      'export default function P() { return LedgerPanel; }\n',

    'src/app/(light)/layout.tsx': 'export default function L({ children }) { return children; }\n',
    'src/app/(light)/search/page.tsx':
      "import { SearchLandingContent } from '@/components/search/SearchLandingContent';\n" +
      'export default function P() { return SearchLandingContent; }\n',

    'src/app/(bare)/layout.tsx': 'export default function B({ children }) { return children; }\n',
    'src/app/(bare)/harness/page.tsx': 'export default function P() { return null; }\n',
  };
}

function writeAll(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
}

function git(root, args) {
  execFileSync('git', args, { cwd: root, stdio: 'pipe' });
}

/**
 * @param {(files: Record<string,string>) => void} [mutate] αλλάζει ΤΙΣ ΕΙΣΟΔΟΥΣ
 * @returns {{root: string, result: object}}
 */
function miniRepo(mutate) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shell-boundary-'));
  const files = baseFiles();
  const before = JSON.stringify(files);
  if (mutate) mutate(files);
  if (mutate && JSON.stringify(files) === before) {
    throw new Error('Η ΜΕΤΑΛΛΑΞΗ ΔΕΝ ΑΛΛΑΞΕ ΤΙΠΟΤΑ — δεν αποδεικνύει τίποτα.');
  }

  writeAll(root, files);
  git(root, ['init', '-q']);
  git(root, ['config', 'user.email', 'gate@test']);
  git(root, ['config', 'user.name', 'gate']);
  git(root, ['add', '-A']);

  return { root, result: GATE.analyse(root) };
}

function statesOf(result) {
  return [
    ...result.pages.map(f => f.state),
    ...result.groups.map(f => f.state),
    ...result.symbols.map(f => f.state),
    result.owner.state,
  ];
}

function blockingStates(result) {
  return GATE.blockingOf(result).map(f => f.state);
}

// ---------------------------------------------------------------------------
// Μ0 — το μίνι-repo, ΑΜΕΤΑΛΛΑΚΤΟ, είναι ΠΡΑΣΙΝΟ
// ---------------------------------------------------------------------------

describe('Μ0 — η υγιής βάση περνά', () => {
  test('καμία μπλοκάρουσα κατάσταση', () => {
    const { result } = miniRepo();
    expect(blockingStates(result)).toEqual([]);
  });

  test('η λογιστική σελίδων κλείνει και ταξινομεί σωστά', () => {
    const { result } = miniRepo();
    expect(result.ledgers.pages[GATE.PAGE_STATES.SHELL_PAGE]).toBe(2);
    expect(result.ledgers.pages[GATE.PAGE_STATES.BARE_PAGE]).toBe(3);
    expect(result.pages).toHaveLength(5);
  });

  test('ο Κ4 ΒΛΕΠΕΙ τη δήλωση της βάσης (αλλιώς οι μεταλλάξεις του θα ήταν κενές)', () => {
    const { result } = miniRepo();
    expect(result.credentialDeclarers).toEqual(['src/app/(link)/layout.tsx']);
  });

  test('ο ιδιοκτήτης είναι εντάξει και είναι το ΜΟΝΟ σημείο εισαγωγής', () => {
    const { result } = miniRepo();
    expect(result.owner.state).toBe(GATE.OWNER_STATES.OK);
    expect(result.ledgers.symbols[GATE.SYMBOL_STATES.OUTSIDE_OWNER]).toBe(0);
    expect(result.ledgers.symbols[GATE.SYMBOL_STATES.OWNER_SITE]).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Μ1-Μ8 — μεταλλάξεις ΣΤΙΣ ΕΙΣΟΔΟΥΣ
// ---------------------------------------------------------------------------

describe('μεταλλάξεις στις εισόδους', () => {
  /**
   * 🔴 Η ΜΕΤΑΛΛΑΞΗ ΠΟΥ ΑΠΑΙΤΕΙ ΡΗΤΑ ΤΟ ADR-777 §8.12 ΒΗΜΑ 5:
   * «μετακίνησε μια δημόσια σελίδα μέσα στο (app) και η άγκυρα ΠΡΕΠΕΙ να κοκκινίσει».
   * Ο Κ1 από μόνος του θα έμενε ΠΡΑΣΙΝΟΣ εδώ — η δήλωση μετακινείται μαζί με το αρχείο.
   */
  test('Μ1 — δημόσια σελίδα μετακομίζει στο (app) ⇒ public-surface-wearing-shell', () => {
    const { result } = miniRepo(files => {
      files['src/app/(app)/search/page.tsx'] = files['src/app/(light)/search/page.tsx'];
      delete files['src/app/(light)/search/page.tsx'];
    });
    expect(blockingStates(result)).toContain(GATE.PAGE_STATES.PUBLIC_WEARING_SHELL);
  });

  test('Μ2 — σελίδα εκτός κάθε group ⇒ ungrouped-page', () => {
    const { result } = miniRepo(files => {
      files['src/app/search/page.tsx'] = files['src/app/(light)/search/page.tsx'];
      delete files['src/app/(light)/search/page.tsx'];
    });
    expect(blockingStates(result)).toContain(GATE.PAGE_STATES.UNGROUPED);
  });

  test('Μ3 — δεύτερο layout εισάγει το κέλυφος ⇒ shell-outside-owner', () => {
    const { result } = miniRepo(files => {
      files['src/app/(light)/layout.tsx'] =
        "import { AppSidebar } from '@/components/app-sidebar';\n" +
        'export default function L({ children }) { return [AppSidebar, children]; }\n';
    });
    expect(blockingStates(result)).toContain(GATE.SYMBOL_STATES.OUTSIDE_OWNER);
  });

  test('Μ4 — ο ιδιοκτήτης-layout διαγράφεται ⇒ owner-missing + shell-mismatch', () => {
    const { result } = miniRepo(files => { delete files['src/app/(app)/layout.tsx']; });
    expect(blockingStates(result)).toContain(GATE.OWNER_STATES.MISSING);
    expect(blockingStates(result)).toContain(GATE.PAGE_STATES.SHELL_MISMATCH);
  });

  test('Μ5 — νέο αδήλωτο route group ⇒ undeclared-group', () => {
    const { result } = miniRepo(files => {
      files['src/app/(marketing)/layout.tsx'] = 'export default function M({ children }) { return children; }\n';
      files['src/app/(marketing)/promo/page.tsx'] = 'export default function P() { return null; }\n';
    });
    expect(blockingStates(result)).toContain(GATE.GROUP_STATES.UNDECLARED);
  });

  test('Μ6 — δηλωμένο group που δεν υπάρχει στον δίσκο ⇒ orphan-declaration', () => {
    const { result } = miniRepo(files => {
      delete files['src/app/(bare)/layout.tsx'];
      delete files['src/app/(bare)/harness/page.tsx'];
    });
    expect(blockingStates(result)).toContain(GATE.GROUP_STATES.ORPHAN);
  });

  test('Μ7 — ο ιδιοκτήτης παύει να εισάγει το κέλυφος ⇒ owner-without-shell', () => {
    const { result } = miniRepo(files => {
      files['src/app/(app)/layout.tsx'] = 'export default function AppLayout({ children }) { return children; }\n';
    });
    expect(blockingStates(result)).toContain(GATE.OWNER_STATES.WITHOUT_SHELL);
  });

  test('Μ8 — δημόσια σελίδα μένει στη θέση της αλλά το group δηλώνεται wearsShell ⇒ κόκκινο', () => {
    const { result } = miniRepo(files => {
      const cfg = JSON.parse(files['.shell-boundary.json']);
      cfg.groups['(light)'].wearsShell = true;
      files['.shell-boundary.json'] = JSON.stringify(cfg, null, 2);
    });
    expect(blockingStates(result)).toContain(GATE.PAGE_STATES.PUBLIC_WEARING_SHELL);
  });

  /**
   * 🔴 ΤΟ ΠΕΡΙΣΤΑΤΙΚΟ ΤΟΥ ADR-939 §6: σελίδα με κλειδί μέσα στο `(app)`. Ο Κ1 μένει ΠΡΑΣΙΝΟΣ
   * (η δομή συμφωνεί με τη δήλωση του φακέλου) — μόνο ο Κ4 μπορεί να κοκκινίσει.
   */
  test('Μ9 — σελίδα που δηλώνει «κλειδί» μετακομίζει στο (app) ⇒ credential-link-wearing-shell', () => {
    const { result } = miniRepo(files => {
      files['src/app/(app)/mandate/[token]/page.tsx'] = SELF_DECLARING_PAGE;
    });
    expect(blockingStates(result)).toEqual([GATE.PAGE_STATES.CREDENTIAL_WEARING_SHELL]);
  });

  test('Μ10 — η ομάδα με το κλειδί στο LAYOUT δηλώνεται wearsShell ⇒ κόκκινο από τον Κ4', () => {
    const { result } = miniRepo(files => {
      const cfg = JSON.parse(files['.shell-boundary.json']);
      cfg.groups['(link)'].wearsShell = true;
      files['.shell-boundary.json'] = JSON.stringify(cfg, null, 2);
    });
    const hit = result.pages.find(p => p.file === 'src/app/(link)/shared/[token]/page.tsx');
    expect(hit.state).toBe(GATE.PAGE_STATES.CREDENTIAL_WEARING_SHELL);
  });

  test('Μ11 — η δήλωση σε ΕΜΦΩΛΕΥΜΕΝΟ layout μέσα στο (app) ⇒ κόκκινο (πρόγονος, όχι μόνο η σελίδα)', () => {
    const { result } = miniRepo(files => {
      files['src/app/(app)/shared/layout.tsx'] =
        CREDENTIAL_IMPORT +
        'export const metadata = CREDENTIAL_LINK_PAGE_METADATA;\n' +
        'export default function S({ children }) { return children; }\n';
      files['src/app/(app)/shared/po/[token]/page.tsx'] = 'export default function P() { return null; }\n';
    });
    expect(blockingStates(result)).toEqual([GATE.PAGE_STATES.CREDENTIAL_WEARING_SHELL]);
  });
});

// ---------------------------------------------------------------------------
// Κ — άγκυρες κριτηρίου
// ---------------------------------------------------------------------------

describe('Κ — άγκυρες κριτηρίου', () => {
  /**
   * 🔴 Η ΜΕΤΡΗΜΕΝΗ ΔΙΑΚΡΙΣΗ (2026-08-10): το ίδιο module εξάγει και ΚΑΘΑΡΗ συνάρτηση.
   * Αν το κριτήριο ήταν «εισάγει από αυτό το module», το εσωτερικό /ledger θα γινόταν
   * ψευδώς θετικό — και η πύλη θα ζητούσε να μετακομίσει σε δημόσιο group.
   */
  test('Κ1 — καθαρή συνάρτηση του ΙΔΙΟΥ module ΔΕΝ κάνει τη σελίδα δημόσια', () => {
    const { result } = miniRepo();
    const ledgerPage = result.pages.find(p => p.file === 'src/app/(app)/ledger/page.tsx');
    expect(ledgerPage.state).toBe(GATE.PAGE_STATES.SHELL_PAGE);
  });

  test('Κ2 — εμφωλευμένο group δεν αλλάζει το group της ΡΙΖΑΣ', () => {
    expect(TREE.rootGroupOf('src/app/(app)/x/(inner)/page.tsx')).toBe('(app)');
    expect(TREE.rootGroupOf('src/app/page.tsx')).toBeNull();
  });

  /** Χωρίς το `/` στο `startsWith`, το `…/proj` θα «τύλιγε» το `…/projects`. */
  test('Κ3 — η αλυσίδα προγόνων κόβει σε ΟΡΙΟ ΦΑΚΕΛΟΥ, όχι σε πρόθεμα κειμένου', () => {
    const layouts = ['src/app/layout.tsx', 'src/app/(app)/proj/layout.tsx'];
    expect(TREE.ancestorLayoutsOf('src/app/(app)/projects/page.tsx', layouts))
      .toEqual(['src/app/layout.tsx']);
    expect(TREE.ancestorLayoutsOf('src/app/(app)/proj/deep/page.tsx', layouts))
      .toEqual(layouts);
  });

  test('Κ4 — άγνωστη κατάσταση στη λογιστική ⇒ throw ΜΕ ΟΝΟΜΑ', () => {
    expect(() => GATE.tally([{ state: 'φάντασμα' }], GATE.PAGE_ORDER, 'σελίδων'))
      .toThrow(/άγνωστη κατάσταση «φάντασμα»/);
  });

  test('Κ5 — η σκανδάλη πιάνει page/layout/config/την ίδια την πύλη, και τίποτα άλλο', () => {
    expect(GATE.triggers(['src/app/(app)/x/page.tsx'])).toBe(true);
    expect(GATE.triggers(['src/app/layout.tsx'])).toBe(true);
    expect(GATE.triggers(['.shell-boundary.json'])).toBe(true);
    expect(GATE.triggers(['scripts/lib/shell-boundary/tree.js'])).toBe(true);
    expect(GATE.triggers(['src/components/app-sidebar.tsx'])).toBe(false);
    expect(GATE.triggers(['README.md'])).toBe(false);
  });

  test('Κ6 — τα route handlers του api/ ΔΕΝ μπαίνουν στον πληθυσμό', () => {
    const { result } = miniRepo(files => {
      files['src/app/api/thing/route.ts'] = 'export function GET() { return null; }\n';
      files['src/app/api/thing/page.tsx'] = 'export default function P() { return null; }\n';
    });
    expect(result.pages.map(p => p.file)).not.toContain('src/app/api/thing/page.tsx');
  });
});

// ---------------------------------------------------------------------------
// Π — το ΠΡΑΓΜΑΤΙΚΟ repo (δεύτερη φωνή, χειρόγραφη)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Κ7 — 🔴 ΤΟ ΚΕΙΜΕΝΟ ΒΡΙΣΚΕΙ, Ο AST ΑΠΟΦΑΣΙΖΕΙ (ADR-777 §8.13)
// ---------------------------------------------------------------------------
//
// Το Κ3 έπαιρνε την έξοδο του `git grep --fixed-strings` **ως ετυμηγορία**. Ένα
// αρχείο που απλώς **ονομάζει** το σύμβολο κελύφους σε **σχόλιο** —για να εξηγήσει
// ότι δεν το εισάγει— καταγγελλόταν ως `shell-outside-owner`. Πιάστηκε ζωντανά στο
// `PublicSiteHeader.tsx`, αρχείο που τεκμηριώνει ρητά το σύνορο.
//
// ⚠️ Το docblock του `public-surface.js` δήλωνε ήδη ότι «το κείμενο βρίσκει, ο AST
// αποφασίζει» — ίσχυε για τον Κ2 και ΟΧΙ για τον Κ3. Ένα σχόλιο που δηλώνει κάλυψη
// δεν είναι κάλυψη· γι' αυτό η άγκυρα είναι **δύο κατευθύνσεων**.

/**
 * ADR-783 ομάδα Ζ #2 — το όριο της αντίστροφης κλειστότητας είναι ΔΟΜΙΚΟ, όχι βάθος. Το σταθερό `12` έσκαγε όταν ο
 * κώδικας βάθυνε (μετρημένο 17–24 γύροι στο repo). Μετάλλαξη «όριο 12» ⇒ κόκκινο εδώ.
 */
describe('Κ9 — βαθιά αλυσίδα εισαγωγών συγκλίνει (κανένα όριο βάθους)', () => {
  const PS = require('../lib/shell-boundary/public-surface');
  const DEPTH = 20;

  test(`αλυσίδα ${DEPTH} επιπέδων πάνω από δημόσιο hook: η πύλη ΔΕΝ σκάει και φτάνει ως τον τελευταίο κρίκο`, () => {
    const link = (i) => `src/components/chain/Link${i}.tsx`;
    const { root } = miniRepo((files) => {
      for (let i = 1; i <= DEPTH; i += 1) {
        const from = i === 1 ? '@/components/search/SearchLandingContent' : `@/components/chain/Link${i - 1}`;
        const name = i === 1 ? 'SearchLandingContent' : `Link${i - 1}`;
        files[link(i)] = `import { ${name} } from '${from}';\nexport const Link${i} = () => ${name};\n`;
      }
    });
    const reaching = PS.computePublicReaching(root, GATE.loadConfig(root).publicDataHooks);
    expect([...reaching].some((file) => file.endsWith(link(DEPTH)))).toBe(true);
  });
});

/**
 * ADR-783 ομάδα Ζ #2 — μητρώο τεμπέλικων chunks: η προσβασιμότητα είναι ΑΝΑ ΚΛΕΙΔΙ. Το περιστατικό: μία εγγραφή
 * του `lazyRoutes.tsx` έφτασε σε δημόσιο hook και 83 σελίδες του `(app)` έγιναν «δημόσια επιφάνεια».
 * Μετάλλαξη «το μητρώο κρίνεται ως αρχείο» ⇒ κόκκινο το Κ10α· «αδιαφανής χρήση = καθαρή» ⇒ κόκκινο το Κ10γ.
 */
describe('Κ10 — μητρώο τεμπέλικων chunks: ανά κλειδί, fail-closed', () => {
  const REGISTRY = 'src/utils/lazyRoutes.tsx';
  const ADMIN_PAGE = 'src/app/(app)/admin/page.tsx';
  const withRegistry = (pageBody) => (files) => {
    files['.i18n-shell-slice.json'] = JSON.stringify({ lazyRouteRegistries: [REGISTRY] });
    files['src/utils/lazyRouteFactory.tsx'] = 'export const defineLazyRoutes = (r) => r;\n';
    files[REGISTRY] =
      "import { defineLazyRoutes } from './lazyRouteFactory';\n" +
      'export const LazyRoutes = defineLazyRoutes({\n' +
      "  Public: { load: () => import('@/components/search/SearchLandingContent'), ssr: false },\n" +
      "  Admin: { load: () => import('@/components/admin/AdminPanel'), ssr: false },\n" +
      '});\n';
    files['src/components/admin/AdminPanel.tsx'] = 'export default function AdminPanel() { return null; }\n';
    files[ADMIN_PAGE] = "import { LazyRoutes } from '@/utils/lazyRoutes';\n" + pageBody;
  };

  test('Κ10α — σελίδα που ζητά ΑΛΛΟ κλειδί του μητρώου ⇒ ΚΑΜΙΑ παραβίαση', () => {
    const { result } = miniRepo(withRegistry('const A = LazyRoutes.Admin;\nexport default function P() { return A; }\n'));
    expect(blockingStates(result)).toEqual([]);
  });

  test('Κ10β — σελίδα που ζητά το κλειδί που φτάνει στο δημόσιο hook ⇒ public-surface-wearing-shell', () => {
    const { result } = miniRepo(withRegistry('const A = LazyRoutes.Public;\nexport default function P() { return A; }\n'));
    expect(GATE.blockingOf(result).map(f => `${f.file} [${f.state}]`))
      .toEqual([`${ADMIN_PAGE} [${GATE.PAGE_STATES.PUBLIC_WEARING_SHELL}]`]);
  });

  test("Κ10β′ — ίδιο, με `LazyRoutes['Public']` ⇒ πιάνεται", () => {
    const { result } = miniRepo(withRegistry("const A = LazyRoutes['Public'];\nexport default function P() { return A; }\n"));
    expect(blockingStates(result)).toEqual([GATE.PAGE_STATES.PUBLIC_WEARING_SHELL]);
  });

  test('Κ10γ — αδιαφανής χρήση του μητρώου (ως τιμή) ⇒ fail-closed: φτάνει', () => {
    const { result } = miniRepo(withRegistry('export default function P() { return Object.keys(LazyRoutes); }\n'));
    expect(blockingStates(result)).toEqual([GATE.PAGE_STATES.PUBLIC_WEARING_SHELL]);
  });

  // Μετρημένο στο repo: `PublicPriceSlot` του `public-catalog-surfaces` «έφτανε» επειδή έφτασε εγγραφή ΑΛΛΟΥ μητρώου.
  test('Κ10δ — αδιαφανής χρήση ΑΛΛΟΥ μητρώου, που δεν εκθέτει το κλειδί που έφτασε ⇒ ΚΑΜΙΑ παραβίαση', () => {
    const SURFACES = 'src/components/prices/price-surfaces.tsx';
    const { result } = miniRepo(files => {
      withRegistry('const A = LazyRoutes.Admin;\nexport default function P() { return A; }\n')(files);
      files['.i18n-shell-slice.json'] = JSON.stringify({ lazyRouteRegistries: [REGISTRY, SURFACES] });
      files['src/components/prices/Price.tsx'] = 'export default function Price() { return null; }\n';
      files[SURFACES] =
        "import { defineLazyRoutes } from '@/utils/lazyRouteFactory';\n" +
        "const S = defineLazyRoutes({ Price: { load: () => import('./Price'), ssr: false } });\n" +
        'export const PriceSlot = () => S.Price;\n';
      files['src/app/(app)/prices/page.tsx'] =
        "import { PriceSlot } from '@/components/prices/price-surfaces';\n" +
        'export default function P() { return PriceSlot; }\n';
    });
    expect(blockingStates(result)).toEqual([]);
  });
});

/**
 * ADR-783 ομάδα Ζ #2 — δηλωμένος παρατηρητής της δημόσιας προβολής (`publicReadObservers`). Αδήλωτος ⇒ η σελίδα
 * του γραφείου κοκκινίζει (ο Κ2 ισχύει)· δηλωμένος με λόγο ⇒ καθαρό· μπαγιάτικη/ελλιπής δήλωση ⇒ `throw`.
 */
describe('Κ11 — παρατηρητής δημόσιας προβολής: κλειστό σύνολο, με λόγο', () => {
  const OBSERVER = 'src/hooks/listings/useReach.ts';
  const OFFICE_PAGE = 'src/app/(app)/property/page.tsx';
  const declare = (files, observers) => {
    const cfg = JSON.parse(files['.shell-boundary.json']);
    cfg.publicReadObservers = observers;
    files['.shell-boundary.json'] = JSON.stringify(cfg, null, 2);
  };
  const withObserver = (files) => {
    files[OBSERVER] =
      "import { usePublicListings } from '@/services/realtime/hooks/usePublicListings';\n" +
      'export const useReach = () => usePublicListings();\n';
    files[OFFICE_PAGE] =
      "import { useReach } from '@/hooks/listings/useReach';\n" +
      'export default function P() { return useReach(); }\n';
  };

  test('Κ11α — αδήλωτος παρατηρητής ⇒ η σελίδα του γραφείου κοκκινίζει (ο Κ2 ΔΕΝ χαλάρωσε)', () => {
    const { result } = miniRepo(withObserver);
    expect(blockingStates(result)).toEqual([GATE.PAGE_STATES.PUBLIC_WEARING_SHELL]);
  });

  test('Κ11β — δηλωμένος με λόγο ⇒ ΚΑΜΙΑ παραβίαση', () => {
    const { result } = miniRepo(files => {
      withObserver(files);
      declare(files, [{ module: OBSERVER, why: 'το γραφείο ρωτά αν έφτασε η αγγελία του' }]);
    });
    expect(blockingStates(result)).toEqual([]);
  });

  test.each([
    ['χωρίς why', [{ module: OBSERVER }], /why/],
    ['σελίδα του src/app', [{ module: OFFICE_PAGE, why: 'x' }], /σελίδα\/layout/],
    ['μπαγιάτικη (δεν καταναλώνει hook)', [{ module: 'src/components/internal/LedgerPanel.tsx', why: 'x' }], /μπαγιάτικη/],
  ])('Κ11γ — %s ⇒ throw ΜΕ ΟΝΟΜΑ', (_label, observers, message) => {
    expect(() => miniRepo(files => { withObserver(files); declare(files, observers); })).toThrow(message);
  });
});

/**
 * ADR-777 §8.12 — ψευδώνυμο εγγραφής μητρώου (`export const LazyX: T = Μητρώο.Κλειδί`). Το περιστατικό (2026-12-06):
 * `<LazyCompanyReelDialog/>` σε JSX ⇒ αδιαφανές ⇒ «όλα τα κλειδιά» ⇒ contacts «δημόσια επιφάνεια». Το ψευδώνυμο
 * ΕΙΝΑΙ η εγγραφή: στενεύει το «όλα» σε «ένα» μόνο με συντακτική, τοπική απόδειξη· ποτέ απαλλαγή.
 * Μεταλλάξεις: ψευδώνυμο σε ΑΛΛΟ κλειδί ⇒ Κ12α· χωρίς «κλειδί ∈ μητρώο» ⇒ Κ12δ· χωρίς `propertyName` ⇒ Κ12γ·
 * χωρίς «R είναι μητρώο» (κλειδιά αρχείου ως εφεδρεία) ⇒ Κ12δ «αντικείμενο που ΔΕΝ είναι μητρώο»·
 * κλειδιά του ΑΡΧΕΙΟΥ αντί του R ⇒ Κ12δ «κλειδί ΑΛΛΟΥ μητρώου του ίδιου αρχείου».
 */
describe('Κ12 — ψευδώνυμο εγγραφής μητρώου: το κλειδί του, fail-closed', () => {
  const SURFACES = 'src/components/studio/studio-surfaces.tsx';
  const STUDIO_PAGE = 'src/app/(app)/studio/page.tsx';
  const OBSERVER = 'src/components/studio/PubDialog.tsx';
  const withAliases = (aliasLines, pageBody) => (files) => {
    files['.i18n-shell-slice.json'] = JSON.stringify({ lazyRouteRegistries: [SURFACES] });
    files['src/utils/lazyRouteFactory.tsx'] = 'export const defineLazySurfaces = (r) => r;\n';
    files[OBSERVER] =
      "import { usePublicListings } from '@/services/realtime/hooks/usePublicListings';\n" +
      'export default function PubDialog() { usePublicListings(); return null; }\n';
    files['src/components/studio/CleanDialog.tsx'] = 'export default function CleanDialog() { return null; }\n';
    files[SURFACES] =
      "import { defineLazySurfaces } from '@/utils/lazyRouteFactory';\n" +
      'export const Studio = defineLazySurfaces({\n' +
      "  Pub: { load: () => import('./PubDialog') },\n" +
      "  Clean: { load: () => import('./CleanDialog') },\n" +
      '});\n' + aliasLines;
    files[STUDIO_PAGE] = pageBody;
  };
  const ALIASES = 'export const LazyPub: object = Studio.Pub;\nexport const LazyClean: object = Studio.Clean;\n';
  const page = (importLine, tag) => `${importLine}\nexport default function P() { return <${tag} />; }\n`;
  const IMPORT = "import { LazyPub, LazyClean } from '@/components/studio/studio-surfaces';";
  /** Δεύτερο, ΔΗΛΩΜΕΝΟ μητρώο σε άλλο αρχείο: το `Ext.ExtPub` ΔΕΝ είναι ψευδώνυμο του `studio-surfaces`. */
  const EXT = 'src/components/studio/ext-surfaces.tsx';
  const withExtRegistry = (files) => {
    files['.i18n-shell-slice.json'] = JSON.stringify({ lazyRouteRegistries: [SURFACES, EXT] });
    files[EXT] =
      "import { defineLazySurfaces } from '@/utils/lazyRouteFactory';\n" +
      "export const Ext = defineLazySurfaces({\n  ExtPub: { load: () => import('./PubDialog') },\n});\n";
  };

  test('Κ12α (Τ1) — `<LazyClean/>` (ψευδώνυμο καθαρού κλειδιού) σε JSX ⇒ ΚΑΜΙΑ παραβίαση', () => {
    const { result } = miniRepo(withAliases(ALIASES, page(IMPORT, 'LazyClean')));
    expect(blockingStates(result)).toEqual([]);
  });

  test('Κ12β (Τ2) — `<LazyPub/>` ⇒ πιάνεται: το ψευδώνυμο ΔΕΝ είναι απαλλαγή', () => {
    const { result } = miniRepo(withAliases(ALIASES, page(IMPORT, 'LazyPub')));
    expect(GATE.blockingOf(result).map(f => `${f.file} [${f.state}]`))
      .toEqual([`${STUDIO_PAGE} [${GATE.PAGE_STATES.PUBLIC_WEARING_SHELL}]`]);
  });

  test('Κ12γ (Τ3) — `import { LazyClean as X }` ⇒ μετρά το όνομα ΕΞΑΓΩΓΗΣ: καθαρό', () => {
    const imp = "import { LazyClean as X, LazyPub as LazyCleanish } from '@/components/studio/studio-surfaces';";
    const { result } = miniRepo(withAliases(ALIASES, page(imp, 'X')));
    expect(blockingStates(result)).toEqual([]);
  });

  test.each([
    ['συνθήκη', 'const flag = true;\nexport const LazyClean: object = flag ? Studio.Clean : Studio.Pub;\n'],
    ['ανύπαρκτο κλειδί', "export const LazyClean: object = Studio['Nope'];\n"],
    ['`let` αντί για `const`', 'export let LazyClean: object = Studio.Clean;\n'],
    ['χωριστό `export { … }`', 'const LazyClean: object = Studio.Clean;\nexport { LazyClean };\n'],
    ['αντικείμενο που ΔΕΝ είναι μητρώο', 'const Other = { Clean: 1 };\nexport const LazyClean: object = Other.Clean;\n'],
    ['αλυσίδα', 'export const LazyClean: object = Studio.Clean.x;\n'],
    ['destructuring', 'export const { Clean: LazyClean } = Studio;\n'],
    ['`as`', 'export const LazyClean: object = (Studio.Clean as object);\n'],
    ['μητρώο εισαγόμενο από άλλο αρχείο',
      "import { Ext } from './ext-surfaces';\nexport const LazyClean: object = Ext.ExtPub;\n", withExtRegistry],
    ['κλειδί ΑΛΛΟΥ μητρώου του ίδιου αρχείου',
      "export const Extra = defineLazySurfaces({\n  Spare: { load: () => import('./CleanDialog') },\n});\n" +
      'export const LazyClean: object = Studio.Spare;\n'],
  ])('Κ12δ (Τ4) — μη-ψευδώνυμο (%s) ⇒ fail-closed: «όλα» ⇒ πιάνεται', (_label, aliasLines, extra = null) => {
    const imp = "import { LazyClean } from '@/components/studio/studio-surfaces';";
    const { result } = miniRepo(files => {
      withAliases(aliasLines, page(imp, 'LazyClean'))(files);
      if (extra) extra(files);
    });
    expect(blockingStates(result)).toEqual([GATE.PAGE_STATES.PUBLIC_WEARING_SHELL]);
  });

  test('Κ12ε (Τ5) — εγγραφή-παρατηρητής: αδήλωτη ⇒ κόκκινο· δηλωμένη στο `publicReadObservers` ⇒ καθαρό', () => {
    const build = withAliases(ALIASES, page(IMPORT, 'LazyPub'));
    expect(blockingStates(miniRepo(build).result)).toEqual([GATE.PAGE_STATES.PUBLIC_WEARING_SHELL]);
    const { result } = miniRepo(files => {
      build(files);
      const cfg = JSON.parse(files['.shell-boundary.json']);
      cfg.publicReadObservers = [{ module: OBSERVER, why: 'το στούντιο του διαχειριστή διαβάζει τη δημόσια προβολή' }];
      files['.shell-boundary.json'] = JSON.stringify(cfg, null, 2);
    });
    expect(blockingStates(result)).toEqual([]);
  });
});

describe('Κ7 — αναφορά σε σχόλιο ΔΕΝ είναι εισαγωγή, εισαγωγή ΠΑΝΤΑ πιάνεται', () => {
  test('Κ7α — σχόλιο που ονομάζει το σύμβολο κελύφους ⇒ ΚΑΜΙΑ παραβίαση', () => {
    const { result } = miniRepo((files) => {
      files['src/components/public-site/PublicSiteHeader.tsx'] =
        '/**\n' +
        " * ΔΕΝ είναι το '@/components/app-header' και δεν επιτρέπεται να γίνει:\n" +
        " * το CHECK 3.52 φρουρεί ότι το '@/components/app-sidebar' το εισάγει μόνο ο ιδιοκτήτης.\n" +
        ' */\n' +
        'export const PublicSiteHeader = () => null;\n';
      files['src/app/(light)/page.tsx'] =
        "import { PublicSiteHeader } from '@/components/public-site/PublicSiteHeader';\n" +
        'export default function P() { return PublicSiteHeader; }\n';
    });

    expect(blockingStates(result)).toEqual([]);
    expect(result.ledgers.symbols[GATE.SYMBOL_STATES.OUTSIDE_OWNER]).toBe(0);
  });

  test('Κ7β — ΠΡΑΓΜΑΤΙΚΗ εισαγωγή εκτός ιδιοκτήτη ⇒ ΚΟΚΚΙΝΟ (η άγκυρα δεν είναι κενή)', () => {
    const { result } = miniRepo((files) => {
      files['src/components/public-site/PublicSiteHeader.tsx'] =
        "import { AppHeader } from '@/components/app-header';\n" +
        'export const PublicSiteHeader = () => AppHeader;\n';
    });

    expect(blockingStates(result)).toContain(GATE.SYMBOL_STATES.OUTSIDE_OWNER);
  });

  test('Κ7γ — ούτε ο ίδιος ο ιδιοκτήτης χάνεται: μένει owner-site', () => {
    const { result } = miniRepo((files) => {
      files['src/components/public-site/PublicSiteHeader.tsx'] =
        "// βλ. '@/components/app-sidebar' — δεν το εισάγουμε εδώ\n" +
        'export const PublicSiteHeader = () => null;\n';
    });

    expect(result.owner.state).toBe(GATE.OWNER_STATES.OK);
    expect(result.ledgers.symbols[GATE.SYMBOL_STATES.OWNER_SITE]).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Κ8 — ο Κ4 κρίνει ΔΗΛΩΣΗ (AST, σελίδα + πρόγονοι), όχι κείμενο ή μεταβατική κλειστότητα
// ---------------------------------------------------------------------------

describe('Κ8 — τι ΔΕΝ είναι δήλωση σελίδας-κλειδιού', () => {
  test('Κ8α — σχόλιο που ονομάζει το SSoT σε σελίδα του (app) ⇒ ΚΑΜΙΑ παραβίαση', () => {
    const { result } = miniRepo(files => {
      files['src/app/(app)/projects/page.tsx'] =
        '// εδώ ΔΕΝ μπαίνει CREDENTIAL_LINK_PAGE_METADATA: η σελίδα θέλει σύνδεση\n' +
        'export default function P() { return null; }\n';
    });
    expect(blockingStates(result)).toEqual([]);
  });

  /** Το Next διαβάζει metadata ΜΟΝΟ από page/layout — ένα component δεν δηλώνει τίποτα. */
  test('Κ8β — component που εισάγει το SSoT, μέσα σε σελίδα του (app) ⇒ ΚΑΜΙΑ παραβίαση', () => {
    const { result } = miniRepo(files => {
      files['src/components/internal/LinkBadge.tsx'] =
        CREDENTIAL_IMPORT + 'export const LinkBadge = () => CREDENTIAL_LINK_PAGE_METADATA.referrer;\n';
      files['src/app/(app)/projects/page.tsx'] =
        "import { LinkBadge } from '@/components/internal/LinkBadge';\n" +
        'export default function P() { return LinkBadge; }\n';
    });
    expect(blockingStates(result)).toEqual([]);
  });

  test('Κ8γ — η ίδια σελίδα-κλειδί σε γυμνό group ⇒ ΠΡΑΣΙΝΟ (η άγκυρα δεν κοκκινίζει τα πάντα)', () => {
    const { result } = miniRepo(files => {
      files['src/app/(link)/mandate/[token]/page.tsx'] = SELF_DECLARING_PAGE;
    });
    expect(blockingStates(result)).toEqual([]);
  });
});

describe('Π — το πραγματικό δέντρο', () => {
  /** ADR-939 §6.1 — η ομάδα δηλώνει μία φορά, και ΚΑΘΕ σελίδα της είναι γυμνή. */
  test('Π5 — το (link)/layout.tsx είναι δήλωση σελίδας-κλειδιού, και οι σελίδες του είναι γυμνές', () => {
    const result = GATE.analyse(REPO);
    expect(result.credentialDeclarers).toContain('src/app/(link)/layout.tsx');
    const linkPages = result.pages.filter(p => p.group === '(link)');
    expect(linkPages.length).toBeGreaterThanOrEqual(4);
    for (const page of linkPages) expect(page.state).toBe(GATE.PAGE_STATES.BARE_PAGE);
  });

  test('Π1 — το σύνορο του repo είναι καθαρό μετά τη μετακόμιση ADR-777 §8.12', () => {
    const result = GATE.analyse(REPO);
    expect(GATE.blockingOf(result).map(f => `${f.file || f.group} [${f.state}]`)).toEqual([]);
  });

  test('Π2 — οι τρεις δημόσιες οθόνες ζουν σε group ΧΩΡΙΣ κέλυφος', () => {
    const result = GATE.analyse(REPO);
    const publicPages = [
      'src/app/(light)/search/page.tsx',
      'src/app/(light)/search/results/page.tsx',
      'src/app/(light)/listing/[id]/page.tsx',
    ];
    for (const file of publicPages) {
      const hit = result.pages.find(p => p.file === file);
      expect(hit).toBeDefined();
      expect(hit.state).toBe(GATE.PAGE_STATES.BARE_PAGE);
    }
  });

  test('Π3 — το golden-image harness είναι γυμνό (ADR-775 §13)', () => {
    const result = GATE.analyse(REPO);
    const hit = result.pages.find(p => p.file === 'src/app/(bare)/test-harness/dxf-canvas/page.tsx');
    expect(hit).toBeDefined();
    expect(hit.state).toBe(GATE.PAGE_STATES.BARE_PAGE);
  });

  test('Π4 — το /test-harness/dxf-perf ΚΡΑΤΑΕΙ το κέλυφος (ADR-726 §13.1)', () => {
    const result = GATE.analyse(REPO);
    const hit = result.pages.find(p => p.file === 'src/app/(app)/test-harness/dxf-perf/page.tsx');
    expect(hit).toBeDefined();
    expect(hit.state).toBe(GATE.PAGE_STATES.SHELL_PAGE);
  });
});
