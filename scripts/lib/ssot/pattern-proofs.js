/**
 * Golden fixtures for registry-golden-regex.test.js.
 *
 * For each sampled module in .ssot-registry.json:
 *   - shouldMatch: realistic code blob containing TRUE POSITIVES for every
 *     forbiddenPattern of that module. The ratchet regex must fire on at
 *     least one line per pattern.
 *   - shouldSkip: realistic code blob containing KNOWN FALSE-POSITIVE
 *     traps (imports of the SSoT, SSoT API usage, type-union literals,
 *     JSDoc-style comments, etc.). The ratchet regex must NOT fire.
 *
 * Sampling covers one representative per architectural tier:
 *   Core: firestore-collections, enterprise-id, domain-constants,
 *         addDoc-prohibition, intent-badge-utils
 *   Tier 1: tenant-company-id, soft-delete-config, gcs-buckets
 *   Tier 2: openai-provider
 *   Tier 3: intl-formatting, date-local, notification-events
 *   Tier 5: storage-path-construction, entity-creation-manual
 *
 * Pattern SSoT: the regexes live ONLY in .ssot-registry.json. Tests load
 * them from there — never hardcode a pattern in this file.
 */

'use strict';

module.exports = {
  // ADR-957 §3.4 — το έργο του viewer = το έργο του ΑΝΟΙΧΤΟΥ εγγράφου (`useActiveProjectScope`). Το `shouldMatch` είναι
  // αυτούσιες γραμμές από τα 8 σημεία που διάβαζαν τον ΔΙΑΛΟΓΟ επιλογής ως «τρέχον έργο». Οι παγίδες του `shouldSkip`
  // είναι οι ΝΟΜΙΜΕΣ μορφές: το hook, ο ίδιος ο provider/διάλογος, και άλλα πεδία της ιεραρχίας (κτήρια).
  'viewer-project-scope': {
    shouldMatch: `  const projectId = projectIdProp ?? hierarchy?.selectedProject?.id ?? null;
  const projectId = hierarchy?.selectedProject?.id ?? '';
  const titleBlockProjectId = useProjectHierarchyOptional()?.selectedProject?.id;`,
    shouldSkip: `import { useActiveProjectScope } from '../../systems/levels/hooks/useActiveProjectScope';
  const projectId = useActiveProjectScope().projectId ?? '';
        selectedProject: prev.selectedProject?.id === payload.projectId
    if (projectId) selectProject(projectId);
    const hierarchyBuildings = hierarchy?.selectedProject?.buildings ?? [];`,
  },
  // ADR-929 §6.9 #20 — ΕΝΑΣ union-find (`src/lib/algorithms/disjoint-sets.ts`). Το `shouldMatch` είναι αυτούσιες γραμμές
  // από τα 8 τοπικά αντίγραφα που καταργήθηκαν (θεμελιώσεις/MEP · κελιά φύλλου · τοίχοι · analytical · ανοίγματα).
  // Οι παγίδες του `shouldSkip` είναι οι ΝΟΜΙΜΕΣ μορφές: χρήση του SSoT, γονέας δέντρου BFS, `Array.find`.
  'disjoint-sets': {
    shouldMatch: `function find(parent: number[], i: number): number {
        parent[find(parent, j)] = find(parent, i);
export class NodeUnionFind {
  const uf = createUnionFind();
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  while (parent[root] !== root) root = parent[root];
    while (parent.get(root) !== root) root = parent.get(root)!;`,
    shouldSkip: `import { createDisjointSets, createKeyedDisjointSets } from '@/lib/algorithms/disjoint-sets';
const sets = createDisjointSets(pads.length);
if (padsShareFooting(pads[i], pads[j], clearanceCanvas)) sets.union(i, j);
const p = tree.parent[node]!;
const find = (slot: GuideBinding['slot']) => bindings.find((b) => b.slot === slot);
const parentId = node.parentId ?? root.id;`,
  },
  // ADR-899 §4.1 — ο πελάτης ΔΕΝ διαβάζει `record.downloadUrl` για να δείξει/ανοίξει/φέρει αρχείο: ρωτά τον ΕΝΑ
  // αναγνώστη εμφάνισης. Οι παγίδες του `shouldSkip` είναι οι ΝΟΜΙΜΕΣ μορφές: ανάθεση (γραφέας), δήλωση τύπου,
  // object shorthand, κλειδί i18n με το ίδιο όνομα, ο ίδιος ο αναγνώστης.
  'file-display-url': {
    shouldMatch: `img.src = currentFile.downloadUrl;
if (file?.downloadUrl) openRemoteUrlInNewTab(file.downloadUrl);
const ready = rows[0].downloadUrl === expected;`,
    shouldSkip: `record.downloadUrl = await getDownloadURL(ref);
interface Row { downloadUrl?: string }
const payload = { downloadUrl, displayName };
const label = t('inspector.downloadUrl');
const url = fileDisplayUrl(file);`,
  },
  // ADR-899 §3.7 — «διαστάσεις θεατή» (μετά τον EXIF) απαντά ΜΟΝΟ το `lib/images/image-dimensions`. Οι παγίδες του
  // `shouldSkip` είναι οι ΝΟΜΙΜΕΣ μορφές: ο προσανατολισμός ως δεδομένο, το «καμία στροφή», η ερώτηση στο SSoT.
  'image-dimensions': {
    shouldMatch: `const ROTATED = new Set([5, 6, 7, 8]);
const swapped = orientation >= 5 && orientation <= 8;
if (orientation > 4) [w, h] = [h, w];`,
    shouldSkip: `const { width, height, orientation } = await sharp(bytes).metadata();
if (orientation === 1) return source;
const oriented = orientedDimensions(width, height, orientation);
const widths = [320, 640, 1280, 2560];`,
  },
  // ADR-876 §5 — «ένας σύνδεσμος = ένα διαπιστευτήριο». Η συλλογή των διαπιστευτηρίων έχει ΕΝΑΝ
  // αναγνώστη/γραφέα (store) και ΕΝΑΝ κατασκευαστή· ο client δεν βάζει ΠΟΤΕ σύνδεσμο σε διαδρομή API.
  // Οι παγίδες του `shouldSkip` είναι οι ΝΟΜΙΜΕΣ χρήσεις: η σκέτη διαδρομή, το Bearer, η συλλογή προσκλήσεων.
  'vendor-portal': {
    shouldMatch: `const ref = collection(db, 'vendor_invites'); await addDoc(ref, invite);
await db.collection(COLLECTIONS.VENDOR_INVITE_CREDENTIALS).doc(id).set(credential);
await fetch(\`/api/vendor/quote/\${encodeURIComponent(token)}\`);`,
    shouldSkip: `await fetch('/api/vendor/quote', { headers: { Authorization: \`Bearer \${token}\` } });
await fetch(\`\${VENDOR_PORTAL_API}\${endpoint}\`, { method: 'POST' });
const snap = await db.collection(COLLECTIONS.VENDOR_INVITES).doc(inviteId).get();
await touchVendorCredential(credential.id, nowIso);`,
  },
  // ADR-860 §Ε3γ — ΕΝΑΣ native `beforeunload`. Οι πηγές δηλώνουν στο μητρώο, δεν κρεμούν δικό τους.
  'unsaved-work-guard': {
    shouldMatch: `window.addEventListener('beforeunload', handler);
window.addEventListener("beforeunload", (e) => { e.preventDefault(); });`,
    shouldSkip: `import { markUnsavedWork } from '@/lib/app-version/unsaved-work-registry';
markUnsavedWork('dirty-form-provider:r1');
window.addEventListener('pagehide', flush);
window.removeEventListener('beforeunload', handler);`,
  },
  // ADR-884 Φ0.12 — οι σύνδεσμοι κοινοποίησης ζουν ΜΟΝΟ στον διακομιστή. Κανείς πελάτης δεν
  // αγγίζει `shares`/`file_shares` (οι κανόνες είναι `if false`). Οι παγίδες του `shouldSkip`
  // είναι οι ΝΟΜΙΜΕΣ μορφές: Admin SDK (`adminDb.collection(...)`), η πρόσοψη, άσχετη συλλογή
  // με όμοιο όνομα (`SHARE_DISPATCHES`, `photo_shares`).
  'unified-sharing-service': {
    shouldMatch: `const q = query(collection(db, COLLECTIONS.SHARES), where('token', '==', token));
const legacy = collection(db, 'shares');
await updateDoc(doc(db, COLLECTIONS.SHARES, shareId), { accessCount: 0 });
const files = query(collection(db, COLLECTIONS.FILE_SHARES), where('token', '==', token));
await setDoc(doc(db, COLLECTIONS.FILE_SHARES, id), record);`,
    shouldSkip: `const snap = await adminDb.collection(COLLECTIONS.SHARES).where('tokenHash', '==', hash).get();
await UnifiedSharingService.createShare({ entityType: 'file', entityId });
const dispatches = collection(db, COLLECTIONS.SHARE_DISPATCHES);
const photos = collection(db, 'photo_shares');
import { COLLECTIONS } from '@/config/firestore-collections';`,
  },
  // ADR-871 §10.6 — ΕΝΑΣ κατάλογος της στήλης του γραφείου, ΜΙΑ μηχανή. Αντικατέστησε το
  // `smart-navigation-factory` + `config/navigation`: δεύτερη συνάρτηση που χτίζει τα μενού θα
  // ήταν δεύτερη αλήθεια για το «τι βλέπει ο χρήστης». Οι παγίδες του `shouldSkip` είναι οι
  // ΝΟΜΙΜΕΣ χρήσεις: κλήση, εισαγωγή, επανεξαγωγή, μη-εξαγόμενη τοπική βοηθητική.
  // ADR-929 Φ4 — ΜΙΑ γραμμική άλγεβρα (LDLᵀ + ελάχιστα τετράγωνα + data snooping). Οι παγίδες του `shouldSkip`
  // είναι οι ΝΟΜΙΜΕΣ χρήσεις: εισαγωγή, κλήση, επανεξαγωγή, συνάρτηση με παρόμοιο όνομα.
  'linear-algebra': {
    shouldMatch: `export function solveSymmetric(k: Matrix, f: Vector): SolveResult { return lu(k, f); }
function factorSymmetric(k: Matrix): Factorization { return fac(k); }
export function solveWeightedLeastSquares(obs, n) { return normal(obs, n); }
function adjustWithDataSnooping(obs, n, o) { return snoop(obs); }
const mdb = function minimalDetectableBias(sigma, r) { return sigma / Math.sqrt(r); };`,
    shouldSkip: `import { solveSymmetric, factorSymmetric } from '@/lib/linear-algebra/ldlt-solve';
const r = solveWeightedLeastSquares(obs, unknowns);
const a = adjustWithDataSnooping(obs, n, { critical: 3.29, minRedundancy: 1e-3 });
export { minimalDetectableBias } from '@/lib/linear-algebra/weighted-least-squares';
function solveSymmetricBand(k) { return k; }`,
  },
  'office-navigation': {
    shouldMatch: `export function getMainMenuItems(permissions: string[]) { return build(permissions); }
export function getSettingsMenuItems(p: string[]): MenuEntry[] { return []; }
export function resolveOfficeMenu(catalog, audience) { return catalog; }`,
    shouldSkip: `import { getMainMenuItems } from '@/config/office-navigation/resolve-office-navigation';
const items = getMainMenuItems(permissions, 'production');
export { getToolsMenuItems } from '@/config/office-navigation/resolve-office-navigation';
function getMainMenuItemsForTest() { return []; }`,
  },
  // ADR-871 §10.6 Υ13 — ΤΟ ΕΝΑ συμβόλαιο «στοιχείου μενού» (ήταν ΠΕΝΤΕ δηλώσεις). Τα ονόματα
  // των παλιών interfaces είναι απαγορευμένα αλλού· τα `NavItem`/`MenuItemProps`/το React
  // `SidebarMenuItem` είναι ΑΛΛΕΣ έννοιες και δεν πρέπει να πιάνονται.
  'menu-item-contract': {
    shouldMatch: `interface MenuItem { title: string; href: string }
export interface SmartNavigationItem { href: string; subItems?: SmartNavigationItem[] }
interface SubMenuItem { href: string }
interface NavigationConfigBase { href: string }`,
    shouldSkip: `import type { MenuLink, MenuGroup } from '@/types/sidebar';
interface NavItem { href: WorkspaceHref; labelKey: string }
interface SidebarMenuItemProps { item: MenuEntry }
interface MenuItemProps { label: string }
export function SidebarMenuItem() { return null; }`,
  },
  // ADR-857 Φ9 — «ΠΟΙΟΣ ΥΠΟΓΡΑΦΕΙ ΑΥΤΟ ΤΟ ΜΗΝΥΜΑ;» απαντιέται σε ΕΝΑ σημείο.
  //
  // 🔴 Η ΑΠΟΔΕΙΞΗ ΕΡΧΕΤΑΙ ΜΑΖΙ ΜΕ ΤΑ PATTERNS, ΣΤΗΝ ΙΔΙΑ ΔΕΣΜΕΥΣΗ — και ο λόγος είναι
  // μετρημένος, όχι τελετουργικός: τα επτά patterns εκτελέστηκαν πρώτα σε **σκέτη
  // `RegExp`** και βγήκαν «7/7 πιάνουν, 0 ψευδώς θετικά». Αυτό όμως είναι η **δική μου**
  // μηχανή — ακριβώς η διάκριση που κατέρρευσε στο ADR-749, όπου το golden test επικύρωνε
  // με `grep -E`, **διάλεκτο που κανείς δεν εκτελεί**. Εδώ κρίνει η μηχανή της πύλης.
  //
  // ⚠️ ΤΟ ΕΒΔΟΜΟ ΕΙΝΑΙ ΤΟ ΜΗ-ΠΡΟΦΑΝΕΣ: `${…} <${…}>` είναι η **χειρόγραφη σύνθεση** της
  // γραμμής `From:`. Μετρήθηκε ότι εμφανίζεται πλέον σε **ΕΝΑ** σημείο σε ολόκληρο το
  // `src/` — τη ρίζα. Κάθε άλλη είναι δεύτερη πηγή **ΚΑΙ** παρακάμπτει τον καθαρισμό
  // έγχυσης CRLF + τα εισαγωγικά του RFC 5322 §3.2.3 — και το `senderName` έρχεται από
  // **φόρμα χρήστη**. Οι παγίδες του `shouldSkip` είναι γι' αυτό γεμάτες interpolation
  // (`href="${url}"`, `${origin}/api/…`, `mailto:${addr}`) που **δεν** πρέπει να πιάνονται.
  'sender-identity': {
    shouldMatch: `// Scanner must catch ANY sender decision taken outside the root:
const name = process.env.FROM_NAME || 'Fallback Name';
const email = process.env.FROM_EMAIL ?? 'info@example.gr';
const mg = process.env.MAILGUN_FROM_EMAIL?.trim();
const domain = process.env.COMPANY_EMAIL_DOMAIN || 'example.gr';
const prefix = process.env.EMAIL_PREFIX || 'noreply';
const fallbackDomain = process.env.FALLBACK_EMAIL_DOMAIN || 'company.com';
const fromHeader = \`\${senderName} <\${fromEmail}>\`;`,
    shouldSkip: `// Scanner must pass SSoT import + usage, and NOT trip on lookalike interpolation:
import { resolveSenderHeader, resolveSenderIdentity } from '@/services/company/sender-identity';
const from = resolveSenderHeader(senderName);
const identity = resolveSenderIdentity({ name: tenantName, address: tenantAddress });
formData.append('from', job.from || resolveSenderHeader());
const link = \`<a href="\${portalUrl}">\${label}</a>\`;
const path = \`\${origin}/api/notifications/email/subscription\`;
const mailto = \`mailto:\${identity.address}\`;
const senderSource = identity.source === 'platform' ? 'fallback' : identity.source;`,
  },

  // ADR-876 §5.8 Σ22 — ΜΙΑ πόρτα εξόδου ανά πάροχο email. Οι παγίδες του `shouldSkip` είναι οι
  // ΝΟΜΙΜΕΣ χρήσεις: η κλήση της πόρτας, ο τύπος του αποτελέσματος, η λέξη «Mailgun» σε κείμενο/log.
  'email-egress': {
    shouldMatch: `const url = \`https://api.eu.mailgun.net/v3/\${domain}/messages\`;
const region = 'api.mailgun.net';
import { Resend } from 'resend';
const { Resend: R } = await import('resend');
const client = new Resend(apiKey);`,
    shouldSkip: `import { mailgunSendMessage } from '@/server/comms/egress/mailgun-transport';
import { resendSendMessage } from '@/server/comms/egress/resend-transport';
const result = await mailgunSendMessage({ to, subject, text });
logger.info('Email sent via Mailgun', { to });
const provider = 'resend';
const note = 'resend the invite';`,
  },

  // ADR-832 — «ΣΥΓΚΡΟΥΟΝΤΑΙ ΑΥΤΕΣ ΟΙ ΔΥΟ ΕΝΤΟΛΕΣ;» απαντιέται σε ΕΝΑ σημείο.
  //
  // 🔴 Το σήμα είναι ο **ορισμός συνάρτησης**, όχι η κλήση, και δοκιμάστηκε το αντίθετο:
  // patterns που στόχευαν τον χειρόγραφο έλεγχο (`mandate.kind !== 'self'` ·
  // `mandates.length > 0`) **μετρήθηκαν πριν μπουν** και έπιαναν **12 στα 13** — και τα
  // δώδεκα ήταν **σχόλια** που αφηγούνται το ελάττωμα. Ο σαρωτής είναι grep-based και δεν
  // ξεχωρίζει σχόλιο από κώδικα ⇒ >90% ψευδώς θετικά, πολύ πάνω από τον πήχη του ≤10%.
  // Απορρίφθηκαν· η απαγόρευση μένει **γραμμένη** στο `description`, όπου τη διαβάζει
  // άνθρωπος. Ένα pattern που παράγει θόρυβο δεν είναι φρουρός.
  'mandate-conflict': {
    shouldMatch: `// Scanner must catch a SECOND implementation of the occupancy rule:
export function occupancyConflicts(candidate, existing, policy) { return { kind: 'clear' }; }
export function mandateConflicts(candidate, existing) {
  return existing.some((o) => o.scope.some((k) => candidate.scope.includes(k)));
}
export function stayConflicts(candidate, existing) { return existing.length === 0; }
function modesCompatible(a, b) { return a === 'shared' && b === 'shared'; }
function resourcesIntersect(a, b) { return a.spaceId === b.spaceId; }
function sharedResources(a, b) { return a.filter((x) => b.includes(x)); }
export function lockModeFor(agreement) { return agreement === 'open' ? 'shared' : 'exclusive'; }`,
    shouldSkip: `// Scanner must pass SSoT import + usage, and NOT trip on lookalike names:
import { occupancyConflicts } from '@/lib/occupancy/occupancy-conflict';
import { sharedResources } from '@/lib/occupancy/occupancy-resource';
import { modesCompatible } from '@/lib/occupancy/occupancy-mode';
import { mandateConflicts } from '@/lib/mandate/mandate-conflict';
import { stayConflicts } from '@/lib/stay/stay-conflict';
import { lockModeFor } from '@/types/listing-agreement';
const verdict = mandateConflicts(occupancyOf(candidate), bindingMandates(existing).map(occupancyOf));
const nights = stayConflicts(candidate, occupyingStays(existing));
if (modesCompatible(lockModeFor(a), lockModeFor(b))) return;
const contested = sharedResources(a.resources, b.resources);
const mandateConflictsCount = verdict.conflicts.length;
export function mandateConflictsSummary(verdict) { return verdict.kind; }
export function stayConflictsSummary(verdict) { return verdict.kind; }`,
  },
  // ADR-826 — «έλυσε η αρχική ταυτότητα;» απαντιέται σε ΕΝΑ σημείο. Η απόδειξη εκτελείται
  // στη ΜΗΧΑΝΗ ΤΗΣ ΠΥΛΗΣ: pattern με 0 ευρήματα είναι *καθαρό* ή *νεκρό*, και μόνο ένα
  // παράδειγμα που όντως πιάνεται τα ξεχωρίζει (N.12, αδρανείς φρουροί).
  'firebase-auth-readiness': {
    shouldMatch: `// Scanner must catch a SECOND definition of the readiness answer:
export function waitForAuthReady(): Promise<boolean> {
  return new Promise((resolve) => onAuthStateChanged(auth, (u) => resolve(!!u)));
}
export async function waitForAuthReady() { await auth.authStateReady(); return !!auth.currentUser; }`,
    shouldSkip: `// Scanner must pass SSoT import + usage, and NOT trip on lookalike names:
import { waitForAuthReady } from '@/lib/firebase';
if (!auth.currentUser) await waitForAuthReady();
const ready = await waitForAuthReady();
export function waitForAuthReadyElsewhere() { return null; }
const waitForAuthReady2 = () => null;`,
  },
  'firestore-collections': {
    shouldMatch: `// Scanner must catch raw literal collection / doc IDs:
db.collection('users');
docRef.doc('abc_xyz');
const ref = db.collection("projects");`,
    shouldSkip: `// Scanner must pass SSoT-routed access:
import { COLLECTIONS } from '@/config/firestore-collections';
db.collection(COLLECTIONS.USERS);
const ref = db.collection(\`\${dynamicName}\`);
docRef.doc(entityId);`,
  },

  // ADR-772 — ο ΕΝΑΣ μετατροπέας διεύθυνσης ↔ διοικητικής ιεραρχίας.
  // Το σήμα είναι ο **ορισμός συνάρτησης**, όχι η κλήση: μια τρίτη εκδοχή του pattern που
  // στόχευε αναθέσεις `<επίπεδο>Name: x.<πεδίο>` πυροδοτούσε σε **τρία νόμιμα** αρχεία που
  // απλώς συγχωνεύουν αποτέλεσμα γεωκωδικοποίησης — απορρίφθηκε πριν μπει (>10% ψευδώς θετικά).
  'administrative-hierarchy-vocabulary': {
    shouldMatch: `// Scanner must catch a NEW private converter pair:
function toHierarchyValue(addr) { return { settlementName: addr.city }; }
function fromHierarchyValue (val) { return { city: val.settlementName }; }
function toHierarchyFromAddr(addr) { return {}; }
function hierarchyToPartial(h, extra) { return {}; }
function hierarchyToResolved(h) { return {}; }
function branchToResolvedFields(addr) { return {}; }
function toResolvedFromAddr(addr) { return {}; }`,
    shouldSkip: `// Scanner must pass SSoT-routed projection:
import { projectAddressVocabulary, storedAddressToResolved } from '@/utils/address/administrative-hierarchy';
const hierarchy = projectAddressVocabulary(addr, 'projectAddress', 'form', { includePostal: true, clearedIdsAsNull: true });
const resolved = storedAddressToResolved(addr, 'companyAddress');
const back = hierarchyToResolvedAddress(hierarchy);`,
  },

  // ADR-777 Α20 — Η ΠΡΟΒΟΛΗ διαθέσεων → `commercialStatus` γίνεται σε ΕΝΑ σημείο.
  // 🔑 Το σήμα είναι ο **ορισμός** (`const x = (…)` / `function`), όχι η κλήση: κάθε
  // καταναλωτής **οφείλει** να καλεί το `deriveCommercialStatus(offers)`, οπότε pattern
  // πάνω στην κλήση θα πυροδοτούσε σε κάθε νόμιμη χρήση. Ομοίως το δεύτερο pattern πιάνει
  // **ανακήρυξη** πίνακα λεξιλογίου, όχι ανάγνωσή του.
  // ⚠️ Ο λόγος που ο φρουρός δεν είναι πολυτέλεια: η προβολή είναι **ρητά lossy** (η
  // αντιπαροχή δεν έχει τιμή στο επτάτιμο λεξιλόγιο), άρα ένα δεύτερο αντίγραφο θα
  // διαφωνούσε **σιωπηλά** ακριβώς εκεί που το πρώτο χάνει πληροφορία.
  'location-provenance': {
    shouldMatch: `// Scanner must catch a SECOND vocabulary / ranking of location provenance:
const locationProvenanceRank = (p) => (p === 'survey' ? 4 : 1);
const placeFactRank = function (s) { return s === 'declared' ? 2 : 1; };
const outranksForLocation = (a, b) => a > b;
const outranksForFact = async (a, b) => a > b;
const locationKnowledgeStep = (p) => (p ? 1 : 0);
const LOCATION_PROVENANCES = ['geocoded', 'manual', 'drawn', 'osm', 'survey', 'bim'];
const LOCATION_PROVENANCE_RANK = { survey: 4, osm: 3 };
const STEP_OF_PROVENANCE = { geocoded: 1, osm: 4 };
const PLACE_FACT_RANK = { declared: 2 };`,
    shouldSkip: `// Scanner must pass SSoT-routed consumption:
import { outranksForLocation, locationKnowledgeStep } from '@/lib/location/location-provenance';
import type { LocationProvenance, PlaceFactSource } from '@/lib/location/location-provenance';
const mayReplace = outranksForLocation(candidate.provenance, current.provenance);
const step = locationKnowledgeStep(positionProvenance(land.position), hasSurveyDocument);
// Type-only declarations must NOT fire — they are not a second ranking:
type LocalProvenance = LocationProvenance;
const rank: number = locationProvenanceRank(provenance);`,
  },

  'property-offer-derivation': {
    shouldMatch: `// Scanner must catch a SECOND implementation of the projection:
const deriveCommercialStatus = (offers) => offers.length ? 'for-sale' : 'unavailable';
const deriveOfferKinds = (offers) => offers.map(o => o.kind);
const hasDuplicateLiveOfferKind = function (offers) { return false; };
const OFFER_KINDS = ['sell', 'leaseOut', 'exchange'];
const OFFER_LIFECYCLES = ['active', 'closed'];
const LIVE_OFFER_LIFECYCLES = ['active'];`,
    shouldSkip: `// Scanner must pass SSoT-routed consumption:
import { deriveCommercialStatus, deriveOfferKinds } from '@/lib/offers/derive-commercial-status';
import { OFFER_KINDS, type OfferKind } from '@/types/property-offers';
payload.commercialStatus = deriveCommercialStatus(offers);
payload.offerKinds = deriveOfferKinds(offers);
if (hasDuplicateLiveOfferKind(offers)) throw new ConflictingLiveOffersError();
const label = OFFER_KINDS.map((kind) => t(\`offerKind.\${kind}\`));`,
  },

  'enterprise-id': {
    shouldMatch: `// Scanner must catch direct crypto.randomUUID usage:
const id = crypto.randomUUID();
export function makeRef() { return crypto.randomUUID(); }`,
    shouldSkip: `// Scanner must pass SSoT-routed ID generation:
import { enterpriseIdService } from '@/services/enterprise-id.service';
const id = enterpriseIdService.generateContactId();`,
  },

  'domain-constants': {
    shouldMatch: `// Scanner must catch hardcoded domain literals:
const m = { senderType: 'customer', body: 'hi' };
let entityType = 'lead';
event.entityType = 'property';`,
    shouldSkip: `// Scanner must pass SSoT-routed enums:
import { SENDER_TYPES, ENTITY_TYPES } from '@/config/domain-constants';
const m = { senderType: SENDER_TYPES.CUSTOMER };
let entityType = ENTITY_TYPES.LEAD;`,
  },

  'addDoc-prohibition': {
    shouldMatch: `// Scanner must catch all 3 enterprise-ID-bypass vectors:
import { addDoc, collection } from 'firebase/firestore';
await addDoc(colRef, data);
await ref.add({ name: 'x' });
const ref2 = db.collection(COLLECTIONS.USERS).doc();`,
    shouldSkip: `// Scanner must pass setDoc + enterprise-ID pattern:
import { setDoc, doc } from 'firebase/firestore';
import { enterpriseIdService } from '@/services/enterprise-id.service';
const id = enterpriseIdService.generateContactId();
await setDoc(doc(db, 'users', id), { name: 'x' });`,
  },

  'intent-badge-utils': {
    shouldMatch: `// Scanner must catch redeclarations of canonical badge helpers:
const getIntentBadge = (x) => ({ label: x });
export function getConfidenceBadge(c) { return c; }
const getConfidenceColor: (v: number) => string = (v) => v > 0.8 ? 'green' : 'red';`,
    shouldSkip: `// Scanner must pass SSoT imports + usage:
import { getIntentBadge, getConfidenceBadge } from '@/components/admin/shared/intent-badge-utils';
const b = getIntentBadge(intent);
const c = getConfidenceBadge(confidence);`,
  },

  'tenant-company-id': {
    shouldMatch: `// Scanner must catch hardcoded legacy tenant literals:
const companyId = 'comp_9c7c1a50';
const legacyCompanyId = "pzNUy8ksddGCtcQMqumR";`,
    shouldSkip: `// Scanner must pass SSoT resolver usage:
import { getCompanyId } from '@/config/tenant';
const companyId = getCompanyId();
const docId = docRef.id;`,
  },

  'soft-delete-config': {
    shouldMatch: `// Scanner must catch redeclarations of the canonical config shape:
export const SOFT_DELETE_CONFIG = { ttlDays: 30 };
type Entity: SoftDeleteEntityConfig = Record<string, number>;`,
    shouldSkip: `// Scanner must pass SSoT import + usage:
import { SOFT_DELETE_CONFIG } from '@/lib/firestore/soft-delete-config';
function check(entity: string) { return SOFT_DELETE_CONFIG[entity]; }`,
  },

  // ADR-895 A10: no FileRecord byte access may guess the bucket.
  'file-record-bucket': {
    shouldMatch: `// Scanner must catch every way of guessing "the" bucket:
const bytes = await getAdminBucket().file(record.storagePath).download();
const b = getAdminStorage().bucket();
const c = getStorage().bucket();
const d = adminStorage.bucket(process.env.FIREBASE_STORAGE_BUCKET);
const e = storage.bucket(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);`,
    shouldSkip: `// Scanner must pass the ONE selector and its catalogue:
import { fileRecordBucket, fileStorageBucket, originalStorageBuckets } from '@/server/files/file-record-bucket';
const bytes = await fileRecordBucket(record).file(record.storagePath).download();
const eu = fileStorageBucket('eu-originals');
for (const { bucket } of originalStorageBuckets()) void bucket;`,
  },

  // ADR-895 A5: one writer of private-bucket policy (the declared-private-bucket mechanism).
  'declared-private-bucket': {
    shouldMatch: `// Scanner must catch a hand-written bucket policy outside the ONE mechanism:
await bucket.setMetadata({ softDeletePolicy: { retentionDurationSeconds: 0 } });
await bucket.create({ iamConfiguration: { publicAccessPrevention: 'inherited' } });
await bucket.create({ hierarchicalNamespace: { enabled: true } });
await storage.createBucket(name, { enableObjectRetention: true });`,
    shouldSkip: `// Scanner must pass readers and the registry API:
import { ensurePrivateBucket, inspectPrivateBucket } from '@/server/storage/declared-private-bucket';
const pap = metadata.iamConfiguration?.publicAccessPrevention;
const days = Number(metadata.softDeletePolicy?.retentionDurationSeconds);
const hns = metadata.hierarchicalNamespace?.enabled === true;
const state = await inspectPrivateBucket(declaredPrivateBucket('files-eu'));`,
  },

  'gcs-buckets': {
    shouldMatch: `// Scanner must catch hardcoded GCP project ID + template-built backup bucket:
const projectId = 'pagonis-87766';
const alt = "pagonis-87766";
const backupBucket = \`\${FIREBASE_PROJECT_ID}-backups\`;
const another = \`\${GCP_PROJECT_ID}-backups\`;`,
    shouldSkip: `// Scanner must pass SSoT imports + subdomain / backup-bucket literals:
import { GCP_PROJECT_ID, GCS_BACKUP_BUCKET, FIREBASE_STORAGE_BUCKET } from '@/config/gcs-buckets';
const bucket = GCS_BACKUP_BUCKET;
const storage = FIREBASE_STORAGE_BUCKET;
const authDomain = 'pagonis-87766.firebaseapp.com';
const storageHost = 'pagonis-87766.firebasestorage.app';
const backupsLiteral = 'pagonis-87766-backups';`,
  },

  'openai-provider': {
    shouldMatch: `// Scanner must catch every hand-rolled OpenAI client:
const provider = createOpenAI({ apiKey, baseURL });
const response = await fetch(\`\${this.config.baseUrl}/responses\`, { method: 'POST', body });
const reply = await fetch(\`\${baseUrl}/chat/completions\`, { method: 'POST', body });
const direct = await fetch('https://api.openai.com/v1/responses', { method: 'POST' });`,
    shouldSkip: `// Scanner must pass SSoT-routed access + known false-positive traps:
import { getOpenAIProvider } from '@/services/ai/openai-provider';
import { executeResponsesRequest, extractOutputText } from '@/services/ai/openai-responses';
const payload = await executeResponsesRequest(config, request);
const text = extractOutputText(payload);
const model = getOpenAIProvider()('gpt-4o-mini');
// Unrelated Telegram reply-builder modules that merely end in "/responses":
import { createSearchMenuResponse } from './responses';
const { createDatabaseUnavailableResponse } = await import('./message/responses');
// Health check hits a different endpoint:
const health = await fetch(\`\${baseUrl}/models\`, { headers });`,
  },

  'intl-formatting': {
    shouldMatch: `// Scanner must catch redeclarations of canonical intl helpers:
export const formatDate = (d: Date) => d.toISOString();
export function formatCurrency(n: number) { return '€' + n; }
const formatNumber = (n: number) => n.toString();`,
    shouldSkip: `// Scanner must pass SSoT imports:
import { formatDate, formatCurrency, formatNumber } from '@/lib/intl-formatting';
const d = formatDate(date);
const p = formatCurrency(price);`,
  },

  'date-local': {
    shouldMatch: `// Scanner must catch all 4 date-local anti-patterns:
export const normalizeToDate = (x: unknown) => x as Date;
function toMs(ts: unknown) { return Number(ts); }
const timestamp = new Date().toISOString();
const firestoreTs = Timestamp.fromDate(new Date());`,
    shouldSkip: `// Scanner must pass SSoT imports + usage:
import { nowISO, nowTimestamp, normalizeToDate } from '@/lib/date-local';
const ts = nowISO();
const firestoreTime = nowTimestamp();
const d = normalizeToDate(raw);`,
  },

  'notification-events': {
    shouldMatch: `// Scanner must catch redeclarations of notification event SSoT:
export const NOTIFICATION_EVENT_TYPES = { CREATED: 'created' };
const NOTIFICATION_CHANNELS: Record<string, string> = { EMAIL: 'email' };
const NOTIFICATION_SEVERITIES = { INFO: 'info', WARN: 'warn' };`,
    shouldSkip: `// Scanner must pass SSoT imports + enum-style access:
import { NOTIFICATION_EVENT_TYPES } from '@/config/notification-events';
if (e.type === NOTIFICATION_EVENT_TYPES.CREATED) {
  console.log('created');
}`,
  },

  'storage-path-construction': {
    shouldMatch: `// Scanner must catch hardcoded Storage path literals:
const avatarPath = \`companies/\${companyId}/avatars/\${userId}.jpg\`;
const filePath = \`companies/\${tenantId}/files/\${fileId}\`;`,
    shouldSkip: `// Scanner must pass SSoT path builder:
import { buildStoragePath } from '@/services/upload/utils/storage-path';
const avatarPath = buildStoragePath(companyId, 'avatars', \`\${userId}.jpg\`);`,
  },

  'entity-creation-manual': {
    shouldMatch: `// Scanner must catch manual createdBy assembly:
const entity = { createdBy: user.uid, name: 'x' };
const record = { createdBy: authContext.uid, ts: nowISO() };
const doc = { createdBy: userId };`,
    shouldSkip: `// Scanner must pass SSoT factory usage:
import { createEntity } from '@/lib/firestore/entity-creation.service';
const entity = await createEntity({ name: 'x' });`,
  },

  'storage-public-upload': {
    shouldMatch: `// Scanner must catch all 3 anti-patterns:
await fileRef.makePublic();
const url = \`https://storage.googleapis.com/\${bucket.name}/\${path}\`;
await bucket.file(storagePath).save(buffer);
await bucket.file(buildPath(id)).save(buf, { contentType: 'image/png' });`,
    shouldSkip: `// Scanner must pass SSoT-routed uploads:
import { uploadPublicFile } from '@/services/storage-admin/public-upload.service';
const result = await uploadPublicFile({ storagePath, buffer, contentType });
const proxyUrl = result.url;
const altHost = 'pagonis-87766.firebasestorage.app';`,
  },

  'floorplan-overlay-gateway': {
    shouldMatch: `// Scanner must catch direct Firestore access to floorplan_overlays:
const ref = db.collection(COLLECTIONS.FLOORPLAN_OVERLAYS).doc(overlayId);
const raw = adminDb.collection('floorplan_overlays');
const docRef = adminDb.doc("floorplan_overlays/abc123");
await deleteDoc(doc(db, COLLECTIONS.FLOORPLAN_OVERLAYS, id));`,
    shouldSkip: `// Scanner must pass gateway-routed mutations:
import { createFloorplanOverlay, updateFloorplanOverlay, deleteFloorplanOverlay } from '@/services/floorplan-overlay-mutation-gateway';
await createFloorplanOverlay({ backgroundId, floorId, geometry, role });
await updateFloorplanOverlay({ overlayId, label: 'A-12' });
await deleteFloorplanOverlay({ overlayId });
const meta = COLLECTIONS.PROPERTIES;
const otherCol = db.collection('properties');`,
  },

  'floorplan-overlay-types': {
    shouldMatch: `// Scanner must catch redeclarations of canonical overlay types:
export interface FloorplanOverlay { id: string; }
export type OverlayGeometry = { type: 'polygon' };
type OverlayRole = 'property' | 'parking';
interface OverlayLinked { propertyId?: string; }`,
    shouldSkip: `// Scanner must pass type imports + re-exports + value-position usage:
import type { FloorplanOverlay, OverlayGeometry, OverlayRole, OverlayLinked } from '@/types/floorplan-overlays';
import {
  type FloorplanOverlay as Overlay,
  type OverlayGeometry,
  type OverlayRole,
  type OverlayLinked,
} from '@/types/floorplan-overlays';
export type { FloorplanOverlay, OverlayGeometry } from '@/types/floorplan-overlays';
const overlay: FloorplanOverlay = readOverlay();
function isProperty(role: OverlayRole): boolean { return role === 'property'; }
const link: OverlayLinked = { propertyId: 'p1' };
type ExtendedFloorplanOverlay = FloorplanOverlay & { extra: string };`,
  },

  'line-settings-schema': {
    shouldMatch: `// Scanner must catch a re-declared standalone line-settings interface:
export interface LineSettings { color: string; lineWidth: number; }
interface LineSettings { enabled: boolean; }`,
    shouldSkip: `// Scanner must pass the canonical base + projections + de-collision rename:
import type { LineSettingsBase } from '../../types/line-settings-schema';
export interface LineSettingsBase { color: string; lineWidth: number; }
export type LineSettings = LineSettingsBase;
type LineSettings = Pick<LineSettingsBase, 'color' | 'lineWidth'> & { lineCap?: string };
export interface LineCssPreviewInput { color: string; width: number; style: string; }`,
  },

  'text-settings-schema': {
    shouldMatch: `// Scanner must catch a re-declared standalone text-settings interface:
export interface TextSettings { color: string; fontSize: number; }
interface TextSettings { enabled: boolean; }`,
    shouldSkip: `// Scanner must pass the canonical base + projections + de-collision rename:
import type { TextSettingsBase } from '../../types/text-settings-schema';
export interface TextSettingsBase { color: string; fontSize: number; }
export type TextSettings = TextSettingsBase;
export type TextSettings = Pick<TextSettingsBase, 'color' | 'fontSize'>;
export interface TextCssPreviewInput { color: string; fontWeight?: 'normal' | 'bold'; }`,
  },

  'comma-normalize': {
    shouldMatch: `// Scanner must catch both inline comma-normalize shapes:
const single = cleaned.replace(',', '.');
const expr = raw.replace(/,/g, '.');
const dq = value.replace(",", ".");`,
    shouldSkip: `// Scanner must pass the canonical SSoT import + usage (no inline replace):
import { normalizeNumber } from '../utils/number';
const single = normalizeNumber(cleaned);
const num = evalExpr(normalizeNumber(raw));
const stripped = formatted.replace(/[^0-9.,-]/g, '');`,
  },

  'scene-manager-adapter-hook': {
    shouldMatch: `// Scanner must catch a re-declared inline getSceneManager builder:
const getSceneManager = useCallback(() => {
  if (!levelManager.currentLevelId) return null;
  return createLevelSceneManagerAdapter(levelManager.getLevelScene, levelManager.setLevelScene, levelManager.currentLevelId);
}, [levelManager]);`,
    shouldSkip: `// Scanner must pass the canonical SSoT hook import + usage:
import { useSceneManagerAdapter } from '../../systems/entity-creation/useSceneManagerAdapter';
const getSceneManager = useSceneManagerAdapter(levelManager);`,
  },

  'point-translate-helpers': {
    shouldMatch: `// Scanner must catch re-declared point-translate duplicate helpers:
function applyDelta(point, delta) { return { x: point.x + delta.x, y: point.y + delta.y }; }
function shiftPoint3D(p, delta) { return { x: p.x + delta.x, y: p.y + delta.y, z: p.z }; }
function shiftPolygon3D(poly, delta) { return { vertices: poly.vertices.map((v) => shiftPoint3D(v, delta)) }; }
function translateVertex(v, delta) { return { x: v.x + delta.x, y: v.y + delta.y }; }`,
    shouldSkip: `// Scanner must pass canonical usage + thin delegators that use OTHER names:
import { translatePoint, translatePoints, translatePoint3D, addPoint3D } from '../geometry-vector-utils';
const moved = translatePoint(p, delta);
const shifted = translatePoints(poly.vertices, delta);
const raised = translatePoint3D(p, delta);
function add(a, b) { return translatePoint(a, b); }
function translate3D(p, delta) { return translatePoint3D(p, delta); }
const summed = addPoint3D(a, b);`,
  },

  'scalar-clamp': {
    shouldMatch: `// Scanner must catch re-declared clamp01/clamp255 + the clamp255 inline shape:
const channel = Math.max(0, Math.min(255, Math.round(v)));
function clamp01(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
function clamp255(v) { return v; }
const clamp01 = (t) => (t < 0 ? 0 : t);
const clamp255 = (v) => v;`,
    shouldSkip: `// Scanner must pass canonical SSoT import + call-site usage (no re-declaration):
import { clamp, clamp01, clamp255 } from '../../utils/scalar-math';
const alpha = clamp01(rawAlpha);
const bounded = clamp(value, lo, hi);
const rgbChannel = clamp255(rawChannel);`,
  },

  'normalize-angle-deg': {
    shouldMatch: `// Scanner must catch the double-modulo inline + a local normalizeAngleDeg re-declaration:
const wrapped = ((raw % 360) + 360) % 360;
function normalizeAngleDeg(deg) { return deg; }`,
    shouldSkip: `// Scanner must pass SSoT import + call-site usage + an unrelated single-modulo test:
import { normalizeAngleDeg } from '../shared/geometry-angle-utils';
const heading = normalizeAngleDeg(rawDeg);
const isReflex = (span % 360) > 180 ? 1 : 0;`,
  },

  'safe-storage': {
    shouldMatch: `// Scanner must catch a re-declared safeStorage accessor:
function safeStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}`,
    shouldSkip: `// Scanner must pass the SSoT storage helpers (no safeStorage re-declaration):
import { storageGet, storageSet } from '../../utils/storage-utils';
const stored = storageGet('layers', fallback);
storageSet('layers', value);`,
  },

  'edge-triggered-tool-lifecycle': {
    shouldMatch: `// Scanner must catch an inline wasActiveRef edge-latch re-declaration:
const wasActiveRef = useRef(false);
useEffect(() => {
  if (isActive && !wasActiveRef.current) enterTool();
  else if (!isActive && wasActiveRef.current) exitTool();
  wasActiveRef.current = isActive;
}, [isActive]);`,
    shouldSkip: `// Scanner must pass canonical SSoT usage (no wasActiveRef re-declaration):
import { useEdgeTriggeredLifecycle } from './useEdgeTriggeredLifecycle';
useEdgeTriggeredLifecycle(isActive, () => enterTool(), () => exitTool());`,
  },

  // ADR-682. These fixtures exist because the ORIGINAL patterns had two escape
  // hatches that were found by executing them, not by reading them:
  //   (a) "^[^*]*<input..." stopped matching the moment any '*' appeared
  //       earlier on the line — e.g. a JSX expression containing a product.
  //   (b) "^[[:space:]]*type=..." only fired when the attribute was the FIRST
  //       thing on its continuation line, so a spread before it slipped past.
  // Both shapes are pinned below. Comment-line skipping is NOT a regex concern:
  // check-ssot-imports.js drops comment lines before matching.
  'slider-primitive': {
    shouldMatch: `// (a) '*' earlier on the line used to disarm the old anchored pattern:
const w = <input style={{ width: cols * 8 }} type="range" min="0" max="100" />;
// (b) attribute NOT first on its continuation line:
<input
  {...rest} type="range"
  max={100}
/>
// (c) plain multi-line form, attribute alone on its line:
<input
  type="range"
  value={v}
/>
// (d) imperative construction bypasses JSX entirely:
const el = document.createElement('input');
el.type = 'range';
// (e) re-styling the third-party primitive from scratch:
import * as SliderPrimitive from "@radix-ui/react-slider";`,
    shouldSkip: `// Canonical usage: the shared primitive and its viewer wrapper.
import { Slider } from '@/components/ui/slider';
import { SliderInput } from '../shared/SliderInput';
import { SLIDER_VALUE_UNITS } from '../shared/slider-value-units';

<Slider value={[value]} min={0} max={100} step={1} onValueChange={onChange} />
<SliderInput label={t('opacity')} value={v} min={0} max={1} step={0.01}
  onChange={setV} showValue unit={SLIDER_VALUE_UNITS.percent01} />

// Neither a range input nor an import of the raw package:
const type = 'range';
input.setAttribute('data-kind', 'range');
element.dataset.type = 'rangefinder';`,
  },

  // ---------------------------------------------------------------------------
  // point-hash-grid (ADR-650 §M10e) — Tier: spatial
  //
  // The two patterns target the ACT, not the vocabulary: bucketing a POINT's own
  // coordinate into a cell, and re-declaring the nested numeric cell map. The
  // should-skip block is the important half — it pins the three shapes that
  // legitimately floor a coordinate and must never be flagged:
  //   (a) rasterising a TRIANGLE or a BOX into cells (mesh-silhouette, tin-sampler,
  //       broad-phase) — a different question; PointHashGrid indexes points, not
  //       areas, so it is not the answer there;
  //   (b) snapping to a drawing grid, which divides by a SPACING, not a tolerance;
  //   (c) using the SSoT itself.
  'point-hash-grid': {
    shouldMatch: `// (a) bucketing a point's own coordinate by a cell size — a hand-rolled hash:
const col = Math.floor(p.x / cellSize);
const row = Math.floor(point.y / GRID_CELL_SIZE);
const c2 = Math.floor(this.origin.x / this.cellSizeMm);
// (b) re-declaring the nested numeric cell map the SSoT already owns:
const cells = new Map<number, Map<number, number[]>>();`,
    shouldSkip: `// Canonical usage — the SSoT primitive, by import:
import { PointHashGrid, NO_POINT } from '../../core/spatial/PointHashGrid';
const grid = new PointHashGrid(points, toleranceMm);
grid.forEachWithin(x, y, toleranceMm, (i, d2) => visit(i, d2));
if (grid.nearestWithin(x, y, r) === NO_POINT) return;

// Rasterising an AREA into cells is a different question — must not be flagged:
const minC = Math.max(0, Math.floor((Math.min(ax, bx, cx) - ox) / cell));
const r0 = clampCol(Math.floor((Math.min(...ys) - minY) / cellH));
const maxX = Math.floor((b.max.x + marginM) / cellSizeM);

// Snapping to the drawing grid divides by a SPACING, not a proximity tolerance:
const gx = Math.floor(pointer.x / gridSpacing) * gridSpacing;
const step = Math.floor(worldX / majorGridStep);

// Unrelated map shapes:
const items = new Map<string, SpatialItem>();
const byId = new Map<number, Point2D>();`,
  },

  // ADR-739 §26/§27.15 — Tier 3. Added here by ADR-751 for a reason worth recording:
  // all 14 of this module's patterns ended in a JSON "\b", which the JSON parser reads as
  // BACKSPACE (U+0008), NOT the regex word boundary. They matched NOTHING — 14 guards that
  // looked alive in the registry and enforced nothing. The escapes are fixed; these fixtures
  // are what proves they now fire, and stop the same typo from passing review again.
  'table-selection-range': {
    shouldMatch: `// A second body for "what did the user select, and which cells are inside":
export function resolveTableSelectionBounds(model, span) {}
function resolveTableCellRange(model, span) {}
function snapToWholeMerges(model, bounds) {}
export function extendTableSelectionTo(span, cell) {}
function extendTableCellRangeEnd(range, to) {}
function wholeAxisSelection(model, kind, id) {}
function tableRangeMembership(bounds, cell) {}
function tableRangeCellRefs(model, bounds) {}
function tableWholeGridRange(model) {}
export function startTableCellDrag(session) {}
export type TableSelectionKind = 'range' | 'column' | 'row';
export interface TableSelectionSpan { from: TableCellRef; to: TableCellRef }
export interface TableCellRangeBounds { firstRow: number; lastRow: number }
interface TableRectBounds { x: number; y: number; w: number; h: number }`,
    shouldSkip: `// Canonical usage — by import, never re-declared:
import { resolveTableSelectionBounds, type TableSelectionSpan } from './table-cell-range';
import type { TableCellRangeBounds, TableSelectionKind } from '../table-cell-range';
const bounds = resolveTableSelectionBounds(model, cursor.selection);
const refs = tableRangeCellRefs(model, bounds);
if (tableRangeMembership(bounds, cell)) paint(cell);
startTableCellDrag({ entityId, from });

// Local variables and properties that merely MENTION the names:
const resolveTableSelectionBoundsResult = bounds;
const kind: TableSelectionKind = 'column';
let span: TableSelectionSpan | null = null;
props.onExtend = extendTableSelectionTo;`,
  },

  // ADR-751 — Tier 3. Proof matters MORE than usual here: two of the four patterns
  // currently match ZERO lines in src/ (hand-rolled concatenation, and re-declaring
  // the SSoT functions). Without an executed proof they would be dormant guards —
  // and CLAUDE.md N.12 records that 606 of 671 patterns already are. These fixtures
  // are what makes the difference between "clean" and "nobody looked".
  'millesimal-apportionment': {
    shouldMatch: `// (α) Η ΑΝΑ-ΓΡΑΜΜΗ μετατροπή ποσοστού σε χιλιοστά — αυτή ακριβώς έγραφε 999‰:
allocatedShares: Math.round((o.ownershipPct / 100) * TOTAL_SHARES_TARGET),
const shares = Math.round((pct / 100) * 1000);
const m = Math.round( entry.landOwnershipPct / 100 * 1000 );
// (β) δεύτερο σώμα για ερώτημα που ο SSoT ήδη απαντά:
export function apportionLargestRemainder(values, target) {}
export function allocateMillesimalsFromPercentages(percentages) {}`,
    shouldSkip: `// Κανονική χρήση — με εισαγωγή, ποτέ ξαναγραμμένη:
import { allocateMillesimalsFromPercentages } from '@/lib/ownership/millesimal-apportionment';
const shares = allocateMillesimalsFromPercentages(owners.map(o => o.ownershipPct));
const [only] = allocateMillesimalsFromPercentages([pct]);

// 🔑 Ο ΝΟΜΙΜΟΣ ΚΑΤΑΝΑΛΩΤΗΣ: η μηχανή πινάκων προσθέτει ΜΟΝΟ την πολιτική του ελαχίστου
// πάνω στον κοινό πυρήνα — δεν ξαναγράφει τον αλγόριθμο, άρα δεν πρέπει να πιάνεται.
const allocated = apportionLargestRemainder(rawShares, target);
const result = allocated.map(s => Math.max(s, MIN_SHARES_PER_ROW));

// Στρογγυλοποιήσεις ποσοστών που ΔΕΝ είναι χιλιοστά: άλλος παρονομαστής, άλλη ερώτηση.
const pctRounded = Math.round((value / 100) * 10) / 10;
const bytes = Math.round((used / 100) * quotaMb);
const progress = Math.round((done / total) * 100);
const asPercent = Math.round(ratio * 100);

// Αναφορά στον κανόνα χωρίς δεύτερη υλοποίηση:
const isFullyDeclared = sum(shares) === TOTAL_SHARES_TARGET;`,
  },

  'text-horizontal-anchor': {
    shouldMatch: `// (a) η τριάδα ξαναγραμμένη με το ΚΕΝΤΡΟ πρώτο (μορφή renderer / explode / clip):
const xOff = align === 'center' ? -lineWidthPx / 2 : align === 'right' ? -lineWidthPx : 0;
const xLine = align === 'center' ? -line.widthWorld / 2 : align === 'right' ? -line.widthWorld : 0;
// (b) η ΙΔΙΑ τριάδα με τα ΔΕΞΙΑ πρώτα (η παλιά μορφή του bim/table) — πιάνεται στο ίδιο σκέλος:
return hAlign === 'right' ? -advance : hAlign === 'center' ? -advance / 2 : 0;
// (γ) δεύτερο σώμα για ερώτημα που ο SSoT ήδη απαντά:
export function anchorOffset(a, w) {}
export function entityAlignmentToAnchor(alignment) {}`,
    shouldSkip: `// Κανονική χρήση — με εισαγωγή, ποτέ ξαναγραμμένη:
import { anchorOffset, entityAlignmentToAnchor } from '../../text-engine/fonts/text-horizontal-anchor';
const xOff = anchorOffset(align, lineWidthPx) + line.xOffsetWorld * worldToPx;
const localStart = anchorOffset(entityAlignmentToAnchor(e.alignment), totalW);

// 🔴 ΤΑ ΕΞΙ ΨΕΥΔΩΣ ΘΕΤΙΚΑ ΠΟΥ ΕΠΙΒΑΛΑΝ ΝΑ ΜΗΝ ΥΠΑΡΧΕΙ PATTERN ΓΙΑ ΤΟ «right» (μετρημένα σε όλο
// το src): «δεξιά» σημαίνει φορά, όχι στοίχιση κειμένου, σε τέσσερις άσχετους τομείς.
const turnAngleDeg = variant.turnDirection === 'right' ? -90 : 90;
const turnSign = variant.turnDirection === 'right' ? -1 : 1;
const dir = opening.params.handing === 'right' ? -1 : 1;
const sign = justification === 'right' ? -1 : 1;

// Κεντράρισμα που ΔΕΝ είναι αγκύρωση κειμένου: μισό πλάτος χωρίς άγκυρα άκρου.
const cx = (rect.widthPx - textWidthPx) / 2;
if (frame.textAlign === 'center') return (frame.widthPx - textWidthPx) / 2;

// Αναφορά στον κανόνα χωρίς δεύτερη υλοποίηση:
const isCentred = anchor === 'center';`,
  },

  'text-link-detection': {
    shouldMatch: `// (a) hand-rolled href interpolation — the raw phone lands in the href,
// so spaces / dashes / parentheses reach the dialer (real defect, UniversalClickableField):
const mail = \`mailto:\${contact.email}\`;
window.open(\`tel:\${phone}\`, '_self');
// (b) the same thing by concatenation:
const href = "mailto:" + contact.email;
const dial = 'tel:' + rawNumber;
// (c) a second body for a question the SSoT already answers:
export function openCellLink(href: string): void {}
export async function copyCellLinkAddress(kind, href) {}
export const LINK_ACTION_KEY = { email: 'x' };`,
    shouldSkip: `// Canonical usage — by import, never re-built:
import { splitTextIntoLinkSegments } from '@/lib/validation/text-link-segments';
import { openCellLink, copyCellLinkAddress } from './table-link-interaction-2d';
import { LINK_ACTION_KEY, linkClipboardText } from './table-link-labels';
openCellLink(hit.span.href);
void copyCellLinkAddress(target.kind, target.href);
const action = t(LINK_ACTION_KEY[span.kind]);
const payload = linkClipboardText(kind, href);

// Other schemes interpolated legitimately — only mailto/tel carry the normalisation risk:
const page = \`https://\${host}/\${slug}\`;
const asset = \`blob:\${objectUrl}\`;

// Mentioning the scheme without building a destination:
if (href.startsWith('mailto:')) return openInClient(href);
const ALLOWED = ['mailto:', 'tel:', 'https://'];`,
  },

  // ───────────────────────────────────────────────────────────────────────────
  // ADR-749 §6 — δύο modules που είχαν ΝΕΚΡΟΥΣ φρουρούς, ξαναγραμμένα 2026-08-04.
  // Και τα δύο απέκτησαν απόδειξη ζωής ΤΗΝ ΙΔΙΑ ΣΤΙΓΜΗ που άλλαξαν τα patterns
  // τους — αυτός είναι ο κανόνας του ADR-749 §5, όχι εξαίρεση.
  // ───────────────────────────────────────────────────────────────────────────

  'bim-to-boq-bridge': {
    // Ο πίνακας BIM→ΑΤΟΕ ζει στο bim/config/bim-to-atoe-mapping.ts και
    // προσπελαύνεται ΜΟΝΟ μέσω resolveAtoeMapping(). Ο ωμός πίνακας δεν
    // διαβάζεται και δεν αντιγράφεται πουθενά αλλού.
    shouldMatch: `// Απευθείας ανάγνωση ή αντιγραφή του πίνακα εκτός του σπιτιού του:
import { BIM_TO_ATOE_MAPPING } from '../config/bim-to-atoe-mapping';
const typeMap = BIM_TO_ATOE_MAPPING[entityType];
export const BIM_TO_ATOE_MAPPING = { wall: {}, slab: {} };
const code = BIM_TO_ATOE_MAPPING.wall[kind].atoeCode;`,
    shouldSkip: `// Κανονική χρήση — μέσω του accessor, ποτέ του ωμού πίνακα:
import { resolveAtoeMapping, deriveAtoeQuantity } from '../config/bim-to-atoe-mapping';
import type { AtoeMappingEntry, BimEntityType } from '../config/bim-to-atoe-mapping';
const mapping = resolveAtoeMapping(entityType, entity.kind, category);
const parentMapping = resolveAtoeMapping('wall', entity.kind, category);
void bimToBoqBridge.upsertBoqItemForBim(entityType, entity, context, action);
const quantity = deriveAtoeQuantity(mapping, geometry);`,
  },

  'xline-mode-store': {
    // Ο store κατέχει την κατάσταση σε createExternalStore. Οι φρουροί πιάνουν
    // ΔΙΠΛΑΣΙΑΣΗ — δεύτερο αντίγραφο, δεύτερο store, παράκαμψη persistence,
    // ξαναδηλωμένη ένωση.
    shouldMatch: `// Κάθε γραμμή είναι δεύτερη πηγή αλήθειας για το ίδιο πράγμα:
const [mode, setLocalMode] = useState<XLineMode>('through');
const lastMode = useRef<XLineMode>('horizontal');
const store = createExternalStore<XLineModeState>({ ...DEFAULT_STATE });
type XLineMode = 'through' | 'horizontal' | 'vertical';
localStorage.setItem('dxf:xlineMode.lastUsed', 'vertical');`,
    shouldSkip: `// Κανονική χρήση — τα πάντα μέσω της δημόσιας API του store:
import { getMode, setMode, subscribe, getXLineModeState } from '@/subapps/dxf-viewer/systems/tools/xline-mode-store';
import type { XLineMode, XLineModeState } from '@/subapps/dxf-viewer/systems/tools/xline-mode-store';
const mode = getMode();
const state = useSyncExternalStore(subscribe, getXLineModeState, getXLineModeState);
setMode('angle', { angleValue: 45 });
setMode(nextMode);

// Παγίδες που ΔΕΝ πρέπει να πυροδοτήσουν:
type XLineModeState = { readonly mode: XLineMode };
interface XLineModeParams { angleValue?: number | null }
const [angleValue, setAngleValue] = useState<number | null>(null);
const rowRef = useRef<HTMLDivElement | null>(null);
const other = createExternalStore<SnapModeState>({ mode: 'off' });
const label = t('dxf.xlineMode.angle');`,
  },

  // ADR-739 §49 (2026-08-05) — η απόδειξη γράφτηκε μαζί με το 13ο pattern
  // (`@formulajs/formulajs`), όχι αργότερα. Το 13ο είναι και το σημαντικότερο: είναι ο
  // ΜΟΝΟΣ φρουρός που εμποδίζει δεύτερο σημείο εισαγωγής της βιβλιοθήκης — δηλαδή
  // παράκαμψη ολόκληρης της διαμέρισης, δηλαδή `TODAY()` σε κελί παραδοτέου σχεδίου.
  'table-formula-engine': {
    shouldMatch: `// Δεύτερη μηχανή τύπων — κάθε γραμμή πρέπει να πυροδοτήσει:
export function parseTableFormula(text: string) {}
function printTableFormula(node) {}
export function tokenizeFormula(source: string) {}
function evaluateTableFormulaNode(node) {}
export function recalculateTableModel(model, changed) {}
function writeCellInput(model, rowId, colId, text) {}
export function setPersistedCellFormula(model, rowId, colId, formula) {}
export interface TableFormulaEngine { evaluate(): void }
type TableFormulaNode = { kind: 'number' };
import { HyperFormula } from 'hyperformula';
import FormulaParser from 'fast-formula-parser';
import { calc } from '@sheetxl/formulas';
import * as formulajs from '@formulajs/formulajs';`,
    shouldSkip: `// Κανονική χρήση — τα πάντα μέσω της μίας μηχανής:
import { writeCellInput, recalculateTableModel, cellInputText } from './formula/table-formula-engine';
import { parseTableFormula, isFormulaInput } from './formula/table-formula-parse';
import { evaluateTableFormula, expandRangeShape } from './formula/table-formula-eval';
import type { TableFormulaNode, TableFormula } from '../../types/table-formula';
import { TABLE_FORMULA_FUNCTIONS } from './table-formula-functions';
const next = recalculateTableModel(writeCellInput(model, rowId, colId, text), [key]);
const formula = parseTableFormula(model, draft);
const value = evaluateTableFormula(scope, formula);

// Παγίδες που ΔΕΝ πρέπει να πυροδοτήσουν:
const parseTableFormulaResult = parseTableFormula(model, text);
export const printTableFormulaLabel = 'fx';
type TableFormulaNodeEvaluator = (node: TableFormulaNode) => TableFormulaValue;
interface TableFormulaEngineProps { readonly engine: TableFormulaEngine }
const doc = 'δες @formulajs/formulajs για τον κατάλογο συναρτήσεων';`,
  },
  // ADR-777 Α6 — ο ΕΝΑΣ κανόνας τιμής. Η απόδειξη ζωής μετράει διπλά εδώ: **δύο από τα τρία**
  // patterns πιάνουν ΜΗΔΕΝ γραμμές στο `src/` σήμερα, γιατί το Φ4 τα καθάρισε όλα στο ίδιο
  // commit. Χωρίς εκτελεσμένο παράδειγμα θα ήταν αδρανείς φρουροί — και το N.12 καταγράφει ότι
  // **606 από τα 671** patterns ήδη είναι. Αυτά τα fixtures είναι η διαφορά ανάμεσα σε
  // «καθαρό» και «κανείς δεν κοίταξε».
  //
  // ⚠️ Το `shouldSkip` κρατά ΕΠΙΤΗΔΕΣ τις **νόμιμες** χρήσεις που η προφανής (και απορριφθείσα)
  // εκδοχή του pattern θα έπιανε: προεπιλογές φόρμας, στιγμιότυπο payload, έλεγχος αλλαγής,
  // έσοδα από `finalPrice`, και **σχόλιο που περιγράφει την παλιά αλυσίδα** — μάθημα CHECK 3.50
  // (`Κ7β`): ένα σχόλιο που τεκμηριώνει τη βλάβη δεν επιτρέπεται να μετριέται ως η βλάβη.
  'property-price-resolver': {
    shouldMatch: `// (α) Η αλυσίδα «ζητούμενη, αλλιώς το flat πεδίο» — ο resolver την κατέχει:
const price = spot.commercial?.askingPrice ?? spot.price ?? 0;
const p2 = data.commercial?.askingPrice ?? data.price;
// (β) stats accessor που διαβάζει το @deprecated flat πεδίο:
const getValue = (s: Storage): number => s.price || 0;
const getPrice = (p) => p.price ?? 0;
// (γ) άθροισμα πάνω στο flat πεδίο:
const storageTotalValue = sumBy(storage, s => s.price ?? 0);`,
    shouldSkip: `// Κανονική χρήση — πάντα μέσα από τον SSoT:
import { getEffectivePrice, priceSortKey, totalPrice } from '@/lib/properties/price-resolver';
const price = getEffectivePrice(spot)?.amount ?? null;
const getValue = (s: Storage): number | null => priceSortKey(s);
const totals = totalPrice(units);

// 🔑 ΝΟΜΙΜΑ, μετρημένα 2026-08-09 — γι' αυτό τα patterns ΔΕΝ είναι το σκέτο \`askingPrice ??\`:
const [askingPrice, setAskingPrice] = useState<number>(unit.commercial?.askingPrice ?? 0);
askingPrice: unit.commercial?.askingPrice ?? null,
const priceChanged = parsed !== (property.commercial?.askingPrice ?? null);
const totalRevenue = sumBy(sold, u => u.commercial?.finalPrice ?? 0);

// Και ΣΧΟΛΙΟ που περιγράφει την παλιά αλυσίδα — δεν είναι η αλυσίδα:
// ADR-777 Α5/Α6 — το \`s.price || 0\` αγνοούσε το commercial.askingPrice.`,
  },

  // ADR-789 — το ωμό identity lift `{ x: p.x, y: p.y, z: 0 }`. Η απόδειξη μετράει ΙΔΙΑΙΤΕΡΑ
  // εδώ: η επιφάνεια κάτοψης δηλώνει πλέον `PlanarPoint` και ΔΕΝ διαβάζει ποτέ `.z`, οπότε
  // ένας μελλοντικός αναγνώστης βλέπει μια «καθαρή» πύλη και δεν ξέρει αν είναι καθαρή ή
  // νεκρή. Τα fixtures είναι η διαφορά (N.12 — 606 από τους 671 φρουρούς είναι αδρανείς).
  //
  // 🔑 Το `shouldSkip` κωδικοποιεί ΤΙΣ ΤΡΕΙΣ κλάσεις που ΔΕΝ είναι lift, όλες μετρημένες
  // στο πραγματικό δέντρο 2026-08-22: (α) γνήσιο z, (β) κλιμάκωση/μετατόπιση μαζί με το z,
  // (γ) μονήρης δήλωση τομέα (άγκυρα οντότητας στη βάση ορόφου) — η οικογένεια Γ2 των **49**
  // σημείων, που ΔΕΝ είναι το ίδιο ερώτημα και θα ήταν 100% ψευδώς θετικά (ADR-749).
  'planar-point-lift': {
    shouldMatch: `// (α) Το ωμό identity array-lift — 40 αντίγραφα σε 35 αρχεία πριν το ADR-789:
const poly3 = verts.map((p) => ({ x: p.x, y: p.y, z: 0 }));
return centredPolyToWorld(frame, local).map((p) => ({ x: p.x, y: p.y, z: 0 }));
const rings = paths.map((p) => p.map((pt) => ({ x: pt.x, y: pt.y, z: 0 })));
const lifted: Point3D[] = vertices.map((v) => ({ x: v.x, y: v.y, z: 0 }));
// (β) Ο μονοσήμαντος lift που ΔΗΛΩΝΕΙ Point3D επιστροφή (ιδιωτικό SSoT σε λάθος εμβέλεια):
const lift = (p: Point2D): Point3D => ({ x: p.x, y: p.y, z: 0 });
const to3d = (q: Point2D): Point3D => ({ x: q.x, y: q.y, z: 0 });
// (γ) Η ΙΔΙΑ κλάση σε μορφή \`function\` — το σώμα είναι το ταυτοτικό lift. Χωρίς αυτό το
// pattern ο φρουρός ήταν τυφλός στο point-free \`ring.map(lift)\`, που δεν έχει arrow στο
// σημείο κλήσης· η δήλωση είναι η ΜΟΝΗ γραμμή που τον προδίδει (μετρημένο: 2 στιγμιότυπα
// στο \`stair-region-classifier\` που ο σαρωτής δεν έβλεπε, ADR-789 §11):
  return { x: v.x, y: v.y, z: 0 };
// (δ) Η ΙΔΙΑ κλάση με ΔΕΙΚΤΟΔΟΤΗΣΗ αντί για ιδιότητα. Τα (α)-(γ) απαιτούν \`ΟΝΟΜΑ.x\`,
// άρα ήταν ΔΟΜΙΚΑ τυφλά σε ζεύγη-πίνακες (polygon-clipping \`Pair = [number, number]\`).
// Μετρημένο: 1 ζωντανό στο \`stairwell-opening-outline\` που ο φρουρός έλεγε ΚΑΘΑΡΟ:
const area = polygonArea(outer.map((pr) => ({ x: pr[0], y: pr[1], z: 0 })));
// (ε) ADR-793 — ΤΟ ΚΟΥΤΙ, όχι η κορυφή. Άλλη διαδρομή προς την ΙΔΙΑ βλάβη: το όριο
// δηλώνει ΜΗΔΕΝΙΚΟ ΥΨΟΣ. Τα (α)-(δ) φυλάνε ΣΗΜΕΙΟ, άρα ήταν δομικά τυφλά εδώ — και ο
// φρουρός έλεγε ΚΑΘΑΡΟΣ (baseline 0) ενώ το \`polygonBbox\` γέμιζε 11 σημεία αποθήκευσης:
return { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } };
    min: { x: minX, y: minY, z: 0 },
return { min: { x: b.minX, y: b.minY, z: 0 }, max: { x: b.maxX, y: b.maxY, z: 0 } };`,
    shouldSkip: `// Κανονική χρήση — το 2Δ πολύγωνο μπαίνει ΑΥΤΟΥΣΙΟ στην επιφάνεια κάτοψης:
import { polygonArea, polygonCentroid, projectVerticesTo2D } from './polygon-utils';
const area = polygonArea(verts2d);
const c = polygonCentroid(footprint);
const flat = pts.map(projectPointTo2D);

// (α) ΓΝΗΣΙΟ z — αυτό είναι γεωμετρία, όχι γέμισμα τύπου:
const ring = poly.map((p) => ({ x: p.x, y: p.y, z: roofZmm(planes, basePivotZ, s, p) }));
const kept = pts.map((v) => ({ x: v.x, y: v.y, z: v.z ?? 0 }));
const treads = row.map((p) => ({ x: p.x, y: p.y, z: p.z }));

// (β) Κλιμάκωση/μετατόπιση — άλλη πράξη, το z δεν είναι το θέμα:
const scaled = verts.map((v) => ({ x: v.x * sceneToM, y: v.y * sceneToM, z: 0 }));
const moved = verts.map((v) => ({ x: v.x + dx, y: v.y + dy, z: 0 }));

// (γ) Οικογένεια Γ2 — ΔΗΛΩΣΗ ΤΟΜΕΑ, όχι μετατροπή τύπου (49 σημεία, ADR-789 §6):
const position: Point3D = { x: clickPoint.x, y: clickPoint.y, z: 0 };

// (δ) ADR-793 — ΤΟ ΕΙΛΙΚΡΙΝΕΣ ΚΟΥΤΙ. Το ίχνος δεν έχει z καθόλου· το στερεό το λέει με
// τη ΜΟΝΑΔΑ ΣΤΟ ΟΝΟΜΑ, και το \`minZm: 0\` είναι ΝΟΜΙΜΗ τιμή (στερεό πάνω στο datum):
    min: { x: minX, y: minY },
    minZm: 0,
    maxZm: baseM + heightMm / 1000,
    min: { x: minX, y: minY, z: baseM },
const anchor: Point3D = { x: pt.x, y: pt.y, z: 0 };
calculateMovedGeometry(entity, { x: delta.x, y: delta.y, z: 0 });
// ⚠️ Το Π3 αγκυρώνεται στην ΑΡΧΗ της γραμμής (\`^\s*return\`): μια επιστροφή δήλωσης τομέα
// που κουβαλά και άλλα πεδία, ή που δεν είναι ολόκληρη η γραμμή, ΔΕΝ πιάνεται:
const built = { id, outline, origin: { x: p.x, y: p.y, z: 0 } };

// ⚠️ ΔΕΝ μπαίνει εδώ σχόλιο που περιέχει ΑΥΤΟΥΣΙΟ το idiom: η ίδια η πύλη παραλείπει
// γραμμές σχολίων (\`COMMENT_RE\` στο scan.js), αλλά το golden harness ελέγχει ΩΜΕΣ
// γραμμές — άρα ένα τέτοιο σχόλιο θα φαινόταν ψευδώς θετικό που η παραγωγή δεν έχει.`,
  },

  // ── Boy Scout (N.0.2), 2026-08-22 ────────────────────────────────────────────
  // Το `UNPROVEN_CEILING` ήταν **ήδη ξεπερασμένο** όταν ξεκίνησε το ADR-789: 604 στο
  // `0cd00c02` και 605 μόλις προστέθηκε το `browser-sha256` (`9ca294ec`) χωρίς απόδειξη.
  // Δηλαδή ο έλεγχος ήταν κόκκινος στο main και θα μπλόκαρε το επόμενο commit — ακριβώς
  // το σχήμα «νέο pattern ΧΩΡΙΣ την απόδειξή του» που η ίδια η γραμμή του ταβανιού
  // απαγορεύει. Τα τρία που ακολουθούν το ξεχρεώνουν· τα δύο τελευταία επιλέχθηκαν
  // επειδή φρουρούν **ακριβώς** την επιφάνεια που άγγιξε το ADR-789.

  'browser-sha256': {
    shouldMatch: `// Άμεση κλήση Web Crypto εκτός του SSoT — έξι φορές γραμμένη πριν το ADR-749:
const buf = await crypto.subtle.digest('SHA-256', bytes);
const digest = await window.crypto.subtle.digest("SHA-256", enc.encode(text));`,
    shouldSkip: `// Κανονική χρήση — πάντα μέσα από τον έναν SSoT:
import { sha256Hex, sha256HexOfText, isWebCryptoAvailable } from '@/lib/hash/sha256';
const hex = await sha256HexOfText(content);
const fileHash = await sha256Hex(await file.arrayBuffer());

// ΑΛΛΟ περιβάλλον (Node, σύγχρονο) — ρητά εκτός εμβέλειας του module:
const nodeHash = createHash('sha256').update(buf).digest('hex');
// Και ΑΛΛΟΣ αλγόριθμος:
await crypto.subtle.digest('SHA-1', bytes);`,
  },

  // ADR-730 — η σημασιολογία «μέσα/σύνορο/έξω» ζει ΜΙΑ φορά. Το ADR-789 διεύρυνε την
  // υπογραφή του `pointInPolygon` σε `PlanarPoint`· ένας φρουρός χωρίς απόδειξη πάνω σε
  // API που μόλις άλλαξε είναι ακριβώς η περίπτωση όπου το «0 ευρήματα» δεν λέει τίποτα.
  'point-in-polygon-semantics': {
    shouldMatch: `// Ξαναγραμμένο crossing-number αντί για τον SSoT:
function pointInPolygon(p: Point2D, poly: readonly Point2D[]): boolean {
export function locatePointInPolygon(p, verts, opts) {
const pointInPolygon = (p, poly) => { let inside = false; return inside; };`,
    shouldSkip: `// Κανονική χρήση — εισαγωγή, ποτέ επανυλοποίηση:
import { pointInPolygon } from '../geometry/shared/polygon-utils';
import { locatePointInPolygon, pointInPolygonCovers } from './polygon-point-location';
const inside = pointInPolygon({ x: mx, y: my }, outlineMm);
if (pointInPolygonCovers(p, ring, { toleranceMm: 1 })) return true;
const location = locatePointInPolygon(p, verts);

// Ονόματα που απλώς ΑΝΑΦΕΡΟΥΝ τον SSoT (πεδία, props, μεταβλητές):
const pointInPolygonResult = inside;
props.onPointInPolygon = handler;`,
  },

  'geometry': {
    shouldMatch: `// Δεύτερη υλοποίηση των κοινών γεωμετρικών βοηθών:
export const getCentroid = (pts: Point2D[]) => ({ x: 0, y: 0 });
export const distanceToLineSegment = (p, a, b) => 0;`,
    shouldSkip: `// Κανονική χρήση — από το ΕΝΑ σπίτι:
import { getCentroid, distanceToLineSegment } from '@/lib/geometry';
const c = getCentroid(polygon);
const d = distanceToLineSegment(cursor, seg.a, seg.b);

// Τοπικές μεταβλητές / πεδία με το ίδιο όνομα δεν είναι δεύτερη υλοποίηση:
const centroid = getCentroid(pts);
handlers.distanceToLineSegment = distanceToLineSegment;`,
  },

  // ADR-132 — ο τοκενιστής ESCO. Το σήμα είναι (α) το όνομα της παλιάς πλευράς
  // γραφής και (β) η ΩΜΗ κλάση διαχωριστικών: όποιος την ξαναγράφει, ξαναγράφει
  // τον κανόνα κοπής λέξεων — και μια απόκλιση εκεί αδειάζει σιωπηλά την αναζήτηση.
  'esco-search-tokens': {
    shouldMatch: `// Ξαναγραμμένος τοκενιστής αντί για τον SSoT:
function generateSearchTokens(label, altLabels = []) {
  const words = text.split(/[\\s,.\\-/()]+/).filter(w => w.length >= 2);
  return words;
}`,
    shouldSkip: `// Κανονική χρήση — εισαγωγή, ποτέ επανυλοποίηση:
import { escoIndexTokens, escoQueryTokens } from '@/lib/esco/search-tokens';
const tokens = escoQueryTokens(searchQuery);
const indexed = escoIndexTokens(label, alternatives);

// Άλλα splits ΔΕΝ είναι ο τοκενιστής του ESCO:
const parts = raw.split(/\\s+/);
const segments = code.split('.');`,
  },

  // ADR-132 — η κλίμακα συνάφειας. Το `matchedField =` (ανάθεση, όχι ιδιότητα)
  // είναι το αποτύπωμα της παλιάς σκάλας: ο κώδικας που την ξαναγράφει κρατά
  // μεταβλητή που τη μεταλλάσσει, ενώ ο SSoT επιστρέφει ετυμηγορία.
  'esco-relevance': {
    shouldMatch: `// Δεύτερη κρίση συνάφειας αντί για τον SSoT:
function computeScore(normalizedLabel: string, normalizedQuery: string): number {
  if (normalizedLabel === normalizedQuery) return 1.0;
  return 0.5;
}
let matchedField = 'preferredLabel';`,
    shouldSkip: `// Κανονική χρήση — μία σκάλα, μία ετυμηγορία:
import { judgeEscoRelevance, ESCO_RELEVANCE } from '@/lib/esco/relevance';
const verdict = judgeEscoRelevance({ normalizedLabel, normalizedQuery, alternatives });
results.push({ occupation, score: verdict.score, matchedField: verdict.matchedField });
const matchedField = hit.matchedField === 'secondaryKey' ? 'iscoCode' : hit.matchedField;`,
  },

  // ADR-132 — η αναζήτηση προθέματος. Το σήμα είναι το ΙΔΙΟ το ερώτημα Firestore
  // πάνω στα searchTokens*: όποιος το ξαναγράφει, ξαναγράφει και το φιλτράρισμα,
  // τη βαθμολόγηση και τη μνήμη — ακριβώς οι τρεις κλώνοι που μετρήθηκαν.
  'esco-token-search': {
    shouldMatch: `// Τρίτο δίδυμο της αναζήτησης ESCO:
const q = query(ref, where('searchTokensEl', 'array-contains', primaryToken), limit(40));
const q2 = db.collection(path).where('searchTokensEn', 'array-contains', token);`,
    shouldSkip: `// Κανονική χρήση — μία μηχανή, με παραμέτρους:
import { searchEscoByTokens } from '@/lib/esco/token-search';
const outcome = await searchEscoByTokens({ collectionPath, cacheNamespace, rawQuery, language, limit });

// Άλλα array-contains ΔΕΝ είναι η αναζήτηση ESCO:
where('personaTypes', 'array-contains', 'supplier');
query.where('commercial.ownerContactIds', 'array-contains', contactId);`,
  },

  // ADR-739 §70 — «ποιος επιτρέπεται να πάρει το πληκτρολόγιο από ανοιχτό πεδίο;». Η απόδειξη
  // ζωής είναι υποχρεωτική εδώ περισσότερο από αλλού: το ελάττωμα που έκλεισε ήταν ΤΡΙΑ
  // ταυτόσημα `preventBlur` one-liners κάτω από το όριο των 50 tokens του jscpd — δηλαδή
  // αόρατα σε κάθε ΑΛΛΟ εργαλείο. Αν αυτό το pattern ήταν νεκρό, κανείς δεν θα το μάθαινε.
  // ADR-842 §7.6.12 / §8 #11 — ΤΟ ΣΥΝΟΡΟ ΤΟΥ ΙΔΙΩΤΗ. Ο φρουρός ρωτά «γράφτηκε ΔΕΥΤΕΡΗ
  // μετάφραση εγγράφου → OwnerProperty;». Η απόδειξη εκτελείται στη ΜΗΧΑΝΗ ΤΗΣ ΠΥΛΗΣ
  // (JS RegExp): pattern με 0 ευρήματα είναι *καθαρό* ή *νεκρό*, και μόνο ένα παράδειγμα
  // που όντως πιάνεται τα ξεχωρίζει (N.12, αδρανείς φρουροί — 606 από 671).
  // ADR-842 §7.6.11 — Ο ΕΝΑΣ ΚΡΙΤΗΣ. 🔴 Το module μπήκε στο μητρώο με το `62a40cb3` **χωρίς
  // απόδειξη**, δηλαδή παραβίασε τον κανόνα που το ίδιο του το ADR επιβάλλει· το χρέος
  // πληρώθηκε 2026-09-06 (§7.6.12) αντί να ανέβει το ταβάνι. Ο φρουρός ρωτά «γράφτηκε
  // ΔΕΥΤΕΡΟΣ κριτής για το “είναι γη;”» — ακριβώς η βλάβη που γέννησε το §7.6.11.
  'property-classification': {
    shouldMatch: `// Ο σαρωτής πρέπει να πιάσει ΔΕΥΤΕΡΟ κριτή, με ή χωρίς export:
export function isLandProperty(type) { return type === 'plot'; }
function resolvedPropertyClassOf(type) { return PROPERTY_TYPE_CLASS[type] ?? null; }
const isLandProperty = (t) => t === 'plot' || t === 'parcel';
const resolvedPropertyClassOf = (t) => propertyClassOf(normalizePropertyType(t));`,
    shouldSkip: `// Κανονική χρήση — ΕΝΑΣ κριτής, δηλωμένος στο SSoT, εισαγόμενος παντού αλλού:
import { isLandProperty, resolvedPropertyClassOf } from '@/constants/property-classification';
const land = isLandProperty(values.type);
if (resolvedPropertyClassOf(propertyType) === 'residential') return warning;
const klass = resolvedPropertyClassOf(listing.type);

// Και ΔΕΝ πιάνει γειτονικά ονόματα ούτε ιδιότητες αντικειμένου:
export function isLandPropertyType(type) { return LAND_PROPERTY_TYPES.includes(type); }
const rules = { isLandProperty: true, resolvedPropertyClassOf: 'land' };`,
  },
  // ADR-777 §8.32 — Η ΑΝΑΓΝΩΡΙΣΗ («τι μου έγραψαν;»). Ο φρουρός ρωτά «δηλώθηκε ΔΕΥΤΕΡΟΣ
  // πίνακας ψευδωνύμων ή ελληνικών ετικετών;» — το ακριβές σχήμα που είχε ήδη αποκλίνει
  // μία φορά (`loft: 'Loft'` ενώ το locale έλεγε «Σοφίτα»).
  'property-type-aliases': {
    shouldMatch: `// Ο σαρωτής πρέπει να πιάσει ΔΕΥΤΕΡΗ δήλωση των πινάκων:
export const PROPERTY_TYPE_ALIASES = { studio: 'studio', 'διαμέρισμα': 'apartment' };
const PROPERTY_TYPE_LABELS_EL = { studio: 'Στούντιο', shop: 'Κατάστημα' };
export const PROPERTY_TYPE_ALIASES: Record<string, PropertyTypeCanonical> = {};
const PROPERTY_TYPE_LABELS_EL: Record<PropertyTypeCanonical, string> = {};`,
    shouldSkip: `// Κανονική χρήση — ΕΝΑΣ πίνακας, δηλωμένος στο SSoT, και ανάγνωση παντού αλλού:
import { PROPERTY_TYPE_ALIASES, getPropertyTypeLabelEL } from '@/constants/property-type-aliases';
import { normalizePropertyType, readPropertyType } from '@/constants/property-type-aliases';
const canonical = PROPERTY_TYPE_ALIASES[raw.trim().toLowerCase()] ?? null;
const label = PROPERTY_TYPE_LABELS_EL[canonical];
const { type, drift } = readPropertyType(stored.type);
if (Object.keys(PROPERTY_TYPE_ALIASES).length === 0) throw new Error('κενός πίνακας');`,
  },
  'owner-property-from-document': {
    shouldMatch: `// Ο σαρωτής πρέπει να πιάσει ΔΕΥΤΕΡΗ υλοποίηση της μετάφρασης:
export function ownerPropertyFromDocument(raw, id) { return { ...raw, id }; }
export function readStoredOwnerProperty(raw, id) { return { property: raw, vocabularyDrift: null }; }
// ...και τη μισοκρυμμένη, χωρίς \`export\`, μέσα σε υπηρεσία:
function ownerPropertyFromDocument(snap) { return snap.data(); }
function readStoredOwnerProperty(snap) { return snap.data(); }`,
    shouldSkip: `// Κανονική χρήση — ΕΝΑΣ ορισμός, δηλωμένος στο σύνορο, και εισαγωγή παντού αλλού:
import { ownerPropertyFromDocument } from '@/lib/owner-property/owner-property-from-document';
import { readStoredOwnerProperty } from '@/lib/owner-property/owner-property-from-document';
const property = ownerPropertyFromDocument(snapshot.data(), ownerPropertyId);
const read = readStoredOwnerProperty(doc.data(), doc.id);
if (read?.vocabularyDrift !== null) logger.warn('παλαιά τιμή είδους', { id: doc.id });

// Και ΔΕΝ πιάνει γειτονικά ονόματα — η προβολή και ο γραφέας είναι ΑΛΛΕΣ ερωτήσεις:
export function projectableFromOwnerProperty(property, at) { return { ...property }; }
export function placeKnowledgeFromOwnerProperty(property, at) { return { candidates: [] }; }
export function ownerPropertyFormFrom(property) { return { type: property.type ?? '' }; }
const wrapped = useOwnerPropertyFromDocumentCache();`,
  },
  'non-activating-surface': {
    shouldMatch: `// Ο σκανάρισμα πρέπει να πιάσει ΤΕΤΑΡΤΟ αντίγραφο του φρουρού:
  const preventBlur = (e: React.MouseEvent): void => e.preventDefault();
function keepFocusInField(e) { e.preventDefault(); }
const preventFocusSteal = (e) => e.preventDefault();
// ...και κάθε δεύτερη δήλωση του ίδιου του κανόνα:
export function pressMayMoveKeyboard(target, someoneIsWriting) { return true; }
export const NON_ACTIVATING_SURFACE = { onMouseDownCapture: guard };`,
    shouldSkip: `// Κανονική χρήση — ΕΝΑΣ ορισμός, δηλωμένος στο σύνορο:
import { NON_ACTIVATING_SURFACE, keepKeyboardOnNonActivatingSurface } from '@/lib/a11y/non-activating-surface';
<div className="dxf-ribbon-tab-bar" {...NON_ACTIVATING_SURFACE}>
<button onMouseDown={keepKeyboardOnNonActivatingSurface} />

// Και ΔΕΝ πιάνει σκέτο preventDefault σε mousedown — είναι θεμιτό παντού
// (καταστολή επιλογής, χειρονομίες καμβά, μενού συμφραζομένων):
onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
const onPointerDown = (e: React.MouseEvent) => e.preventDefault();`,
  },

  // ADR-781 (2026-09-22) — «δεν μπόρεσα να ρωτήσω» στο σύνορο απόδοσης = ΕΝΑ SSoT με digest.
  // Το χειρόγραφο `throw new Error('X_UNAVAILABLE')` χάνει το μήνυμα στην παραγωγή: ούτε ο
  // άνθρωπος ούτε ο χρησμός μπορούν πια να το ξεχωρίσουν από crash. Νόμιμα: η κλήση του SSoT.
  'backend-unavailable': {
    shouldMatch: `if (resolution.outcome === 'unknown') {
    throw new Error('AGENCY_ALIAS_LOOKUP_UNAVAILABLE');
  }
  if (profile.outcome === 'unavailable') throw new Error('AGENCY_PROFILE_UNAVAILABLE');`,
    shouldSkip: `import { throwBackendUnavailable } from '@/lib/errors/backend-unavailable';
  if (resolution.outcome === 'unknown') throwBackendUnavailable('agency-alias-lookup');
  throw new ApiError(503, 'Firestore not available', 'DB_UNAVAILABLE');
  // σχόλιο που ΑΝΑΦΕΡΕΙ το παλιό ιδίωμα δεν είναι παράβαση: «throw new Error» σκέτο`,
  },

  // ADR-866 §5.2 — ο κάτοχος εγγράφου (εταιρεία Ή άνθρωπος) δηλώνεται ΜΙΑ φορά. Το σχήμα που
  // φυλάγεται είναι ακριβώς ο πειρασμός του ADR-866: «ίδιο σχήμα με το audit-ledger» ⇒ αντίγραφο.
  'custody-scope': {
    shouldMatch: `// Δεύτερο αντίγραφο της ένωσης κατόχου — π.χ. «ίδιο σχήμα» για τα αρχεία:
  readonly userId?: never;
  readonly companyId?: never;
type FileOwner = { companyId: string; userId?: never } | { userId: string; companyId?: never };
// ...και δεύτερος ορισμός των συναρτήσεων του πρωτογενούς:
export function custodyScopeOf(workspace) { return { companyId: workspace.companyId }; }
const custodyScopeFromData = (data) => null;
export function custodyKindOf(workspace) { return 'company'; }
// ...και τρίτο δίδυμο του «μόνο το πεδίο του κατόχου» (ADR-866 §2.6.11 — ζούσε ήδη δύο φορές):
function custodyOnly(custody) { return custody.userId !== undefined ? { userId: custody.userId } : { companyId: custody.companyId }; }`,
    shouldSkip: `// Κανονική χρήση — ΕΝΑΣ ορισμός, και τα συστήματα δηλώνουν μόνο το διαμέρισμά τους:
import { custodyScopeOf, type CustodyScope, type CustodyPartition } from '@/lib/workspace/custody-scope';
export type FileCustody = CustodyScope;
export const auditLedgerScopeOf = custodyScopeOf;
export const auditLedgerFieldsOf = custodyOnly;
const row = { fileId, ...custodyOnly(owner) };
const scope = custodyScopeOf(personalWorkspace(uid));
export const AUDIT_LEDGER_COLLECTION = { company: 'ENTITY_AUDIT_TRAIL', personal: 'ENTITY_AUDIT_TRAIL_PERSONAL' } as const satisfies CustodyPartition;
// ΑΛΛΟ ερώτημα — κανονικά πεδία κατόχου, όχι φρουρός ένωσης:
const record = { companyId: 'comp_1', userId: null, createdBy: uid };
interface Notification { userId: string; companyId?: string }`,
  },
  // ADR-873 Φ1 §9.1.1 — ΕΝΑΣ γραφέας του δείκτη ιδεμποτίας. Η παγίδα του `shouldSkip` είναι η
  // ΝΟΜΙΜΗ διαδρομή: όνομα από το SSoT των συλλογών, γραφή μέσω `runEventOnce`.
  'function-event-records': {
    shouldMatch: `const ref = db.collection('function_event_records').doc(id);
await db.collection("function_event_records").doc(eventId).set({ state: 'done' });`,
    shouldSkip: `import { runEventOnce } from '../shared/event-idempotency';
import { COLLECTIONS } from '../config/firestore-collections';
const ref = db.collection(COLLECTIONS.FUNCTION_EVENT_RECORDS).doc(generateFunctionEventId(seed));
await runEventOnce(db, seed, 'orphan-spike-alert', 'retain', async () => sendAlert());`,
  },
  // ADR-873 Φ1 §9.1.2 — ΕΝΑΣ γραφέας ανά πακέτο για το ευρετήριο, με φράχτη έκδοσης. Ωμό
  // set()/delete() σβήνει το `sourceUpdateTime`· σκληρή διαγραφή αφήνει μόνιμο φάντασμα.
  'search-index-writer': {
    shouldMatch: `const ref = adminDb.collection(COLLECTIONS.SEARCH_DOCUMENTS).doc(docId);
await db.collection(COLLECTIONS.SEARCH_DOCUMENTS).doc(searchDocId).set(searchDoc);
await adminDb.collection(COLLECTIONS.SEARCH_DOCUMENTS).doc(docId).delete();`,
    shouldSkip: `import { writeSearchIndexTombstone } from '@/lib/search/search-index-write';
await writeSearchIndexTombstone(adminDb, docId, { tenantId, entityType, entityId }, null, Date.now());
await applySearchIndexTombstone(searchDocRef, identity, version, Date.now());`,
  },
  // ADR-912 §8 — η γραμμή «τίτλος + πράξεις» γραμμένη με το χέρι πάνω στο ίδιο το στοιχείο της κάρτας.
  // Η παγίδα του `shouldSkip` είναι η ΝΟΜΙΜΗ μορφή: το `CardHeader` κρατά μόνο το padding του.
  'card-header-bar': {
    shouldMatch: `<CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
<CardHeader className={cn('flex flex-row items-center justify-between', spacing.padding.sm)}>
<CardTitle className="text-lg flex items-center justify-between">`,
    shouldSkip: `<CardHeader className="pb-2">
<HeaderBar wrap={false} actions={<Icon className="h-4 w-4" aria-hidden />}>
<CardTitle className="flex items-center gap-2 text-sm">
<CardHeader><HeaderBar actions={<Button>Προσθήκη</Button>}><CardTitle>Τίτλος</CardTitle></HeaderBar></CardHeader>
<li className="flex justify-between text-sm">`,
  },
  // ADR-944 §9 — «ποιος άλλος έχει αυτό το ΑΦΜ;»: ένα ερώτημα ανά πλευρά, όλοι οι ζωντανοί κάτοχοι.
  // Η παγίδα του `shouldSkip`: οι ΚΑΤΑΝΑΛΩΤΕΣ των δύο συναρτήσεων και ερωτήματα σε ΑΛΛΟ πεδίο.
  'contact-vat-holders': {
    shouldMatch: `where('vatNumber', '==', normalized),
.where("vatNumber", "==", vat)
const q = query(colRef, where( 'vatNumber' , '==', value));
export async function findVatHolders(vatNumber, companyId) {}
export async function findContactVatHolders(reader, companyId, vatNumber) {}
async function checkVatUniqueness(vatNumber, companyId, excludeContactId) {}`,
    shouldSkip: `import { findVatHolders } from '@/lib/validation/vat-validation';
const holders = await findVatHolders(vat, companyId, editContact.id);
const serverHolders = await findContactVatHolders(reader, companyId, vatNumber);
findVatHolders: (...args: unknown[]) => mockFindVatHolders(...args),
where('companyId', '==', companyId),
where('vatNumberNormalized', '==', vat),
if (contact.vatNumber === normalized) return 'same';
const result = vatUniquenessOf(holders);
function useVatUniqueness(vat, companyId) {}`,
  },
  // ADR-957 Μ6 / §4.1 όρος 3 — το `mediabunny` (MPL-2.0) εισάγεται ΜΟΝΟ από τον κοινό κωδικοποιητή·
  // το αποσυρμένο `mp4-muxer` δεν επιστρέφει. Η παγίδα του `shouldSkip`: η ΠΟΡΤΑ του SSoT, πακέτο με
  // παρόμοιο όνομα, και η απλή αναφορά σε σχόλιο.
  'video-encoding': {
    shouldMatch: `import { Output, CanvasSource } from 'mediabunny';
import { Muxer, ArrayBufferTarget } from "mp4-muxer";
export { canEncodeVideo } from 'mediabunny';
const mb = require('mediabunny');
const legacy = require( "mp4-muxer" );`,
    shouldSkip: `import { encodeCanvasVideo, detectEncodableVideoCodec } from '@/lib/media/video-encoding';
import type { EncodableVideoCodec } from '@/lib/media/video-encoding';
import { thing } from 'mediabunny-extras';
// mediabunny is imported only inside src/lib/media/video-encoding/
const label = 'mp4-muxer is retired';`,
  },
  // ADR-957 Φ2 — η μηχανή σύνθεσης βίντεο έχει ΜΙΑ πόρτα (`index.ts`): κανείς απ' έξω δεν εισάγει τα εσωτερικά
  // της αρχεία, ώστε να μη φυτρώσει δεύτερος ζωγράφος καρέ ή δεύτερο μοντέλο χρόνου δίπλα της. Η παγίδα του
  // `shouldSkip`: η ίδια η πόρτα (με ή χωρίς `type`), ο αδελφός φάκελος `video-encoding`, και σχόλιο.
  'video-composer': {
    shouldMatch: `import { renderTimelineFrame } from '@/lib/media/video-composer/render-timeline-frame';
import type { VideoTimeline } from "@/lib/media/video-composer/timeline-types";
export { locateTimelineTime } from '@/lib/media/video-composer/timeline-timing';
const lazy = await import('@/lib/media/video-composer/compose-timeline-video');`,
    shouldSkip: `import { composeTimelineVideo, renderTimelineFrame } from '@/lib/media/video-composer';
import type { VideoTimeline } from '@/lib/media/video-composer';
import { encodeCanvasVideo } from '@/lib/media/video-encoding/encode-canvas-video';
// see src/lib/media/video-composer/render-timeline-frame.ts`,
  },
  // ADR-957 §3.30 — CompassHandle SSoT: καμία literal ένωση ≥4 λαβών πυξίδας σε μία γραμμή, σε ΟΠΟΙΑΔΗΠΟΤΕ σειρά.
  // Το `shouldMatch` είναι το `BoxHandle` του video (baseline, Φ5) και ένωση 4 γωνιών. Οι παγίδες του `shouldSkip` είναι
  // οι ΝΟΜΙΜΕΣ μορφές: εισαγωγή του SSoT, πίνακας σειράς (κόμματα), alias, re-export, ένωση 2 μελών, ανάγνωση μοιρών.
  'compass-handle': {
    shouldMatch: `export type BoxHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export type GripHandle = 'sw' | 'nw' | 'se' | 'ne';`,
    shouldSkip: `import type { CompassHandle } from '@/lib/geometry/compass-handle';
export const RECT_HANDLES: readonly RectHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
export type RectHandle = CompassHandle;
export type { CompassHandle } from '@/lib/geometry/compass-handle';
type Axis = 'n' | 's';
  const deg = COMPASS_HANDLE_DEG[handle];`,
  },
};
