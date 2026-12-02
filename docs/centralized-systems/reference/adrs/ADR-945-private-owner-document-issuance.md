# ADR-945 — Ο ιδιώτης ιδιοκτήτης αναθέτει μόνος του την έκδοση εγγράφου (ΠΕΑ κ.ά.) από τον προσωπικό χώρο

**Κατάσταση:** ✅ ΕΓΚΡΙΘΗΚΕ ο σχεδιασμός (2026-11-18, §6) · Φ1 σχέδιο ✅ (§7) · Φ1α κώδικας ✅ (tsc/jest ⏳) · Φ1β ⏳ · **§8 Δ4β εγκρίθηκε (2026-12-01): Φ1 κώδικας ✅ (jest ✅ 322/322) · Φ2α+Φ2β ✅ · Φ3α κώδικας ✅ (jest ✅ 717/717 · browser μερικώς · 3 ευρήματα φωνής ⏳) · Φ2γ · Φ3β · Φ4 ⏳**
**Σχετικά:** ADR-915 §27 · §37 · §39 · §40 · §42 · ADR-942 §7.2 · ADR-943 · ADR-862 §5.3.11 · ADR-916 Φ-Ε1 · ADR-787 Ε-3 §3 · ADR-817

## 1. Πρόβλημα (εύρημα E2E 2026-11-18, επαληθευμένο στον κώδικα)

Ο ιδιώτης στο `/me` (ακίνητο στο `owner_properties`, `authorCompanyId = null`) **δεν μπορεί** να βρει και να αναθέσει
επαγγελματία για έκδοση εγγράφου:

- Οι ενέργειες «Βρες επαγγελματία» / «Ανάθεση» (`RegistryNextStep`, `RegistryIssuanceStep`) ζουν **μόνο** στο
  `/o/[workspace]/document-expiry`. Η σελίδα ακινήτου του ιδιώτη έχει μόνο τις δηλώσεις (`PropertyUpkeepSection`).
- `PUT /api/document-registry/issuance-assignments` = `withAuth` + `ctx.companyId` + `properties:properties:update`.
- Η ανάθεση είναι δεμένη σε εταιρεία: `IssuanceRequester.companyId`, `readDocumentRegistry(companyId)`,
  id `hash(companyId:property:kind)`, επαφές από βιβλίο εταιρείας, γέφυρα χώρου μέσω `loadConveyanceSubject`
  (μόνο `properties`) ⇒ `no-project`. Το ADR-942 §7.2 το λέει ήδη: «ξεκλειδώθηκε, δεν υλοποιήθηκε».

## 2. Τι κάνουν οι μεγάλοι (έρευνα 2026-11-18)

| Μοτίβο | Ποιος | Απόφαση για εμάς |
|---|---|---|
| Ο πελάτης ξεκινά από **το δικό του αίτημα**, όχι από βιβλίο επαφών | Thumbtack · Angi · Checkatrade · Airtasker | ✅ Ο ιδιώτης διαλέγει από τον κατάλογο `/pro`, όχι από επαφές |
| Αίτημα σε **λίγους** (2–3), όχι broadcast | Thumbtack · MyBuilder (Bark = αρνητικό παράδειγμα) | ✅ Φ5 (πυρήνας): έως 3 προσφορές, σύγκριση δίπλα-δίπλα |
| Άμεση ανάθεση σε έναν | TaskRabbit | ✅ Φ1: η πρώτη διαδρομή (υπάρχουσα μηχανή σταδίων) |
| Escrow + «αίτημα αποδέσμευσης» + 48ω | Airtasker Pay [επαληθευμένο] | ✅ ήδη ADR-943 |
| Διαφορά τη λύνει **η πλατφόρμα** | Airtasker · Upwork | ✅ απόφαση 1 — στον ιδιώτη δεν υπάρχει γραφείο να κρίνει |
| Επικοινωνία κρυφή ως την ανάθεση | Bark · Thumbtack | ✅ ήδη Ε-9′ |
| Κριτικές μόνο από ολοκληρωμένες δουλειές | Checkatrade · MyBuilder | ⏭️ εκτός (χωριστό ADR) |
| Πύλες ακινήτων (Rightmove · Spitogatos) **δεν** παραγγέλνουν ΠΕΑ | — | 🟢 κενό αγοράς: εδώ τους ξεπερνάμε |

Ελλάδα: μητρώο επιθεωρητών ΥΠΕΝ (buildingcert.gr, TaxisNet) — **δεν βρέθηκε δημόσιο API** ⇒ ο αριθμός μητρώου μένει
«δηλωμένος» (όπως §39.7). Ενδεικτικά: διαμέρισμα ~2 €/τ.μ., ελάχιστο 150 € · παράδοση 1–2 εργάσιμες μετά την
αυτοψία (πηγές χωρίς ημερομηνία — προς επιβεβαίωση).

## 3. Αποφάσεις (προτεινόμενες)

**Δ1 — Μία ανάθεση, δύο βιβλία (όχι νέα συλλογή).** Ίδια `document_issuance_assignments`, ίδια μηχανή σταδίων
(`issuanceStageOf` · `reduceIssuance` · `ballInCourtOf`), ίδιος γραφέας. Το έγγραφο αποκτά `owner: CustodyScope`
(`{companyId} | {userId}`)· id seed γραφείου **αμετάβλητο**, ιδιώτη `user:<uid>:<property>:<kind>` — ακριβώς το
πρότυπο ADR-915 §37 Δ3/Δ4 ⇒ **καμία μετανάστευση**. Ο κριτής υποκειμένου = γενίκευση του `readUpkeepSubject`
(`custodyOf` → `mayAdminister` → βιβλίο από τον κριτή, ποτέ από τον καλούντα). Ξένο ακίνητο ≡ 404.

**Δ2 — Πύλη.** `withPersonalOrOrgAuth` + `mayDecide` (πρότυπο `upkeep-declarations/route.ts`): οργανισμός ⇒
`checkPermission` όπως σήμερα· ιδιώτης ⇒ μόνο για ακίνητο που διαχειρίζεται. Δήλωση με λόγο στο
`personal-scope-consumers.test.ts`.

**Δ3 — Ο ιδιώτης είναι ταυτόχρονα «γραφείο» και «ιδιοκτήτης».** Η πρόταση του ιδιώτη **είναι** η έγκριση του ιδιοκτήτη:
γεγονός `self-approved` στην ίδια πράξη ⇒ `proposed → sent` χωρίς βήμα έγκρισης· κανένας «υπεύθυνος»
(`obligorLead`) — ο υπεύθυνος είναι ο ίδιος. Η «μπάλα» του ιδιώτη είναι **δικός της** ολικός πίνακας (`OWNER_BALL`, §7.6 (β)): «Σειρά σου» μόνο
όπου υπάρχει πράξη — το `proposed` είναι της πλατφόρμας, όχι του ιδιώτη.

**Δ4 — Επαγγελματίας χωρίς βιβλίο επαφών.** `professional: {kind:'contact', contactId} | {kind:'account', uid}`
(διακριτή ένωση). Ο ιδιώτης διαλέγει από το `/pro` (λογαριασμός επαγγελματία, ADR-915 §40)· κάρτα επαγγελματία
⇒ «Ζήτησε προσφορά για: {ακίνητο} · {έγγραφο}» όταν ο κατάλογος ανοίχτηκε από το ακίνητο (`documentIssuerSearchHref`
+ πλαίσιο επιστροφής). Ο ιδιοκτήτης στον φάκελο της ανάθεσης = ο χρήστης (`resolveUserDisplayName`), όχι επαφή.

**Δ5 — Χώρος συνεργασίας χωρίς έργο.** Ο οικοδεσπότης `document_issuance` γίνεται custody-aware (`host: WorkspaceRef`,
`actingFor` ADR-862), με πρότυπο τον `DOSSIER_ENGAGEMENT_HOST` (ιδιώτης οικοδεσπότης, ήδη ζωντανός). Ο ιδιώτης δεν
χρειάζεται έργο ⇒ το `no-project` μένει **μόνο** για ακίνητο γραφείου εκτός έργου (απόφαση 13/11 αμετάβλητη).
⚠️ Η θέση αποθήκευσης των engagements για ιδιώτη θέλει ανάγνωση του `engagement-hosts.ts` στη Φ3 — ανοιχτό.

**Δ6 — Κείμενα.** Όπου σήμερα «το γραφείο {office}» (emails `issuance-invitation-email.ts`, `document-request.json`
~20 σημεία) ⇒ ICU `select` πάνω σε `hostKind` (`office` · `owner`) — ένα κλειδί, δύο μορφές, el+en.

**Δ7 — Πληρωμή.** Πληρωτής = ο ίδιος ο ιδιώτης (email λογαριασμού ⇒ Google Pay χωρίς ερώτηση, ADR-ACC-030 §5.11).
Δικαιούχος ανά μηχανικό (ADR-943 §4 #13) — δουλεύει ήδη. Η διαφορά ιδιώτη ⇒ η πλατφόρμα (§6.1).

## 4. Πέρα από τους μεγάλους (Nestor)

1. **Αίτημα που γράφεται μόνο του** — τ.μ., όροφος, έτος, διεύθυνση από το `OwnerProperty`· ενδεικτικό εύρος τιμής
   (Φ5, μόνο όταν υπάρχουν πραγματικές προσφορές της πλατφόρμας — ποτέ επινοημένος πίνακας).
2. **Έλεγχος πληρότητας πριν από την αυτοψία** — κάτοψη · άδεια · λογαριασμός ρεύματος από τα `files_personal` του
   ακινήτου, δοσμένα στον επιθεωρητή με τον υπάρχοντα διαμοιρασμό φακέλου (ADR-942).
3. **Το παραδομένο ΠΕΑ δουλεύει μόνο του** — γεγονότα εγγράφου ⇒ `energy` του ακινήτου (`resolvedDocumentExpiry`,
   ADR-915 Φ3β-2, υπάρχει) ⇒ ενεργειακή κλάση στην αγγελία ⇒ υπενθύμιση λήξης από το μητρώο (υπάρχει).
4. **Προτάσεις βελτίωσης ΠΕΑ ⇒ αίτημα προσφοράς ανακαίνισης** — ⏭️ μελλοντικό, μόνο ως ιδέα.

## 5. Φάσεις

| Φάση | Περιεχόμενο | Τομείς |
|---|---|---|
| Φ1 | Δ1 + Δ2 + Δ3 + Δ4 (διακομιστής): βιβλίο, id, κριτής, πύλη, `self-approved`, επαγγελματίας-λογαριασμός | document-registry · auth |
| Φ2 | UI `/me`: «Βρες επιθεωρητή» στη σελίδα ακινήτου → `/pro` με πλαίσιο → «Ζήτησε προσφορά» · χρονολόγιο σταδίων (επαναχρήση **ετικετών** και `quoteLines` — όχι των όψεων `EngagedIssuance*`, βλ. §7.6) | owner-property · pro directory |
| Φ3 | Δ5 + Δ6: χώρος συνεργασίας, πρόσκληση, όνομα οικοδεσπότη, emails/i18n | engagements · email |
| Φ4 | Δ7: προκαταβολή/escrow για ιδιώτη + ουρά διαφορών πλατφόρμας (§6.1) | payments (ADR-943) |
| Φ5 | Έως 3 προσφορές + σύγκριση (απόφαση 2 — πριν από την E2E) | document-registry · UI |
| E2E | «ιδιώτης `/me` → `+arch1`» μετά τη Φ5 (σενάριο 3 Google Pay ADR-ACC-030 §5.11) | — |

Εκτίμηση: ~30–45 αρχεία σε 5–6 τομείς ⇒ κατά N.8 απόφαση Giorgio για orchestrator ή Plan Mode ανά φάση.

## 6. Αποφάσεις Giorgio (2026-11-18) — «ό,τι κάνουν οι μεγάλοι, χωρίς εκπτώσεις»

1. **Τη διαφορά την κρίνει η πλατφόρμα** όταν ο ιδιοκτήτης είναι ιδιώτης (Airtasker · Upwork): ουρά διαφορών Nestor (super_admin) με τα ίδια τεκμήρια (χρονολόγιο, μηνύματα, αρχεία), ίδιο κράτημα χρημάτων, ίδια απόφαση «αποδέσμευση / επιστροφή / μερική». Στο γραφείο η διαφορά μένει όπως σήμερα (ADR-943).
2. **Οι πολλαπλές προσφορές (έως 3) είναι μέρος του πυρήνα**, όχι παρακολούθημα: στο Thumbtack και στο Airtasker το αίτημα σε λίγους **είναι** το προϊόν. Η Φ5 μπαίνει **πριν** από την E2E· η απευθείας ανάθεση σε έναν μένει ως δεύτερη διαδρομή (TaskRabbit). Το id της ανάθεσης δεν μπορεί πλέον να είναι ένα ανά (κάτοχος, ακίνητο, έγγραφο) ⇒ μοντέλο **αίτημα → έως 3 προσφορές → μία νικήτρια**, οι άλλες κλείνουν αυτόματα με ειδοποίηση (σχεδιασμός στη Φ1, ώστε η Φ5 να μη ξαναγράψει το σχήμα).
3. **Πρόσκληση επαγγελματία εκτός Nestor με email: ναι**, κάτω από τον κατάλογο. Οι αγορές leads (Thumbtack · Angi) δεν το δείχνουν δημόσια — η αναζήτηση 2026-11-18 δεν βρήκε πολιτική· το πρότυπο είναι το **Upwork Direct Contracts** (φέρνεις τον δικό σου συνεργάτη και παίρνεις την προστασία πληρωμής της πλατφόρμας — από γνώση, όχι επαληθευμένο στο web). Η αξία του Nestor είναι η ροή (στάδια, escrow, παράδοση), όχι το lead.

Επόμενο βήμα: απόφαση N.8 (orchestrator ή Plan Mode ανά φάση) και Φ1 σε νέα συνεδρία.

## 7. Φ1 — σχέδιο (εγκρίθηκε 2026-11-18) και διορθώσεις του §3 από τον κώδικα

### 7.1 Διορθώσεις (ο κώδικας κερδίζει, N.0.1)

- **Δ4 — ο επαγγελματίας του `/pro` ΔΕΝ είναι λογαριασμός (uid).** Ο κατάλογος δείχνει **βιτρίνες χώρων εταιρείας**
  (`agency_profiles/{companyId}`, `agency-profile.service.ts`), μαζί με τις άδειες που δήλωσε ο ίδιος (`ShowcaseLicence`).
  Πρότυπο **Upwork Agency Contracts** (επαληθευμένο 2026-11-18): το συμβόλαιο γίνεται με τον **οργανισμό**, και το **μέλος**
  που δουλεύει ορίζεται μετά. ⇒ `professional: {kind:'contact', contactId} | {kind:'workspace', companyId}`
  (`lib/document-validity/issuance-professional.ts`). Το μέλος που υπογράφει δένεται στη Φ3, ως προσθήκη `.default(null)`.
  **Πέρα από το Upwork**: το ΠΕΑ το υπογράφει **πρόσωπο με άδεια**, άρα το προσόν της προσφοράς βγαίνει από τη **δηλωμένη
  άδεια της βιτρίνας**, στον διακομιστή.
- **Δ3 — δεν υπάρχει έγκριση πριν από το `sent`** στη ροή §42. Ο ιδιοκτήτης εγκρίνει την **προσφορά** (`decide` στο `quoted`).
  Το «self-approved» = βάση απόφασης **`owner-self {uid}`** (Φ1β), χωρίς `ownerContactId` και χωρίς υπεύθυνο.

### 7.2 Μοντέλο «αίτημα → έως 3 προσφορές → μία νικήτρια» (RFQ → bids → award)

Πρότυπα: Fairmarkit · Oracle PeopleSoft Sourcing · Coupa (κατάσταση ανάθεσης σε **δύο επίπεδα**, γεγονός και προσφορά·
«Lost» ≠ «Declined»), Thumbtack (αίτημα σε λίγους).

- **Αίτημα**: νέα συλλογή `document_issuance_requests` (deny-all), ένα ανά (κάτοχος, ακίνητο, είδος), id με seed κατόχου
  (`<companyId>:…` / `user:<uid>:…`), `cycle`, `bids` ≤ 3, `award`, `closure`.
- **Προσφορά = ένα κανονικό `document_issuance_assignments`**, με την ίδια μηχανή σταδίων, τους ίδιους συνδέσμους και τα ίδια
  χρήματα ανά επαγγελματία. Id `hash(<requestId>:<cycle>:<professionalKey>)`. Η απευθείας ανάθεση γραφείου κρατά το
  **αμετάβλητο** id `hash(companyId:property:kind)`.
- **Ατομική ανάθεση**: `decide approved` στη νικήτρια + `award` + κλείσιμο των άλλων με λόγο «δεν επιλέχθηκε», σε **μία**
  συναλλαγή. Δεν υπάρχει ποτέ στιγμή με δύο «ανατέθηκε».

### 7.3 Φ1α — βιβλίο κατόχου + ένωση επαγγελματία (καμία αλλαγή συμπεριφοράς)

- `issuance-professional.ts` (νέο, leaf): `IssuanceProfessional`, `professionalContactIdOf`, `professionalKeyOf`,
  `professionalReferenceOf` (το σκέτο `contactId` για επαφή, αμετάβλητο από το §27, ώστε το γραμμένο ιστορικό και οι πίνακες
  ονομάτων να διαβάζονται ίδια) και `sameProfessional`.
- `IssuanceAssignmentRecord.professionalContactId` ⇒ **`professional`** (μία πηγή, ποτέ δύο πεδία). Το σύνορο του δίσκου
  διαβάζει το παλιό `professionalContactId` ως `{kind:'contact'}`. Αν υπάρχουν και τα δύο και διαφωνούν ⇒ `null` (fail-closed).
  Τα νέα έγγραφα γράφουν μόνο `professional`. Το σώμα του `propose` του γραφείου στο σύρμα **μένει** `professionalContactId`
  (`issuanceActionOf` ⇒ ένωση).
- Κάτοχος: `companyId` | `userId` στον δίσκο (`custodyOnly`). Δύο όψεις πάνω στο **ίδιο** σχήμα:
  `parseOwnedIssuanceAssignment` (`owner: CustodyScope`) και `parseIssuanceAssignment` (όψη γραφείου: ανάθεση ιδιώτη ⇒
  `null`, άρα οι ~59 αναγνώστες `assignment.companyId` μένουν δομικά τυφλοί στο προσωπικό βιβλίο, ADR-787 Ε-3 §3).
- Γραφέας: `IssuanceWrite.companyId` ⇒ **`ledger: IssuanceLedger`** (`issuance-ledger.ts`: `office` = seed §27 · `owned` = id
  ρητά από τον καλούντα). Η ανάγνωση στη συναλλαγή γίνεται με `isOwnedByCustody`. Το ιστορικό γράφεται στο ίδιο βιβλίο
  (`custodyOnly`, όπως οι δηλώσεις §37).
- Καλούντες: 6 γραφές με `officeLedger(companyId)`· 7 αναζητήσεις ονόματος με `professionalReferenceOf`· πρόχειρο μηνύματος
  και πρόσκληση χώρου: βιτρίνα ⇒ `no-email` (η πρόσκλησή της έρχεται στη Φ3)· υποψήφιοι / καταλληλότητα μόνο για επαφές.
- ⚠️ Οι στόχοι τηλεμετρίας μηνυμάτων (`IssuanceAssignmentTarget`) **μένουν** εταιρικοί: τους γενικεύει η Φ3, μαζί με τις
  προσκλήσεις. Αυτό είναι απόκλιση από το σχέδιο, δηλωμένη εδώ.
- Άγκυρα: `__tests__/issuance-assignment-schema.test.ts` (Σ1–Σ4 επαγγελματίας · Κ1–Κ3 κάτοχος · Τ1 id γραφείου byte προς
  byte). Fixtures 20 αρχείων tests στην ένωση· τα σπαρμένα παλιά έγγραφα μένουν όπως είναι, ως κάλυψη της ανάγνωσης παλιών.

### 7.4 Φ1β (μέρος 1) — ταυτότητες · πεδία προσφοράς · πυρήνας αιτήματος · βάση `owner-self`

- **Ταυτότητες (N.6)**: `disr` = αίτημα (`generateDeterministicDocumentIssuanceRequestId`, seed `<companyId>:…` / `user:<uid>:…`)·
  `dibd` = προσφορά (`generateDeterministicDocumentIssuanceBidId`, seed `<requestId>:<cycle>:<professionalKey>`). Η προσφορά
  ζει στο `document_issuance_assignments`, αλλά με **δικό της πρόθεμα** ⇒ δεν συμπίπτει ποτέ με το id απευθείας ανάθεσης
  (`dias`, αμετάβλητο). Συναρτήσεις: `issuanceRequestIdOf` · `bidIdOf` (`services/document-registry/issuance-request-schema.ts`).
- **Συλλογή** `COLLECTIONS.DOCUMENT_ISSUANCE_REQUESTS` (`document_issuance_requests`)· μπλοκ deny-all στο `firestore.rules`·
  γραμμή στο `coverage-manifest.ts`· σουίτα `document-issuance-requests.rules.test.ts` με σπαρμένο αίτημα **γραφείου και ιδιώτη**.
- **Διόρθωση του σχεδίου (ο κώδικας κερδίζει)**: το `tenant-config.ts` **δεν** παίρνει γραμμή. Περιγράφει τα ερωτήματα του
  πελάτη (`firestoreQueryService`)· οι deny-all συλλογές μόνο-διακομιστή (`property_upkeep_declarations` ·
  `document_issuance_assignments`) δεν είναι εκεί — το «πρότυπο `PROPERTY_UPKEEP_DECLARATIONS`» του σχεδίου δεν υπάρχει.
- **Πεδία προσφοράς** (όλα με προεπιλογή, καμία μετανάστευση): `requestId` · `cycle` στην ταυτότητα (και τα δύο ή κανένα —
  αλλιώς fail-closed)· `cancellation.reason: 'cancelled' | 'not-awarded'` (λεξιλόγιο `ISSUANCE_CANCELLATION_REASONS` στο
  `issuance-stage.ts`). Η πράξη `cancel` φέρει πλέον `reason`. Το βιβλίο `owned` φέρει `requestId` + `cycle`
  (`ledgerRequestOf`), και ο γραφέας τα αποθηκεύει.
- **Καθαρός πυρήνας** `lib/document-validity/issuance-bidding.ts`: `reduceIssuanceRequest` (invite · award · cancel) +
  `inviteCycleOf`. Όριο 3 · ίδιος επαγγελματίας ⇒ ιδεμποτές · η ανάθεση επιστρέφει **ποιες** προσφορές κλείνουν με
  «δεν επιλέχθηκε» (ο διακομιστής τις κλείνει στην ίδια συναλλαγή) · με ανοιχτή νικήτρια καμία νέα πρόσκληση και καμία ακύρωση
  αιτήματος (ακυρώνεται η ίδια η ανάθεση) · νέος κύκλος μόνο όταν ο προηγούμενος τελείωσε. Η ολοκλήρωση **δεν** γράφεται στο
  αίτημα: παράγεται από το μητρώο (`awardedBidOpen` από τον διακομιστή).
- **Βάση `owner-self` (Δ3)**: νέος actor `owner` (ο ιδιώτης στο δικό του βιβλίο) — μόνο πρόταση, απόφαση, ακύρωση. Το
  `ownerContactId` μετακόμισε **μέσα** στις δύο βάσεις γραφείου (ίδιο σχήμα δίσκου)· ρωτιέται με `decisionOwnerContactIdOf`.
  Οι 5 αναγνώστες στενεύτηκαν (`RegistryIssuanceStep.tsx` · `issuance-advance-link.ts` · `issuance-advance-payer.ts` ·
  `issuance-agreement-parties.server.ts` · `issuance-engagement-host-adapter.ts`)· σε διαδρομή γραφείου η απόφαση ιδιώτη δεν
  φτάνει ποτέ (`parseIssuanceAssignment` ⇒ `null`). Η πολιτική «ποιος κάνει ποια πράξη» (`actorMayAct`) μετακόμισε στο
  `issuance-actor.ts` (N.7.1: ο μειωτής 504 ⇒ 486 γραμμές).
- **Μένουν για τη Φ1β (μέρος 2)**: writer/actor `owner` στον γραφέα · κοινός κριτής υποκειμένου (γενίκευση `readUpkeepSubject`,
  `latestIssuedOn` ιδιώτη) · βιτρίνα επαγγελματία (`agency_profiles` + `qualifiesFor`) · `issuance-request.service.ts` + route +
  `personal-scope-consumers` + πύλες 3.78/3.92. ⚠️ Η άγκυρα πλήθους `allow` του `rules-liveness-gate.test.js` (+2 από το νέο
  μπλοκ) **δεν** ενημερώθηκε: θέλει μέτρηση με την πύλη (ήδη αποκλίνουσα, βλ. σχόλιο της άγκυρας).

### 7.5 Φ1β (μέρος 2) — διακομιστής του αιτήματος προσφορών

- **Writer `owner`** στον ΕΝΑ γραφέα (`IssuanceWriter` · `actorOf` · CAS με `expectedStage` όπως το γραφείο) · `performerOf` ⇒ `uid`.
- **Κριτής υποκειμένου**: το `readUpkeepSubject` (§36/§37) χρησιμοποιείται **όπως είναι**: δίνει ήδη ακίνητο + βιβλίο από
  `mayAdminister(custodyOf(…))` (ξένο ⇒ `absent`/404 · αποσυρμένο ⇒ `retired`/409). Η «γενίκευση» του σχεδίου δεν χρειάστηκε
  δεύτερη συνάρτηση (ο κώδικας κερδίζει). **Φ1: μόνο βιβλίο ιδιώτη** — θεματοφυλακή γραφείου ⇒ `office-ledger` (το γραφείο έχει
  την απευθείας ανάθεση §27· αίτημα γραφείου θέλει κριτή υπευθύνου §26, εκτός Φ1).
- **`latestIssuedOn` ιδιώτη — ΕΝΑΣ κανόνας, καμία δεύτερη μετάφραση.** Αναγνώστης `files_personal` ανά ακίνητο **δεν υπήρχε**.
  Επαληθεύτηκε ότι ο ΕΝΑΣ γραφέας γράφει `documentFacts` και σε `files_personal` (εισαγωγή ΠΕΑ ιδιώτη · μεταβίβαση), άρα ο
  φάκελος είναι πραγματική πηγή. Χτίστηκε από υπάρχοντα κομμάτια:
  - `readDossierReadyFileDocs` — το **ΕΝΑ** ερώτημα του φακέλου (ίδιος δείκτης)· το `readDossierReadyFiles` γίνεται προβολή του.
  - `dossierRegistryFileOf` — οι **ΙΔΙΟΙ** κριτές (α)/(γ) του μητρώου, με ρητή απόδοση στο ακίνητο του φακέλου.
  - `owner-property-documents.server.ts` — δήλωση `energy` + αρχεία φακέλου μέσω του **ίδιου** `registryDocumentsOf`· ο κάτοχος
    ρωτιέται δύο φορές (φάκελος του ιδιώτη **και** αρχεία του κατόχου του)· θεματοφυλακή γραφείου ⇒ κανένα `files_personal`
    (ίδιος κανόνας με το `ownerPeaFileScope`). Πετά σε βλάβη: «κανένα έγγραφο» από άγνοια θα άνοιγε ολοκληρωμένη ανάθεση.
  - `latestIssuedOnOfDocuments` — ο κανόνας «νεότερο `issuedOn`» πάνω σε **έγγραφα**· το `latestIssuedOnByKey` τον καλεί.
  - `subjectLatestIssuedOn` (`issuance-latest-issued.server.ts`) — ανά βιβλίο: γραφείο ⇒ το μητρώο του, ιδιώτης ⇒ τα παραπάνω.
- **Βιτρίνα ⇒ προσόν**: `lookupAgencyProfile` (μη δημόσια ⇒ `professional-unavailable` · βλάβη ⇒ `unavailable`, ποτέ ισοπέδωση) +
  `showcaseIssuanceCredential` (`lib/document-validity/issuance-showcase-credential.ts`) πάνω στον **ΙΔΙΟ** κριτή με το φίλτρο
  `document:<είδος>` του `/pro` (`showcaseHasQualification`): ό,τι ο κατάλογος δείχνει «μπορεί να εκδώσει» είναι ακριβώς ό,τι
  δέχεται η πρόσκληση. Αριθμός μητρώου = της απόδειξης που κάλυψε το προσόν· χωρίς άδεια ⇒ `unqualified`.
- **Service** `issuance-request.service.ts` + I/O `issuance-requests.server.ts`, **μία συναλλαγή ανά πράξη**:
  - `invite` — αίτημα + `propose` στην προσφορά (`owned` ledger, `bidIdOf` στον κύκλο του `inviteCycleOf`).
  - `award` — `decide approved` (`owner-self`, χωρίς κανάλι/επαφή) στη νικήτρια + `cancel{not-awarded}` στις `closing.bidIds` +
    αίτημα. Προσφορά που ο άνθρωπος είδε ήδη κλειστή (`null`) και είναι κλειστή παραλείπεται· κάθε άλλη άρνηση ακυρώνει **όλη**
    την πράξη (all-or-nothing).
  - `cancel` — αίτημα + `cancel{cancelled}` σε όλες τις προσφορές του κύκλου.
  - CAS σε δύο επίπεδα: `expectedCycle` **και** `expectedStages` για **κάθε** προσφορά του κύκλου (προσφορά που δεν είδε ⇒ `stale`).
  - `awardedBidOpen` διαβάζεται μέσα στη συναλλαγή (`readLedgerIssuanceInTx`). Ιστορικό ADR-195 **μετά** την επιτυχία.
  - Για την ανάγνωση εξάγεται ο ΕΝΑΣ κανόνας «ανάθεση αυτού του βιβλίου» (`ownedIssuanceRecordOf`), μέσα και έξω από συναλλαγή.
- **Σύρμα** `lib/document-validity/issuance-bidding-request.ts`: σώμα (`invite` · `award` · `cancel`) · ερώτημα · ο ΕΝΑΣ πίνακας
  αρνήσεων `ISSUANCE_REQUEST_ERROR_CODES` (HTTP + κωδικός, κανένα `default`).
- **Route** `app/api/document-registry/issuance-requests/route.ts`: `withPersonalOrOrgAuth` (ιδεμποτία ADR-872 μέσα στο σύνορο,
  CHECK 3.92) + `mayDecide` (πρότυπο `upkeep-declarations`) · GET `{request, bids, canAct}` · PUT · `withStandardRateLimit`
  (κανένα πρόθεμα του πίνακα δεν καλύπτει το `/api/document-registry` ⇒ `declared-over-default`, CHECK 3.78) · δήλωση με λόγο
  στο `personal-scope-consumers.test.ts`.
- **Tests** `services/document-registry/__tests__/issuance-request.service.test.ts`: ξένο / υπό γραφείο / ανύπαρκτο ⇒ `absent`
  χωρίς εγγραφή · `retired` · `office-ledger` · πρόσκληση σε προσωπικό βιβλίο με προσόν από τη βιτρίνα · ιδεμποτία · `stale` ·
  `bid-limit` · αρνήσεις βιτρίνας · **ατομική ανάθεση** (και all-or-nothing σε `stale`) · ακύρωση · GET. **Δεν έτρεξαν** (εντολή Giorgio).
- ⏭️ Μένουν: ειδοποίηση επαγγελματία και χώρος συνεργασίας για προσφορά βιτρίνας (Φ3 · Δ5/Δ6) · UI `/me` (Φ2) · άγκυρα
  πλήθους `allow` του `rules-liveness-gate.test.js` (από το μέρος 1).

### 7.6 Φ2 — σχέδιο (εγκρίθηκε 2026-11-18, Plan Mode)

- **Διόρθωση του §5 (ο κώδικας κερδίζει)**: οι όψεις `EngagedIssuance*` (`components/conveyance/my-cases/`) είναι
  δεμένες στην πλευρά του **επαγγελματία** (δεύτερο πρόσωπο, `hostCompanyId`, δεδομένα από `/api/engagements/…/case`)
  και δείχνουν μόνο το **τρέχον** στάδιο — όχι χρονολόγιο. Επαναχρησιμοποιούνται οι πίνακες ετικετών
  (`issuance-labels.ts`) και το `quoteLines(t, record)` (`registry-issuance-quote-lines.tsx`)· το χρονολόγιο ακολουθεί το
  `IssuanceAdvanceTimelineList.tsx`.
- **Κλειστό μέχρι τη Φ3** (απόφαση Giorgio): διακόπτης `OWNER_ISSUANCE_REQUESTS: false` στο `config/feature-flags.ts`.
  Χωρίς ειδοποίηση επαγγελματία (Φ3) ένα αίτημα δεν το βλέπει κανείς ⇒ καμία ενότητα στο `/me`, κανένα κουμπί στο `/pro`.
- **Δομή**: client (`document-registry.client.ts`) · καθαρό μοντέλο όψης (`issuance-request-view-model.ts`: CAS εισόδων,
  μπάλα ιδιώτη, όριο από τον **ίδιο** πυρήνα) · hooks **όχι αισιόδοξα** (CAS, ο server αποφασίζει — όπως το
  `useUpkeepDeclaration`) · ενότητα κάτω από το `PropertyUpkeepSection` · πλαίσιο `/pro` ως **υπόδειξη** (ο server
  ξανακρίνει κατοχή) με επέκταση του `documentIssuerSearchHref`, όχι δεύτερο δημιουργό URL.
- **Υλοποίηση Βημάτων 2–7 (2026-11-19, διακόπτης ΚΛΕΙΣΤΟΣ)**:
  - **Σύρμα**: οι τύποι όψης μετακόμισαν από το `issuance-requests.server.ts` στο `issuance-bidding-request.ts`
    (`IssuanceBidView` · `IssuanceBiddingView` · `IssuanceBiddingResponse` = όψη + `canAct`): ένας ορισμός για τον διακομιστή
    που γράφει και την οθόνη που διαβάζει. Μετονομασία `IssuanceRequestView` ⇒ `IssuanceBiddingView`, γιατί το όνομα το είχε
    ήδη άλλος τύπος (`types/issuance-document-request.ts`, αιτήματα εγγράφων ADR-942). `issuanceRequestRefusalOfCode` = ιδίωμα upkeep.
  - **Client**: `ISSUANCE_REQUESTS_URL` · `fetchIssuanceRequest` (`ready | unavailable | failed`) · `saveIssuanceRequestAction`
    μέσω του `putRegistryAction` (`Idempotency-Key` από το `apiClient.put`, CHECK 3.92).
  - **Μοντέλο όψης** `lib/document-validity/issuance-request-view-model.ts`: `requestPhaseOf` · `expectedCycleOf` ·
    `expectedStagesOf` · `ownerBallOf` · `canAwardBid` · `canCancelRequest` · `inviteVerdictOf` / `canInviteMore` (ρωτούν τον
    **ίδιο** `reduceIssuanceRequest`, κανένα δεύτερο όριο) · `bidTimelineOf` (χρονολόγιο από τα γεγονότα, «δεν επιλέχθηκε» ≠
    «ακυρώθηκε») · `ISSUANCE_REQUEST_KINDS` (**παράγεται** από τον κατάλογο: ό,τι εκδίδει επαγγελματίας).
  - **Hooks**: `useIssuanceRequest` (πρότυπο `usePropertyUpkeep`) · `useIssuanceRequestAction` (όχι αισιόδοξα, πρότυπο
    `useUpkeepDeclaration`· άρνηση με κωδικό ⇒ ξαναδιάβασμα, ώστε ο άνθρωπος να ξανακρίνει τον νέο κόσμο).
  - **`/me`** `OwnerIssuanceRequestSection` + `OwnerIssuanceBidList` + `owner-issuance-labels.ts`: **ένας** πίνακας για όλα τα
    είδη (Thumbtack «Projects» · Block: ένα σημείο για όλα τα αιτήματα), μία γραμμή ανά είδος. Επιβεβαίωση (`ConfirmDialog`)
    πριν από «Επιλογή» και «Ακύρωση αιτήματος», γιατί κλείνουν άλλες προσφορές. Η επωνυμία βγαίνει από το `usePublicAgency`
    (ένα έγγραφο κατά ταυτότητα). Το `IssuanceAdvanceTimelineList` έγινε **γενικό** (`{kind, at}`): το ίδιο συστατικό και για τα
    στάδια. Mount με `dynamic()` μετά το `PropertyUpkeepSection`, φραγμένο με `isAppFeatureEnabled('OWNER_ISSUANCE_REQUESTS')`.
  - **`/pro`**: `lib/agency/issuance-context-query.ts` (`forProperty` · `forDocument`, υπόδειξη, και τα δύο ή κανένα)·
    `documentIssuerSearchHref(kind, adminId, forProperty)` και `agencyProfileRoute(segment, issuance)` **επεκτάθηκαν**, δεν
    γράφτηκε δεύτερος δημιουργός· το `apply` του καταλόγου κρατά το πλαίσιο σε κάθε αλλαγή φίλτρου. Ο πάροχος
    `AgencyIssuanceQuoteProvider` (στο `pro/page.tsx` και στο `AgencyProfileQuoteSlot`) κάνει **μία** ανάγνωση για όλες τις
    κάρτες· κλειστός διακόπτης ή χωρίς πλαίσιο ⇒ σκέτα παιδιά, καμία κλήση. `AgencyRequestQuoteButton` (`dynamic`): εμφανίζεται
    μόνο αν το `showcaseIssuanceCredential` (ο **ίδιος** κριτής με την πρόσκληση) βρίσκει προσόν· λέει «Ζητήθηκε» / «έφτασες
    τις 3» **πριν** το πάτημα· ανώνυμος ⇒ `loginHrefForCurrentLocation`· επιτυχία ⇒ πίσω στο ακίνητο. Λωρίδα
    `AgencyIssuanceContextBar` («Ζητάς προσφορά για: …» + πόσες έχεις + επιστροφή).
  - **i18n**: `document-registry:ownerIssuance.*` · `property-market:mandate.directory.issuanceQuote.*` (el + en, ICU πληθυντικός
    στο `bidsCount`).
  - ✅ **Αποφάσεις (2026-11-19, πρακτική Thumbtack · Angi · Procore — ο Giorgio ανέθεσε την επιλογή)**:
    (α) **Φωνή ιδιώτη**: `OWNER_STAGE_KEYS` (`document-registry:ownerIssuance.stage.*`), ολικός χάρτης πάνω στο
    `IssuanceStage` — ίδια μηχανή καταστάσεων, άλλος ομιλητής (Procore: η ίδια κατάσταση γράφεται ανά ρόλο). Οι λέξεις του
    γραφείου έλεγαν στον ίδιο τον ιδιοκτήτη «αναμένει έγκριση του ιδιοκτήτη».
    (β) **Μπάλα ιδιώτη = δικός της ολικός πίνακας** (`OWNER_BALL`), όχι `office ⇒ owner`: «Σειρά σου» **μόνο** όπου υπάρχει
    πράξη (`quoted` ⇒ «Επιλογή» · `declined` ⇒ «ζήτησε από άλλον»). Το `proposed` (και το παλιό `ownerApproved`) ⇒
    `professional`: στον ιδιώτη η πρόταση **είναι** η έγκριση (Δ3) και την ειδοποίηση τη στέλνει η πλατφόρμα (Φ3) — κάλεσμα
    χωρίς κουμπί θα ήταν αδιέξοδο. **Διορθώνει** τη φράση του Δ3 «η μπάλα `office` λύνεται σε `owner`».
    (γ) **Περιοχή από το ακίνητο, στο `/pro`**: όταν ο κατάλογος ανοίγει «για» ακίνητο, το `MyPropertyFilter` προεπιλέγει
    **μία φορά** την περιοχή του με τον **ίδιο** κριτή (`ownerPropertyWhere`) και τον ίδιο δρόμο (`onPick`) — ρητή περιοχή
    στη διεύθυνση νικά, η αφαίρεση δεν ξαναγυρίζει, ακίνητο χωρίς αποδείξιμη περιοχή ⇒ χωρίς περιοχή. Καμία αλλαγή server,
    η θέση δεν μπαίνει στη διεύθυνση, η καρτέλα ακινήτου δεν κατεβάζει ευρετήριο ορίων.
    (δ) Ο πάροχος εισάγεται στατικά στο `/pro` ⇒ αναπαραγωγή route slices `pro` / `pro__alias` και `src/types/i18n.ts`
    (CHECK 3.33 / 3.34).
  - ✅ **Επιφάνειες αντί για τοπικό `next/dynamic` (2026-11-19, CHECK 3.34 · ADR-744 §27)**: ο γεννήτορας αρνήθηκε το αρχικό
    σχέδιο (χρέος εισδοχής 330 → 359: καρέ με ωμά κλειδιά). Τώρα: **μία** επιφάνεια `AgencyIssuanceQuote`
    (`mandate/issuance-quote-surfaces.tsx` → `AgencyIssuanceQuoteSurface`, `slot` = `context-bar` | `request-button`) και
    **μία** `OwnerIssuanceRequestSection` (`owner-property/owner-issuance-surfaces.tsx`), δηλωμένες στο `lazyRouteRegistries`.
    Ο πάροχος `AgencyIssuanceQuoteProvider` έγινε **χωρίς κανένα namespace** (εκθέτει `revalidate`· η πράξη
    `useIssuanceRequestAction` ζει στο κουμπί — ο διακομιστής κρίνει όριο/CAS, κανένα κοινό φρένο δεν χρειάζεται) και το hook
    πράξης ζητά μόνο `document-registry`. Το `AgencyProfileQuoteSlot` εισάγεται στατικά, με δικό του όριο `<Suspense>`
    (`useSearchParams`, CHECK 3.55). Κατάστιχο `lazyRouteMountNamespaces` +7, σφράγιση 110 → 117 με γραμμένο λόγο· χρέος
    εισδοχής 330 (αμετάβλητο).
  - Άγκυρες: `owner-issuance-request-section.test.tsx` (Ε1–Ε6: σύνδεσμος καταλόγου · μόνο ανάγνωση · επιβεβαίωση + CAS
    στην επιλογή/ακύρωση · `proposed` χωρίς «Σειρά σου» · άρνηση · βλάβη φόρτωσης) · `issuance-quote-directory.test.tsx`
    (Π1–Π3: διακόπτης κλειστός ⇒ καμία ανάγνωση · μισό πλαίσιο ⇒ τίποτα · Ζ1–Ζ3: προεπιλογή περιοχής μία φορά, η αφαίρεση δεν
    ξαναγυρίζει, ρητή περιοχή νικά). Μετάλλαξη 2/2 (μπάλα `proposed` · φρένο «μία φορά») ⇒ 4 κόκκινα.
  - Άγκυρες (**δεν έτρεξαν**, εντολή Giorgio): `issuance-request-view-model.test.ts` · `issuance-context-query.test.ts`.

### 7.7 Φ3 — σχέδιο (εγκρίθηκε 2026-11-19, Plan Mode) και Φ3α

**Πρακτική (επαληθευμένη 2026-11-19)**: Upwork Agency. Η πρόσκληση φτάνει στα **εισερχόμενα του γραφείου** με ειδοποίηση.
Οι υπεύθυνοι του γραφείου απαντούν για λογαριασμό του και ορίζουν **ποιο μέλος** κάνει τη δουλειά.
Στο Thumbtack η ταχύτητα απάντησης είναι ο ισχυρότερος παράγοντας ανάθεσης.
Η άδεια ζει **κάτω από τον πόρο** (Drive `files/{id}/permissions`), όπως ήδη ο φάκελος ιδιώτη (ADR-916 Φ-Ε1).

**Υποφάσεις**:
- Φ3α — actor μέλους γραφείου (αυτή η ενότητα).
- Φ3β — ειδοποίηση στους `activeWorkspaceAdministrators` + εισερχόμενα `(app)/o/[workspace]` + φάκελος προσφοράς με εμβέλεια
  προσφοράς + route.
- Φ3γ — engagement στο `document_issuance_assignments/{id}/engagements`: τρίτο σκέλος του `EngagementHome`, ολικοί
  διακόπτες, κανόνες.
- Φ3δ — κείμενα με `hostKind` (ICU `select` στα locale · διακριτή ένωση στα TS emails).

**Φ3α — υλοποίηση (καθαρός πυρήνας, καμία UI, διακόπτης κλειστός)**:
- **Η πρόσκληση του ιδιώτη ΕΙΝΑΙ η αποστολή** (Δ3, Thumbtack): η πρόταση του actor `owner` γράφει στην ίδια πράξη μήνυμα
  της πλατφόρμας. Το μήνυμα έχει `channel: PLATFORM_NOTICE_CHANNEL` (`nestor-inbox`), χωρίς σύνδεσμο και χωρίς κωδικό
  (`platformNoticeOf`, `issuance-actor.ts`) ⇒ στάδιο `sent`.
  - Η ίδια πρόσκληση ξανά είναι ιδεμποτής (`sameProposal`).
  - Ο ιδιώτης προσκαλεί **μόνο** βιτρίνα (επαφή ⇒ `actor-refused`).
  - Η πρόταση του γραφείου μένει `proposed`, χωρίς αλλαγή.
  - Το χρονολόγιο του ιδιώτη δείχνει **μία** γραμμή «ζητήθηκε», όχι δύο ταυτόχρονες.
- **Δύο σύνολα καναλιών**:
  - `NOTICE_CHANNELS` = ό,τι καταγράφει άνθρωπος (`RecordableNoticeChannel`, το μενού του γραφείου και το σύρμα).
  - `STORED_NOTICE_CHANNELS` = και το κανάλι της πλατφόρμας (δίσκος · `CHANNEL_KEYS` · `issuance.channel.nestor-inbox` el+en).
- **Actor `workspace-member {uid, companyId}`**: μόνο `respond` + `quote`.
  - Μόνο σε μήνυμα της πλατφόρμας **προς το δικό του** γραφείο (`isPlatformBidTo`).
  - Ξένο γραφείο · απευθείας ανάθεση γραφείου · σύνδεσμος σε αίτημα πλατφόρμας ⇒ `actor-refused`.
  - Βάσεις `{basis:'workspace-member'}` και `{by:'workspace-member', uid, companyId, signerUid}`. Το `responseBasisOf` /
    `quoteSubmissionOf` κρίνουν πλέον πάνω σε `{notice, professional}`.
  - Writer `workspace-member` με CAS · ίχνος = `uid`.
- **Διόρθωση του §7.1 (ο κώδικας κερδίζει)**: το μέλος που υπογράφει **δεν** μπαίνει στο `issuance-professional.ts`.
  - Μπαίνει στην **προσφορά** (`signerUid`): η πρόσκληση πάει στο γραφείο, και ποιος υπογράφει είναι όρος της προσφοράς
    (Upwork: ορίζεται από τον business manager, μια αναθεώρηση μπορεί να τον αλλάξει).
  - Υποχρεωτικό για μέλος, απαγορευμένο για σύνδεσμο/καταγραφή. Την ιδιότητα μέλους την κρίνει ο διακομιστής (Φ3β).
- **`IssuanceAssignmentTarget` ⇒ `{ledger, propertyId, documentKind}`** (το χρέος του §7.3): η τηλεμετρία μηνυμάτων /
  υπενθυμίσεων βρίσκει τη διεύθυνση με το `ledgerAssignmentIdOf` και ξαναγράφει με το σχήμα δίσκου του γραφέα.
  - Οι τρεις καλούντες περνούν `officeLedger(companyId)`.
  - ⚠️ Δηλωμένο όριο: το `recordIssuanceObservation` (webhook παράδοσης email) μένει εταιρικό. Αφορά μόνο email-συνδέσμους
    σε επαφή, που στο προσωπικό βιβλίο δεν υπάρχουν.
- Άγκυρες:
  - `issuance-workspace-member.test.ts`: πρόσκληση = αποστολή · ιδεμποτία · επαφή από ιδιώτη · ροή γραφείου αμετάβλητη ·
    προσφορά/άρνηση μέλους · χωρίς υπογράφοντα · ξένο γραφείο · σύνδεσμος · πράξεις εκτός ρόλου.
  - `issuance-assignment-schema.test.ts` Β1–Β2.
  - `issuance-owner-self.test.ts` και `issuance-request.service.test.ts` περνούν πλέον από τον **πραγματικό** δρόμο του μέλους
    αντί για καταγραφή γραφείου. **Δεν έτρεξαν** (εντολή Giorgio).
- Εκκρεμεί η αναπαραγωγή `src/types/i18n.ts` (νέο κλειδί `issuance.channel.nestor-inbox`) — γεννήτορας μόνο με έγκριση.

## 8. Δ4β — «Ανάθεση στον δικό μου επαγγελματία» (εγκρίθηκε 2026-12-01)

Τροποποιεί τη **Δ4** και υλοποιεί την **§6 απόφαση 3** («πρόσκληση επαγγελματία εκτός Nestor με email: ναι»), που έμενε
ανυλοποίητη. Αφετηρία: στον οδηγό της μόνιμης υποχρέωσης (ADR-915 §47.6) ο ιδιώτης είχε μόνο τη φράση «αναθέστε του
απευθείας», δηλαδή ανάθεση **εκτός** εφαρμογής.

### 8.1 Ευρήματα (επαληθευμένα στον κώδικα, 2026-12-01)
- Το «Οι επαφές μου» (`/first-contacts`, `api/first-contacts/mine`) είναι **ημερολόγιο πρώτων επαφών** (ποιους πλησίασε ο
  ιδιώτης), **όχι** βιβλίο επαφών. Η συλλογή `contacts` είναι μόνο εταιρική (κανόνας create: `companyId == getUserCompanyId()`).
- Η μηχανή συνδέσμου §28/§29 (απάντηση · προσφορά §42 · υπενθυμίσεις · ένσταση) είναι **δεμένη στο γραφείο**:
  `officeLedger(invitation.companyId)` σε 6 σημεία του `server/issuance-invitations/*` και παραλήπτης από
  `readOwnedContactDocs(companyId)`. Ο καθαρός πυρήνας (`responseBasisOf` · `quoteSubmissionOf`) είναι **ήδη** γενικός.

### 8.2 Έρευνα (2026-12-01, επίσημες σελίδες όπου βρέθηκαν)
- **Οι αγορές δεν το κάνουν:** Thumbtack «Your Team» = μόνο όσοι προσλήφθηκαν εντός πλατφόρμας· Angi: καμία ροή.
  Zillow · Idealista: **δεν βρέθηκε τίποτα** (όχι επαληθευμένη απουσία).
- **Το κάνουν τα εργαλεία ροής:** Houzz Pro Subcontractor Dashboard (σύνδεσμος ανά έργο, χωρίς λογαριασμό — παλιότερη
  σελίδα βοήθειας λέει το αντίθετο) · Jobber / Housecall Pro (σύνδεσμος που λήγει σε 24 ώρες / 7 ημέρες, επαλήθευση με
  τα 4 τελευταία ψηφία του τηλεφώνου, επαναποστολή). AppFolio / Rentvine: υποχρεωτικός λογαριασμός + 2FA. Odoo: token
  που **δεν λήγει** εξ ορισμού.
- **Κενό που ξεπερνάμε:** κανείς δεν τεκμηριώνει **ανάκληση**, και κανείς δεν **ενώνει** τον εξωτερικό επαγγελματία με
  τον λογαριασμό που θα ανοίξει αργότερα.

### 8.3 Απόφαση
1. **Τρίτο είδος στην ένωση**: `{kind:'invitee', inviteeId}` (`issuance-professional.ts`). Ζει στα **«οι επαγγελματίες
   μου»** ενός κατόχου — **όχι** γενικό προσωπικό βιβλίο επαφών (ένα πράγμα, ένα σημείο).
2. **Ποιος ονομάζει ποιον** (`proposerMayName`, `issuance-actor.ts`): ο ιδιώτης `workspace` ή `invitee`, **ποτέ** `contact`·
   το γραφείο **ποτέ** `invitee`.
3. **Ο ιδιώτης στέλνει τον σύνδεσμο**: `OWNER_ACTIONS` += `notify`, με στενή κρίση `ownerMayNotify` — μόνο σε `invitee`,
   μόνο `email` **με** `invitationId`. Ενημέρωση χωρίς σύνδεσμο απαγορεύεται: δεν υπάρχει γραφείο να καταγράψει την
   απάντηση, άρα η ανάθεση θα πάγωνε στο `sent`.
4. **Μήνυμα πλατφόρμας μόνο για βιτρίνα**: `platformNoticeOf(actor, professional)` — η πρόταση `invitee` μένει
   `proposed` ώσπου να φύγει ο σύνδεσμος.
5. **ΜΙΑ κατάταξη** (`rankIssuanceProfessionals`, κλειδί `professionalKeyOf`, φίλτρο `accepts` ανά καλούντα): «στην
   επόμενη λήξη προτείνεται πρώτος» είναι η ίδια κρίση για γραφείο και ιδιώτη. Το `rankIssuanceCandidates` του γραφείου
   μένει με το ίδιο σχήμα (περιτύλιγμα που δέχεται μόνο επαφές).

### 8.4 Φάσεις
- **Φ1 — καθαρός πυρήνας ✅ (2026-12-01)**, jest ✅ (20 σουίτες `issuance-*`, 322/322 — με έγκριση Giorgio): ένωση · σχήμα δίσκου · κρίσεις
  actor · κατάταξη. Άγκυρα `issuance-owner-invitee.test.ts` (ροή · αρνήσεις · σχήμα · κλειδί · κατάταξη).
- **Φ2 — server ⏳**: συλλογή `owner_professionals` (deny-all, ντετερμινιστικό enterprise id ανά κάτοχο + κανονικοποιημένο
  email) · σκέλος βιβλίου `owned-direct` · η πρόσκληση κουβαλά το βιβλίο της (`invitationLedgerOf`, αντικαθιστά τα 6
  `officeLedger`) · γενίκευση του `recordIssuanceObservation` · route ανάθεσης του ιδιώτη (ιδεμποτία ADR-872). Θα
  επαληθευτεί ποια διαδρομή **παράδοσης εγγράφου** έχει ο actor `link`.
- **Φ2 — σχέδιο (εγκρίθηκε 2026-12-01, Plan Mode)**: τρεις υποφάσεις, καθεμία με δικό της commit.
  - **Εύρημα (επαληθευμένο)**: ο επαγγελματίας **δεν** μπορεί σήμερα να παραδώσει το έγγραφο από την εφαρμογή.
    - Ο σύνδεσμος κάνει μόνο `decide` · `respond` · `quote` (`issuance-actor.ts` `LINK_ACTIONS`).
    - Τα στάδια σταματούν στο `accepted`· η ολοκλήρωση **παράγεται** από το νεότερο έγγραφο (`isIssuanceFulfilled`).
    - Ο χώρος §39 δεν έχει ανέβασμα· το `contributions` είναι μόνο μεταβίβασης.
    - Απόφαση Giorgio: «ό,τι κάνουν οι μεγάλοι» ⇒ η παράδοση μπαίνει στη Φ2.
  - **Έρευνα (2026-12-01)**:
    - Upwork «Submit work»: 14 ημέρες για αποδοχή ή «Request changes», αλλιώς αυτόματη αποδέσμευση· η επανυποβολή ξαναμετρά.
    - Fiverr «Deliver»: 3 ημέρες, παράταση έως 5.
    - Box File Request: ανέβασμα χωρίς λογαριασμό, με επαλήθευση email και token που λήγει.
    - Houzz Pro: ανέβασμα χωρίς λογαριασμό **δεν** επαληθεύτηκε.
  - **Φ2α** — συλλογή `owner_professionals` · βιβλίο `owned-direct` · η πρόσκληση κουβαλά το βιβλίο της (δύο όψεις, όπως η ανάθεση: η όψη γραφείου βγάζει `null` για ιδιώτη) · **ένας** αναγνώστης πλαισίου συνδέσμου (`IssuanceLinkContext`) στη θέση του `ResolvedLink.registry` · `recordIssuanceObservation` μέσω του βιβλίου της πρόσκλησης · ρητές αρνήσεις (προκαταβολή · συνιδιοκτήτες · γέφυρα §39) για το βιβλίο ιδιώτη.
  - **Φ2β** — κοινή σταδιοποίηση αποστολής για γραφείο και ιδιώτη · email με `host: office|owner` · route `owner-direct` (μία συναλλαγή: upsert → `propose` → σύνδεσμος → `notify`) · στάδιο στο GET `upkeep-declarations`.
  - **Φ2γ** — παράδοση μέσω συνδέσμου: `deliver` (link, από `accepted`) ⇒ στάδιο `delivered`, μπάλα στον ιδιώτη ⇒ `review-delivery` (αποδοχή / «χρειάζεται διόρθωση»).
    - Bytes: συνεχιζόμενη συνεδρία σε καραντίνα (`resumable-upload-session.ts`) + εισιτήριο από **κοινό** `upload-ticket.ts`, που εξάγεται από το `tour-upload-ticket.ts`.
    - Προαγωγή στο `files_personal` με το μοτίβο του `handover-delivery-copy.server.ts`.
    - Ο κανόνας ολοκλήρωσης μένει **ένας**: αγνοεί το αρχείο «σε έλεγχο».
    - ⏳ **Απόφαση**: αυτόματη αποδοχή σε 14 ημέρες **μόνο** αν το έγγραφο επιβεβαιώνει είδος · ημερομηνία · αριθμό μητρώου.
- **Φ2α — πρόοδος (2026-12-01, χωρίς commit · χωρίς tests)**:
  - ✅ Βιβλίο: `IssuanceLedger` += `owned-direct` (`ownedDirectLedger(uid)`). Id από το **ίδιο** `issuanceAssignmentIdOf` με seed `user:<uid>` (ένας τόπος: `directSeedOwnerOf`).
  - ✅ Ταυτότητα (N.6): πρόθεμα `oprf` · `generateDeterministicOwnerProfessionalId`.
  - ✅ Συλλογή `COLLECTIONS.OWNER_PROFESSIONALS` · μπλοκ deny-all στο `firestore.rules` · γραμμή στο `coverage-manifest.ts` · σουίτα `owner-professionals.rules.test.ts` (δεν έτρεξε).
  - ⚠️ Η άγκυρα πλήθους `allow` του `rules-liveness-gate.test.js` (+2) **δεν** ενημερώθηκε: αποκλίνει ήδη (+8 χωρίς απόδοση, 2026-11-16) και θέλει μέτρηση με την πύλη.
  - ✅ **Σχήμα πρόσκλησης — δύο όψεις** (`types/issuance-invitation.ts` · `issuance-invitation-kind.ts`). Επαλήθευση στον κώδικα ⇒ **απόκλιση από την πρόταση του handoff**: ο κάτοχος γράφεται **επίπεδος** (`custodyOnly` ⇒ `companyId` **ή** `userId`), όχι εμφωλευμένο `owner`. Είναι το δόγμα δίσκου της ανάθεσης (`StoredIssuanceAssignment`) με τον **ίδιο** κριτή (`custodyScopeFromData`), και τα παλιά έγγραφα γραφείου μένουν έγκυρα χωρίς κανόνα συμφιλίωσης για τον κάτοχο.
    - Ο παραλήπτης είναι ένωση `recipient: contact | invitee`. Τα νέα έγγραφα γράφουν **μόνο** αυτή. Τα παλιά (`contactId`) διαβάζονται από τον **κοινό** κανόνα `unionOrLegacyContact` (`lib/document-validity/legacy-contact-union.ts`), και αν ένωση και παλιό διαφωνούν ⇒ `null`.
    - `ledgerAdmits`, ο ΕΝΑΣ κριτής του αναγνώστη **και** του γραφέα: το γραφείο στέλνει μόνο σε επαφή· ο ιδιώτης μόνο σε `invitee`, μόνο `professional`, μόνο `answer`. Ο γραφέας ρωτά τον ίδιο κριτή **πριν** από το token (`InadmissibleIssuanceInvitationError`).
    - `parseOwnedIssuanceInvitation` (κάθε βιβλίο) · `parseIssuanceInvitation` (όψη γραφείου, ιδιώτης ⇒ `null`) · `invitationLedgerOf` · `mintOfficeIssuanceInvitation` (η διεπαφή γραφείου αμετάβλητη). Το `MintedIssuanceInvitation` γυρίζει `stored` για το `set` **και** την όψη.
    - Γενικεύτηκαν στις δύο όψεις: κλειδαριά (`belongs`) · επανέκδοση (§31) · κωδικός §29 · απόδειξη §30.
  - ✅ **Ένας αναγνώστης πλαισίου** `server/issuance-invitations/issuance-link-context.ts`: το `ResolvedLink` είναι πια `{ invitation, context }`, όπου το `context` είναι ένωση `office | owner`.
    - Γραφείο: τα ίδια γεγονότα από το `readDocumentRegistry` (ετικέτα, ανάθεση, ολοκλήρωση, ονόματα, παραλήπτης, `signingDay`).
    - Ιδιώτης: `readUpkeepSubject` (ο κριτής θεματοφυλακής ξανακρίνει τον κάτοχο) · `readLedgerIssuance` (νέο, η ίδια διεύθυνση και ο ίδιος κανόνας με το `readLedgerIssuanceInTx`) · `subjectLatestIssuedOn` · `readOwnerProfessional` (νέο `server/owner-professionals/owner-professionals.server.ts`, σχήμα + ανάγνωση) · όνομα κατόχου από το `resolveUserDisplayName`, που απαντά στο «Άγνωστο» του handoff.
    - Οι καταναλωτές `answer` · `link-view` · `link-owners` · `reminder` διαβάζουν από το πλαίσιο. Ο γραφέας της απάντησης παίρνει `invitationLedgerOf(invitation)`.
  - ✅ **Ρητές αρνήσεις** στο βιβλίο ιδιώτη:
    - απόφαση υπευθύνου: `linkAnswerActionOf(…, null)` ⇒ `null` ⇒ `answer-mismatch`
    - συνιδιοκτήτες: μόνο σε πλαίσιο γραφείου
    - γέφυρα §39: κανένας χώρος
    - προκαταβολή: κανένας σύνδεσμος πληρωμής
    - `officeName` ⇒ `null`, γιατί ο ιδιώτης δεν είναι γραφείο
  - ⚠️ Tests ενημερώθηκαν στο νέο σχήμα **χωρίς να τρέξουν** (εντολή Giorgio): `issuance-invitation-flow` (γραμμή 195) · `issuance-advance-owner-page` (γραμμή 142) · `issuance-link-owners`.
  - ✅ **Μέρος 3 — τα υπόλοιπα της Φ2α** (χωρίς commit · jest ✅ με έγκριση Giorgio):
    - **Webhook** (`issuance-delivery-events.ts`): διαβάζει τις **δύο** όψεις (`parseOwnedIssuanceInvitation`), και ο στόχος είναι πια `IssuanceMessageTarget` με `invitationLedgerOf`. Το `recordIssuanceObservation` δεν έχει δικό του δρόμο δεμένο στο γραφείο (`assignmentRefOf` + `isOwnedByCompany`, διαγράφηκαν): περνά από τη **μία** συναλλαγή τηλεμετρίας `transactTelemetry`, την ίδια με την παράδοση (§28) και τις υπενθυμίσεις (§31).
    - **Σάρωση υπενθυμίσεων** (`issuance-invitation-reminder.ts`): το `readDueIssuanceReminders` γυρίζει `OwnedIssuanceAssignment`, γιατί η όψη γραφείου έκανε τις αναθέσεις ιδιώτη «μη αναγνώσιμες». Ο αναγνώστης `readAssignmentsDueBy` παίρνει πια τον αναλυτή ως παράμετρο, και το `readDueDeliveryReminders` (§45) μένει στην όψη γραφείου, αμετάβλητο.
      - Πρόσκληση και ανάθεση πρέπει να ανήκουν στον **ίδιο** κάτοχο, και το κρίνει ο κανόνας θεματοφυλακής (`isOwnedByCustody`).
      - Το βιβλίο βγαίνει από το ίδιο το έγγραφο: νέο `assignmentLedgerOf` στο `issuance-ledger.ts`, η αντίστροφη του `storedOf`. Αίτημα χωρίς κύκλο, ή κύκλος χωρίς αίτημα ⇒ `null` και καταγραφή, όχι μαντεμένη διεύθυνση.
      - Το κοινό `directLedgerOf` χρησιμοποιείται και από το `invitationLedgerOf`, άρα δεν υπάρχει δίδυμος κανόνας.
    - **Ειδοποίηση του οικοδεσπότη** (`issuance-answer-notifier.ts`): `IssuanceNoticeHost = office | owner` στη θέση του `companyId`.
      - Ο χώρος, ο μισθωτής (`workspaceTenantId`) και η προσγείωση αποφασίζονται σε **ένα** σημείο (`landingOf`). Το γραφείο κρατά το `/document-expiry` στον χώρο του. Ο ιδιώτης πηγαίνει στην ενότητα «Έγγραφα» της καταχώρησής του, στον προσωπικό χώρο, με το νέο `offerSectionHref` (`owner-property-routes.ts`), που ακολουθεί το σχήμα του `offerImproveSectionHref`.
      - Ο οικοδεσπότης βγαίνει από τον κάτοχο της πρόσκλησης (`issuanceNoticeHostOf`).
      - Καλούντες: η απάντηση και το κλείδωμα (`announceToHost`, όπου πριν ήταν `logger.warn` για τον ιδιώτη) · η επιστροφή email (ονόματα ιδιώτη από το `readIssuanceLinkContext`) · ο χώρος §39 (μόνο γραφείο, `host: office`).
    - **Μία λίστα ενοτήτων**: τα ids της σελίδας ακινήτου ιδιοκτήτη (`OWNER_PROPERTY_SECTION_IDS` · `OwnerPropertySectionId`, ADR-946) μετακόμισαν από το `components/owner-property/owner-property-sections.ts` στο `lib/owner-property/owner-property-routes.ts`. Έτσι το `offerSectionHref` δέχεται μόνο υπαρκτή ενότητα και ο notifier δεν κρατά δεύτερο αντίγραφο του `'documents'`.
    - **Άγκυρα** `server/issuance-invitations/__tests__/issuance-owner-direct-link.test.ts` (6 tests), πάνω στους πραγματικούς γραφείς: `assignmentLedgerOf` (και τα ασυνεπή ⇒ `null`) · η όψη γραφείου μένει τυφλή · webhook (παράδοση · επιστροφή ⇒ ειδοποίηση στον προσωπικό χώρο · ξένη διεύθυνση ⇒ `ignored`) · σάρωση υπενθυμίσεων · απάντηση «Δεν αναλαμβάνω».
      - **Μετάλλαξη 2/2**: επαναφορά της όψης γραφείου στη σάρωση **και** του χώρου γραφείου στον notifier ⇒ 3 από τα 6 κόκκινα.
    - **jest ✅** στις 46 σουίτες `issuance-*` (580/580), μαζί με τη νέα. Τα `issuance-invitation-flow` και `issuance-invitation-reminder` δεν άλλαξαν.
    - ⚠️ Η σουίτα κανόνων `owner-professionals.rules.test.ts` **δεν έτρεξε**: θέλει τον emulator (`test:firestore-rules:emulator`), και το firebase CLI δεν είναι εγκατεστημένο σε αυτό το μηχάνημα.
  - ⏳ Μένει: `signingDay` του ιδιώτη = `null`, γιατί το βιβλίο του δεν έχει ημερολόγιο συναλλαγών.
- **Φ2β — πρόοδος (2026-12-01, χωρίς commit · χωρίς tests, εντολή Giorgio)**:
  - ✅ **Γραφέας ακολουθίας** (`issuance-assignments.server.ts`): `stageIssuanceActions` (μία ανάγνωση · ο ίδιος μειωτής βήμα-βήμα · μία εγγραφή · μία γραμμή ιστορικού ανά βήμα που άλλαξε). Χρειάστηκε γιατί μέσα σε συναλλαγή Firestore η δεύτερη ανάγνωση **δεν** βλέπει την πρώτη εγγραφή, άρα `propose` → `notify` στην ίδια ανάθεση δεν γίνεται με δύο `stageIssuanceAction`. Το `stageIssuanceAction` είναι πια η ακολουθία του ενός, με την ίδια συμπεριφορά. CAS μία φορά, στην αρχή.
  - ✅ **Κοινή σταδιοποίηση αποστολής** `server/issuance-invitations/issuance-invitation-staging.ts`: `stageIssuanceInvitation` (ανάθεση + πρόσκληση με supersede, όλα ή τίποτα) · `deliverIssuanceEmail` · `linkVerificationOf`. Το γραφείο (`issuance-invitation-send.ts`) και ο ιδιώτης καλούν το **ίδιο**.
    - Απόκλιση από το σχέδιο: το `issuance-invitation-draft.ts` **δεν** άλλαξε. Είναι ο αναγνώστης του **μητρώου γραφείου**. Ο ιδιώτης δίνει τον παραλήπτη στο ίδιο το αίτημα, και ο επαγγελματίας γεννιέται στην ίδια συναλλαγή, άρα δεν υπάρχει «πρόχειρο» να διαβαστεί.
  - ✅ **Email με οικοδεσπότη** (`issuance-invitation-email.ts`): το `IssuanceEmailFacts.officeName` έγινε `host: { kind: 'office' | 'owner', name }`.
    - Τα λόγια που ονομάζουν τον οικοδεσπότη (εισαγωγή και υποσημείωση του αιτήματος · σημείωση · κωδικός §29 · υπενθύμιση §31 · «Δεν ήσασταν εσείς;» §30) ζουν σε **μία** φωνή (`IssuanceHostVoice`).
    - Του γραφείου συντίθεται από τα **υπάρχοντα** πεδία, άρα τα μηνύματά του δεν αλλάζουν ούτε κατά ένα byte. Του ιδιώτη ζουν στο `ownerHost` (el + en, `issuance-invitation-email-texts.ts`).
    - Καλούντες: πρόχειρο · απάντηση/υπενθύμιση (`issuanceEmailFactsOf`, από το `context.kind`) · προκαταβολή · υπενθύμιση παράδοσης · χώρος §39 (μόνο γραφείο).
    - Έτσι κλείνει το «γραφείο χωρίς όνομα» στην υπενθύμιση του ιδιώτη. Η **όψη** της σελίδας (`IssuanceLinkView.officeName`) μένει για τη Φ3.
  - ✅ **«Οι επαγγελματίες μου» — ο ΕΝΑΣ γραφέας** `stageOwnerProfessionalUpsert` (`owner-professionals.server.ts`), μέσα στη συναλλαγή της ανάθεσης.
    - Id = `generateDeterministicOwnerProfessionalId(uid:emailKeyOf(email))`, ο υπάρχων κανονικοποιητής των επαφών (πεζά + trim).
    - Ίδια στοιχεία ⇒ καμία εγγραφή. Η ταυτότητα, η γέννηση και η διεκδίκηση (Φ4) δεν αλλάζουν ποτέ.
    - Έγγραφο στη διεύθυνση που δεν διαβάζεται ως δικό του ⇒ άρνηση, ποτέ υπερκάλυψη.
    - ✅ **Ιστορικό ADR-195 — και στις δύο καρτέλες (απόφαση Giorgio 2026-12-01, πρακτική Odoo chatter · HubSpot/Salesforce timeline)**:
      - Νέα οντότητα `owner_professional` (τρίτη βιβλίου `custody`, `audit-entity-registry.ts`) + `OWNER_PROFESSIONAL_TRACKED_FIELDS` (όνομα · email · τηλέφωνο· η διεκδίκηση Φ4 θα είναι δική της πράξη).
      - Τα **στοιχεία**: `recordOwnerProfessionalWrite` (`owner-professionals.server.ts`, μέσω του κοινού `recordTrackedEntityWrite`), μετά το commit της απευθείας ανάθεσης, μόνο αν γράφτηκε η ανάθεση· ίδια στοιχεία ⇒ καμία γραμμή. Το `stageOwnerProfessionalUpsert` επιστρέφει πλέον και το `previous`.
      - Οι **αναθέσεις**: ο γραφέας ιστορικού της ανάθεσης (`recordIssuanceAudit` → `recordInviteeAudit`) γράφει την ίδια αλλαγή σταδίου **και** στην καρτέλα του επαγγελματία — το **ίδιο** πεδίο σταδίου ανά είδος (ίδιο λεξιλόγιο) + `issuanceProperty` (id + όνομα της στιγμής). Αντικατάσταση επαγγελματία ⇒ ο προηγούμενος παίρνει `στάδιο → —`. Μόνο σε προσωπικό βιβλίο· επαφή γραφείου ή βιτρίνα ⇒ καμία γραμμή εδώ. Ισχύει για **κάθε** διαδρομή (ανάθεση · ακύρωση · απάντηση από τον σύνδεσμο), γιατί όλες περνούν από τον ίδιο γραφέα.
      - Το `OWNER_PROFESSIONALS` μπήκε στις παρακολουθούμενες του CHECK 3.17· το `owner_professional` στα απευθείας γραμμένα πεδία (`audit-direct-written-fields.ts`)· ετικέτες el/en (`common:audit.entityTypes.owner_professional` · `common-audit:audit.fields.issuanceProperty`). Άγκυρα Β5.β (`audit-entity-collection-map.test.ts`) → τρεις οντότητες `custody`.
      - Η **καρτέλα στην οθόνη** («οι επαγγελματίες μου») είναι Φ3· τα δεδομένα γράφονται από τώρα.
  - ✅ **Ένας κριτής υποκειμένου ιδιώτη** `services/document-registry/personal-issuance-subject.server.ts` (`resolvePersonalIssuanceSubject`). Βγήκε από το ιδιωτικό `resolveRequest` του `issuance-request.service.ts`, που τον καλεί πια, αντί να γραφτεί δίδυμος.
  - ✅ **Σύρμα** `lib/document-validity/issuance-owner-direct-request.ts`: `assign` · `cancel` · CAS `expectedStage` · email επαληθευμένο · ο **ένας** πίνακας αρνήσεων (`OWNER_DIRECT_ERROR_CODES`, χωρίς `default`). Το `optionalText` εξάγεται από το `issuance-request.ts` (ένα σημείο).
  - ✅ **Πράξη** `server/issuance-invitations/issuance-owner-direct.ts` και **route** `PUT /api/document-registry/issuance-assignments/owner-direct`.
    - Σύνορο: `withPersonalOrOrgAuth` (ιδεμποτία ADR-872, 3.92) · `withStandardRateLimit` · δήλωση στο `personal-scope-consumers.test.ts`.
    - Ο σύνδεσμος γεννιέται **πριν** από τη συναλλαγή: λείπει το μυστικό ⇒ `secret-missing` και δεν γράφεται τίποτα.
    - **Μία** συναλλαγή: upsert → `propose` → `notify` (με `invitationId`) → πρόσκληση. Ιστορικό μετά το commit, email μετά το commit (`host: owner`), παράδοση + υπενθυμίσεις §31 στην ίδια εγγραφή.
    - Ο κωδικός §29 επιστρέφεται **μία** φορά στον ιδιώτη.
    - ⚠️ Η άγκυρα πλήθους του `personal-scope-consumers.test.ts` **αποκλίνει ήδη**: μετρήθηκαν 80 καταναλωτές με τον ίδιο `git grep`, ενώ η άγκυρα γράφει 79. Το +1 δεν αποδόθηκε. Με τη δική μας γραμμή ⇒ 81.
  - ✅ **GET `upkeep-declarations`** += `directIssuance` (`none` · `unknown` · `known` με στάδιο + `ownerBallOf`), από το νέο `owner-direct-issuance.server.ts`.
    - Το νεότερο έγγραφο βγαίνει από τον κλάδο ιδιώτη του `subjectLatestIssuedOn` (`readOwnerPropertyDocuments` + `latestIssuedOnOfDocuments`), μία φορά για όλα τα είδη.
    - **Όχι** από το ίδιο το `subjectLatestIssuedOn`: θα έφερνε κύκλο εισαγωγών `upkeep-subject → … → document-registry.service → upkeep-subject`.
    - Ο πελάτης (`PropertyUpkeepLoad`) δεν το διαβάζει ακόμη (Φ3).
  - ✅ **Jest (2026-12-01, με έγκριση Giorgio)**: 53 σουίτες (`issuance-*` · `upkeep-declarations-route` · `personal-scope-consumers` · `owner-property-sections` · `audit-entity-collection-map` · `audit-value-vocabularies` · `audit-field-descriptor`) ⇒ **1210/1213**. Νέα άγκυρα `issuance-owner-direct-assign.test.ts` (11/11: ξένο ⇒ `absent` · `retired` · CAS ⇒ τίποτα · ξένο έγγραφο επαγγελματία ⇒ τίποτα · email μετά το commit · ιδεμποτία · ιστορικό σε δύο καρτέλες · αντικατάσταση · βιβλίο γραφείου), μετάλλαξη **2/2** (χωρίς `recordInviteeAudit` ⇒ 3 κόκκινα · χωρίς τον φρουρό «μόνο αν γράφτηκε η ανάθεση» ⇒ το CAS κόκκινο).
    - 🔴 Τα 3 κόκκινα, όλα στο `personal-scope-consumers.test.ts`: **Κ3 + Π (80 ≠ 81)** = το νέο route `owner-direct` είναι **untracked** και η άγκυρα μετρά με `git grep` ⇒ πρασινίζουν με το `git add`. **Κ4** = το `files/[fileId]/measurement-scale/route.ts` (ξένο, `5df1e7f2a4`, ADR-340) καλεί `withFileCustodyAuth` χωρίς δήλωση — **όχι** δικό μας, δεν αγγίχθηκε.
    - Παρατήρηση: μετά από `cancelled` ο μειωτής **δεν** δέχεται νέο `propose` στην ίδια ανάθεση (υπάρχουσα συμπεριφορά, δεν άλλαξε).
- **Φ3 — UI**: δύο υποφάσεις (σχέδιο εγκρίθηκε 2026-12-02, Plan Mode): **Φ3α** ανάθεση + κατάσταση στην κάρτα · **Φ3β**
  «Οι επαγγελματίες μου» (λίστα στη φόρμα με `rankIssuanceProfessionals` · σελίδα `(me)` με ιστορικό ADR-195) ⏳.
- **Φ3α — πρόοδος (2026-12-02, χωρίς commit · χωρίς tests, εντολή Giorgio)**:
  - **Εύρημα που άλλαξε το εύρος**: στο `quoted` η μπάλα είναι του ιδιώτη (`OWNER_BALL`), ο actor `owner` έχει `decide`
    και ο μειωτής το δέχεται — αλλά το route `owner-direct` έδινε μόνο `assign`/`cancel` ⇒ «Σειρά σας» χωρίς κουμπί.
    ✅ Σύρμα += `decide` (`outcome` · `quoteRevision` · `note`), πράξη από `quoted` μόνο. Ένας κατασκευαστής της απόφασης
    του ιδιώτη, `ownerSelfDecision` (`issuance-actor.ts`), τον χρησιμοποιεί και η νικήτρια του αιτήματος προσφορών.
    Η ακύρωση και η απόφαση περνούν από τον ΕΝΑ γραφέα `writeOwnerAction` (`issuance-owner-direct.ts`).
  - ✅ **Όψη** `OwnerDirectIssuanceView` += `record` (όπως το `IssuanceBidView`) + `professional: {name,email,phone} | null`
    από τον ΕΝΑ αναγνώστη «οι επαγγελματίες μου» (`readOwnerProfessional`, μία ανάγνωση ανά ανοιχτή ανάθεση).
  - ✅ **Σελίδα συνδέσμου**: έγραφε «Γραφείο: —» στην πρόσκληση ιδιώτη. `IssuanceLinkView.officeName` /
    `IssuanceLinkGateView.officeName` → `host: IssuanceHost` (`types/issuance-invitation.ts`), ο ΕΝΑΣ τύπος και για το email
    (`IssuanceEmailHost = IssuanceHost`). Οι φράσεις που μιλούν για «το γραφείο» (ποιος ζητά · «μην απαντήσετε» · σχόλιο ·
    «ενημερώθηκε» · αίτημα προσφοράς · πύλη κωδικού) έχουν φωνή ιδιοκτήτη (`document-request:ownerHost.*`), από έναν
    επιλογέα (`document-request-host-texts.ts`). Η προκαταβολή μένει «γραφείο» (μόνο-γραφείο, Φ2α).
  - ✅ **Εξαγωγές, όχι αντίγραφα** (CHECK 3.28):
    - προσόν + ιστορικό ανάθεσης από το `RegistryIssuanceStep.tsx` (413 → 251 γρ.) στο `RegistryIssuanceHistory.tsx`
      (`IssuanceCredentialLine` · `IssuanceHistoryLines`: σύνδεσμος · παράδοση email · υπενθυμίσεις · προσφορά · απάντηση)·
    - τα πεδία προσόντος από το `RegistryIssuanceProposeForm.tsx` στο `IssuanceCredentialFields.tsx`·
    - τα προσόντα του εκδότη και η φράση τους στο `issuer-qualifications.ts` (και ο οδηγός ADR-915 §47).
  - ✅ **Πελάτης**: `fetchPropertyUpkeep` κρατά το `directIssuance` (πριν το πετούσε) · `saveOwnerDirectIssuance` (μέσω
    `apiClient` ⇒ `Idempotency-Key` αυτόματα) · `usePropertyUpkeep` ανανεώνει και τις αναθέσεις στο παρασκήνιο ·
    `useOwnerDirectIssuance` (όχι αισιόδοξα: η ανάθεση στέλνει email — λέει «έφτασε» ή «δεν έφυγε»).
  - ✅ **Οθόνη** (ADR-915 §47.7): `OwnerDirectIssuanceSlot` στην κάρτα, **έξω** από τον πτυσσόμενο οδηγό (κλείνει μετά
    την «Επιβεβαίωση») · τεμπέλικη `OwnerDirectIssuanceCard`: επαγγελματίας · στάδιο + μπάλα στη φωνή του ιδιώτη
    (`OWNER_STAGE_KEYS`/`OWNER_BALL_KEYS`) · ιστορικό · «Αποδοχή/Απόρριψη προσφοράς» · «Ακύρωση» (με `ConfirmDialog`) ·
    «Ανάθεση σε άλλον» στο `declined` · φόρμα `OwnerDirectAssignForm` με τους ΙΔΙΟΥΣ διακόπτες κωδικού §29 / υπενθυμίσεων
    §31 και την ΙΔΙΑ μία εμφάνιση κωδικού με την αποστολή του γραφείου. Ο διάλογος ζει σε σταθερή θέση της κάρτας: μετά
    την ανάθεση η κάρτα αλλάζει μορφή, και ο κωδικός θα χανόταν.
  - ✅ **Φωνή (απόφαση Giorgio 2026-12-02)**: β' **πληθυντικός** παντού προς τον ιδιώτη — και το αίτημα προσφορών
    (`ownerIssuance.*`: στάδια · μπάλα «Σειρά σας» · επιβεβαιώσεις · αρνήσεις) και ο οδηγός (`nextStep.findProfessional*`).
  - 🔴 **Εύρημα που διέψευσε το handoff**: ο επαγγελματίας **δεν** έβλεπε την απόφαση στον σύνδεσμο. Η όψη
    (`issuance-link-view.ts`) δεν διαβάζει `decision`, και μετά την προσφορά ο σύνδεσμος είναι `already-used`
    (`issuance-invitation-answer.ts`) ⇒ ο επαγγελματίας εκτός Nestor **δεν μάθαινε ποτέ** τι αποφασίστηκε.
  - ✅ **Email απόφασης (απόφαση Giorgio 2026-12-02 · Thumbtack/Upwork «ο πελάτης αποδέχτηκε την προσφορά σας»)**:
    `sendIssuanceDecisionNotice` (`server/issuance-invitations/issuance-decision-notice.ts`) — ιδίωμα της απόδειξης §30:
    **μετά** το commit, ποτέ δεν πετά, **πάντα** στη διεύθυνση της πρόσκλησης (`inviteeEmail` του `notice.invitationId`),
    **χωρίς κουμπί** (ο σύνδεσμος καταναλώθηκε) και **χωρίς** στοιχεία επικοινωνίας του ιδιώτη, **χωρίς** συσχέτιση
    παράδοσης (ένα `bounced` του δεν γράφεται πάνω στην παράδοση του αιτήματος). Είδος `decision` στο
    `buildIssuanceEmail` · λόγια στο `issuance-decision-email-texts.ts` (el+en). Μόνο όταν η εγγραφή έγραψε (`changed`)·
    η κάρτα λέει «ενημερώσαμε τον επαγγελματία» ή «η απόφαση καταγράφηκε, το email δεν έφυγε» (`decisionNotDelivered`).
    ⚠️ Όριο: η παράδοση αυτού του email **δεν** γράφεται στο ιστορικό της ανάθεσης (θέλει πεδίο στο σχήμα `decision`).
  - ✅ **Άγκυρες + μεταλλάξεις (με έγκριση Giorgio)**: `issuance-owner-direct-assign` +5 (αποδοχή/απόρριψη ⇒ ΕΝΑ email
    μετά το commit · δεύτερη απόφαση ⇒ κανένα · εκτός `quoted` ⇒ κανένα · άλλη αναθεώρηση ⇒ `terms-refused`) — χωρίς την
    αποστολή ⇒ 3 κόκκινα · `owner-direct-issuance-card` (8, νέο) — κουμπιά απόφασης σε κάθε στάδιο ⇒ κόκκινο· ο φρουρός
    του slot (αποφυγή περιττής τεμπέλικης φόρτωσης) **δεν** φαίνεται σε σύγχρονο test · `document-request-page` +2
    (`host: owner`) — επιλογέας φωνής σβηστός ⇒ 2 κόκκινα · `issuance-decision-email` (7, νέο). Jest: **54 σουίτες, 717/717**.
  - ✅ **Γεννήτορες**: τύποι i18n · shell slice με νέα σφράγιση **133 → 137** (`OwnerDirectIssuanceCard` → conveyance ·
    document-registry · legality · property-market, ίδια με `RegistryDocCard`· εγκρίθηκε ρητά).
  - ✅ **Φωνή γραφείου στη ροή του ιδιώτη — τα τρία ευρήματα (εγκρίθηκε 2026-12-02)**. Μία κρίση, δύο επιλογείς — **κανένα**
    δεύτερο αντίγραφο κειμένου:
    - **προσόν** (φόρμα + κάρτα): `CREDENTIAL_VOICE_KEYS` (`issuance-labels.ts`), κλειστός χάρτης `Record<IssuanceHost['kind'], …>`
      (υποσημείωση φόρμας · γραμμή · γραμμή με αριθμό · «είχε δηλώσει») — τα κλειδιά του γραφείου **μετακόμισαν** από τα
      `ISSUANCE_KEYS`/`PROPOSE_KEYS`, του ιδιώτη στο `issuance.ownerVoice.*` («— δηλωμένο από εσάς»). `IssuanceCredentialFields` και
      `IssuanceCredentialLine` παίρνουν **υποχρεωτικό** `host` (καμία σιωπηλή προεπιλογή «γραφείο»): `office` στο
      `RegistryIssuanceProposeForm`/`RegistryIssuanceStep`, `owner` στο `OwnerDirectAssignForm`/`OwnerDirectIssuanceCard`.
    - **σελίδα συνδέσμου**: η υποσημείωση του φακέλου προσφοράς έγινε πεδίο `briefPrivacy` του ΙΔΙΟΥ
      `documentRequestHostTexts` (`ownerHost.briefPrivacy`)· το `QuoteBriefFacts` τη δέχεται, δεν τη διαλέγει. Νέα αλήθεια για
      `host: owner`: «την απόφαση θα τη λάβετε με email… την αυτοψία και την παράδοση τις κανονίζετε απευθείας μαζί του».
  - ✅ **Έλεγχος browser (2026-12-02, Gmail του Giorgio ως επαγγελματίας)**: προσφορά από τον σύνδεσμο (310 €, δεσμευτική, 5
    εργάσιμες) → απόδειξη §30 με φωνή ιδιοκτήτη → κάρτα «Ήρθε τιμή — Σειρά σας» + Αποδοχή/Απόρριψη → Αποδοχή → «ενημερώσαμε τον
    επαγγελματία με email» → email «Georgios Pagonis αποδέχτηκε την προσφορά σας» → «Ανατέθηκε — Σειρά του επαγγελματία» →
    Ακύρωση → νέα ανάθεση (`expectedStage: null`) → νέο email αιτήματος. Και τα τρία κείμενα φωνής επαληθεύτηκαν στην οθόνη.
    Κονσόλα χωρίς σφάλματα.
  - ✅ **Τα ευρήματα του ελέγχου browser (εγκρίθηκαν όλα, 2026-12-02)** — κάθε ένα με άγκυρα **και** μετάλλαξη που την κοκκινίζει:
    1. **Η ακύρωση δεν είναι πια σιωπηλή** (Thumbtack/Upwork «ο πελάτης ακύρωσε»): ο ΙΔΙΟΣ `sendIssuanceDecisionNotice`, με
       `closure: 'decision' | 'cancelled'`· email **μόνο** όταν η ακύρωση γράφτηκε (`changed`) — επανάληψη ⇒ κανένα. Τα λόγια:
       έκβαση `IssuanceClosureOutcome` (+`cancelled`) στο `issuance-decision-email-texts.ts` (θέμα · επικεφαλίδα · υποσημείωση
       συνδέσμου, όχι «δώσατε προσφορά»). Η κάρτα λέει «ενημερώσαμε» ή `cancelledNotDelivered` (ίδιο ιδίωμα με ανάθεση/απόφαση).
    2. **Η επαφή αποκαλύπτεται με την πρόσληψη** (Thumbtack/Airbnb): αποδοχή, ή ακύρωση **μετά** την αποδοχή ⇒ το email δίνει
       την **επιβεβαιωμένη** διεύθυνση του λογαριασμού του ιδιώτη· απόρριψη ή ακύρωση πριν ⇒ ούτε καν διαβάζεται. Νέο κοινό
       σημείο `server/auth/account-email.ts` (`readVerifiedAccountEmail`: μόνο Auth, μόνο `emailVerified`, ποτέ δεν πετά).
       Τηλέφωνο **όχι**: ο λογαριασμός δεν έχει πεδίο τηλεφώνου — δεν επινοείται. Χωρίς επιβεβαιωμένη διεύθυνση ⇒ «ο ιδιοκτήτης
       θα επικοινωνήσει μαζί σας». Η επιβεβαίωση «Αποδοχή της προσφοράς;» λέει ρητά τι δίνεται (διαφάνεια).
    3. **Σελίδες αποτυχίας**: η άρνηση γεννιέται στον **κοινό** πυρήνα προσκλήσεων πριν διαβαστεί οικοδεσπότης ⇒ φωνή
       «όποιος σας έστειλε τον σύνδεσμο» (DocuSign «contact the sender») για invalid · expired · used · locked — αληθινή για
       κάθε οικοδεσπότη, καμία αποκάλυψη, κανένα άγγιγμα ξένου SSoT. Η πύλη κωδικού (όπου ο οικοδεσπότης **είναι** γνωστός):
       `noCode` στον ΙΔΙΟ `documentRequestHostTexts`.
    4. **Προκαταβολή μόνο σε γραφείο**: μία κρίση `hostTakesAdvance` (`issuance-advance.ts`, ολικός χάρτης ανά οικοδεσπότη).
       Τη ρωτούν η φόρμα (`IssuanceQuoteFields` με υποχρεωτικό `host` — κρύβει τα πεδία) **και** ο διακομιστής μέσα στη
       συναλλαγή της απάντησης (`answer-mismatch`, τίποτα δεν γράφεται) — η φόρμα είναι ευκολία, ο διακομιστής η φρουρά.
    5. **Η απόφαση στο ιστορικό του ιδιώτη**: `owner-self` ⇒ «Αποδεχτήκατε / Απορρίψατε την προσφορά στις …»
       (`SELF_DECISION_HISTORY_KEYS`)· η βάση ζει μόνο σε βιβλίο ιδιώτη ⇒ αναγνώστης πάντα ο ίδιος.
    6. **Ειδοποίηση «Ήρθε προσφορά»** (εύρημα από τα στιγμιότυπα του Giorgio): η προσγείωση ήταν σωστή, το σώμα έλεγε «Λήξεις
       εγγράφων». Σώματα **ανά οικοδεσπότη** δίπλα στο `landingOf` (`issuance-answer-notifier.ts`, ολικός χάρτης) —
       `documentIssuanceAnswered.owner*`. Νέα άγκυρα `issuance-answer-notifier.test.ts` (κάθε γεγονός, με και χωρίς όνομα).
    7. **Το κουμπί της ειδοποίησης πήγε στην παραγωγή** — διάγνωση, **όχι** αλλαγή: τα links των email ειδοποιήσεων
       αποδίδονται στο άδειασμα της ουράς (`outbound-email-flush.job.ts`, `liveEmailLinks()`) με το origin του μηχανήματος που
       το τρέχει· dev και παραγωγή μοιράζονται Firestore ⇒ πολύ πιθανόν το άδειασε η παραγωγή (μη αποδεδειγμένο).
  - ✅ **Επαλήθευση**: jest στις περιοχές που αγγίχτηκαν **99 σουίτες, 1431/1433** — οι 2 αποτυχίες (`upkeep-subject.test.ts`,
    `directIssuance` λείπει από το αναμενόμενο) **προϋπάρχουν** στο `main` από το `49b679ae22` (Φ2β), αρχεία ανέγγιχτα.
    Σουίτα shell slice 8/644 πράσινη. Γεννήτορες: τύποι i18n · shell slice (126 artifacts).

- **Φ4 — πέρα από τους μεγάλους ⏳**: ανάκληση + επαναποστολή · ένωση `invitee` → `workspace` στη γέφυρα §39 · πρόσκληση
  για προφίλ `/pro` **μετά** την παράδοση.

## Changelog

| Ημερομηνία | Αλλαγή |
|---|---|
| 2026-12-02 | **§8.4 Φ3α (η ίδια κλάση στην οθόνη — απόστροφος ICU):** μετά την ενοποίηση της μηχανής, έλεγχος της ΑΛΛΗΣ διαδρομής προς ωμό ICU: `'{x}'` = κυριολεκτικό στο ICU ⇒ ωμό `{x}` στην οθόνη (μετρημένο με τη FormatJS). **8** κείμενα: `tasks.notifications` el ×3 · `files-media` en ×1 · `textSpell` en ×4 ⇒ `«{x}»` (el) / `“{x}”` (en). Τα αγγλικά `tasks.notifications.*` απέκτησαν το `{title}`/`{time}` των ελληνικών (ασυμφωνία γλωσσών). **Να μην ξανασυμβεί:** CHECK 3.9 **κανόνας 3** (ZERO TOL) στο `i18n-runtime-dialect.js` με τον πραγματικό parser · άγκυρες Δ5/Ρ3/Ρ4/Π3 · `docs/gates/3.9.md`. |
| 2026-12-02 | **§8.4 Φ3α (ωμό ICU στο email «Ήρθε προσφορά» — ΣΦΑΛΜΑ ΠΑΡΑΓΩΓΗΣ):** το σώμα του email έγραφε `{basis, select, firm {δεσμευτική} other {ενδεικτική}}`, ενώ η ειδοποίηση της οθόνης ήταν σωστή. **Κλάση, όχι δείγμα:** ο browser αποδίδει ICU με τη FormatJS (`intl-messageformat` μέσω `i18next-icu`), ο server με δεύτερη, μερική υλοποίηση (regex: μόνο `{x}`/`plural`/`selectordinal`). **Πρακτική των μεγάλων (react-intl · FormatJS):** ΜΙΑ μηχανή — το `bundle-translate.ts` αποδίδει πλέον με το `intl-messageformat` 10.7.18 (BSD-3, ήδη εγκατεστημένο ως peer του `i18next-icu` ⇒ καμία δεύτερη έκδοση) και τις ίδιες επιλογές (`ignoreTag: true`). Πέρα από τον client: παράμετρος που λείπει μένει ορατή `{name}` (η FormatJS θα έριχνε όλο το μήνυμα) · σπασμένο ICU καταγράφεται. `@formatjs/icu-messageformat-parser` dev → dependencies (το AST περπατιέται σε χρόνο εκτέλεσης). Τεστ: `bundle-translate.test.ts` (select · ένθετο · `=N` · τα 4 κλειδιά σε el+en) · `issuance-answer-notifier.test.ts`: το παλιό `toContain('δεσμευτική')` **περνούσε με το σφάλμα** (η λέξη ζει και μέσα στο ωμό ICU) ⇒ πλέον `not.toMatch(/[{}]/)` + ξένος κλάδος απών. ADR-887 §3. |
| 2026-12-02 | **§8.4 Φ3α (browser · εύρημα 503):** επαληθεύτηκαν στον browser οι δύο στήλες του `/document-request` (1440: φόρμα 598px + `<aside>` 352px· sticky **μετρημένο**: το `<aside>` μένει στα 24px από 200 έως 1400px κύλισης· 390: στοιχεία πρώτα, χωρίς sticky, χωρίς υπερχείλιση) και το χρονολογικό ιστορικό με ώρα (κάρτα γραφείου). **Εύρημα (προϋπήρχε της Φ3α):** εξαργυρωμένος σύνδεσμος **ιδιώτη** ⇒ `GET /api/issuance-link` **503** («Κάτι δεν πήγε καλά») αντί για «χρησιμοποιήθηκε»: ο δρόμος προς τη σελίδα προκαταβολής (`readPayerLink`) διάβαζε με τον αναγνώστη **μόνο γραφείου** (`parseIssuanceInvitation` ⇒ `null` ⇒ `unavailable`). Διόρθωση: `parseOwnedIssuanceInvitation` + `officeIssuanceInvitationOf` — σύνδεσμος ιδιώτη ⇒ «όχι πληρωτής» (`invitation-unknown` ⇒ `already-used`), αφού η προκαταβολή είναι μόνο γραφείου (`hostTakesAdvance`)· `unavailable` μόνο για έγγραφο που δεν διαβάζεται. Τεστ στο `issuance-owner-direct-link.test.ts` (προσφορά ⇒ ξανάνοιγμα ⇒ `already-used`)· **μετάλλαξη**: με τον παλιό κώδικα κοκκινίζει με `unavailable` (το 503 της οθόνης), με τη διόρθωση πράσινο· `issuance-owner-direct-link` + `issuance-advance-owner-page` + `issuance-advance-checkout-payer` = 27/27. |
| 2026-12-02 | **§8.4 Φ3α (σχέδιο ιστορικό · ειδοποίηση · πλάτος):** (α) το ιστορικό της ανάθεσης (`IssuanceHistoryLines`, κοινό ιδιώτη **και** γραφείου) είναι **χρονολογικό**: ένα γεγονός = μία στιγμή από την εγγραφή + οι δεμένες υπογραμμές του, σταθερή ταξινόμηση (ισοπαλία ⇒ σειρά δήλωσης), κάθε υπενθύμιση στη δική της θέση, η «επόμενη» στο μέλλον ⇒ τελευταία· **ώρα** σε κάθε γραμμή (`formatDateTime`), και η γραμμή προσφοράς «Προσφορά στις {at}»· το παραστατικό χωριστό γεγονός (`quoteOfferLines` + `receiptLines`, το `quoteLines` μένει σύνθεση για τη λίστα προσφορών). (β) «Ήρθε προσφορά» **με σύνοψη** (σύνολο · είδος · ισχύς · εργάσιμες), γραφείο και ιδιώτης (`quotedBody` · `ownerQuotedBody`): η προσφορά από ό,τι **γράφτηκε** (`staged.outcome.record.quote`), παράμετροι ουδέτερες γλώσσας (είδος ωμό ⇒ ICU `select`, ημέρα ωμή ⇒ `localizedParams`, εργάσιμες ⇒ ICU `plural`)· χωρίς εργάσιμες/προσφορά ⇒ το σημερινό σώμα. (γ) η σελίδα `/document-request` σε **δύο στήλες** μόνο στη φόρμα (`AuthCardSection width="wide"` = `cardWideWidth` · `AuthCardColumns`: στοιχεία πρώτα στο DOM, δεξιά + sticky στο `lg`)· οι μικρές κάρτες μένουν `cardAuthWidth`. (δ) `AuthCardSection` `gap={2}` (οι τρεις κάρτες κατάστασης έπαιρναν μηδέν κενό) · CHECK 3.7: τα `mailto:`/`tel:` της κάρτας ιδιώτη από `emailHref`/`phoneHref` (ADR-751). Tests/γεννήτορες/browser ⏳ (έγκριση Giorgio). |
| 2026-12-02 | **§8.4 Φ3α (ευρήματα browser):** email ακύρωσης (ίδιος αποστολέας, `closure`) · επαφή ιδιώτη **μόνο** με την πρόσληψη (`readVerifiedAccountEmail`) · σελίδες αποτυχίας «όποιος σας έστειλε τον σύνδεσμο» + `noCode` ανά οικοδεσπότη · `hostTakesAdvance` (φόρμα + φρουρά διακομιστή) · απόφαση `owner-self` στο ιστορικό · σώματα ειδοποίησης ανά οικοδεσπότη · διάγνωση origin ειδοποιήσεων. |
| 2026-12-02 | **§8.4 Φ3α (φωνή + browser):** τα τρία ευρήματα «φωνής γραφείου» στη ροή του ιδιώτη μέσα από ΕΝΑΝ χάρτη ανά οικοδεσπότη (`CREDENTIAL_VOICE_KEYS`, υποχρεωτικό `host`) και τον ΙΔΙΟ επιλογέα της σελίδας (`briefPrivacy`) · πλήρης έλεγχος browser προσφορά → αποδοχή → email απόφασης → ακύρωση → νέα ανάθεση · πέντε νέα ανοιχτά ευρήματα (σιωπηλή ακύρωση μετά την αποδοχή κ.ά.). |
| 2026-12-02 | **§8.4 Φ3α (συνέχεια):** φωνή ιδιώτη σε β' πληθυντικό · **email απόφασης** στον επαγγελματία (`issuance-decision-notice.ts`, είδος `decision` — εύρημα: ο σύνδεσμος ΔΕΝ έδειχνε ποτέ την απόφαση) · κάρτα λέει αν έφτασε · άγκυρες + μεταλλάξεις · jest 717/717 · σφράγιση shell slice 133 → 137 · browser μέχρι τη σελίδα συνδέσμου· 3 ευρήματα φωνής γραφείου ανοιχτά. |
| 2026-12-02 | **§8.4 Φ3α (σχέδιο εγκρίθηκε, Plan Mode) + κώδικας:** σύρμα `owner-direct` += `decide` (το κενό «Σειρά σας χωρίς κουμπί» στο `quoted`) · `ownerSelfDecision` (κοινό με τη νικήτρια) · όψη += `record` + στοιχεία επαγγελματία · σελίδα συνδέσμου με `host: office \| owner` (τέλος το «Γραφείο: —») · εξαγωγές `RegistryIssuanceHistory` · `IssuanceCredentialFields` · `issuer-qualifications` · κάρτα + φόρμα του ιδιώτη στη μόνιμη υποχρέωση (ADR-915 §47.7). Χωρίς tests (εντολή Giorgio). |
| 2026-12-01 | **§8.4 Φ2β — ιστορικό του επαγγελματία του ιδιώτη (απόφαση Giorgio):** νέα οντότητα ιστορικού `owner_professional` (βιβλίο `custody`) · `recordOwnerProfessionalWrite` για τα στοιχεία · η αλλαγή σταδίου της ανάθεσης γράφεται και στην καρτέλα του επαγγελματία (`recordInviteeAudit`, πεδίο σταδίου ανά είδος + `issuanceProperty`) · `OWNER_PROFESSIONALS` στο CHECK 3.17 · i18n el/en · άγκυρα Β5.β · νέα άγκυρα `issuance-owner-direct-assign.test.ts` (11/11, μετάλλαξη 2/2). Jest 53 σουίτες 1210/1213 (3 κόκκινα στο `personal-scope-consumers`: 2 πρασινίζουν με το `git add` του route · 1 ξένο, `measurement-scale`). Χωρίς commit. |
| 2026-12-01 | **§8.4 Φ2β (χωρίς commit · χωρίς tests):** γραφέας ακολουθίας `stageIssuanceActions` (το `stageIssuanceAction` = ακολουθία του ενός) · κοινή σταδιοποίηση αποστολής `issuance-invitation-staging.ts` (γραφείο + ιδιώτης) · email `host: office \| owner` με μία φωνή οικοδεσπότη (`IssuanceHostVoice`, γραφείο αμετάβλητο) · ο ΕΝΑΣ γραφέας `stageOwnerProfessionalUpsert` · κοινός κριτής `resolvePersonalIssuanceSubject` (εξαγωγή από το `issuance-request.service.ts`) · σύρμα + route `PUT …/issuance-assignments/owner-direct` (μία συναλλαγή upsert → propose → notify → πρόσκληση) · GET `upkeep-declarations` += `directIssuance`. Ανοιχτό προς Giorgio: δική καρτέλα ιστορικού για το `owner_professionals`. |
| 2026-12-01 | **§8.4 Φ2α μέρος 3:** ο webhook (`recordIssuanceObservation`) περνά από τη μία συναλλαγή τηλεμετρίας ανά βιβλίο (`transactTelemetry`) · η σάρωση υπενθυμίσεων διαβάζει αναθέσεις με κάτοχο (`assignmentLedgerOf` · `directLedgerOf`) · ο notifier δέχεται `IssuanceNoticeHost` (γραφείο · ιδιώτης, `offerSectionHref`), οπότε ο ιδιώτης ειδοποιείται για απάντηση, κλείδωμα και επιστροφή email · τα ids ενοτήτων της σελίδας ιδιοκτήτη σε ένα σημείο (`owner-property-routes.ts`) · νέα άγκυρα `issuance-owner-direct-link.test.ts` (μετάλλαξη 2/2). Jest ✅ 46 σουίτες `issuance-*` (580/580), με έγκριση Giorgio· η σουίτα κανόνων `owner_professionals` δεν έτρεξε (λείπει το firebase CLI). |
| 2026-12-01 | **§8.4 Φ2α μέρος 2:** σχήμα πρόσκλησης με δύο όψεις (κάτοχος επίπεδος `custodyOnly`, όχι εμφωλευμένος όπως πρότεινε το handoff · παραλήπτης `recipient` ως ένωση · κοινός κανόνας `unionOrLegacyContact` · κριτής `ledgerAdmits` για αναγνώστη και γραφέα) · ένας αναγνώστης πλαισίου `issuance-link-context.ts` (`office` · `owner`) στη θέση του `ResolvedLink.registry` · `readLedgerIssuance` · αναγνώστης `owner_professionals` · ρητές αρνήσεις στο βιβλίο ιδιώτη. Τρία tests ενημερώθηκαν στο νέο σχήμα, χωρίς εκτέλεση. |
| 2026-12-01 | **§8.4 Φ2 σχέδιο (εγκρίθηκε) + Φ2α μέρος 1:** εύρημα «καμία παράδοση εγγράφου από τον σύνδεσμο» + έρευνα (Upwork · Fiverr · Box · Houzz Pro) ⇒ Φ2γ παράδοση. Κώδικας: σκέλος βιβλίου `owned-direct` · πρόθεμα `oprf` + γεννήτορας · συλλογή `owner_professionals` (deny-all, manifest, σουίτα κανόνων). Χωρίς tests (εντολή Giorgio). |
| 2026-12-01 | **§8 Δ4β (εγκρίθηκε) + Φ1 κώδικας:** τρίτο είδος επαγγελματία `invitee` («οι επαγγελματίες μου» του ιδιώτη) · `proposerMayName` / `ownerMayNotify` στο `issuance-actor.ts` · `OWNER_ACTIONS` += `notify` · `platformNoticeOf` μόνο για βιτρίνα · `rankIssuanceProfessionals` (κλειδί `professionalKeyOf`), το `rankIssuanceCandidates` του γραφείου αμετάβλητο ως περιτύλιγμα. Νέα άγκυρα `issuance-owner-invitee.test.ts`. Jest ✅ 322/322 (20 σουίτες `issuance-*`). Η πρώτη εκτέλεση έπιασε σειρά κρίσεων: το `ownerMayNotify` έτρεχε μετά τον έλεγχο σταδίου (`transition-refused` αντί για `actor-refused`, άγκυρα `issuance-owner-self.test.ts`) — μεταφέρθηκε αμέσως μετά το `actorMayAct`. |
| 2026-12-01 | **ADR-915 §47.6:** ο οδηγός της μόνιμης υποχρέωσης λέει στον ιδιώτη ότι, αν έχει δικό του επαγγελματία, δεν χρειάζεται τον κατάλογο (φράση, κανένα κουμπί ανάθεσης σε επαφή). Ο δρόμος (`assignment: 'personal'`) έρχεται από τον server. **Δ4 αμετάβλητο.** |
| 2026-11-20 | **ADR-947 Δ4 (εγκρίθηκε):** η μονάδα της ανάθεσης γενικεύεται από `DocumentKind` σε `IssuanceDeliverable` (έγγραφο \| υπηρεσία). Οι 3 ραφές (προσόντα · παράδοση · ετικέτες) γίνονται ολικές· id seed εγγράφων αμετάβλητο. Η Φ3β/γ/δ + Φ4 αυτού του ADR είναι προαπαιτούμενο της βαθμίδας 2 του ADR-947. Κώδικας δεν άλλαξε. |
| 2026-11-18 | Πρόταση: εύρημα E2E + έρευνα αγοράς + χάρτης κώδικα (11 δεσμευτικές υποθέσεις εταιρείας). |
| 2026-11-18 | §6 αποφάσεις Giorgio: διαφορά ιδιώτη ⇒ πλατφόρμα · πολλαπλές προσφορές στον πυρήνα (Φ5 πριν από την E2E) · πρόσκληση εκτός Nestor με email. |
| 2026-11-18 | §7 σχέδιο Φ1 εγκρίθηκε· διορθώσεις Δ3/Δ4 από τον κώδικα· μοντέλο RFQ → bids → award. **Φ1α κώδικας**: `professional` (ένωση) στη θέση του `professionalContactId`, κάτοχος `CustodyScope` με δύο όψεις, `IssuanceLedger` στον γραφέα, άγκυρα σχήματος. tsc/jest **αναμένουν** τον Giorgio. |
| 2026-11-18 | §7.4 **Φ1β μέρος 1**: ταυτότητες `disr`/`dibd` + συλλογή `document_issuance_requests` (deny-all, σουίτα κανόνων) · `requestId`/`cycle`/`cancellation.reason` · καθαρός πυρήνας `issuance-bidding.ts` · actor `owner` + βάση `owner-self` (`ownerContactId` μόνο στις βάσεις γραφείου). Διόρθωση σχεδίου: καμία γραμμή tenant-config. tsc/jest **αναμένουν** τον Giorgio. |
| 2026-11-18 | §7.5 **Φ1β μέρος 2**: writer `owner` · κριτής υποκειμένου = `readUpkeepSubject` όπως είναι (Φ1 μόνο βιβλίο ιδιώτη, `office-ledger`) · `latestIssuedOn` ιδιώτη από δήλωση + φάκελο (`files_personal`) με τους ΙΔΙΟΥΣ κριτές του μητρώου · προσόν από τη βιτρίνα (ίδιος κριτής με το `/pro`) · `issuance-request.service.ts` (invite · award ατομικό · cancel) · route `issuance-requests` · tests. tsc/jest/πύλες **αναμένουν** τον Giorgio. |
| 2026-11-18 | **Φ1β ενταγμένη** (`main` `ec82ec17`, squash μαζί με Φ1α + acc-030 από το ίδιο κλαδί). **Άγκυρες που προϋπήρχαν κόκκινες, διορθωμένες με εντολή Giorgio** — καμία αλλαγή κώδικα παραγωγής: (α) `personal-scope-consumers.test.ts`: 28 αδήλωτες διαδρομές του `withPersonalOrOrgAuth` δηλώθηκαν, η καθεμία με λόγο από **ανάγνωση του κριτή της** (καμία δεν ανοίγει σε πολίτη ξένα/εταιρικά δεδομένα· η `places/declarable-areas` δεν έχει κριτή κατοχής **επίτηδες** — μόνο δημόσια όρια)· +3 καταναλωτές `withFileCustodyAuth` (`capture-facts` · `focal-point` · `publish-raster`) και +1 `withNetworkDoor` (`threads/[threadId]`)· παρονομαστής 28 ⇒ 77 (το +1 είναι η δική μας `issuance-requests`). (β) `enterprise-id.service.test.ts`: 4 ντετερμινιστικοί χωρίς δήλωση (`cdp` ADR-942 · `ipay`/`pevt` ADR-ACC-030 · `ppye` ADR-943) ⇒ `DETERMINISTIC_ONLY` + χρυσά δείγματα από τους ίδιους τους γεννήτορες. (γ) `rules-liveness-gate.test.js`: 883 ⇒ **899** (+2 δικά μας, +14 προϋπάρχοντα μη αποδοσμένα ανά commit). |
| 2026-11-19 | §7.6 **Φ2 Βήματα 2–7** (διακόπτης `OWNER_ISSUANCE_REQUESTS` κλειστός): τύποι όψης στο σύρμα · client · μοντέλο όψης (ίδιος μειωτής για «κι άλλον;») · hooks όχι αισιόδοξα · ενότητα «Εκδόσεις εγγράφων» στο `/me` · πλαίσιο `/pro` (`forProperty`/`forDocument`) με επέκταση των δύο δημιουργών URL · ένας πάροχος ανά σελίδα · «Ζήτησε προσφορά» στην κάρτα και στο προφίλ · i18n el+en · δύο άγκυρες. tsc/jest/πύλες/slices **αναμένουν** τον Giorgio. |
| 2026-11-19 | §7.6 **ανοιχτά (α)–(γ) κλειστά** (πρακτική Thumbtack · Angi · Procore): φωνή ιδιώτη για τα στάδια (`OWNER_STAGE_KEYS`) · μπάλα ιδιώτη = ολικός πίνακας `OWNER_BALL` («Σειρά σου» μόνο με πράξη· `proposed` ⇒ πλατφόρμα — διόρθωση της φράσης του Δ3) · `/pro` «για» ακίνητο ⇒ το `MyPropertyFilter` προεπιλέγει μία φορά την περιοχή του (ίδιος κριτής `ownerPropertyWhere`, καμία αλλαγή server). |
| 2026-11-19 | §7.6 **επιφάνειες** αντί για τοπικό `next/dynamic` (`AgencyIssuanceQuote` · `OwnerIssuanceRequestSection`), πάροχος `/pro` χωρίς namespaces, κατάστιχο +7 / σφράγιση 110 → 117 · tests Ε1–Ε6 / Π1–Π3 / Ζ1–Ζ3 · αναπαραγωγή slices + `src/types/i18n.ts`. Jest / jscpd / γεννήτορες πράσινα. |
| 2026-11-19 | §7.7 **Φ3 σχέδιο** (Upwork Agency · Thumbtack · Drive permissions) + **Φ3α**: η πρόσκληση του ιδιώτη = αποστολή (κανάλι πλατφόρμας `nestor-inbox`, `sent`) · actor/writer `workspace-member` (μόνο απάντηση + προσφορά, μόνο στο δικό του γραφείο) · υπογράφων μέλος στην προσφορά (`signerUid`, διόρθωση §7.1) · `IssuanceAssignmentTarget` ledger-aware · άγκυρες. tsc/jest/γεννήτορες **αναμένουν** τον Giorgio. |
