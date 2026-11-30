/**
 * ⚓ ADR-742 anchor — **ένας πόρος είναι κρυμμένος μόνο αν ΟΛΕΣ οι διαδρομές του συμφωνούν**
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ΤΟ ΠΡΟΒΛΗΜΑ ΠΟΥ ΦΥΛΑΕΙ — ΚΑΙ ΓΙΑΤΙ ΚΑΝΕΝΑ UNIT TEST ΔΕΝ ΤΟ ΠΙΑΝΕΙ
 * ─────────────────────────────────────────────────────────────────────────────
 * Το μαντείο ύπαρξης **δεν** είναι ιδιότητα μιας διαδρομής· είναι ιδιότητα του
 * **πόρου**. Αν δεκαπέντε διαδρομές δέχονται `projects/{id}` και **μία** από
 * αυτές απαντά `403` ενώ οι υπόλοιπες `404`, ο πόρος είναι **αποκαλυμμένος** —
 * και κάθε unit test κάθε μιας από τις δεκαπέντε μένει **πράσινο**, γιατί
 * καθεμιά είναι εσωτερικά συνεπής.
 *
 * Ακριβώς αυτό συνέβη: η Ομάδα 3 μεταμφίεσε δέκα σημεία, και η μεταμφίεση
 * **ακυρωνόταν** από τέσσερις αδελφικές διαδρομές (`/customers`,
 * `/efka-declaration`, `/v2/.../customers`, `floors`) που περνούσαν από τον
 * `requireDocInTenant` και απαντούσαν `403 'Access denied'` για **το ίδιο id**.
 * Το βρήκε **μέτρηση**, όχι ανάγνωση — και το βρήκε **μετά** τη μετανάστευση.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 🏆 ΓΙΑΤΙ ΑΥΤΟ ΤΟ ΑΡΧΕΙΟ ΠΑΕΙ ΠΑΡΑΠΕΡΑ ΑΠΟ ΤΗ ΒΙΟΜΗΧΑΝΙΑ
 * ─────────────────────────────────────────────────────────────────────────────
 * GitHub, Google (AIP-193/211), AWS S3 και Figma **δηλώνουν** τον κανόνα σε
 * πεζό κείμενο και βασίζονται στον έλεγχο κώδικα για την ομοιομορφία. Κανένας
 * δεν δημοσιεύει **αυτόματο έλεγχο** ότι όλες οι διαδρομές ενός πόρου
 * συμφωνούν. Το κείμενο όμως δεν σπάει ποτέ — σπάει η **δέκατη έκτη διαδρομή**,
 * που γράφεται έξι μήνες αργότερα από κάποιον που δεν διάβασε το ADR.
 *
 * ⚠️ **Δεν είναι ratchet και δεν έχει baseline.** Ένας μεταναστευμένος πόρος
 * είναι **μηδέν ή τίποτα**: «λιγότερες διαρροές» δεν κρύβει τίποτα.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ΤΙ **ΔΕΝ** ΒΛΕΠΕΙ (δηλωμένο, γιατί πράσινο test που κοίταξε το τίποτα είναι
 * χειρότερο από κανένα test — το μάθημα των «0» του N.11/N.12)
 * ─────────────────────────────────────────────────────────────────────────────
 * - **Πόρους που δεν έχουν μεταναστεύσει ακόμη.** Καλύπτονται από το
 *   {@link NOT_YET_MIGRATED} με **μετρημένο** αριθμό, ώστε το πράσινο να μη
 *   διαβάζεται ως «όλα καθαρά».
 * - **Άρνηση ΤΑΥΤΟΤΗΤΑΣ ή ΔΙΚΑΙΩΜΑΤΟΣ** (401/403 για «δεν είσαι συνδεδεμένος»
 *   ή «δεν έχεις το δικαίωμα X»). Είναι **άλλη ερώτηση** και νόμιμα 403: δεν
 *   αφορούν *ποιο* έγγραφο, άρα δεν μαρτυρούν ύπαρξη κανενός.
 * - **Άρνηση ΠΑΡΑΜΕΤΡΟΥ** (`requireTenantScope`, ADR-702): ο καλών ονομάζει
 *   ρητά ξένη εταιρεία, οπότε δεν μαθαίνει τίποτα που δεν έγραψε ο ίδιος.
 * - Δυναμικά συντιθέμενα μηνύματα — ο έλεγχος είναι κειμενικός.
 *
 * @module lib/auth/__tests__/resource-concealment-anchor
 * @see adrs/ADR-742 §3.3, §7.1, §7septies
 */

import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

// ⚓ ADR-822 / N.18 — η ΜΙΑ αφαίρεση σχολίων (ήταν δύο τοπικά δίδυμα).
import { stripComments } from './_harness/strip-comments';

/**
 * Τα δέντρα όπου **γεννιέται** μια άρνηση HTTP — **με μετρημένο κατώφλι το
 * καθένα**. Δηλωμένος περιορισμός, όχι παράλειψη: συστατικά UI δεν εκπέμπουν
 * κωδικούς κατάστασης.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ ΚΑΘΕ ΔΕΝΤΡΟ ΦΕΡΝΕΙ ΔΙΚΟ ΤΟΥ `minFiles` (2026-08-01)
 * ─────────────────────────────────────────────────────────────────────────────
 * Ο φύλακας κατά της άδειας σάρωσης ήταν **ένας και καθολικός**
 * (`SRC_FILES.length > 500`). Μετρήθηκε: **μόνο** το `src/app/api` δίνει **630**
 * αρχεία — δηλαδή θα έμενε **πράσινος** ακόμη κι αν τα υπόλοιπα δέντρα έδιναν
 * **μηδέν**. Ένα `catch` σε μία διαδρομή αρκούσε ώστε να πάψει να σαρώνεται
 * ολόκληρο δέντρο **χωρίς κανένα σήμα** — *«κανένας παραβάτης» και «καμία
 * μέτρηση» δίνουν το ίδιο πράσινο* (μάθημα #6/#14), εδώ σε **επίπεδο δέντρου**.
 *
 * Τα κατώφλια είναι **μετρημένα και συντηρητικά**: πιάνουν «το δέντρο χάθηκε /
 * ακρωτηριάστηκε», όχι τη φυσιολογική διαγραφή αρχείων.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 🔴 ΤΟ `src/subapps` ΜΠΗΚΕ — Ο ΛΟΓΟΣ ΑΠΟΚΛΕΙΣΜΟΥ ΤΟΥ ΗΤΑΝ ΜΕΤΡΗΣΙΜΑ ΨΕΥΔΗΣ
 * ─────────────────────────────────────────────────────────────────────────────
 * Μέχρι τις 2026-08-01 αυτό το σχόλιο έλεγε ότι το `src/subapps/**` «έχει δικό
 * του `node_modules` με σπασμένους συνδέσμους που κάνουν τη σάρωση αναξιόπιστη».
 * **Μετρήθηκε: 6.418 αρχεία, ΜΗΔΕΝ αποτυχίες ανάγνωσης** — το `node_modules`
 * είναι ήδη στο {@link SKIP_DIRS}, άρα δεν περπατιέται ποτέ. Κόστος **~1,4s**
 * (0,45s → 1,9s). Ο ισχυρισμός δεν ξαναγράφεται ως πρόζα που κανείς δεν ελέγχει:
 * τον **επιβάλλει** πλέον το {@link DECLARED_UNREADABLE_PATHS}.
 *
 * Το κόστος του τυφλού σημείου ήταν πραγματικό: το `src/subapps/procurement/
 * services/` είναι **κανονικός κώδικας υπηρεσιών** και δύο αρχεία του
 * καλύπτονταν μόνο από τον ratchet, όχι από αυτό το anchor (§7undecies.5).
 *
 * ⚠️ Και **ολόκληρο** το δέντρο, όχι `src/subapps/*\/services`: το μαντείο είναι
 * ιδιότητα **ΠΟΡΟΥ**, όχι φακέλου (§7septies / §7decies.3). Μια λίστα φακέλων
 * «όπου περιμένουμε υπηρεσίες» θα αναπαρήγαγε **μέσα στο ίδιο το gate** ακριβώς
 * το λάθος που το gate υπάρχει για να πιάνει — και το κέρδος θα ήταν **1,4
 * δευτερόλεπτα**. Μετρήθηκε ρητά και η φθηνή εκδοχή (161 αρχεία, 30ms) πριν
 * απορριφθεί.
 */
const SCANNED_TREES = [
  { tree: 'src/app/api', minFiles: 500 }, // μετρημένα 630
  { tree: 'src/lib', minFiles: 200 }, // μετρημένα 266
  { tree: 'src/server', minFiles: 10 }, // μετρημένα 18
  { tree: 'src/services', minFiles: 600 }, // μετρημένα 773
  { tree: 'src/subapps', minFiles: 5000 }, // μετρημένα 6.418
] as const;

const SKIP_DIRS = new Set(['__tests__', 'node_modules', '.next', '__mocks__']);

/**
 * 🔴 Διαδρομές που η σάρωση **δεν μπόρεσε να διαβάσει**.
 *
 * Δεν είναι διαγνωστικό: είναι ο φύλακας που μετατρέπει τη σιωπηλή συρρίκνωση
 * κάλυψης σε **κόκκινο με όνομα**. Το `catch { return [] }` παρακάτω είναι
 * απαραίτητο (σπασμένος σύνδεσμος δεν έχει πηγαίο κώδικα να διαβαστεί) — αλλά
 * ένα `catch` που δεν αφήνει ίχνος είναι ακριβώς ο μηχανισμός με τον οποίο ένα
 * gate γίνεται μονίμως πράσινο κοιτώντας όλο και λιγότερα.
 *
 * ⚠️ Ο κατάλογος ελέγχεται με **ισότητα**. Αν εμφανιστεί νόμιμα σπασμένος
 * σύνδεσμος, η σωστή απάντηση είναι να **δηλωθεί εδώ με τον λόγο του** — μία
 * γραμμή — όχι να χαλαρώσει ο έλεγχος.
 */
const DECLARED_UNREADABLE_PATHS: readonly string[] = [];

/**
 * 🔴 **Ο μάρτυρας κάθε δέντρου** — ο φύλακας κατά της αφαίρεσης δέντρου.
 *
 * Τα κατώφλια `minFiles` φυλάνε από «το δέντρο άδειασε». **Δεν** φυλάνε από «το
 * δέντρο διαγράφηκε από τη λίστα»: το `it.each` απλώς παύει να το τρέχει και
 * **όλα μένουν πράσινα** — ίδιο σχήμα με τον φύλακα του {@link NOT_YET_MIGRATED}
 * που χρειάστηκε αντιστροφή αντί διαγραφή.
 *
 * ⇒ Ένα **υπαρκτό, ονομασμένο** αρχείο ανά δέντρο πρέπει να βρίσκεται στο
 * σαρωμένο σύνολο. Αφαίρεση δέντρου = κόκκινο με όνομα. Δεν είναι ταυτολογία:
 * ο έλεγχος δείχνει σε πραγματικές διαδρομές, όχι στη λίστα του εαυτού του.
 *
 * ⚠️ Το `src/app/api` και το `src/lib` έχουν **ήδη** μάρτυρα αλλού
 * ({@link HAND_ROLLED_INVENTORY} και ο έλεγχος του `tenant-isolation.ts`)· εδώ
 * δηλώνονται μαζί με τα υπόλοιπα ώστε ο κανόνας να είναι **ένας**.
 */
const TREE_WITNESSES: readonly string[] = [
  'src/app/api/floorplan-overlays/floorplan-overlays.handlers.ts',
  'src/lib/auth/tenant-isolation.ts',
  'src/server/admin/admin-guards.ts',
  'src/services/entity-audit.service.ts',
  // 🔴 Ο λόγος που μπήκε το `src/subapps` (§7undecies.5): κανονικός κώδικας
  // υπηρεσιών που καλυπτόταν **μόνο** από τον ratchet, όχι από αυτό το anchor.
  'src/subapps/procurement/services/procurement-owned-doc.ts',
];

const unreadablePaths: string[] = [];

function listTypeScriptFiles(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    unreadablePaths.push(relative(dir));
    return [];
  }
  return entries.flatMap((entry) => {
    if (SKIP_DIRS.has(entry)) return [];
    const full = join(dir, entry);
    let isDir: boolean;
    try {
      isDir = statSync(full).isDirectory();
    } catch {
      // σπασμένος σύνδεσμος — δεν υπάρχει πηγαίος κώδικας να διαβαστεί, αλλά
      // η παράλειψη **καταγράφεται** (βλ. DECLARED_UNREADABLE_PATHS)
      unreadablePaths.push(relative(full));
      return [];
    }
    if (isDir) return listTypeScriptFiles(full);
    return (entry.endsWith('.ts') || entry.endsWith('.tsx')) && !entry.endsWith('.d.ts')
      ? [full]
      : [];
  });
}

const relative = (file: string): string =>
  file.slice(process.cwd().length + 1).split('\\').join('/');

/**
 * 🔴 **Αφαιρεί σχόλια πριν από κάθε μέτρηση — και αυτό είναι ουσία, όχι
 * καλλωπισμός** (μετρημένο 2026-08-01, ADR-742 §7octies).
 *
 * Η Ομάδα 4 μετέφερε δύο διαδρομές από `403` σε `404` και το
 * {@link NOT_YET_MIGRATED} **έμεινε πράσινο στο 4** — όχι επειδή δεν άλλαξε
 * τίποτα, αλλά επειδή έφυγαν **δύο πραγματικές** παραβάσεις και μπήκαν **δύο
 * σχόλια** που τεκμηριώνουν το παλιό σχήμα (*«απαντούσε 403 'Access denied - …'»*).
 * Η ισότητα κρατήθηκε **κατά τύχη**, δηλαδή ο μετρητής μετρούσε **πρόζα**.
 *
 * Το ίδιο θα χτυπούσε και το κλείδωμα του Βήματος 7: τα SSoT modules **οφείλουν**
 * να περιγράφουν τι αντικατέστησαν. Αν η τεκμηρίωση μετράει ως παράβαση, το
 * gate γίνεται θόρυβος — και ένα gate που βγάζει θόρυβο το χαλαρώνει κάποιος.
 *
 * ⚠️ Ο διαχωρισμός είναι σκόπιμα **συντακτικός και ανόητος**: αφαιρεί
 * `/* … *\/` και `// …`. Δεν προσπαθεί να καταλάβει συμβολοσειρές που περιέχουν
 * `//` — για τα δύο σήματα που ψάχνουμε δεν υπάρχει τέτοια περίπτωση, και ένας
 * «έξυπνος» αναλυτής εδώ θα ήταν δεύτερη μηχανή προς συντήρηση.
 */
// 🔴 ADR-822 / N.18 — Η ΥΛΟΠΟΙΗΣΗ ΕΦΥΓΕ ΑΠΟ ΕΔΩ, ΕΠΙΤΗΔΕΣ.
//    Ήταν **δίδυμο** με το `roleLiteralsInCode` του `authority.test.ts` (ίδια
//    δουλειά, ασήμαντα διαφορετικό regex για το `//`). Τρίτος καταναλωτής
//    γεννήθηκε στο ADR-822 ⇒ τρία αντίγραφα. Η μία υλοποίηση ζει στο
//    `_harness/strip-comments.ts`· εδώ μένει η **χρήση**. Το σκεπτικό
//    («σκόπιμα συντακτικός και ανόητος») μετακινήθηκε **μαζί** της.

const SRC_FILES = SCANNED_TREES.flatMap(({ tree }) => listTypeScriptFiles(join(process.cwd(), tree)))
  .filter((f) => !/\.(test|spec)\.tsx?$/.test(f))
  .map((file) => {
    const raw = readFileSync(file, 'utf8');
    return { path: relative(file), source: stripComments(raw), raw };
  });

// ============================================================================
// ΤΑ ΣΗΜΑΤΑ
// ============================================================================

/**
 * Η **μισογραμμένη μεταμφίεση**: σωστό κείμενο, λάθος κωδικός. Κάποιος είχε
 * ήδη καταλάβει τον κανόνα και έβαλε το «X not found» μέσα στο μήνυμα, αλλά
 * κράτησε το `403` **και** πρόσθεσε το πρόθεμα. Και τα δύο προδίδουν.
 *
 * Είναι το πιο **διακριτικό** σήμα ολόκληρου του δόγματος: μηδέν ψευδώς
 * θετικά, γιατί κανείς δεν γράφει αυτή τη φράση κατά λάθος.
 */
const HALF_WRITTEN_DISGUISE = /Access denied - /;

/**
 * Χειρόγραφη σύγκριση ιδιοκτησίας — αυτό που αντικαθιστά ο SSoT.
 *
 * 🔴 **Δύο μορφές, όχι μία** (μετρημένο 2026-08-01, ADR-742 §7decies.3): η
 * γραφή `data?.[FIELDS.COMPANY_ID] !== ctx.companyId` κάνει **ακριβώς** το ίδιο
 * και **δεν πιανόταν**. Δύο σημεία της Ομάδας 4 ήταν γραμμένα έτσι και τα
 * έχασαν **τρεις** σαρώσεις (§7octies.2α)· ένα **τρίτο** —
 * `communications/share-to-channel`, πόρος `contact` σε **άλλο δέντρο** —
 * επέζησε ολόκληρης της Ομάδας 4 και βρέθηκε μόνο όταν η μορφή προστέθηκε εδώ.
 *
 * 🔴🔴 **…και ΤΡΙΤΗ φορά, στην Ομάδα 6** (μετρημένο 2026-08-01, §7undecies). Ο
 * ανιχνευτής απαιτούσε **κυριολεκτικά `ctx.companyId`** στο δεξί μέλος. Τρία
 * αρχεία γράφουν τον καλούντα **αλλιώς** και ήταν **αόρατα**:
 *
 * | αρχείο | γραφή | γιατί χάθηκε |
 * |---|---|---|
 * | `procurement/[poId]/email` | `po.companyId !== auth.companyId` | `defineRoute` λέει τον καλούντα `auth` |
 * | `procurement/[poId]/share` | `po.companyId !== auth.companyId` | ίδιο |
 * | `showcase/generate/helpers` | `share.companyId !== params.companyId` | ο tenant ταξιδεύει μέσα σε αντικείμενο παραμέτρων |
 *
 * Ο κατάλογος «9 αρχεία» της Ομάδας 6 ήταν στην πραγματικότητα **12**. Το
 * μάθημα #1 δεν είναι ρητό: κοστίζει **κάθε φορά** που δεν το θυμάσαι.
 *
 * ⇒ Το δεξί μέλος είναι πλέον **οποιοδήποτε αντικείμενο καλούντος**.
 *
 * ⚠️ **ΤΙ ΔΕΝ ΒΛΕΠΕΙ ΑΚΟΜΗ — δηλωμένο, μετρημένο, όχι παράλειψη.** Η γραφή με
 * **γυμνό** δεξί μέλος (`data.companyId !== companyId`, όπου ο tenant είναι
 * σκέτη παράμετρος) δίνει **21 αρχεία**, από τα οποία τα ~16 είναι **υπηρεσίες**
 * με σιωπηλή πολιτική (`return null`) ή τυποποιημένο σφάλμα — δηλαδή ακριβώς ό,τι
 * το §3.4 λέει ότι **οφείλει** να λέει την αλήθεια, συν καθαρά ψευδώς θετικά
 * (`input.companyId !== undefined`). Ένα gate που μπλοκάρει το σωστό το χαλαρώνει
 * κάποιος (§7decies.4). Τα **δύο** σημεία εκείνης της μορφής που ήταν όντως
 * αποφάσεις αποκάλυψης (`showcase/generate/helpers:65`,
 * `quotes/[id]/comments/[commentId]`) μεταναστεύθηκαν **με ανάγνωση**, όχι με
 * grep. Η εκκαθάριση της παγίδας του κενού στο στρώμα υπηρεσιών είναι
 * καταγεγραμμένη στο `pending-ratchet-work.md`.
 *
 * *Το grep μετρά τη ΜΟΡΦΗ που έψαξες, όχι το φαινόμενο* (μάθημα #1) — και αυτό
 * ισχύει **και για το ίδιο το gate**.
 */
const HAND_ROLLED_OWNERSHIP =
  /(\.companyId|\[FIELDS\.COMPANY_ID\])\s*!==\s*\w+(\.\w+)*\.companyId/;

/**
 * **Άρνηση που ΚΑΤΟΝΟΜΑΖΕΙ τον λόγο** — η μεταμφίεση που δεν προσποιείται καν
 * (ADR-742 §7decies.4).
 *
 * Η μισογραμμένη μεταμφίεση ({@link HALF_WRITTEN_DISGUISE}) κρατά σωστό κείμενο
 * και λάθος κωδικό. **Αυτό** εδώ είναι το αντίθετο άκρο: το μήνυμα λέει στον
 * καλούντα **γιατί** του αρνήθηκαν — «belongs to a different company», «from
 * your company» — δηλαδή επιβεβαιώνει ότι το έγγραφο **υπάρχει και ανήκει
 * αλλού**. Κωδικός σωστός ή λάθος, το κείμενο **είναι** το μαντείο.
 *
 * Τρία ζωντανά σημεία το έγραφαν μέχρι τις 2026-08-01: οι δύο διαδρομές
 * συνομιλιών, το μαζικό `messages/delete` (ως `reason` σε απάντηση 200) και —
 * το πιο ακριβό — ο **κοινός** `soft-delete-engine`, που εξυπηρετεί έξι
 * οντότητες και ακύρωνε μόνος του τη μεταμφίεση **τριών** ήδη
 * «μεταναστευμένων» πόρων.
 *
 * ⚠️ Δεν σαρώνει `logger.*` / audit metadata: εκεί η αλήθεια **πρέπει** να
 * επιβιώνει (§3.4). Γι' αυτό ο έλεγχος κοιτά μόνο κείμενο που φεύγει στο σύρμα
 * — `ApiError(...)` και **κυριολεκτικά** `error: '…'` / `reason: '…'`.
 *
 * 🔴 Η απαίτηση για **εισαγωγικό** μετά το `error:` δεν είναι λεπτομέρεια: χωρίς
 * αυτήν, το `logger.error('…', { …, error: new Error('X belongs to a different
 * company') })` του `communications-triage-actions` μετριόταν ως παράβαση —
 * ενώ είναι ακριβώς το **ίχνος ελέγχου που οφείλει** να λέει την αλήθεια.
 * Ένα gate που καταγγέλλει το σωστό το χαλαρώνει κάποιος.
 */
const REASON_NAMING_DENIAL =
  /(ApiError\([^)]*|error:\s*['"`]|reason:\s*['"`])[^\n]{0,120}(belongs to (a )?different company|from your company)/;

/**
 * 🔴🔴 **Η ΚΕΝΤΡΙΚΟΠΟΙΗΣΗ ΤΥΦΛΩΣΕ ΤΟΝ ΚΕΙΜΕΝΙΚΟ ΑΝΙΧΝΕΥΤΗ** — βρέθηκε από
 * **επιζήσασα μετάλλαξη**, 2026-08-01 (ADR-742 §7undecies).
 *
 * Ο έλεγχος ομοιομορφίας ανά πόρο ψάχνει `403` **κοντά στο κυριολεκτικό
 * κείμενο** (`403 … 'File not found'`). Δούλευε όσο κάθε διαδρομή έγραφε το
 * κείμενο μόνη της. Μετά τη μετανάστευση, το κείμενο ζει **μία φορά** στη
 * δήλωση του πόρου και οι διαδρομές το αναφέρουν **συμβολικά**:
 *
 * ```ts
 * NextResponse.json({ error: fileResource.notFoundMessage }, { status: 403 })
 * ```
 *
 * Η μετάλλαξη `404 → 403` σε **αυτή ακριβώς** τη γραμμή **επέζησε**: η φράση
 * `File not found` δεν εμφανίζεται πουθενά στο αρχείο, οπότε ο ανιχνευτής δεν
 * είχε τι να ταιριάξει. Κάθε μεταναστευμένος πόρος θα γινόταν σταδιακά
 * **μονίμως πράσινος** — *«κανένας παραβάτης» και «καμία μέτρηση» δίνουν το
 * ίδιο πράσινο* (μάθημα #14), αυτή τη φορά προκαλούμενο από την **ίδια τη
 * διόρθωση**.
 *
 * ⇒ Το σήμα εδώ είναι **συμβολικό, όχι κειμενικό**: `403` δίπλα σε
 * **οποιαδήποτε** αναφορά «δεν βρέθηκε». Δεν υπάρχει νόμιμη χρήση — αν κάτι
 * δεν βρέθηκε, ο κωδικός είναι `404`· αν βρέθηκε αλλά απαγορεύεται, το κείμενο
 * δεν λέει «δεν βρέθηκε».
 *
 * ⚠️ Πιάνει **και** τα παλιά, κυριολεκτικά ονόματα (`PROJECT_NOT_FOUND_MESSAGE`,
 * `CONTACT_NOT_FOUND_MESSAGE`, …), άρα καλύπτει και τους πόρους των Ομάδων 3–5.
 */
const NOT_FOUND_SYMBOL_WITH_403 =
  /(403[^\n]{0,80}(notFoundMessage|NOT_FOUND_MESSAGE|[Nn]otFound\()|(notFoundMessage|NOT_FOUND_MESSAGE|[Nn]otFound\()[^\n]{0,80}403)/;

/**
 * Πόροι των οποίων η μεταμφίεση έχει **ολοκληρωθεί**. Ο κατάλογος **μεγαλώνει**
 * καθώς κλείνουν οι ομάδες της Φάσης Γ+Δ· δεν συρρικνώνεται ποτέ.
 */
const CONCEALED_RESOURCES = [
  {
    label: 'project',
    dir: 'src/app/api/projects/',
    notFoundMessage: 'Project not found',
    minFiles: 28,
  },
  {
    label: 'contact',
    dir: 'src/app/api/contacts/',
    notFoundMessage: 'Contact not found',
    minFiles: 26,
  },
  {
    label: 'building',
    dir: 'src/app/api/buildings/',
    notFoundMessage: 'Building not found',
    minFiles: 19,
  },
  {
    label: 'message',
    dir: 'src/app/api/messages/',
    notFoundMessage: 'Message not found',
    minFiles: 6,
  },
  // ── Ομάδα 6 (2026-08-01, §7undecies) ──────────────────────────────────────
  {
    label: 'dxf-dimension-style',
    dir: 'src/app/api/dxf-dimension-styles/',
    notFoundMessage: 'DXF dimension style not found',
    minFiles: 4,
  },
  {
    label: 'dxf-level',
    dir: 'src/app/api/dxf-levels/',
    notFoundMessage: 'DXF level not found',
    minFiles: 4,
  },
  {
    label: 'floor',
    dir: 'src/app/api/floors/',
    notFoundMessage: 'Floor not found',
    minFiles: 8,
  },
  {
    // 🔴 Ο πόρος με τη **χειρότερη** εικόνα πριν την Ομάδα 6: δύο διαδρομές του
    // (`download`, `excel-preview`) δεν είχαν **καθόλου** φύλακα ιδιοκτησίας.
    label: 'file',
    dir: 'src/app/api/files/',
    notFoundMessage: 'File not found',
    minFiles: 10,
  },
  {
    label: 'purchase-order',
    dir: 'src/app/api/procurement/',
    notFoundMessage: 'PO not found',
    minFiles: 20,
  },
  {
    // ⚠️ Το γνήσιο μήνυμα **παρεμβάλλει το id** (`Conversation {id} not found`),
    // οπότε το σταθερό κομμάτι είναι το **πρόθεμα**. Το id δεν είναι διαρροή:
    // ο καλών το έγραψε ο ίδιος στη διαδρομή (§7septies.3 — άρνηση παραμέτρου).
    label: 'conversation',
    dir: 'src/app/api/conversations/',
    notFoundMessage: 'Conversation ',
    minFiles: 5,
  },
] as const;

/**
 * ⚠️ **Δεν υπάρχει πια εξαίρεση για τα SSoT modules** (§7octies).
 *
 * Μέχρι τότε κάθε πόρος δήλωνε ένα `ssot:` αρχείο που εξαιρούνταν από τη
 * σάρωση, επειδή **οφείλει** να περιγράφει στα σχόλιά του το σχήμα που
 * αντικατέστησε. Αυτό ήταν workaround για το ότι ο μετρητής διάβαζε **πρόζα**.
 *
 * Με το {@link stripComments} η αιτία εξαφανίστηκε, οπότε η εξαίρεση φεύγει και
 * το gate γίνεται **αυστηρότερο**: ούτε το ίδιο το SSoT module δεν επιτρέπεται
 * να γράψει **εκτελέσιμο** `403 … not found`. Μια εξαίρεση που δεν χρειάζεται
 * είναι τρύπα που περιμένει.
 */

/**
 * 🔴 Πόροι που **δεν** έχουν μεταναστεύσει, με **μετρημένο** αριθμό σημείων.
 *
 * Υπήρχε ώστε το πράσινο αυτού του αρχείου να μη διαβάζεται ποτέ ως «ο κώδικας
 * δεν έχει μαντεία»: κάθε ομάδα σε εξέλιξη δήλωνε εδώ τα σημεία της με
 * **ισότητα**, κι όταν έκλεινε, ο πόρος μετακόμιζε στο
 * {@link CONCEALED_RESOURCES}.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ✅ **2026-08-01 — ΑΔΕΙΟΣ, ΚΑΙ ΑΥΤΟ ΕΙΝΑΙ ΤΟ ΤΕΛΟΣ ΤΗΣ ΕΚΣΤΡΑΤΕΙΑΣ**
 * ─────────────────────────────────────────────────────────────────────────────
 * Η Ομάδα 6 ήταν η τελευταία. Ο πίνακας μένει **δηλωμένα κενός** αντί να
 * διαγραφεί, γιατί η επόμενη ομάδα (αν προκύψει νέος πόρος) γράφεται **εδώ**
 * πριν γραφτεί ο κώδικας.
 *
 * ⚠️ Ο φύλακας «δεν είναι άδειος» **αντιστράφηκε** αντί να σβηστεί: όσο ο
 * πίνακας είναι κενός, το βάρος πέφτει στο {@link HAND_ROLLED_INVENTORY}, που
 * οφείλει να περιέχει **ακριβώς** τα δηλωμένα-εκτός. Ένα gate που απλώς
 * διαγράφεται όταν βολεύει δεν είναι gate.
 */
const NOT_YET_MIGRATED: ReadonlyArray<{
  readonly label: string;
  readonly dir: string;
  readonly handRolledHits: number;
}> = [];

/**
 * 🔴🔴 Η **ΚΑΘΟΛΙΚΗ** απογραφή — και γιατί ο κατάλογος ανά φάκελο δεν αρκεί
 * (ADR-742 §7decies.3)
 *
 * Ο έλεγχος «καμία διαδρομή **του φακέλου** δεν γράφει τη σύγκριση» αναπαράγει,
 * **μέσα στο ίδιο το gate**, ακριβώς το λάθος που κλείνει η §7septies: το
 * μαντείο είναι ιδιότητα **ΠΟΡΟΥ**, όχι φακέλου. Ο πόρος `contact` δηλωνόταν
 * μεταναστευμένος ενώ το `communications/share-to-channel` — άλλο δέντρο —
 * κρατούσε ζωντανή τη δική του σύγκριση **και** το δικό του 403.
 *
 * ⇒ Εδώ δηλώνεται η **πλήρης λίστα αρχείων** που επιτρέπεται να την περιέχουν,
 * με **ισότητα**. Νέο αρχείο οπουδήποτε στα σαρωμένα δέντρα σπάει το gate,
 * ακόμη κι αν ο φάκελός του δεν ανήκει σε κανέναν δηλωμένο πόρο.
 *
 * 🔴 Μετρημένο 2026-08-01 **με τον διευρυμένο ανιχνευτή** (§7undecies): ο
 * κατάλογος των «9 αρχείων» της Ομάδας 5 ήταν στην πραγματικότητα **12** — τα
 * τρία ήταν αόρατα επειδή δεν έγραφαν `ctx.companyId`. Βλ.
 * {@link HAND_ROLLED_OWNERSHIP}.
 */
const HAND_ROLLED_INVENTORY = [
  // ⛔ Το **μόνο** που μένει, δηλωμένα ΕΞΩ από τη μετανάστευση (§7ter.1):
  // φίλτρο **λίστας** πάνω σε ήδη tenant-scoped ερώτημα — δεν είναι σημείο
  // απόφασης αποκάλυψης, δεν παράγει «όχι» και δεν μπορεί να διαρρεύσει ύπαρξη.
  'src/app/api/floorplan-overlays/floorplan-overlays.handlers.ts',
] as const;

/**
 * 🔴 ADR-951 §4.11.2 — η **ΔΙΕΥΡΥΜΕΝΗ** μορφή: cast στο αριστερό μέλος και **γυμνό** δεξί μέλος.
 *
 * Ο {@link HAND_ROLLED_OWNERSHIP} απαιτεί `….companyId` και στα δύο μέλη. Τα πέντε μαντεία της βιτρίνας
 * έγραφαν `(project.companyId as string | undefined) !== companyId` — cast **και** σκέτη παράμετρος — και ήταν
 * **αόρατα** εδώ. Αυτός ο ανιχνευτής πιάνει: αριστερά `.companyId` · `[FIELDS.COMPANY_ID]` · `['companyId']`,
 * με προαιρετικό `as T)`· δεξιά **οποιοδήποτε** αναγνωριστικό ή αλυσίδα, **εκτός** των λεκτικών `undefined`/`null`
 * (έλεγχοι παρουσίας, όχι ιδιοκτησίας — 9 ευρήματα, μετρημένα 2026-11-29, όλα ψευδώς θετικά).
 *
 * **Γιατί απογραφή κατά ταυτότητα και όχι μηδέν** (πρότυπο ESLint bulk suppressions / PHPStan baseline): μετρημένα
 * 2026-11-29 **31 ευρήματα σε 30 αρχεία**, σχεδόν όλα **υπηρεσίες με σιωπηλή πολιτική** (`return null` / `[]`) —
 * δηλαδή σωστό σύρμα, αλλά **χειρόγραφο** κριτήριο με την παγίδα του κενού ζεύγους (`'' === ''`, ADR-742 §4). Το
 * SSoT γι' αυτήν ακριβώς την πολιτική υπάρχει (`ownedOrNull`), άρα **νέος** κώδικας δεν έχει λόγο να το ξαναγράψει:
 * νέο αρχείο ⇒ κόκκινο. Αρχείο που μετανάστευσε ⇒ επίσης κόκκινο, ώσπου να σβηστεί η γραμμή (ο κατάλογος μόνο μικραίνει).
 *
 * ⚠️ **ΤΙ ΔΕΝ ΒΛΕΠΕΙ — δηλωμένο:** (α) τη **θετική** μορφή (`x.companyId === companyId`): 58 ευρήματα σε 54 αρχεία,
 * ετερογενή (φίλτρα λίστας, σύγκριση δύο εγγράφων μεταξύ τους, ίδιος μισθωτής δύο οντοτήτων) — χωρίς ανάγνωση ένα
 * προς ένα, μπλοκάρισμα θα έπιανε το σωστό· (β) σύγκριση σπασμένη σε δύο γραμμές· (γ) σύγκριση μέσω βοηθητικής
 * μεταβλητής (`const owner = d.companyId; if (owner !== companyId)`). *Το grep μετρά τη μορφή που έψαξες.*
 */
const BARE_PARAM_OWNERSHIP =
  /(\.companyId|\[FIELDS\.COMPANY_ID\]|\[['"]companyId['"]\])(\s+as\s+[^)]{1,60}\))?\s*!==?\s*(?!(undefined|null)\b)[A-Za-z_$][\w$]*(\??\.[\w$]+)*/;

/** Η απογραφή του χρέους της διευρυμένης μορφής — **ακριβώς** αυτά, μετρημένα 2026-11-29. */
const BARE_PARAM_INVENTORY = [
  // Ήδη στο {@link HAND_ROLLED_INVENTORY} (φίλτρο λίστας, §7ter.1).
  'src/app/api/floorplan-overlays/floorplan-overlays.handlers.ts',
  // Μετανάστευση δεδομένων (σύγκριση με αποτέλεσμα αντιστοίχισης, όχι απόφαση αποκάλυψης).
  'src/app/api/admin/migrations/execute-admin/execute-admin-operations.ts',
  // Σιωπηλή πολιτική (`return null` / `[]` / σταθερό αποτέλεσμα) — υποψήφια για `ownedOrNull`.
  'src/app/api/agency-profile/showcase-request.ts',
  'src/server/catalog/public/public-model-snapshot.server.ts',
  'src/server/issuance-invitations/issuance-quote-brief.ts',
  'src/server/listing-material/material-source-lookup.ts',
  'src/server/property-handover-delivery/handover-delivery-ledger.server.ts',
  'src/server/workspace/member-exit-claims.ts',
  'src/services/contact/platform-company-contact-resolver.ts',
  'src/services/conveyance/conveyance-engagement-access.service.ts',
  'src/services/conveyance/conveyance-evidence.server.ts',
  'src/services/conveyance/conveyance-professional.server.ts',
  'src/services/document-registry/facts-declaration.service.ts',
  'src/services/document-registry/issuance-assignments.server.ts',
  'src/services/document-registry/obligor-designations.server.ts',
  'src/services/financial-intelligence/project-reference.ts',
  'src/services/iso19650/succession-inheritance.ts',
  'src/services/landing-hero/landing-hero-publication.ts',
  'src/services/listings/listing-media-reconciliation.service.ts',
  'src/services/listings/listing-media-refresh.ts',
  'src/services/listings/owned-listing-projection.ts',
  'src/services/mandate/mandate-actions.service.ts',
  'src/services/mandate/showcase-mark-publication.ts',
  'src/subapps/catalog/public/public-supplier-profile.ts',
  'src/subapps/catalog/public/supplier-showcase-from-document.ts',
] as const;

// ============================================================================
describe('⚓ ADR-742 — ο ανιχνευτής δουλεύει (regex που δεν πιάνει τίποτα δεν αποδεικνύει τίποτα)', () => {
  it('βρίσκει αρχεία να ελέγξει', () => {
    expect(SRC_FILES.length).toBeGreaterThan(500);
  });

  /**
   * 🔴 Ο φύλακας κατά της άδειας σάρωσης, **ανά δέντρο** (2026-08-01).
   *
   * Ο καθολικός από πάνω ικανοποιείται από **μόνο** το `src/app/api` (630
   * αρχεία). Χωρίς αυτόν εδώ, ένα δέντρο μπορεί να πάψει να σαρώνεται —
   * τυπογραφικό στη διαδρομή, μετακίνηση φακέλου, σπασμένος σύνδεσμος — και
   * **κάθε** test του αρχείου να μείνει πράσινο, κοιτώντας λιγότερα.
   */
  it.each(SCANNED_TREES)(
    '🔴 το δέντρο «$tree» σαρώθηκε ΟΝΤΩΣ (≥ $minFiles αρχεία)',
    ({ tree, minFiles }) => {
      const inTree = SRC_FILES.filter((f) => f.path.startsWith(`${tree}/`));
      expect(inTree.length).toBeGreaterThanOrEqual(minFiles);
    },
  );

  /**
   * 🔴 Καμία διαδρομή δεν παραλείφθηκε **σιωπηλά**.
   *
   * Ο λόγος που το `src/subapps` έμενε εκτός ήταν γραμμένος σε **σχόλιο**
   * («σπασμένοι σύνδεσμοι») και δεν τον επαλήθευε κανείς — μετρήθηκε **ψευδής**.
   * Πλέον ο ισχυρισμός είναι **εκτελέσιμος**: αν εμφανιστεί μη-αναγνώσιμη
   * διαδρομή, το gate την **ονομάζει** αντί να συρρικνωθεί αθόρυβα.
   */
  it('🔴 καμία διαδρομή δεν παραλείφθηκε σιωπηλά από τη σάρωση', () => {
    expect([...unreadablePaths].sort()).toEqual([...DECLARED_UNREADABLE_PATHS].sort());
  });

  it.each(TREE_WITNESSES)('🔴 το σαρωμένο σύνολο περιέχει ΟΝΤΩΣ το «%s»', (witness) => {
    expect(SRC_FILES.map((f) => f.path)).toContain(witness);
  });

  it('η μισογραμμένη μεταμφίεση αναγνωρίζεται ακόμη', () => {
    expect(HALF_WRITTEN_DISGUISE.test("throw new ApiError(403, 'Access denied - Project not found')")).toBe(true);
    expect(HALF_WRITTEN_DISGUISE.test("throw new ApiError(404, 'Project not found')")).toBe(false);
  });

  it('η χειρόγραφη σύγκριση ιδιοκτησίας αναγνωρίζεται ακόμη', () => {
    expect(HAND_ROLLED_OWNERSHIP.test('if (!isSuperAdmin && p?.companyId !== ctx.companyId) {')).toBe(true);
    expect(HAND_ROLLED_OWNERSHIP.test('requireProjectAccess({ projectData, caller: ctx })')).toBe(false);
  });

  it('🔴 …και ΔΕΝ εξαρτάται πια από το πώς λέγεται ο καλών (§7undecies)', () => {
    // Οι τρεις γραφές που ήταν αόρατες μέχρι τις 2026-08-01. Χωρίς αυτό το test,
    // μια μελλοντική «απλοποίηση» του regex πίσω σε `ctx\.companyId` θα ξανάκρυβε
    // τρία αρχεία και **κάθε άλλο test θα έμενε πράσινο**.
    expect(HAND_ROLLED_OWNERSHIP.test("if (!po || po.companyId !== auth.companyId) notFound('PO not found');")).toBe(true);
    expect(HAND_ROLLED_OWNERSHIP.test('if ((share as { companyId?: string }).companyId !== params.companyId) {')).toBe(true);
    expect(HAND_ROLLED_OWNERSHIP.test('if (data?.[FIELDS.COMPANY_ID] !== caller.companyId) {')).toBe(true);
  });

  describe('🔴 ο μετρητής μετρά ΚΩΔΙΚΑ, όχι πρόζα (§7octies)', () => {
    it('η τεκμηρίωση του παλιού σχήματος ΔΕΝ μετράει ως παράβαση', () => {
      const documented = [
        '/**',
        " * Μέχρι τις 2026-08-01 απαντούσε 403 'Access denied - Contact not found'.",
        ' * Έγραφε `data.companyId !== ctx.companyId` με το χέρι.',
        ' */',
        'export const SAFE = 1;',
      ].join('\n');

      const stripped = stripComments(documented);
      expect(HALF_WRITTEN_DISGUISE.test(stripped)).toBe(false);
      expect(HAND_ROLLED_OWNERSHIP.test(stripped)).toBe(false);
    });

    it('…αλλά ο ΠΡΑΓΜΑΤΙΚΟΣ κώδικας εξακολουθεί να μετράει', () => {
      const real = [
        '// σχόλιο που αναφέρει Access denied - κάτι',
        "throw new ApiError(403, 'Access denied - Contact not found');",
        'if (data.companyId !== ctx.companyId) return;',
      ].join('\n');

      const stripped = stripComments(real);
      expect(HALF_WRITTEN_DISGUISE.test(stripped)).toBe(true);
      expect(HAND_ROLLED_OWNERSHIP.test(stripped)).toBe(true);
    });

    it('ο διαχωρισμός δεν καταπίνει κώδικα γύρω από μονογραμμικό σχόλιο', () => {
      expect(stripComments('const a = 1; // σχόλιο\nconst b = 2;')).toContain('const b = 2;');
      expect(stripComments('const a = 1; // σχόλιο\nconst b = 2;')).toContain('const a = 1;');
    });
  });
});

// ============================================================================
describe.each(CONCEALED_RESOURCES)(
  '⚓ πόρος «$label» — η μεταμφίεση είναι ΟΜΟΙΟΜΟΡΦΗ σε κάθε διαδρομή',
  (resource) => {
    const owned = SRC_FILES.filter((f) => f.path.startsWith(resource.dir));

    // Το κατώφλι είναι **μετρημένο ανά πόρο** (2026-08-01), όχι αυθαίρετο: ένα
    // κοινό «>5» θα ήταν ψευδώς αυστηρό για μικρούς πόρους και ψευδώς χαλαρό
    // για μεγάλους — και σε καμία περίπτωση δεν θα έλεγε τι μετρήθηκε.
    it('υπάρχουν διαδρομές να ελεγχθούν (φύλακας κατά σιωπηλά άδειας σάρωσης)', () => {
      expect(owned.length).toBeGreaterThanOrEqual(resource.minFiles);
    });

    it('🔴 καμία διαδρομή δεν γράφει τη μισογραμμένη μεταμφίεση', () => {
      const offenders = owned.filter((f) => HALF_WRITTEN_DISGUISE.test(f.source));
      expect(offenders.map((f) => f.path)).toEqual([]);
    });

    it('🔴 καμία διαδρομή δεν ξαναγράφει τη σύγκριση ιδιοκτησίας με το χέρι', () => {
      const offenders = owned.filter((f) => HAND_ROLLED_OWNERSHIP.test(f.source));
      expect(offenders.map((f) => f.path)).toEqual([]);
    });

    it('🔴 ΠΟΥΘΕΝΑ στο src το «δεν βρέθηκε» αυτού του πόρου δεν συνοδεύεται από 403', () => {
      // Το κρίσιμο σήμα: μια **αδελφική** διαδρομή έξω από τον φάκελο του πόρου
      // (π.χ. `api/floors`, `api/buildings`) που απαντά 403 για το ίδιο id
      // ακυρώνει τη μεταμφίεση όλων των υπολοίπων.
      const pattern = new RegExp(
        `403[^\\n]{0,80}${resource.notFoundMessage}|${resource.notFoundMessage}[^\\n]{0,80}403`,
      );
      const offenders = SRC_FILES.filter((f) => pattern.test(f.source));
      expect(offenders.map((f) => f.path)).toEqual([]);
    });
  },
);

// ============================================================================
describe('⚓ ο ΕΝΑΣ κοινός φύλακας δεν επιστρέφει ποτέ ξανά 403 για ιδιοκτησία εγγράφου', () => {
  // ADR-931 — ο φύλακας (`requireDocInTenant`) μετακόμισε στο `tenant-isolation-core.ts` και οι δηλώσεις
  // χώρων στο `tenant-isolation-spaces.ts`. Ελέγχονται ΚΑΙ τα τρία: μια άγκυρα στραμμένη μόνο στο παλιό
  // αρχείο θα έμενε πράσινη πάνω σε κώδικα που δεν περιέχει πια τον φύλακα.
  const GUARD_FILES = [
    'src/lib/auth/tenant-isolation-core.ts',
    'src/lib/auth/tenant-isolation.ts',
    'src/lib/auth/tenant-isolation-spaces.ts',
  ] as const;
  const guards = GUARD_FILES.map((path) => SRC_FILES.find((f) => f.path === path));
  const guard = guards[0];

  it('τα αρχεία υπάρχουν — και ο πυρήνας ΟΡΙΖΕΙ τον φύλακα', () => {
    expect(guards.every(Boolean)).toBe(true);
    expect(guard!.source).toMatch(/export async function requireDocInTenant/);
  });

  it('🔴 `requireDocInTenant` δεν φτιάχνει `TenantIsolationError` με 403 (§7septies)', () => {
    // Εξυπηρετεί **έξι** οντότητες και **41** καταναλωτές: ένα 403 εδώ
    // ξανανοίγει το μαντείο για όλες μαζί, με κάθε άλλο test πράσινο.
    // (Το `source` είναι ήδη χωρίς σχόλια — βλ. `stripComments`. Πριν την
    // §7octies αυτή η γραμμή έκανε **δική της**, μερική αφαίρεση σχολίων:
    // έπιανε μόνο τις γραμμές `*` ενός block, όχι τα `//` ούτε τους
    // οριοθέτες. Η αφαίρεση είναι πλέον **μία** και καθολική.)
    for (const file of guards) expect(/403/.test(file!.source)).toBe(false);
  });
});

// ============================================================================
describe('🔴 ΤΙ ΜΕΝΕΙ — το πράσινο ΔΕΝ σημαίνει «ο κώδικας δεν έχει μαντεία»', () => {
  /**
   * Ισότητα, όχι ανισότητα: **αύξηση** είναι νέα διαρροή· **μείωση** σημαίνει
   * ότι η ομάδα προχώρησε και ο κατάλογος πρέπει να ενημερωθεί.
   *
   * ⚠️ **Ένα test με βρόχο, όχι `it.each`** — και αυτό είναι μετρημένο, όχι
   * γούστο: με άδειο πίνακα το `it.each` **αποτυγχάνει το ίδιο** («Called with
   * an empty Array»), δηλαδή η ολοκλήρωση της εκστρατείας θα εμφανιζόταν ως
   * **κόκκινο** και ο επόμενος θα το «διόρθωνε» σβήνοντας τον φύλακα.
   */
  it('κάθε πόρος σε εξέλιξη έχει ΑΚΡΙΒΩΣ τις δηλωμένες χειρόγραφες συγκρίσεις', () => {
    const measured = NOT_YET_MIGRATED.map(({ label, dir }) => ({
      label,
      hits: SRC_FILES.filter((f) => f.path.startsWith(dir) && HAND_ROLLED_OWNERSHIP.test(f.source))
        .length,
    }));

    expect(measured).toEqual(
      NOT_YET_MIGRATED.map(({ label, handRolledHits }) => ({ label, hits: handRolledHits })),
    );
  });

  /**
   * 🔴🔴 Το gate που **έλειπε**: καθολική ισότητα, όχι ανά φάκελο.
   *
   * Έπιασε το `communications/share-to-channel` — πόρος `contact` σε δέντρο που
   * κανένας δηλωμένος πόρος δεν κάλυπτε, ζωντανό μετά από **ολόκληρη** την
   * Ομάδα 4 (§7decies.3).
   */
  it('🔴🔴 η ΚΑΘΟΛΙΚΗ απογραφή χειρόγραφων συγκρίσεων είναι ΑΚΡΙΒΩΣ η δηλωμένη', () => {
    const found = SRC_FILES.filter((f) => HAND_ROLLED_OWNERSHIP.test(f.source)).map((f) => f.path);

    expect([...found].sort()).toEqual([...HAND_ROLLED_INVENTORY].sort());
  });

  /**
   * 🔴🔴 Καθολικά **μηδέν**, χωρίς κατάλογο εξαιρέσεων.
   *
   * Σε αντίθεση με τη χειρόγραφη σύγκριση (που έχει ακόμη 9 νόμιμα σημεία ως τη
   * λήξη της Ομάδας 6), μια άρνηση που **κατονομάζει τον λόγο** δεν έχει καμία
   * νόμιμη χρήση στο σύρμα: ό,τι κι αν αποφασίσει ο πόρος, το κείμενο δεν
   * επιτρέπεται να λέει «ανήκει σε άλλη εταιρεία».
   */
  it('🔴🔴 καμία άρνηση στο σύρμα δεν ΚΑΤΟΝΟΜΑΖΕΙ τη διαφορά εταιρείας', () => {
    const offenders = SRC_FILES.filter((f) => REASON_NAMING_DENIAL.test(f.source)).map((f) => f.path);

    expect(offenders).toEqual([]);
  });

  /**
   * 🔴🔴 Ο έλεγχος που **έλειπε** και τον βρήκε επιζήσασα μετάλλαξη.
   *
   * Βλ. {@link NOT_FOUND_SYMBOL_WITH_403}: μετά τη μετανάστευση το κείμενο
   * «δεν βρέθηκε» δεν γράφεται πια κυριολεκτικά στις διαδρομές, οπότε ο
   * κειμενικός έλεγχος ομοιομορφίας τυφλώθηκε **από την ίδια τη διόρθωση**.
   */
  it('🔴🔴 πουθενά ένα «δεν βρέθηκε» δεν φεύγει με 403 — ούτε ΣΥΜΒΟΛΙΚΑ', () => {
    const offenders = SRC_FILES.filter((f) => NOT_FOUND_SYMBOL_WITH_403.test(f.source)).map(
      (f) => f.path,
    );

    expect(offenders).toEqual([]);
  });

  it('…και ο συμβολικός ανιχνευτής θα πυροδοτούσε ΟΝΤΩΣ (η μετάλλαξη που επέζησε)', () => {
    expect(
      NOT_FOUND_SYMBOL_WITH_403.test(
        'NextResponse.json({ error: fileResource.notFoundMessage }, { status: 403 });',
      ),
    ).toBe(true);
    expect(
      NOT_FOUND_SYMBOL_WITH_403.test("throw new ApiError(403, PROJECT_NOT_FOUND_MESSAGE);"),
    ).toBe(true);
    expect(
      NOT_FOUND_SYMBOL_WITH_403.test('if (denied) throw contactNotFound();'),
    ).toBe(false);
    expect(
      NOT_FOUND_SYMBOL_WITH_403.test(
        'NextResponse.json({ error: fileResource.notFoundMessage }, { status: 404 });',
      ),
    ).toBe(false);
  });

  it('…και ο ανιχνευτής του θα πυροδοτούσε ακόμη', () => {
    expect(
      REASON_NAMING_DENIAL.test(
        "throw new ApiError(403, `Unauthorized: ${config.labelEn} belongs to different company`);",
      ),
    ).toBe(true);
    expect(
      REASON_NAMING_DENIAL.test(
        "errors.push({ messageId, reason: 'Unauthorized - message belongs to different company' });",
      ),
    ).toBe(true);
    expect(
      REASON_NAMING_DENIAL.test(
        "throw new ApiError(403, 'Unauthorized: You can only access conversations from your company');",
      ),
    ).toBe(true);
    // Το ίχνος ελέγχου **κρατά** την αλήθεια — δεν είναι παράβαση (§3.4).
    expect(
      REASON_NAMING_DENIAL.test(
        "logger.warn('Tenant isolation violation: Policy belongs to different company', { policyId });",
      ),
    ).toBe(false);
  });

  /**
   * 🔴 Ο φύλακας κατά της **σιωπηλής εκκένωσης**, στη μορφή που έχει νόημα
   * **μετά** το κλείσιμο της τελευταίας ομάδας (§7undecies).
   *
   * Μέχρι τις 2026-08-01 έλεγε `NOT_YET_MIGRATED.length > 0`: αν κάποιος
   * «καθάριζε» τον κατάλογο αντί να μεταναστεύσει τους πόρους, το πράσινο θα
   * σήμαινε ξανά το τίποτα. Τώρα που ο κατάλογος είναι **νόμιμα** κενός, ο ίδιος
   * κίνδυνος μεταφέρεται στην καθολική απογραφή: ένα άδειο
   * {@link HAND_ROLLED_INVENTORY} θα ήταν επίσης πράσινο — και **λάθος**, γιατί
   * το `floorplan-overlays` **οφείλει** να είναι εκεί.
   *
   * ⇒ Ελέγχεται ότι ο ανιχνευτής **βρίσκει όντως** τη σύγκριση στο δηλωμένο
   * αρχείο. Αν κάποιος μεταναστεύσει και αυτό, το test κοκκινίζει και τον
   * αναγκάζει να **διαβάσει** τη §7ter.1 πριν αδειάσει τον κατάλογο.
   */
  it('🔴🔴 το δηλωμένο-ΕΞΩ αρχείο υπάρχει ΚΑΙ ο ανιχνευτής το βλέπει (όχι κενή μέτρηση)', () => {
    expect(HAND_ROLLED_INVENTORY.length).toBeGreaterThan(0);

    for (const declared of HAND_ROLLED_INVENTORY) {
      const file = SRC_FILES.find((f) => f.path === declared);
      expect(file).toBeDefined();
      expect(HAND_ROLLED_OWNERSHIP.test(file!.source)).toBe(true);
    }
  });
});

describe('🔴 ADR-951 §4.11.2 — η διευρυμένη μορφή (cast + γυμνή παράμετρος) δεν μεγαλώνει', () => {
  it('ο ανιχνευτής πιάνει τη μορφή που ήταν αόρατη — και όχι τους ελέγχους παρουσίας', () => {
    expect(BARE_PARAM_OWNERSHIP.test('if ((projectData.companyId as string | undefined) !== companyId) {')).toBe(true);
    expect(BARE_PARAM_OWNERSHIP.test('if (data?.companyId !== companyId) return null;')).toBe(true);
    expect(BARE_PARAM_OWNERSHIP.test('if (unit[FIELDS.COMPANY_ID] !== companyId) return EMPTY;')).toBe(true);
    expect(BARE_PARAM_OWNERSHIP.test("if (doc['companyId'] != tenantId) {")).toBe(true);
    expect(BARE_PARAM_OWNERSHIP.test('...(input.companyId !== undefined && { companyId: input.companyId }),')).toBe(false);
    expect(BARE_PARAM_OWNERSHIP.test('if (actor.companyId !== null && actor.companyId.length > 0) {')).toBe(false);
    expect(BARE_PARAM_OWNERSHIP.test('if (!ownedOrNull(data, companyId)) return null;')).toBe(false);
  });

  it('🔴🔴 η καθολική απογραφή είναι ΑΚΡΙΒΩΣ η δηλωμένη (νέο αρχείο ⇒ κόκκινο · μετανάστευση ⇒ σβήσε τη γραμμή)', () => {
    const found = SRC_FILES.filter((f) => BARE_PARAM_OWNERSHIP.test(f.source)).map((f) => f.path);

    expect([...found].sort()).toEqual([...BARE_PARAM_INVENTORY].sort());
  });
});
