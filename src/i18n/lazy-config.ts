import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import { createModuleLogger } from '@/lib/telemetry';
import { getNamespaceLoader, type TranslationData } from './namespace-loaders';
import { getFailedBundles, isBundleComplete, recordLoaderFailure, recordLoaderInstall } from './bundle-registry';
import {
  NAMESPACE_RETRY_POLICY,
  armBundleRecovery,
  importWithRetry,
  singleFlight,
  type RecoveryHost,
} from './namespace-load';

const logger = createModuleLogger('i18n-lazy-config');

/**
 * Lazy-loading i18n configuration
 * Loads translation files on demand for better performance
 */

// Available languages
//
// ⚠️ ADR-777 §8.29: το λεξιλόγιο **μετακόμισε** στο `./languages` και επανεξάγεται
// από εδώ ώστε οι υπάρχοντες καταναλωτές να μην αλλάξουν. Ο λόγος δεν είναι
// καθαριότητα: αυτό το αρχείο εκτελεί `import i18n from 'i18next'` στην κορυφή,
// άρα ο διακομιστής (cron, χωρίς browser) **δεν μπορούσε** να ρωτήσει «ποιες
// γλώσσες υπάρχουν;» — και θα ξανάγραφε τη λίστα. Δύο χειρόγραφες λίστες που
// κανείς δεν συγκρίνει είναι το σχήμα που απέκλινε κατά 63 στο CHECK 3.34.
export {
  SUPPORTED_LANGUAGES,
  DEFAULT_LANGUAGE,
  HUMAN_LANGUAGES,
  PSEUDO_LANGUAGE,
  isHumanLanguage,
  resolveHumanLanguage,
  type Language,
  type HumanLanguage,
} from './languages';

import { DEFAULT_LANGUAGE, type Language } from './languages';

// Available namespaces
export const SUPPORTED_NAMESPACES = [
  'common',
  'common-actions',
  'common-navigation',
  'common-status',
  'common-validation',
  'common-empty-states',
  'filters',   // 🏢 ENTERPRISE: Generic filter labels (domain separation - ADR-032)
  'dxf-viewer',
  'geo-canvas', // Added geo-canvas namespace
  'forms',
  'toasts',
  'errors',
  'properties',
  'properties-detail',
  'properties-enums',
  'properties-viewer',
  'search-results',   // ADR-777 A3 — δημοσια οθονη 2 (χαρτης + λιστα)
  'search-filters',   // ADR-777 8.51 — ta xeiristiria tou «ti psaxno;» (grammi 4 + panel 6 omadon)
  'search-focus',     // ADR-777 — i ESTIASI panw sta apotelesmata («pigaine ekei», «des to»), oxi ta idia ta apotelesmata
  'search-region',    // ADR-883 — to orio dioikitikis periochis ston charti (ektos proypologismou tou search-results, ADR-744)
  'area-market',      // ADR-890 F1 — i dimosia selida /area/[id] (zitoumenes times ana dimo / D.E.)
  'market-contracts', // ADR-889 F2 — times symvolaion (MAMA): selida periochis KAI selida angelias
  'conveyance',       // ADR-901 F1 — i ypothesi metavivasis: katalogos dikaiologitikon (karteli Poliseis)
  'objective-value',  // ADR-898 F2 — o dimosios ypologistis antikeimenikis axias /ergaleia/antikeimeniki-axia
  'price-map',        // ADR-890 §14 — o chartis timon €/t.m. stin anazitisi; fortonetai MONO otan anoixei i strosi (next/dynamic)
  'listing-detail',   // ADR-842 F3 — dimosia othoni 3, MONO ta stoixeia tou akinitou
  'model-freshness',  // ADR-845 O-25 — «isxyei akoma to dimosievmeno 3D;» (mono o katoxos)
  'short-stay',       // ADR-835 F3 — o xronos stin anazitisi (vraxyxronia diamoni)
  'admin-member-exit', // ADR-892 — oi dialogoi afairesis/pafsis/epanaforas melous; DIKO tous, gia na min fouskwnei to 'admin' (eggyimeno, CHECK 3.34)
  'landing-heroes-admin', // ADR-881 — to ergaleio eikonwn irwa tou parochou; DIKO tou, gia na min fortwnetai sto shell (to 'admin' einai eggyimeno)
  'stay-landing',     // ADR-777 8.82 — i aktina /stay (iroas); DIKO tis, gia na min fortwnei to /search/results
  'property-market',  // ADR-777 8.38 — ζητηση + προσφορα + εντολη (ο,τι συντασσει ο ανθρωπος)
  'public-catalog',   // ADR-923 5.13 S4 — i dimosia vitrina promitheyti (/suppliers)
  'network-messaging', // ADR-867 B7 — minymata anamesa se synergates (nima · poioi diavazoun · apousia · omada)
  'crm',
  'navigation',
  'auth',
  'dashboard',
  'projects',
  'obligations', // ?? Obligations module (obligations/new, live preview, PDF export)
  'toolbars',
  'compositions',
  'tasks',
  'users',
  'building',
  'contacts',
  'communications',
  'landing',
  'telegram',  // Telegram bot templates - PR1 centralization
  'files',     // File storage display names (ADR-031)
  'storage',   // 🏢 Storage management module
  'common-spaces', // 🏛️ Κοινόχρηστοι χώροι κτιρίου — σελίδα + καρτέλα κτιρίου + λεξιλόγιο (ADR-931)
  'parking',   // 🏢 Parking management module - added 2026-01-24
  'admin',     // 🏢 Admin tools (units, claims repair)
  'tool-hints', // 🏢 DXF Viewer: Step-by-step tool hints (ADR-082)
  'accounting', // 🏢 Accounting subapp (invoices, journal, VAT, tax, assets, documents)
  'accounting-tax-offices', // 🏢 ΔΟΥ names + regions (DoyPicker component)
  'accounting-vat-exemptions', // 🏢 Αιτίες εξαίρεσης ΦΠΑ myDATA §8.3 (ADR-ACC-003)
  'accounting-public-payment', // 🏢 Δημόσια σελίδα πληρωμής τιμολογίου — ανώνυμος πελάτης (ADR-ACC-018 §16)
  'banking',    // 🏢 Banking module — bank accounts, IBAN, selectors (ADR-172)
  'addresses',  // 🏢 Shared address system — forms, cards, maps (ADR-172)
  'payments',   // 🏢 Payment plans, installments, loans, cheques, reports (ADR-234)
  'attendance', // 🏢 Worker attendance check-in/out (ADR-170)
  'legal',      // 🏢 Legal pages — privacy policy, terms, data deletion
  'legality',   // ADR-838 A17 — nomimotita os klimaka me proelefsi (orizontia)
  'document-registry', // ADR-915 F4g — mitroo lixeon eggrafon (/document-expiry)
  'catalog',    // ADR-923 F1g — katalogos proionton (PIM): idiotites, oikogeneies, kategories, monades
  'catalog-import', // ADR-923 F4 — eisagogi katalogou (Excel/CSV/PDF), mono stin othoni tis
  'reports',    // 🏢 Enterprise Reports System (ADR-265)
  'report-builder',         // 🏢 Dynamic Report Builder UI (ADR-268)
  'report-builder-domains', // 🏢 Report Builder domain/field labels (ADR-268)
  'cash-flow',              // 🏢 Cash Flow Forecast (ADR-268 Phase 8)
  'procurement',            // 🏢 Procurement / Purchase Orders
  'subcontract-document',   // 🏢 Subcontract document texts, in the DOCUMENT's language (ADR-928 §5.17)
  'saved-reports',          // 🏢 Saved Reports management
  'building-storage',       // 🏢 Building storage/parking/spaces (split from building — ADR-280)
  'building-address',       // 🏢 Building address/associations/photos (split from building — ADR-280)
  'building-filters',       // 🏢 Building filters (split from building — ADR-280)
  'building-timeline',      // 🏢 Building timeline/analytics (split from building — ADR-280)
  'building-tabs',          // 🏢 Building tab content (split from building — ADR-280)
  'buildingCode',           // 🏢 Building Code Module — ΝΟΚ Phase 2 (ADR-186)
  'surveyRecord',           // 📐 Survey Record card — ADR-759 Φ2
  'terrain-survey',         // ⛰️ Εισαγωγή τοπογραφικού: στήλες/μονάδες (viewer + αγγελία), αρνήσεις, δήλωση Δ2 — ADR-920 Β4.9
  'common-sales',           // 🏢 Sales/e-commerce domain (split from common — ADR-280)
  'common-account',         // 🏢 User account/2FA (split from common — ADR-280)
  'common-audit',           // 🏢 Ετικέτες πεδίων ιστορικού (split from common — ADR-810)
  'common-photos',          // 🏢 Photo management (split from common — ADR-280)
  'common-shared',          // 🏢 Shared UI: toolbar, filters, contacts, sharing (split from common — ADR-280)
  'dxf-viewer-shell',       // 🏢 DXF viewer chrome/toolbar (split from dxf-viewer — ADR-280)
  'dxf-schedule',           // 🏢 BIM schedule column headers + entity type labels (ADR-363 §6)
  'dxf-viewer-panels',      // 🏢 DXF viewer panels/layers (split from dxf-viewer — ADR-280)
  'dxf-viewer-settings',    // 🏢 DXF viewer settings (split from dxf-viewer — ADR-280)
  'dxf-viewer-wizard',      // 🏢 DXF viewer wizard/import (split from dxf-viewer — ADR-280)
  'dxf-viewer-guides',      // 🏢 DXF viewer guides/AI assistant (split from dxf-viewer — ADR-280)
  'contacts-core',          // 🏢 Contacts core UI (split from contacts — ADR-280)
  'contacts-form',          // 🏢 Contacts form/validation (split from contacts — ADR-280)
  'contacts-relationships', // 🏢 Contacts relationships/personas (split from contacts — ADR-280)
  'contacts-banking',       // 🏢 Contacts banking tab (split from contacts — ADR-280)
  'contacts-lifecycle',     // 🏢 Contacts trash/identity impact (split from contacts — ADR-280)
  'projects-data',          // 🏢 Projects data tabs (split from projects — ADR-280)
  'projects-ika',           // 🏢 Projects IKA labor compliance (split from projects — ADR-280)
  'payments-loans',         // 🏢 Loan tracking/cheques (split from payments — ADR-280)
  'payments-cost-calc',     // 🏢 Construction cost calculator (split from payments — ADR-280)
  'geo-canvas-drawing',     // 🏢 Geo-canvas drawing interfaces (split from geo-canvas — ADR-280)
  'crm-inbox',              // 🏢 CRM calendar/inbox (split from crm — ADR-280)
  'accounting-setup',       // 🏢 Accounting setup/reconciliation (split from accounting — ADR-280)
  'files-media',            // 🏢 Files floorplan/media/capture (split from files — ADR-280)
  'floorplan-overlays',     // 🏢 Multi-kind overlay roles + geometry labels (ADR-340 Phase 9)
  'floors',                 // 🏢 Floor/level labels — ONE formatter for every FloorRef (ADR-903)
  'uom',                    // 🏢 Units of measure — ONE vocabulary (UN/ECE Rec 20) for BOQ/materials/PO/RFQ (ADR-923 §5.11 «3γ» Α10)
  'navigation-entities',    // 🏢 Navigation entities/filters (split from navigation — ADR-280)
  'hierarchy-navigator',    // 🏢 Ιεραρχικός πλοηγητής /navigation (split from navigation — ADR-744 §26)
  'reports-extended',       // 🏢 Reports CRM/spaces (split from reports — ADR-280)
  'trash',                  // 🗑️ Centralized trash/soft-delete strings (ADR-281)
  'showcase',               // 🏢 Property showcase public page (ADR-312)
  'org-structure',          // 🏢 Tenant organisation structure / departments / routing (ADR-326)
  'quotes',                 // 🏢 Quotes & RFQ management (ADR-327)
  'vendor-portal',          // 🏢 Public vendor portal (ADR-327 §7)
  'document-request',       // ✉️ Σύνδεσμος ανάθεσης έκδοσης χωρίς λογαριασμό (ADR-915 §28)
  'onboarding',             // 🏢 New tenant onboarding wizard (ADR-326 Phase 8)
  'settings',               // 🏢 App settings pages (shortcuts, etc.)
  'textToolbar',            // 🏢 DXF text toolbar / Properties panel (ADR-344)
  'textFindReplace',        // 🏢 DXF text Find & Replace dialog (ADR-344 Phase 9)
  // 🔴 ADR-752 — τα έξι από κάτω είχαν αρχεία locale (el + en) και καταναλωτές, αλλά ΚΑΝΕΝΑ
  // loader: το `loadTranslations` έπεφτε στο `default: null` και κατέγραφε **άδειο** bundle,
  // οπότε κάθε κλειδί με πρόθεμα ns ζωγραφιζόταν ωμό ενώ η μετάφραση υπήρχε στον δίσκο.
  // ⚠️ ΜΗΝ γράψεις παράδειγμα κλειδιού σε μονά εισαγωγικά εδώ μέσα: το `parseConstArray` του
  // `validate-i18n-config.js` είναι regex πάνω στο μπλοκ και θα το μετρήσει ως namespace.
  // Δεν το έπιασε το CHECK 3.8 (ρωτά «υπάρχει το κλειδί;» — υπήρχε), ούτε το 3.33 (ρωτά «είναι
  // φρέσκοι οι τύποι;» — ήταν). Το ερώτημα «φορτώνεται το namespace;» είναι πλέον το CHECK 3.36.
  'textTemplates',          // 🏢 DXF text templates + placeholder labels (ADR-344 Phase 7.C)
  'textSpell',              // 🏢 DXF spell-check / custom dictionary UI (ADR-344)
  'textFonts',              // 🏢 DXF font manager / missing-font banner (ADR-344)
  'textDraft',              // 🏢 DXF text draft recovery banner (ADR-344)
  'textAi',                 // 🏢 DXF text AI assistant panel (ADR-344)
  'dxf-viewer-dimensions',  // 🏢 DXF dimension panel/ribbon/units (ADR-362)
  'bim3d',                  // 🏢 BIM 3D Viewer (ADR-366)
  'bim-3d-aria',            // 🏢 BIM 3D ARIA entity descriptions (ADR-366 Phase 8.1)
  'bim-materials',          // 🏢 BIM Material Library editor UI (ADR-363 Phase 6.5)
  'iso19650',               // 🏢 ISO 19650 metadata labels — discipline/series/CDE/suitability (ADR-373 Phase 2)
  'spatial-tour',           // 🏢 Χωρική περιήγηση 360° — πρόσκληση/ανέβασμα φωτογράφου (ADR-884 Κ3α), ΕΚΤΟΣ δημόσιου κελύφους
  'video-studio',           // 🎬 Στούντιο βίντεο οντοτήτων — Reel εταιρείας (ADR-956 Δ58), μόνο με το άνοιγμα του παραθύρου
] as const;
export type Namespace = typeof SUPPORTED_NAMESPACES[number];

/**
 * ADR-280 §11.8 — **ο ΕΝΑΣ** φρουρός `string → Namespace`, δίπλα στην αυθεντία του.
 *
 * Όσοι παίρνουν ονόματα από **δεδομένα** (το μητρώο εγκατεστημένων bundles, τον παραγόμενο χάρτη
 * τεμπέλικων διαδρομών) τα στενεύουν εδώ, αντί για `as Namespace[]` μετά από τοπικό `Set`.
 * ⚠️ `function`, όχι `const` σε module scope: διαβάζει το `SUPPORTED_NAMESPACES` τη στιγμή της κλήσης.
 */
export function isSupportedNamespace(value: string): value is Namespace {
  return (SUPPORTED_NAMESPACES as readonly string[]).includes(value);
}

// Cache for loaded translations
const translationCache = new Map<string, TranslationData>();

/**
 * Dynamic translation loader — delegates to namespace-loaders.ts for webpack-compatible imports
 */
async function loadTranslations(language: Language, namespace: Namespace, forceReload = false): Promise<TranslationData> {
  const cacheKey = `${language}:${namespace}`;

  if (!forceReload && translationCache.has(cacheKey)) {
    return translationCache.get(cacheKey) as TranslationData;
  }

  const loader = getNamespaceLoader(language, namespace);

  if (!loader) {
    if (language !== 'el') {
      return loadTranslations('el', namespace, forceReload);
    }
    logger.warn(`Namespace ${namespace} not found for language ${language}`);
    return {};
  }

  // 🔴 ADR-744 §25 — εδώ ένα `catch` επέστρεφε `{}`: η αποτυχία του chunk γινόταν
  // «κενό bundle», ο hook «φορτώθηκε», και τα ωμά κλειδιά έμεναν για πάντα.
  // Τώρα: επανάληψη με αναμονή, και αν εξαντληθεί, το σφάλμα ΑΝΕΒΑΙΝΕΙ.
  try {
    const translations = await importWithRetry(loader);
    const data = translations.default || translations;
    if (!forceReload) {
      translationCache.set(cacheKey, data as TranslationData);
    }
    return data as TranslationData;
  } catch (error) {
    if (language !== 'el') {
      logger.warn(`Failed to load translations for ${language}:${namespace}, falling back to el`, { error });
      return loadTranslations('el', namespace, forceReload);
    }
    throw error;
  }
}


/**
 * Load namespace on demand.
 *
 * 🔴 ADR-744 §11 — ΤΟ `hasResourceBundle` ΔΕΝ ΞΑΝΑΜΠΑΙΝΕΙ ΕΔΩ. ΠΟΤΕ.
 *
 * Εδώ έγραφε `if (!forceReload && i18n.hasResourceBundle(lng, ns)) return;`.
 * Αυτό ρωτά **«υπάρχει κάτι;»** ενώ η απόφαση απαιτεί **«υπάρχει ΟΛΟ;»**. Όσο ο
 * σύγχρονος bootstrap έγραφε ολόκληρα namespaces οι δύο ερωτήσεις ταυτίζονταν·
 * από το ADR-744 το shell slice γράφει **επτά** namespaces κομμένα σε επίπεδο
 * κλειδιού, οπότε ο έλεγχος γύριζε `true` **ακριβώς** για τα bundles που ήταν
 * ελλιπή, και το πλήρες locale δεν φορτωνόταν ΠΟΤΕ.
 *
 * Μετρημένο 2026-08-07: `projects` = **1 από 49** top-level κλειδιά στο boot·
 * το `/projects` ζωγράφιζε ωμό `page.loadingMessage` ενώ η μετάφραση υπήρχε.
 * Στο dev το φαινόμενο ήταν παροδικό (το `useTranslation` περνά `forceReload`
 * και τελικά το φόρτωνε)· στην **παραγωγή** ήταν μόνιμο.
 *
 * Το `translationCache` ΔΕΝ είναι υποκατάστατο: το κλειδί του είναι η γλώσσα που
 * **διαβάστηκε**, όχι αυτή που **γράφτηκε** — στο fallback μονοπάτι (γραμμή 153)
 * γράφει `el:ns` ενώ το bundle μπαίνει σε `en:ns`.
 */
export function loadNamespace(namespace: Namespace, language?: Language, forceReload = false): Promise<void> {
  // 🧹 ADR-777 §8.29: ήταν σκέτο `'el'` — δεύτερη προεπιλογή δίπλα στο
  // `DEFAULT_LANGUAGE`, ελεύθερη να αποκλίνει από αυτό χωρίς να το μάθει κανείς.
  const currentLanguage = (language || i18n.language || DEFAULT_LANGUAGE) as Language;

  if (!forceReload && isBundleComplete(currentLanguage, namespace)) {
    return Promise.resolve();
  }

  // 🔴 ADR-744 §25 — μία φόρτωση ανά `γλώσσα:ns`. Μια φόρτωση που ήδη τρέχει
  // ικανοποιεί και το `forceReload` (είναι κι αυτή φρέσκια).
  return singleFlight(`${currentLanguage}:${namespace}`, () =>
    installNamespace(namespace, currentLanguage, forceReload),
  );
}

/**
 * Φορτώνει και εγκαθιστά ένα namespace. **Δεν απορρίπτει ποτέ**: οι καλούντες
 * (boot preload, route factory, αλλαγή γλώσσας) το βάζουν σε `Promise.all`, όπου
 * ένα locale που λείπει δεν πρέπει να ρίχνει τη διαδρομή. Η αποτυχία δηλώνεται
 * στο μητρώο (`failed`) — εκεί την ακούν ο hook και η ανάκτηση.
 */
async function installNamespace(namespace: Namespace, language: Language, forceReload: boolean): Promise<void> {
  let translations: TranslationData;
  try {
    translations = await loadTranslations(language, namespace, forceReload);
  } catch (error) {
    recordLoaderFailure(language, namespace);
    logger.error(
      `i18n: namespace ${language}:${namespace} failed after ${NAMESPACE_RETRY_POLICY.attempts} attempts — `
        + 'its keys stay raw until recovery (online / tab visible). In Turbopack dev a failed chunk '
        + 'stays cached until reload (ADR-744 §25).',
      { error },
    );
    armBundleRecovery(browserRecoveryHost(), recoverFailedNamespaces);
    return;
  }

  i18n.addResourceBundle(language, namespace, translations, true, true);

  // Άδειο bundle = namespace χωρίς αρχείο (βλ. loadTranslations). Δεν είναι
  // πληρότητα, και το να σημειωθεί ως `complete` θα έκλεινε τη μοναδική πόρτα
  // επανάληψης.
  if (Object.keys(translations).length > 0) {
    recordLoaderInstall(language, namespace);
  }
}

/** Ξαναζητά κάθε `failed` bundle — ο `recover` της ανάκτησης (ADR-744 §25). */
function recoverFailedNamespaces(): void {
  for (const { language, namespace } of getFailedBundles()) {
    void loadNamespace(namespace as Namespace, language as Language, true);
  }
}

/** Ο browser ως `RecoveryHost`· στον server (χωρίς `window`) η ανάκτηση δεν οπλίζεται. */
function browserRecoveryHost(): RecoveryHost {
  if (typeof window === 'undefined') {
    return { addEventListener: () => undefined, isVisible: () => false };
  }
  return {
    addEventListener: (type, listener) => {
      const target = type === 'visibilitychange' ? document : window;
      target.addEventListener(type, listener);
    },
    isVisible: () => document.visibilityState === 'visible',
  };
}

/**
 * 🏢 SSoT — namespaces loaded eagerly at app boot (SAP/Salesforce pattern).
 *
 * ⚠️ THIS IS THE ONLY LIST. `config.ts` (boot preload) and
 * {@link preloadCriticalNamespaces} (language switch) both read it. Until
 * 2026-07-25 the two kept **separate** literal arrays which had silently
 * diverged by 5 entries — `admin`/`procurement`/`settings` were missing from
 * the language-switch path, so those surfaces fell back to raw keys after a
 * language change. Never reintroduce a second array. (ADR-547 Boy-Scout flag.)
 *
 * ## Admission rule (ADR-279 §9 — raw keys must never reach the user)
 *
 * A namespace belongs here when its strings can appear inside a surface that is
 * **already mounted** — a tab, card, or dialog reached without a route change.
 * Those renders have no loading boundary, so a lazy fetch paints the raw key
 * (`locations.newAddress`) for one frame. Gating the render instead is
 * forbidden: `if (!isNamespaceReady) return …` trades the key flash for a blank
 * flash on every remount and is blocked by CHECK 3.25 (ADR-267/ADR-300).
 *
 * A namespace scoped to its own route stays lazy — route transitions carry
 * their own loading state, and eager-loading all 94 would defeat code
 * splitting.
 */
export const CRITICAL_NAMESPACES: readonly Namespace[] = [
  // Shared UI shell — every screen renders these
  'common',
  'common-sales',
  'common-account',
  'common-photos',
  'common-shared',
  'filters',
  'errors',
  'toasts',
  'auth',
  'forms',
  'navigation',
  'navigation-entities',
  'settings',
  'admin',
  'toolbars',           // ⬅️ 2026-07-25: ActionButtons/ToolbarButtons — shared UI primitives
  'trash',              // ⬅️ 2026-07-25: soft-delete dialogs on projects/storage/parking (ADR-281)

  // Buildings
  'building',
  'building-storage',
  'building-address',
  'building-filters',
  'building-timeline',
  'building-tabs',
  'buildingCode',
  'floors',             // ⬅️ ADR-903: η ΜΙΑ ετικέτα ορόφου — κάρτες/λίστες/πωλήσεις σε κάθε οθόνη (~0,6 KB)
  'uom',                // ⬅️ ADR-923 Α10: η ΜΙΑ ετικέτα μονάδας — γραμμές PO/BOQ/RFQ σε ήδη ανοιχτές καρτέλες (~1,3 KB)
  'showcase',           // ⬅️ 2026-07-25: BuildingDetailsHeader action + storage/parking details

  // Projects & obligations
  'projects',
  'projects-data',
  'projects-ika',
  'obligations',

  // Contacts
  'contacts',
  'contacts-core',
  'contacts-form',
  'contacts-relationships',
  'contacts-banking',
  'contacts-lifecycle',
  'communications',
  'banking',            // ⬅️ 2026-07-25: ContactBankingTab + sales payment dialogs

  // Properties & spaces
  'properties',
  'properties-detail',
  'properties-enums',
  'properties-viewer',
  'storage',
  'parking',
  'common-spaces',      // ⬅️ ADR-931: καρτέλα «Κοινόχρηστοι» του κτιρίου (χωρίς αλλαγή διαδρομής)
  'addresses',          // ⬅️ 2026-07-25: address cards/editor embedded in contacts, projects, buildings, POs

  // DXF viewer + BIM
  'dxf-viewer',
  'dxf-viewer-shell',
  'dxf-viewer-panels',
  'dxf-viewer-settings',
  'dxf-viewer-wizard',
  'dxf-viewer-guides',
  'dxf-schedule',       // 🏢 BIM schedule headers + entity labels (ADR-363 §6)
  'tool-hints',         // 🏢 DXF step-by-step tool hints (ADR-082)
  'bim3d',
  'bim-3d-aria',
  'bim-materials',
  'textToolbar',
  'textFindReplace',
  'geo-canvas',
  'geo-canvas-drawing',

  // Files
  'files',
  'files-media',

  // Accounting & payments
  'accounting',
  'accounting-setup',
  'accounting-tax-offices',
  'accounting-vat-exemptions',
  'payments',
  'payments-loans',
  'payments-cost-calc',

  // CRM & reports
  'crm',
  'crm-inbox',
  'reports',
  'reports-extended',

  // Procurement
  'procurement',
  'quotes',             // ⬅️ 2026-07-25: ContactQuotesSection/RfqInvites — tabs inside the contact card
];

/**
 * Preload critical namespaces
 * 🏢 ENTERPRISE: These namespaces are loaded at app startup for instant availability
 */
export async function preloadCriticalNamespaces(language: Language = DEFAULT_LANGUAGE) {
  await Promise.all(
    CRITICAL_NAMESPACES.map(namespace => loadNamespace(namespace, language))
  );
}

/**
 * Change language with automatic namespace loading
 */
export async function changeLanguage(language: Language) {
  // Load critical namespaces for new language
  await preloadCriticalNamespaces(language);
  
  // Change language
  await i18n.changeLanguage(language);
  
  // console.log(`🌍 Language changed to: ${language}`);
}


export default i18n;

