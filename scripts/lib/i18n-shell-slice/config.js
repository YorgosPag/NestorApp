#!/usr/bin/env node
/**
 * ADR-744 §4 — the reviewed part.
 *
 * Everything else in this folder is derived automatically; this file is where a
 * human states the handful of decisions a parser cannot make. Two of them earn
 * their place:
 *
 *   extraShellRoots     the walk cuts at `next/dynamic`. If evidence ever shows
 *                       a lazily-chunked surface flashing a raw key, name it
 *                       here instead of following every dynamic edge (which
 *                       measured 7.492 files / 2,93 MB — the whole application).
 *
 *   dynamicKeyPolicy    `t(step.titleKey)` cannot be resolved from its own file.
 *                       The generator REFUSES to emit until every such call site
 *                       is listed here with a reason. That refusal is the whole
 *                       design: an unclassified dynamic key is exactly how a raw
 *                       key reaches the screen, and silence would hide it.
 *
 * Defaults live in code, not in the JSON, so a deleted config file degrades to
 * "the documented behaviour" rather than to "no shell at all".
 */

'use strict';

const { openGateInput } = require('../gate-input');

const { parseDeclaration, parseRouteDeclaration } = require('./ledger');
const { parseShellDeclaration, parseSeal } = require('./shell-census');
const { parseMountLedger, parseOpaqueLedger, SEAL: LAZY_MOUNT_SEAL } = require('./lazy-route-census');

const CONFIG_FILE = '.i18n-shell-slice.json';

const DEFAULTS = Object.freeze({
  /**
   * What renders without a route transition to hide behind.
   *
   * A `**` pattern rather than a list, on purpose: a new nested layout joins the
   * shell the moment it is created, with no config edit. An enumerated list is
   * exactly the rot this ADR exists to remove — it would go stale the same way
   * `CRITICAL_NAMESPACES` did.
   *
   * Η **μία ΣΕΛΙΔΑ** του συνόλου δικαιολογείται από ένα κριτήριο, όχι από τη
   * διεύθυνσή της: είναι η **ψυχρή είσοδος** (URL `/`), όπου φτάνει κανείς **χωρίς
   * προηγούμενη πλοήγηση**, άρα τίποτα δεν κουβαλά κατάσταση φόρτωσης γι' αυτήν.
   * Βαθύτερες διαδρομές μένουν έξω — η κάλυψή τους σημαίνει per-route slices, που
   * αυτή η μηχανή ήδη υποστηρίζει (ADR-744 §8, Φ4).
   *
   * ⚠️ ADR-777 §8.12 — ΤΟ ΜΟΝΟΠΑΤΙ ΑΛΛΑΞΕ ΜΕ ΤΗ ΜΕΤΑΚΟΜΙΣΗ ΤΟΥ ΚΕΛΥΦΟΥΣ. Ένα route
   * group είναι ΦΑΚΕΛΟΣ και δεν εμφανίζεται στο URL. Το πρώτο pattern βρίσκει μόνο
   * του κάθε νέο layout· το δεύτερο είναι ΚΥΡΙΟΛΕΚΤΙΚΟ και ενημερώνεται με το χέρι —
   * και το `resolveRoots` (plan.js:76) **ΠΕΤΑΕΙ** «shell root not found» αν δεν
   * υπάρχει, δηλαδή η αστοχία είναι ΘΟΡΥΒΩΔΗΣ, όχι σιωπηλή. Μην αφαιρέσεις τον φρουρό.
   *
   * 🔴 **ADR-777 §8.13 — Η ΨΥΧΡΗ ΕΙΣΟΔΟΣ ΑΛΛΑΞΕ ΚΑΤΟΧΟ, ΟΧΙ ΚΡΙΤΗΡΙΟ.** Το `/`
   * σέρβιρε το ταμπλό (`(app)/page.tsx`) και ανακατεύθυνε κάθε ανώνυμο στη σύνδεση.
   * Πλέον σερβίρει τη **δημόσια** οθόνη αναζήτησης (`(light)/page.tsx`) — που είναι
   * **η πραγματική ψυχρή είσοδος του προϊόντος**: εκεί προσγειώνεται ο επισκέπτης του
   * nestorconstruct.gr, χωρίς καμία προηγούμενη πλοήγηση. Το `/dashboard` βγήκε από το
   * σύνολο **επίτηδες**: φτάνει κανείς μετά από σύνδεση, δηλαδή **με** μετάβαση, και
   * τα namespaces του (`common`·`navigation`·`dashboard`) ταξιδεύουν ούτως ή άλλως
   * ολόκληρα από το μητρώο μετανάστευσης — άρα η αφαίρεση κοστίζει **μηδέν bytes**.
   * ⚠️ Ο φρουρός **λειτούργησε**: η μετακίνηση του αρχείου έκανε τον generator να
   * **αρνηθεί** να παραγάγει, αντί να βγάλει σιωπηλά μικρότερο slice.
   */
  shellRoots: ['src/app/**/layout.tsx', 'src/app/(light)/page.tsx'],
  extraShellRoots: [],

  /**
   * Namespaces that ship whole regardless of what the closure derives.
   *
   * A MIGRATION LEDGER, NOT A SECOND LIST. Each entry is a namespace that was
   * synchronous before ADR-744 and that the derived closure does not reach, so
   * emitting the slice without it would trade one class of raw key for another.
   * It differs from the list this ADR deletes in the only way that matters: it
   * is small, it is reasoned, the generator prints its byte cost on every run,
   * and it is meant to reach zero when per-route slices land.
   */
  guaranteedNamespaces: {},

  /**
   * ADR-744 §23 — **ΤΟ ΑΛΛΟ ΜΙΣΟ ΤΟΥ ΚΕΛΥΦΟΥΣ.** Τα namespaces που ταξιδεύουν
   * **ΚΟΜΜΕΝΑ ΣΤΟ ΚΛΕΙΔΙ**, δηλαδή όσα φέρνει η **κλειστότητα** και όχι μια δήλωση.
   *
   * 🔴 Μέχρι τις 2026-09-04 ΔΕΝ ΤΑ ΦΥΛΑΓΕ ΚΑΝΕΙΣ: ο μόνος φρουρός μετρούσε τα
   * `wholeNs` (≤10), δηλαδή το **άλλο μισό**. Ένα `import` έριξε δύο ολόκληρα
   * namespaces στο κέλυφος με την πύλη πράσινη. Βλ. `shell-census.js`.
   *
   * ⚠️ Σχήμα `{ dragger, reason }` — **ποτέ bytes**: το key-sliced μέρος μεγαλώνει
   * ακριβώς όταν κάποιος **θεραπεύει** ωμό κλειδί.
   */
  shellNamespaces: {},

  /**
   * ADR-744 §23 — η **σφράγιση του πλήθους** (Κ2). Μέτρηση με ημερομηνία και λόγο,
   * ποτέ προτίμηση· **μόνο συρρικνώνεται**.
   */
  shellNamespacesSeal: { count: 0, at: '1970-01-01', why: 'αδήλωτο — ο generator δεν έχει τρέξει ποτέ με απογραφή' },

  // el ONLY, deliberately. `getInitialLanguage()` in src/i18n/config.ts returns
  // DEFAULT_LANGUAGE unconditionally (to avoid an SSR/CSR mismatch) and
  // fallbackLng is the same 'el', so the synchronous `en` half of today's
  // bootstrap — 147 KB of the 295 KB — can never be read before the async
  // preload has already replaced it. A language switch goes through
  // changeLanguage() → preloadCriticalNamespaces(), which awaits.
  languages: ['el'],

  localesDir: 'src/i18n/locales',
  outputDir: 'src/i18n/generated',

  // Registered constant trees whose leaves ARE i18n keys, so `t(CONST.a.b)`
  // resolves instead of forcing a whole-namespace fallback.
  //
  // ⚠️ ΖΕΙ ΕΔΩ, ΟΧΙ ΣΤΟ JSON, ΚΑΙ ΕΙΝΑΙ ΣΚΟΠΙΜΟ: το `loadConfig` κάνει **ρηχή**
  // συγχώνευση, οπότε ένα `keyConstants` στο `.i18n-shell-slice.json` θα ΑΝΤΙΚΑΘΙΣΤΟΥΣΕ
  // αυτόν τον πίνακα — δηλαδή θα έσβηνε σιωπηλά τις υπόλοιπες εγγραφές. Μια δεύτερη
  // λίστα που αποκλίνει από την πρώτη είναι ακριβώς το σχήμα των δύο λιστών namespace
  // (CHECK 3.34, απόκλιση 63). Μία λίστα, εδώ.
  //
  // 🔴 PROPERTY_TYPE_I18N_KEYS — ADR-777 §8.36 βήμα 1. Είναι
  // `Record<PropertyTypeCanonical, string>` (ΟΧΙ Partial) με **14 ΚΥΡΙΟΛΕΚΤΙΚΕΣ** τιμές,
  // όλες κάτω από `types.`· νέο κανονικό είδος **ΣΠΑΕΙ ΤΗ ΜΕΤΑΓΛΩΤΤΙΣΗ** αν δεν πάρει
  // γραμμή, άρα ο πίνακας δεν μπορεί να αποκλίνει σιωπηλά από το union. Ο μοναδικός
  // δυναμικός καταναλωτής του στο κέλυφος/τις φόρμες είναι το
  // `t(\`properties-enums:${PROPERTY_TYPE_I18N_KEYS[type]}\`)` — τα **14 ωμά κλειδιά**
  // που βάφουν οι τρεις οθόνες ακινήτου στο πρώτο καρέ.
  keyConstants: [
    { file: 'src/config/notification-keys.ts', exportName: 'NOTIFICATION_KEYS' },
    { file: 'src/constants/property-types.ts', exportName: 'PROPERTY_TYPE_I18N_KEYS' },
  ],

  // The i18n plumbing forwards `t(key, options)`; it is not a consumer, and its
  // doc comments contain example `useTranslation([...])` calls.
  excludeConsumers: ['src/i18n/'],

  dynamicKeyPolicy: {},

  /**
   * ADR-744 §8 Φ4 — PER-ROUTE SLICES. `{ '<page.tsx>': { reason } }`.
   *
   * Κάθε εγγραφή είναι **δήλωση με λόγο**: αυτή η σελίδα ζητά κλειδιά που το
   * κέλυφος δεν έχει, και το artifact της οφείλει να μένει φρέσκο. Το σύνολο
   * είναι **κλειστό επίτηδες** — η αυτόματη σάρωση «όλες οι σελίδες» μετρήθηκε
   * και δίνει **131** ανεπίλυτες δυναμικές `t()` που θα έπρεπε να δικαιολογηθούν
   * μία-μία (§8). Ο generator **ΑΡΝΕΙΤΑΙ** να εκπέμψει route slice με ανεπίλυτη
   * κλήση, ακριβώς όπως και για το κέλυφος.
   */
  routeSlices: {},

  /**
   * ADR-744 §27 — τα **μητρώα τεμπέλικων διαδρομών**: τα αρχεία που καλούν
   * `defineLazyRoutes({...})`. Από αυτά παράγεται το `lazy-route-namespaces.json`
   * (`κλειδί → namespaces[]` που το chunk περιμένει πριν αποδώσει).
   *
   * ⚠️ ΚΥΡΙΟΛΕΚΤΙΚΗ ΛΙΣΤΑ, ΚΑΙ Η ΑΣΤΟΧΙΑ ΤΗΣ ΕΙΝΑΙ ΘΟΡΥΒΩΔΗΣ: αρχείο που λείπει ή δεν
   * περιέχει καμία κλήση ⇒ `throw` (`lazy-routes.js`), ποτέ άδειος χάρτης.
   *
   * ADR-280 §11.8 Β4.1 — ΚΑΙ ΤΑ ΜΗΤΡΩΑ **ΕΠΙΦΑΝΕΙΩΝ** (`defineLazySurfaces`): ένα πεδίο, δύο είδη· το
   * είδος το λέει η κλήση. Κλειστό **και στις δύο κατευθύνσεις**: αρχείο που καλεί `defineLazy*`
   * χωρίς να είναι εδώ ⇒ άρνηση (γεννήτορας: όλοι οι εισαγωγείς · Layer 1: τα σταδιοποιημένα).
   *
   * ADR-280 §11.8 Β4.3 — +3 **λεπτά** μητρώα (εισάγουν μόνο το factory): σελίδες δοκιμών χωριστά από το
   * μητρώο προϊόντος, και επιφάνειες **ανά τομέα** — ένα κεντρικό αρχείο επιφανειών θα έσερνε το namespace
   * κάθε `fallback` (π.χ. `property-market`) στη στατική κλειστότητα **κάθε** εισαγωγέα του.
   */
  lazyRouteRegistries: [
    'src/utils/lazyHarnessRoutes.tsx',
    'src/components/sales/sales-surfaces.tsx',
    'src/components/property-dossier/dossier-surfaces.tsx',
    // ADR-923 §5.13 Σ6 — οι τιμές της βιτρίνας: πίσω από διακόπτη, client-only, με τα κείμενά τους στο chunk.
    'src/components/public-catalog/public-catalog-surfaces.tsx',
    // ADR-923 §5.5 — η αναφορά ETIM xChange της παρτίδας: μόνο σε παρτίδα xChange, με τα κείμενά της στο chunk (CHECK 3.34).
    'src/components/catalog/imports/import-surfaces.tsx',
    // ADR-923 §5.15.3 — ο αναγνώστης εντύπου και το ράφι του αγοραστή: μόνο από ενέργεια χρήστη, με τα κείμενά τους στο chunk.
    'src/components/catalog/editions/edition-surfaces.tsx',
    // ADR-934 Σ1γ — η αναφορά εξαγωγής xChange: μόνο αφού κατέβει το αρχείο, με τα κείμενά της στο chunk (CHECK 3.34).
    'src/components/catalog/interop/interop-surfaces.tsx',
    // ADR-ACC-018 §16 — η σελίδα πληρωμής τιμολογίου: μόνο όταν ο σύνδεσμος είναι τιμολόγιο, με τα κείμενά της στο chunk.
    'src/components/shared/pages/invoice-payment/invoice-payment-surfaces.tsx',
    // ADR-862 §5.3.11 · ADR-744 §27.4 — η ανάθεση έκδοσης στον χώρο συνεργασίας: μόνο όταν η υπόθεση είναι
    // `document_issuance`, με το λεξιλόγιο του μητρώου εγγράφων στο chunk (όχι στο slice της μεταβίβασης).
    'src/components/conveyance/issuance-surfaces.tsx',
    // ADR-915 §40 — ο λογαριασμός πίσω από την επαφή: μόνο όταν η επαφή έχει σύνδεση, με το λεξιλόγιο της
    // μεταβίβασης/του μητρώου εγγράφων στο chunk (όχι στο slice κάθε σελίδας επαφών).
    'src/components/contacts/contact-link-surfaces.tsx',
    // ADR-949 Α-1 — ο οδηγός «ποιο έγγραφο, από πού» του υπολογιστή αντικειμενικής: μόνο όσο κάτι λείπει, με το
    // λεξιλόγιο του μητρώου εγγράφων στο chunk (όχι στο slice της δημόσιας σελίδας).
    'src/components/objective-value/objective-value-evidence-surfaces.tsx',
    // ADR-915 §40.7 — οι τάξεις μιας άδειας: μόνο όταν τσεκαριστεί άδεια με `gradeScheme`, με τα κείμενά τους στο chunk
    // (όχι στο slice της σελίδας «Άδειες» της βιτρίνας ούτε κάθε φόρμας επαφής).
    'src/components/mandate/licence-grade-surfaces.tsx',
    // ADR-915 §41.5 — η κάρτα μιας γραμμής του μητρώου λήξεων: μόνο στο πλαϊνό πάνελ (`?doc=`), με τα κείμενά της στο
    // chunk (όχι στο slice της σελίδας, που κουβαλά πλέον μόνο πίνακα + καρτέλες).
    'src/components/document-registry/registry-surfaces.tsx',
    // ADR-945 §7.6 — το «Ζήτησε προσφορά» και η λωρίδα πλαισίου του `/pro`: μόνο όταν ο κατάλογος ανοίγει «για» ακίνητο
    // (και με ανοιχτό διακόπτη), με το λεξιλόγιο του μητρώου εγγράφων στο chunk — όχι στο slice του καταλόγου/της αρχικής.
    'src/components/mandate/issuance-quote-surfaces.tsx',
    // ADR-945 §7.6 — «Εκδόσεις εγγράφων» στην καρτέλα ακινήτου του ιδιώτη: μόνο με ανοιχτό διακόπτη, με τα κείμενά της στο chunk.
    'src/components/owner-property/owner-issuance-surfaces.tsx',
    // ADR-946 · ADR-842 Φ4 — «τι βλέπει ο αγοραστής» στο πλαϊνό της «Βελτίωσε την αγγελία σου»: τα components της
    // σελίδας αγγελίας, με το `listing-detail` στο chunk — όχι στο slice της φόρμας (μετρημένο 19,8 → 28,8 KB στατικά).
    'src/components/owner-property/improve/improve-surfaces.tsx',
    // ADR-866 §2.15 Φ2 — όλο το σώμα της θέσης «Ανάγλυφο» των «Μέσων αγγελίας» (ροή τοπογραφικού + «όπως το βλέπει
    // ο αγοραστής»), με `listing-detail` · `objective-value` στο chunk — όχι στο slice της σελίδας (63069 > 49183 bytes).
    'src/components/owner-property/form/owner-media-slot-surfaces.tsx',
    // ADR-777 §8.94.11 — η ενότητα ΠΕΑ της φόρμας αγγελίας (πεδία + «Συμπλήρωση από ΠΕΑ»): ενότητα υπό όρο, όχι στο
    // οικόπεδο — όχι στο slice κάθε διαδρομής της φόρμας (`/offers/new` 31478 > 27545 bytes στατικά, μετρημένο).
    'src/components/owner-property/form/owner-listing-section-surfaces.tsx',
    // ADR-960 Φ3 — η πρόταση «Τι βρήκαμε» της AI καταχώρησης: μόνο αφού απαντήσει η AI, με τα κείμενά της στο chunk —
    // όχι στο slice της πρώτης φόρτωσης της φόρμας (`/offers/new` 28499 > 27545 bytes στατικά, μετρημένο 2026-12-04).
    'src/components/owner-property/intake/listing-intake-surfaces.tsx',
    // ADR-956 Δ58(1) — το στούντιο «Reel εταιρείας»: μόνο μετά το «Δημιουργία Reel» στην κεφαλίδα της εταιρείας του χώρου,
    // με τη μηχανή σύνθεσης και τα `video-studio` · `files-media` στο chunk — όχι στο slice κάθε σελίδας επαφών.
    'src/components/video-studio/video-studio-surfaces.tsx',
    // ADR-920 Β6.6 — ο θεατής 3Δ του εδάφους στη σελίδα αγγελίας: μόνο μετά το «Προβολή σε 3Δ», με το `listing-detail`
    // στο chunk — αλλιώς chunk και κείμενα είναι δύο αιτήματα και η σελίδα δεν περιμένει τα κείμενα (χρέος εισδοχής).
    'src/components/listing-detail/terrain/terrain-surfaces.tsx',
    // ADR-920 §14.13 Φ3 — το τοπογραφικό διάγραμμα της αγγελίας (σελίδα κατόψεων + καρτέλα «Τοπογραφικό» του προβολέα): το
    // έχουν λίγες αγγελίες, με το `listing-detail` στο chunk — με σκέτο `next/dynamic` μετρήθηκαν +2 τριάδες χρέους εισδοχής.
    'src/components/listing-detail/plot-plan-surfaces.tsx',
    // Λεζάντα φωτογραφίας αγγελίας — η γραμμή του κοινού (μόνο όταν δηλώθηκε λεζάντα) και ο διάλογος του ανθρώπου (μόνο
    // με κλικ): οι 26 ετικέτες είδους του `listing-detail` στο chunk, όχι στο slice κάθε σελίδας με φωτογραφίες.
    'src/components/shared/media/photo-caption-surfaces.tsx',
    // ADR-866 §2.13 — το εξώφυλλο της κάρτας «Οι φάκελοί μου»: τα κείμενά του φτάνουν μόνο στον πελάτη, μετά την ανάγνωση
    // των αρχείων. Στατικά το slice της `/dossiers` έβγαινε 6210 > 6192· με σκέτο `next/dynamic` +2 τριάδες χρέους εισδοχής.
    'src/components/property-dossier/dossier-card-surfaces.tsx',
    // ADR-957 §3.25 Β3 · ADR-880 §4.8 — το σημείο εστίασης μιας φωτογραφίας εταιρείας: μόνο μέσα στον διάλογο λεπτομερειών,
    // με `property-market` · `video-studio` στο chunk — στατικά, χρέος εισδοχής 335 > 332 (μετρημένο, μέσω `TabbedAddNewContactDialog`).
    'src/components/contacts/details/company/company-photo-surfaces.tsx',
    // ADR-951 · ADR-963 §4.8 — η κάρτα «Η επαφή του χώρου» στη Ρύθμιση Λογιστικού: μόνο όταν ο χώρος δεν έχει επαφή, με το
    // `org-structure` στο chunk — όχι στο σύγχρονο i18n της Ρύθμισης (σκέτο `next/dynamic`: χρέος εισδοχής 333 > 332).
    'src/components/settings/company/self-contact/self-contact-surfaces.tsx',
    // ADR-954 — τα μητρώα διαδρομών ΑΝΑ ΤΟΜΕΑ (feature modules): η σελίδα εισάγει μόνο το μητρώο του τομέα της,
    // ώστε η μεταγλώττισή της να μη φτάνει σε άλλους τομείς (το κοινό `LazyRoutes` έφερνε ΟΛΗ την εφαρμογή).
    'src/components/building-management/building-routes.tsx',
    'src/components/contacts/contact-routes.tsx',
    'src/components/properties/property-routes.tsx',
    'src/components/crm/crm-routes.tsx',
    'src/components/obligations/obligation-routes.tsx',
    'src/utils/routes/dxf-viewer-routes.tsx',
    // ADR-954 §4 — οι υπόλοιποι 13 τομείς: το κοινό `lazyRoutes.tsx` / `lazyRoutesAdr294.tsx` διαγράφηκε. Κάθε σελίδα
    // που το εισήγαγε κουβαλούσε `import()` προς ΟΛΕΣ τις σελίδες — στη 15.5 ο dev τις μεταγλώττιζε όλες (§5.2).
    'src/subapps/accounting/accounting-routes.tsx',
    'src/components/reports/report-routes.tsx',
    'src/components/sales/sales-routes.tsx',
    'src/components/spaces/space-routes.tsx',
    'src/components/procurement/procurement-routes.tsx',
    'src/components/account/account-routes.tsx',
    'src/components/admin/admin-routes.tsx',
    'src/components/settings/settings-routes.tsx',
    'src/components/shared/pages/shared-link-routes.tsx',
    'src/components/projects/project-routes.tsx',
    'src/components/file-manager/file-manager-routes.tsx',
    'src/components/navigation/navigation-routes.tsx',
    // ADR-954 §2 — ο θεατής κατόψεων (DXF/BIM/3Δ μόνο-ανάγνωσης): φορτώνει μόνο όταν ανοίξει καρτέλα κάτοψης, με τα
    // κείμενά του στο chunk. Στατικά έφερνε 2.540 αρχεία `dxf-viewer` σε κάθε σελίδα ακινήτων/κτιρίων/έργων.
    'src/components/shared/files/media/floorplan-gallery-surfaces.tsx',
  ],

  /**
   * ADR-744 §27 — η **κλειστή απογραφή** των ζευγών `(διαδρομή, namespace που φορτώνει
   * ΜΟΝΟ στο mount)`: `{ '<Κλειδί>': ['<namespace>', …] }`. Ό,τι είναι ήδη στην εκκίνηση
   * (ολόκληρο στο κέλυφος ∪ `CRITICAL_NAMESPACES`) δεν δηλώνεται — δεν κοστίζει λήψη.
   *
   * ⛔ Ταυτότητα, **ποτέ bytes** (§23.2). Η ακριβή αναμονή θεραπεύεται με διαχωρισμό
   * κώδικα· η λίστα στενεύει μόνη της.
   */
  lazyRouteMountNamespaces: {},

  /**
   * ADR-744 §27 — η γραπτή απάντηση σε κάθε `useTranslation(<prop>)` μέσα σε κλειστότητα
   * τεμπέλικης διαδρομής: `{ '<αρχείο>': { namespaces, reason } }`. Χωρίς εγγραφή ο
   * generator **αρνείται**· εγγραφή χωρίς αδιαφανή κλήση πια είναι **νεκρή** και μπλοκάρει.
   * ⚠️ ΟΧΙ το `dynamicKeyPolicy`: εκείνο απαντά «ποια ΚΛΕΙΔΙΑ, για το ΚΕΛΥΦΟΣ» — κρίση
   * που έγινε για άλλο ερώτημα δεν δανείζεται.
   */
  lazyRouteOpaqueNamespaces: {},

  /** ADR-744 §27 — η σφράγιση του πλήθους των ζευγών· **μόνο συρρικνώνεται**. */
  lazyRouteMountSeal: { count: 0, at: '1970-01-01', why: 'αδήλωτο — ο generator δεν έχει τρέξει ποτέ με απογραφή τεμπέλικων διαδρομών' },

  /**
   * ADR-280 §11.8 Β4.2 · ADR-279 §9 — το **χρέος εισδοχής**: `{ '<ρίζα> ⟵ <όριο|(στατική)>': ['<ns>', …] }`.
   * Κάθε τριάδα είναι namespace εκτός εκκίνησης που ονομάζεται σε κάτι που μοντάρεται ΧΩΡΙΣ αλλαγή διαδρομής
   * και που η ρίζα δεν περιμένει ⇒ ωμό καρέ. Ίδια μηχανή απογραφής με το `lazyRouteMountNamespaces`.
   * ⛔ Μόνο συρρικνώνεται· νέα τριάδα ⇒ εγγραφή μητρώου/επιφάνειας (`defineLazyRoutes`/`defineLazySurfaces`).
   */
  lazyAdmissionDebt: {},

  /** ADR-280 §11.8 Β4.2 — η σφράγιση του πλήθους των τριάδων χρέους εισδοχής· **μόνο συρρικνώνεται**. */
  lazyAdmissionSeal: { count: 0, at: '1970-01-01', why: 'αδήλωτο — ο generator δεν έχει τρέξει ποτέ με κανόνα εισδοχής' },
});

/**
 * ADR-924 — το μητρώο διαβάζεται από την **είσοδο της πύλης**, όχι με ωμό `fs`: σε εκτέλεση `--index` η είσοδος
 * είναι η όψη του commit, άρα ξένη αστάδιοποίητη αλλαγή στο `.i18n-shell-slice.json` δεν κρίνει (ούτε μπλοκάρει)
 * commit που δεν την περιέχει. Αρχείο που λείπει από την όψη ⇒ `{}` (οι προεπιλογές), όπως πάντα.
 */
function readJsonIfPresent(input) {
  const text = input.read(CONFIG_FILE);
  if (text === null) return {};
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${CONFIG_FILE} is not valid JSON: ${error.message}`);
  }
}

/** Rejects an unknown top-level field rather than ignoring it — a typo'd key must not read as "no policy". */
function assertKnownFields(raw) {
  const unknown = Object.keys(raw).filter(key => !(key in DEFAULTS) && !key.startsWith('$'));
  if (unknown.length > 0) {
    throw new Error(`${CONFIG_FILE}: unknown field(s) ${unknown.join(', ')}`);
  }
}

/**
 * @param {string} projectRoot
 * @param {{read: (file: string) => ?string}} [input] η είσοδος της πύλης· προεπιλογή ο δίσκος της ρίζας (σουίτες,
 *   `npm run`, στιγμιότυπο ευρετηρίου). Ο καλών που κρίνει commit (`--index`) περνά είσοδο όψης commit.
 */
function loadConfig(projectRoot, input = openGateInput({ root: projectRoot })) {
  const raw = readJsonIfPresent(input);
  assertKnownFields(raw);
  const config = { ...DEFAULTS, ...raw };
  // ⚠️ ADR-777 §8.38 — το σχήμα του μητρώου κρίνεται ΕΔΩ, στη φόρτωση, ώστε ΚΑΘΕ
  // καταναλωτής (generator · CHECK 3.34 · tests) να παίρνει την ίδια άρνηση. Μια
  // δήλωση-συμβολοσειρά («~1,6 KB») δεν είναι προϋπολογισμός· βλ. ledger.js.
  for (const [namespace, value] of Object.entries(config.guaranteedNamespaces)) {
    parseDeclaration(namespace, value);
  }
  // ⚠️ ADR-777 §8.43 — ΤΟ ΙΔΙΟ ΓΙΑ ΤΟΝ ΑΔΕΛΦΟ. Το `routeSlices` δήλωνε μόνο `reason` ενώ
  // ο μηχανισμός του είναι ΑΦΑΙΡΕΣΗ: ένα slice που ξεπερνά το κέλυφος δεν είναι σελίδα,
  // είναι δεύτερο κέλυφος. Μετρημένο: το `/properties/[id]` θα ήταν 145,2% του κελύφους.
  // 🔴 ADR-744 §20 — ΚΑΙ ΤΟ ΣΧΗΜΑ ΤΟΥ ΑΛΛΑΞΕ: δηλώνεται ΜΕΤΡΗΣΗ (`sealed`) με αλυσίδα
  // αιτιολογίας (`history`) που ΚΛΕΙΝΕΙ αριθμητικά· το ταβάνι ΥΠΟΛΟΓΙΖΕΤΑΙ. Ένα σκέτο
  // `budget` απορρίπτεται ΕΔΩ, στη φόρτωση, ώστε καμία διαδρομή κώδικα να μη δει ποτέ
  // τα δύο σχήματα ταυτόχρονα — δύο σχήματα είναι δύο λίστες που αποκλίνουν.
  for (const [page, value] of Object.entries(config.routeSlices)) {
    parseRouteDeclaration(page, value);
  }
  // 🔴 ADR-744 §23 — ΚΑΙ ΤΟ ΤΡΙΤΟ ΚΑΤΑΣΤΙΧΟ, ΓΙΑ ΤΟΝ ΙΔΙΟ ΛΟΓΟ: η άρνηση ζει στη
  // ΦΟΡΤΩΣΗ, ώστε generator · CHECK 3.34 · tests να δουν την ΙΔΙΑ. Μια δήλωση χωρίς
  // `dragger` δεν διαψεύδεται ποτέ — είναι το «~1,6 KB» με άλλο ρούχο.
  for (const [namespace, value] of Object.entries(config.shellNamespaces)) {
    parseShellDeclaration(namespace, value);
  }
  parseSeal(config.shellNamespacesSeal);
  // ADR-744 §27 — και το τέταρτο κατάστιχο, στο ίδιο σημείο για τον ίδιο λόγο.
  parseMountLedger(config.lazyRouteMountNamespaces);
  parseOpaqueLedger(config.lazyRouteOpaqueNamespaces);
  parseSeal(config.lazyRouteMountSeal, LAZY_MOUNT_SEAL);
  // ADR-280 §11.8 Β4.2 — το πέμπτο κατάστιχο, ίδιο σημείο, ίδιος λόγος, ΙΔΙΟΙ κριτές.
  parseMountLedger(config.lazyAdmissionDebt, 'lazyAdmissionDebt');
  parseSeal(config.lazyAdmissionSeal, 'lazyAdmissionSeal');
  return config;
}

/** `{ns: 'x', key: 'a.b'}` from either `'x:a.b'` or a bare `'a.b'` (which means "every namespace the file declares"). */
function parsePolicyEntry(entry) {
  const cut = entry.indexOf(':');
  return cut === -1 ? { ns: null, key: entry } : { ns: entry.slice(0, cut), key: entry.slice(cut + 1) };
}

/**
 * The policy for one shell file, normalized. A file with unresolved dynamic
 * calls and no entry here yields `null`, which the generator treats as fatal.
 */
function policyFor(config, relFile) {
  const entry = config.dynamicKeyPolicy[relFile];
  if (!entry) return null;
  return {
    wholeNamespaces: entry.wholeNamespaces || [],
    prefixes: (entry.prefixes || []).map(parsePolicyEntry),
    keys: (entry.keys || []).map(parsePolicyEntry),
    reason: entry.reason || '',
  };
}

module.exports = { CONFIG_FILE, DEFAULTS, loadConfig, parsePolicyEntry, policyFor, assertKnownFields };
