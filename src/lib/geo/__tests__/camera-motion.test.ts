/**
 * @fileoverview **ΑΓΚΥΡΑ — Η ΚΑΜΕΡΑ ΜΙΛΑΕΙ ΜΙΑ ΓΛΩΣΣΑ, ΚΑΙ ΤΟ ΑΠΟΔΕΙΚΝΥΕΙ.**
 * @related lib/geo/camera-motion.ts · components/geo/use-camera-frame.ts
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΤΙ ΦΥΛΑΕΙ — ΚΑΙ ΓΙΑΤΙ ΤΟ ΔΕΥΤΕΡΟ ΜΕΡΟΣ ΕΙΝΑΙ ΤΟ ΠΙΟ ΣΗΜΑΝΤΙΚΟ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * **ΜΕΡΟΣ Α** δοκιμάζει τη μηχανή. Θα περνούσε **και αν κανείς δεν τη χρησιμοποιούσε** —
 * ακριβώς το σχήμα που πλήρωσε η Φ4β *(το `COVERAGE_MAP_HEIGHT_CLASS` εξήχθη, κανείς δεν
 * το κάλεσε, και το ADR περιέγραφε τον μηχανισμό ως υπάρχοντα)*. **Ένα `export` χωρίς
 * καταναλωτή δεν είναι SSoT· είναι πρόταση.**
 *
 * **ΜΕΡΟΣ Β** ρωτά το ίδιο το δέντρο: *«υπάρχει κίνηση κάμερας που ΔΕΝ λογοδοτεί;»*.
 * Αυτό είναι που κάνει την ενοποίηση **μόνιμη** αντί για στιγμιαία.
 *
 * ⚠️ **ΓΙΑΤΙ ΕΔΩ ΚΑΙ ΟΧΙ `forbiddenPattern` ΣΤΟ `.ssot-registry.json`**: μετρήθηκε ότι
 * ένας φρουρός στα `flyTo`/`fitBounds` **πριν** την ενοποίηση θα μπλόκαρε **9 νόμιμα**
 * σημεία — πολύ πάνω από τον πήχη <10% ψευδώς θετικών για **μπλοκάρουσα** πύλη, δηλαδή
 * θα γεννιόταν ο επόμενος **αδρανής φρουρός** *(ADR-749 §5: 606 από 671)*. Μετά την
 * ενοποίηση τα ψευδώς θετικά είναι **0/9**, αλλά το όργανο που το μετρά πρέπει να
 * **εκτελεί**, όχι να ταιριάζει κείμενο — γι' αυτό ζει σε άγκυρα.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join, posix } from 'path';

import {
  cameraFlight,
  cameraFraming,
  cameraFramingInBox,
  type CameraIntent,
  type FrameEdge,
  type PrecisionCeiling,
} from '../camera-motion';

// ════════════════════════════════════════════════════════════════════════════
// ΜΕΡΟΣ Α — Η ΜΗΧΑΝΗ
// ════════════════════════════════════════════════════════════════════════════

describe('Α. cameraFlight — η πρόθεση γίνεται κίνηση', () => {
  it('🔴 «travel» ΔΕΝ φέρνει κλειδί `duration` — η ΠΑΡΟΥΣΙΑ του σκοτώνει τον van Wijk', () => {
    const options = cameraFlight('travel');

    /*
      ⚠️ **Η ΨΥΧΗ ΟΛΟΚΛΗΡΗΣ ΤΗΣ ΑΛΛΑΓΗΣ, ΣΕ ΜΙΑ ΓΡΑΜΜΗ.** Το MapLibre γράφει
      `e.duration = "duration" in e ? +e.duration : 1e3*S/speed` — ελέγχει την
      **ύπαρξη του κλειδιού**, όχι την τιμή. Ένα `{ duration: undefined }` περνά τον
      έλεγχο και υπολογίζει `+undefined` ⇒ **NaN** ⇒ πτήση που δεν τελειώνει ποτέ.
      🔑 Κανένα `toMatchObject` δεν πιάνει αυτό — μόνο ο τελεστής `in`.
    */
    expect('duration' in options).toBe(false);
    expect(options).toEqual({ speed: expect.any(Number) });
  });

  it('⛔ «travel» ΔΕΝ φέρνει `maxDuration` — ΔΕΝ είναι φραγμός, είναι ΕΓΚΑΤΑΛΕΙΨΗ', () => {
    /*
      🔴 **ΑΥΤΟ ΤΟ TEST ΕΠΙΚΥΡΩΝΕ ΤΟ ΛΑΘΟΣ, ΜΕΧΡΙ ΠΟΥ ΤΟ ΜΑΤΙ ΚΟΙΤΑΞΕ** (2026-09-09).
      Η πρώτη γραφή απαιτούσε `maxDuration: expect.any(Number)` — δηλαδή **απαιτούσε τη
      βλάβη**. Η τεκμηρίωση τύπων του MapLibre λέει *«If duration exceeds maximum duration,
      it resets to 0»*, και ο κώδικας το κάνει: κάθε πτήση πάνω από το όριο γίνεται
      **ακαριαίο πήδημα**. Μετρημένο ζωντανά: 300 χλμ ⇒ **2 ms**, 700 χλμ ⇒ **1 ms**,
      ζουμ 12→17 ⇒ **1 ms**.

      🔑 Το μάθημα δεν είναι «πρόσεχε το maxDuration». Είναι ότι **μια άγκυρα γραμμένη από
      τον ίδιο που έκανε την παραδοχή, κληρονομεί την παραδοχή** — και μένει πράσινη.
    */
    expect('maxDuration' in cameraFlight('travel')).toBe(false);
    expect('maxDuration' in cameraFraming('travel', 'pin', 'area')).toBe(false);
  });

  it('«arrive» είναι ακαριαίο, και το λέει ρητά', () => {
    expect(cameraFlight('arrive')).toEqual({ duration: 0 });
  });

  it('🔴 οι δύο προθέσεις ΔΙΑΦΕΡΟΥΝ — αλλιώς η δήλωση δεν κάνει τίποτα', () => {
    /*
      Άγκυρα μετάλλαξης: αν κάποιος «απλοποιήσει» τη `cameraFlight` ώστε να επιστρέφει
      το ίδιο και για τις δύο προθέσεις, ΟΛΑ τα υπόλοιπα tests θα έμεναν πράσινα.
    */
    expect(cameraFlight('arrive')).not.toEqual(cameraFlight('travel'));
  });

  it('η ταχύτητα μένει στο εύρος που ΜΕΤΡΗΘΗΚΕ ότι διαβάζεται ως κίνηση', () => {
    const travel = cameraFlight('travel');
    if ('duration' in travel) throw new Error('αδύνατο — δες την ένωση τύπων');
    /*
      Η ταχύτητα είναι η **μόνη** βαλβίδα, και το εύρος της είναι δεμένο σε **μέτρηση**:
      με `1.2` οθόνες/δευτ. η κοντινή μετακίνηση βγήκε **884 ms** και η χειρότερη
      πανελλαδική **3,8 s**. Κάτω από `0.5` η μακρινή ξεπερνά τα 9 s· πάνω από `3`
      η κοντινή πέφτει κάτω από 350 ms και διαβάζεται ως τίναγμα.
    */
    expect(travel.speed).toBeGreaterThanOrEqual(0.5);
    expect(travel.speed).toBeLessThanOrEqual(3);
  });
});

describe('Β. cameraFraming — η πρόθεση γίνεται κάδρο', () => {
  const EDGES: readonly FrameEdge[] = ['pin', 'label'];
  const CEILINGS: readonly PrecisionCeiling[] = ['suggested', 'area', 'confirmed'];
  const INTENTS: readonly CameraIntent[] = ['arrive', 'travel'];

  it('🔑 ΕΞΑΝΤΛΗΣΗ: κάθε συνδυασμός δίνει περιθώριο ΚΑΙ ταβάνι — καμία σιωπηλή τρύπα', () => {
    for (const intent of INTENTS) {
      for (const edge of EDGES) {
        for (const ceiling of CEILINGS) {
          const framing = cameraFraming(intent, edge, ceiling);
          expect(framing.padding).toBeGreaterThan(0);
          expect(framing.maxZoom).toBeGreaterThan(0);
        }
      }
    }
  });

  it('η κίνηση του καδραρίσματος είναι ΤΑΥΤΟΣΗΜΗ με την κίνηση της πτήσης', () => {
    for (const intent of INTENTS) {
      const { padding: _p, maxZoom: _z, ...motion } = cameraFraming(intent, 'pin', 'area');
      expect(motion).toEqual(cameraFlight(intent));
    }
  });

  it('🔴 η ετικέτα θέλει ΠΕΡΙΣΣΟΤΕΡΟ αέρα από την πινέζα — αλλιώς διαβάζεται κομμένη', () => {
    expect(cameraFraming('arrive', 'label', 'area').padding)
      .toBeGreaterThan(cameraFraming('arrive', 'pin', 'area').padding);
  });

  it('🔴 τα τρία ταβάνια είναι ΑΥΞΟΥΣΑ ακρίβεια: πρόταση < περιοχή < επιβεβαιωμένο', () => {
    /*
      ⚠️ Δεν είναι αισθητική διάταξη. Το ταβάνι δηλώνει **τι ισχυρίζεται το κάδρο**: μια
      γεωκωδικοποιημένη πρόταση δεν επιτρέπεται να δείχνει «δύο κτίρια», μια
      επιβεβαιωμένη διεύθυνση επιτρέπεται. Ανεστραμμένη σειρά = **ψέμα στην οθόνη**.
    */
    const zoomOf = (c: PrecisionCeiling) => cameraFraming('travel', 'pin', c).maxZoom;
    expect(zoomOf('suggested')).toBeLessThan(zoomOf('area'));
    expect(zoomOf('area')).toBeLessThan(zoomOf('confirmed'));
  });
});

describe('Β2. cameraFramingInBox — η μικρογραφία = το ίδιο καρέ, κλιμακωμένο στο κουτί (§9.6)', () => {
  const BOX = { widthPx: 360, heightPx: 240 };
  const CEILINGS: readonly PrecisionCeiling[] = ['suggested', 'area', 'confirmed'];
  const INTENTS: readonly CameraIntent[] = ['arrive', 'travel'];

  it('🔑 ίδια κίνηση ΚΑΙ ίδιο ταβάνι με τον ζωντανό χάρτη — αλλιώς η κάρτα ισχυρίζεται άλλη ακρίβεια', () => {
    for (const intent of INTENTS) {
      for (const ceiling of CEILINGS) {
        const { padding: _p, maxZoom, ...motion } = cameraFramingInBox(intent, ceiling, BOX);
        expect(motion).toEqual(cameraFlight(intent));
        expect(maxZoom).toBe(cameraFraming(intent, 'label', ceiling).maxZoom);
      }
    }
  });

  it('🔴 το περιθώριο ΚΛΙΜΑΚΩΝΕΤΑΙ με το κουτί — σταθερά pixel θα έτρωγαν τη μικρογραφία', () => {
    const small = cameraFramingInBox('arrive', 'suggested', BOX).padding;
    const large = cameraFramingInBox('arrive', 'suggested', { widthPx: 720, heightPx: 480 }).padding;
    expect(large.top).toBeCloseTo(small.top * 2, 9);
    expect(large.left).toBeCloseTo(small.left * 2, 9);
  });

  it('κάθε άξονας με τη ΔΙΚΗ του διάστασης, και το σχήμα κρατά την πλειονότητα του κουτιού', () => {
    const { top, bottom, left, right } = cameraFramingInBox('arrive', 'suggested', BOX).padding;
    expect(top).toBe(bottom);
    expect(left).toBe(right);
    expect(left / BOX.widthPx).toBeCloseTo(top / BOX.heightPx, 9);
    expect(BOX.heightPx - top - bottom).toBeGreaterThan(BOX.heightPx / 2);
    expect(top).toBeGreaterThan(0);
  });
});

// ════════════════════════════════════════════════════════════════════════════
// ΜΕΡΟΣ Β — ΤΟ ΔΕΝΤΡΟ. «ΥΠΑΡΧΕΙ ΚΙΝΗΣΗ ΠΟΥ ΔΕΝ ΛΟΓΟΔΟΤΕΙ;»
// ════════════════════════════════════════════════════════════════════════════

const SRC = join(__dirname, '..', '..', '..');
const AUTHORITY = '@/lib/geo/camera-motion';

/** Οι μέθοδοι που **κάδρουν**. Το `panBy` λείπει επίτηδες — δες παρακάτω. */
const FRAMING_CALL = /\.(flyTo|fitBounds|easeTo|jumpTo)\s*\(/g;

/** Παράμετροι που, γραμμένες **κυριολεκτικά** μέσα σε κλήση κάμερας, είναι το ελάττωμα. */
const SILENT_PARAM = /\b(duration|padding|maxZoom|essential)\s*:/;

/**
 * Ο κώδικας **χωρίς τα σχόλια**.
 *
 * 🔴 **ΤΟ ΒΡΗΚΕ Η ΙΔΙΑ Η ΑΓΚΥΡΑ, ΣΤΟ ΠΡΩΤΟ ΤΗΣ ΤΡΕΞΙΜΟ**: κατήγγειλε το
 * `useBoundaryLayers.ts` για `essential: true` — και είχε δίκιο ως προς το κείμενο, γιατί
 * εκεί στέκεται πλέον το **σχόλιο που εξηγεί ότι η σημαία αφαιρέθηκε**. Ένα όργανο που
 * δεν ξεχωρίζει τον κώδικα από την περιγραφή του τιμωρεί ακριβώς αυτόν που τεκμηρίωσε.
 *
 * ⚠️ Είναι σκόπιμα **απλός** αφαιρέτης, όχι λεκτικός αναλυτής: μια συμβολοσειρά που
 * περιέχει `//` θα κοπεί λάθος. Για την ερώτηση που κάνουμε *(«υπάρχει αυτή η
 * παράμετρος σε κλήση κάμερας;»)* το ρίσκο είναι **ψευδώς αρνητικό σε κώδικα που κανείς
 * δεν γράφει** — και η εναλλακτική *(πλήρης αναλυτής σε άγκυρα)* κοστίζει περισσότερο
 * από όσο προστατεύει.
 */
function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*/g, ' ');
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === '__tests__' || entry === 'node_modules') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(entry) && !/\.(test|spec|d)\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

/** Το κείμενο των ορισμάτων μιας κλήσης, με **ισοσταθμισμένες** παρενθέσεις. */
function argumentsOf(text: string, openIndex: number): string {
  let depth = 0;
  for (let i = openIndex; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return text.slice(openIndex + 1, i);
  }
  return text.slice(openIndex + 1);
}

interface CameraCall {
  readonly file: string;
  readonly args: string;
}

/**
 * ⚠️ **ΤΟ ΙΔΙΟ ΤΟ ΑΡΧΕΙΟ ΤΗΣ ΑΡΧΗΣ ΕΞΑΙΡΕΙΤΑΙ**, αλλιώς η τεκμηρίωσή του — που
 * *παραθέτει* τα ελαττώματα για να τα εξηγήσει — θα καταγγελλόταν ως ελάττωμα.
 */
const AUTHORITY_FILE = join(SRC, 'lib', 'geo', 'camera-motion.ts');

/**
 * 🎥 **ΚΑΜΕΡΕΣ ΠΟΥ ΔΕΝ ΕΙΝΑΙ ΧΑΡΤΗΣ** — δηλωμένες μία-μία, με λόγο (ADR-847 §10.9).
 *
 * Το `FRAMING_CALL` κρίνει **ονόματα μεθόδων**, και το `flyTo` δεν είναι αποκλειστικό του MapLibre: η κάμερα **three.js**
 * του 3Δ εδάφους (`Terrain3dFlight.flyTo`) πετά ανάμεσα σε όψεις του μοντέλου, όχι πάνω σε χάρτη. Η αρχή του ADR-847
 * (διάρκεια van Wijk, περιθώρια, ταβάνι ζουμ) **δεν έχει νόημα** εκεί — δεν υπάρχει ζουμ πλακιδίων ούτε γεωγραφική απόσταση.
 * 🔴 Κόκκινο στο CI από `6d818733` (2026-11-22) ως τις 2026-11-24: η άγκυρα κατήγγειλε το `terrain-3d-engine.ts` ως «ορφανό».
 *
 * ⚠️ **ΟΧΙ μετονομασία της μεθόδου για να ξεφύγει από το regex**, και **ΟΧΙ εξαίρεση φακέλου**: μια δήλωση ανά αρχείο, που
 *    οι τρεις δοκιμές του «Δ» την ξανακρίνουν — αλλιώς η λίστα θα γινόταν η πόρτα από την οποία περνά αληθινός χάρτης.
 * ⚠️ Το `prefers-reduced-motion` το κρατά η **ίδια** η πτήση (`terrain-3d-flight.ts` → `lib/a11y/reduced-motion`), και το
 *    `essential: true` σαρώνεται παρακάτω σε **όλο** το δέντρο, χωρίς εξαιρέσεις.
 */
const NON_MAP_CAMERAS: Readonly<Record<string, string>> = {
  'components/listing-detail/terrain/3d/terrain-3d-engine.ts':
    'κάμερα three.js του 3Δ εδάφους (`rig.flight.flyTo` → `Terrain3dFlight`): πτήση ανάμεσα σε όψεις μοντέλου, όχι χάρτη',
};

/**
 * 📏 **ΟΡΓΑΝΑ ΜΕΤΡΗΣΗΣ** — χάρτες που κινούνται με **σταθερό σενάριο**, δηλωμένοι μία-μία, με λόγο (ADR-847 §10.10).
 *
 * Μια πτήση μέτρησης δεν είναι κίνηση προς άνθρωπο: η διάρκεια και η χρονική καμπύλη της **είναι ο ορισμός** του φορτίου που
 * μετριέται. Αν περνούσε από την αρχή, (α) μια αλλαγή στην ταχύτητα του προϊόντος θα άλλαζε σιωπηλά τη μέτρηση και οι
 * αριθμοί δεν θα συγκρίνονταν στον χρόνο, (β) με «λιγότερη κίνηση» η πτήση θα γινόταν ακαριαία. Ίδια πρακτική με τα
 * benchmarks απόδοσης σχεδίασης του Chromium, που οδηγούνται από σκριπτογραφημένες χειρονομίες και όχι από τις ρυθμίσεις
 * του χρήστη. 🔴 Κόκκινο στο CI από `628d689d` (2026-11-28): η άγκυρα κατήγγειλε το `probe-measurements.ts`.
 *
 * ⚠️ **ΟΧΙ εξαίρεση φακέλου** (ίδιος λόγος με το `NON_MAP_CAMERAS`): μια δήλωση ανά αρχείο, που οι δοκιμές του «Ε» την
 *    ξανακρίνουν — ζει **μόνο** κάτω από `TEST_HARNESS_ROOT` και **κανένα** αρχείο εκτός harness δεν την εισάγει, ώστε η λίστα
 *    να μη γίνει η πόρτα από την οποία περνά ο χάρτης του προϊόντος.
 * ⚠️ Το όργανο οφείλει να **αρνείται** μέτρηση με «λιγότερη κίνηση» — το `essential: true` μένει απαγορευμένο παντού.
 */
const MEASUREMENT_INSTRUMENTS: Readonly<Record<string, string>> = {
  'app/(bare)/test-harness/terrain-fusion/probe-measurements.ts':
    'πτήση (β) του ADR-920 §14.12 Β4: 6 s γραμμική — το σταθερό φορτίο πάνω στο οποίο μετριούνται καρέ και πλακίδια',
};

/** Ο μόνος φάκελος όπου επιτρέπεται όργανο μέτρησης. */
const TEST_HARNESS_ROOT = 'app/(bare)/test-harness/';

/** Ό,τι κάνει ένα αρχείο **αρχείο χάρτη**: η βιβλιοθήκη, το React περιτύλιγμά της, ή το δικό μας σύνορο (CHECK 3.75). */
const MAP_MODULE = /['"](?:maplibre-gl|react-map-gl(?:\/[^'"]*)?|@\/lib\/maps(?:\/[^'"]*)?)['"]/;

const relativeToSrc = (file: string): string => file.slice(SRC.length + 1).replace(/\\/g, '/');

function cameraCalls(): CameraCall[] {
  const found: CameraCall[] = [];
  for (const file of sourceFiles(SRC)) {
    const relative = relativeToSrc(file);
    if (file === AUTHORITY_FILE || relative in NON_MAP_CAMERAS || relative in MEASUREMENT_INSTRUMENTS) continue;
    const text = withoutComments(readFileSync(file, 'utf8'));
    FRAMING_CALL.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = FRAMING_CALL.exec(text)) !== null) {
      const open = match.index + match[0].length - 1;
      found.push({ file: relativeToSrc(file), args: argumentsOf(text, open) });
    }
  }
  return found;
}

describe('Γ. ΤΟ ΔΕΝΤΡΟ — καμία κίνηση κάμερας χωρίς λογοδοσία', () => {
  const calls = cameraCalls();

  it('υπάρχει πληθυσμός να φυλαχτεί — αλλιώς αυτό το αρχείο είναι πράσινο ΕΠΕΙΔΗ δεν κοίταξε', () => {
    /*
      🔴 Το σχήμα «`0` σημαίνει *κανείς δεν κοίταξε*, όχι *καθαρό*» έχει πληρωθεί
      **τέσσερις** φορές σε αυτό το έργο (i18n · ssot-discover · jscpd formats · 3.18).
      Αν ένα refactoring μετακινήσει τις κλήσεις, αυτή η γραμμή κοκκινίζει **πρώτη**.
    */
    expect(calls.length).toBeGreaterThanOrEqual(8);
  });

  it('🔴 ΚΑΜΙΑ κλήση κάμερας δεν γράφει κυριολεκτικά duration / padding / maxZoom / essential', () => {
    const guilty = calls
      .filter(call => SILENT_PARAM.test(call.args))
      .map(call => `${call.file} → ${call.args.replace(/\s+/g, ' ').slice(0, 90)}`);

    expect(guilty).toEqual([]);
  });

  it('🔴 ΚΑΘΕ αρχείο που κινεί κάμερα ζητά την ΑΡΧΗ — όχι δικές του σταθερές', () => {
    const files = [...new Set(calls.map(call => call.file))];
    const orphans = files.filter(
      file => !withoutComments(readFileSync(join(SRC, file), 'utf8')).includes(AUTHORITY),
    );

    expect(orphans).toEqual([]);
  });

  it('♿ ΚΑΝΕΝΑ `essential: true` σε ΟΛΟ το δέντρο — ακυρώνει το prefers-reduced-motion', () => {
    /*
      🔴 Μετρημένο 2026-09-08: **δύο** πτήσεις του `geo-canvas` το περνούσαν, και ήταν
      **οι δύο μακρύτερες κινήσεις της εφαρμογής (2000 ms)** — δηλαδή οι μόνες που
      άνθρωπος με αιθουσαία διαταραχή **δεν μπορούσε** να απενεργοποιήσει. Το MapLibre
      σέβεται το `prefers-reduced-motion` από μόνο του· η σημαία το ακυρώνει ρητά.
      ⚠️ Σαρώνεται **όλο** το δέντρο, όχι μόνο οι κλήσεις: η σημαία μπορεί να ταξιδέψει
      μέσα σε αντικείμενο επιλογών που χτίζεται αλλού.
    */
    const guilty = sourceFiles(SRC)
      .filter(file => file !== AUTHORITY_FILE)
      .filter(file => /essential\s*:\s*true/.test(withoutComments(readFileSync(file, 'utf8'))))
      .map(file => file.slice(SRC.length + 1).replace(/\\/g, '/'));

    expect(guilty).toEqual([]);
  });
});

describe('Δ. ΟΙ ΔΗΛΩΜΕΝΕΣ ΚΑΜΕΡΕΣ ΠΟΥ ΔΕΝ ΕΙΝΑΙ ΧΑΡΤΗΣ — η εξαίρεση ξανακρίνεται, δεν εμπιστεύεται', () => {
  const declared = Object.entries(NON_MAP_CAMERAS);
  const sourceOf = (file: string): string => withoutComments(readFileSync(join(SRC, file), 'utf8'));

  it('κάθε δήλωση έχει λόγο — μια εξαίρεση χωρίς «γιατί» είναι απλώς τρύπα', () => {
    expect(declared.length).toBeGreaterThan(0);
    for (const [file, why] of declared) expect({ file, hasReason: why.trim().length >= 20 }).toEqual({ file, hasReason: true });
  });

  it('🔴 κάθε δηλωμένο αρχείο ΥΠΑΡΧΕΙ και ΚΑΝΕΙ κλήση κάμερας — αλλιώς η δήλωση είναι ορφανή', () => {
    const orphans = declared
      .map(([file]) => file)
      .filter(file => !existsSync(join(SRC, file)) || !new RegExp(FRAMING_CALL.source).test(sourceOf(file)));

    expect(orphans).toEqual([]);
  });

  it('🔴 ΚΑΝΕΝΑ δηλωμένο αρχείο δεν αγγίζει χάρτη — η λίστα δεν γίνεται πόρτα για αληθινό MapLibre', () => {
    /*
      Αυτό είναι που κάνει την εξαίρεση ασφαλή: αν κάποιος προσθέσει εδώ αρχείο που εισάγει
      `maplibre-gl` / `react-map-gl` / `@/lib/maps`, ή αν το ήδη δηλωμένο αποκτήσει χάρτη,
      η δήλωση ακυρώνεται και οι κλήσεις του ξαναμπαίνουν στην κρίση του «Γ».
    */
    const touchingMap = declared.map(([file]) => file).filter(file => MAP_MODULE.test(sourceOf(file)));

    expect(touchingMap).toEqual([]);
  });

  it('ο ανιχνευτής χάρτη ΒΛΕΠΕΙ χάρτη — αλλιώς η προηγούμενη δοκιμή είναι πράσινη επειδή δεν κοίταξε', () => {
    const mapFiles = sourceFiles(SRC).filter(file => MAP_MODULE.test(withoutComments(readFileSync(file, 'utf8'))));

    expect(mapFiles.length).toBeGreaterThanOrEqual(8);
  });
});

/** Specifier εισαγωγής (στατικής, `export … from` ή δυναμικής) → διαδρομή μέσα στο `src/`, χωρίς επέκταση. */
const IMPORT_SPECIFIER = /(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g;

function resolvedImportsOf(relativeFile: string): string[] {
  const text = withoutComments(readFileSync(join(SRC, relativeFile), 'utf8'));
  const resolved: string[] = [];
  IMPORT_SPECIFIER.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = IMPORT_SPECIFIER.exec(text)) !== null) {
    const specifier = match[1];
    if (specifier.startsWith('@/')) resolved.push(specifier.slice(2));
    else if (specifier.startsWith('.')) resolved.push(posix.join(posix.dirname(relativeFile), specifier));
  }
  return resolved;
}

/** Ποια αρχεία του `src/` εισάγουν αυτό το αρχείο (με ή χωρίς επέκταση). */
function importersOf(relativeTarget: string): string[] {
  const bare = relativeTarget.replace(/\.tsx?$/, '');
  return sourceFiles(SRC)
    .map(relativeToSrc)
    .filter(file => file !== relativeTarget && resolvedImportsOf(file).some(spec => spec === bare || spec === relativeTarget));
}

describe('Ε. ΤΑ ΔΗΛΩΜΕΝΑ ΟΡΓΑΝΑ ΜΕΤΡΗΣΗΣ — η εξαίρεση ξανακρίνεται, δεν εμπιστεύεται', () => {
  const declared = Object.entries(MEASUREMENT_INSTRUMENTS);
  const sourceOf = (file: string): string => withoutComments(readFileSync(join(SRC, file), 'utf8'));

  it('κάθε δήλωση έχει λόγο — μια εξαίρεση χωρίς «γιατί» είναι απλώς τρύπα', () => {
    expect(declared.length).toBeGreaterThan(0);
    for (const [file, why] of declared) expect({ file, hasReason: why.trim().length >= 20 }).toEqual({ file, hasReason: true });
  });

  it('🔴 κάθε δηλωμένο όργανο ΥΠΑΡΧΕΙ και ΚΑΝΕΙ κλήση κάμερας — αλλιώς η δήλωση είναι ορφανή', () => {
    const orphans = declared
      .map(([file]) => file)
      .filter(file => !existsSync(join(SRC, file)) || !new RegExp(FRAMING_CALL.source).test(sourceOf(file)));

    expect(orphans).toEqual([]);
  });

  it('🔴 κάθε δηλωμένο όργανο ζει ΜΟΝΟ κάτω από το test-harness', () => {
    const outside = declared.map(([file]) => file).filter(file => !file.startsWith(TEST_HARNESS_ROOT));

    expect(outside).toEqual([]);
  });

  it('🔴 ΚΑΝΕΝΑ αρχείο εκτός test-harness δεν εισάγει όργανο — η λίστα δεν γίνεται πόρτα για τον χάρτη του προϊόντος', () => {
    const leaks = declared.flatMap(([file]) =>
      importersOf(file).filter(importer => !importer.startsWith(TEST_HARNESS_ROOT)).map(importer => `${importer} → ${file}`),
    );

    expect(leaks).toEqual([]);
  });

  it('ο ανιχνευτής εισαγωγών ΒΛΕΠΕΙ εισαγωγή — αλλιώς η προηγούμενη δοκιμή είναι πράσινη επειδή δεν κοίταξε', () => {
    for (const [file] of declared) expect({ file, importers: importersOf(file).length > 0 }).toEqual({ file, importers: true });
  });
});

/**
 * ⚠️ **ΓΙΑΤΙ ΤΟ `panBy` ΔΕΝ ΦΥΛΑΓΕΤΑΙ ΕΔΩ — ΚΑΙ ΓΙΑΤΙ ΔΕΝ ΕΙΝΑΙ ΠΑΡΑΛΕΙΨΗ.**
 *
 * Το `useAddressMapGeocoding` καλεί `map.panBy([dx, dy], { duration: 0 })` **μέσα σε
 * `requestAnimationFrame`**, όσο ο άνθρωπος σέρνει πινέζα προς την άκρη. Δεν είναι
 * καδράρισμα: είναι **σπρώξιμο ανά καρέ**, και το `duration: 0` εκεί δεν είναι διάλεκτος
 * — είναι **η μόνη σωστή τιμή** *(οτιδήποτε άλλο βάζει δεύτερη κίνηση πάνω στην κίνηση
 * του δαχτύλου)*.
 *
 * 🔑 Η αρχική μέτρηση το είχε καταγράψει ως «12η κλήση με τέταρτη διάρκεια». Ήταν
 * **λάθος ταξινόμηση, όχι λάθος τιμή** — και το να «ενοποιηθεί» θα ήταν ισοπέδωση.
 */
