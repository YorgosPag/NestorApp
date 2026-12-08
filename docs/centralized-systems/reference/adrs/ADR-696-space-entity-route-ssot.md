# ADR-696 — Building-Space Entity Route SSoT (`/api/parking/[id]`, `/api/storages/[id]`)

**Status**: Accepted
**Date**: 2026-07-25
**Σχετικά**: ADR-184 (Building Spaces Tabs), ADR-233 (Entity coding), ADR-239 (Entity linking), ADR-247 F-4 (allocationCode cascade), ADR-281 (Soft-delete), ADR-294 (SSoT Ratchet), ADR-584 (jscpd), ADR-602 (API Route-Handler Factory), SPEC-256A (Version-checked writes)

---

## 1. Context

`jscpd` (N.18 / CHECK 3.28) έδειξε **εννέα** clone blocks (~750 tokens) ανάμεσα σε
`src/app/api/parking/[id]/route.ts` (246 γρ.) και `src/app/api/storages/[id]/route.ts` (238 γρ.):

```
imports (94t) · zod schema (61t + 102t) · withAuth wrapper (61t) · doc read + parse (55t)
· updateData build (115t) · allocationCode cascade (68t) · DELETE handler (87t)
```

Ήταν **δομικά δίδυμα**: ίδιο pipeline (tenant guard → doc read → schema parse →
updateData → `withVersionCheck` → allocationCode cascade → `linkEntity` → audit → envelope),
ίδια permissions (`units:units:update/delete/view`), ίδιο rate tier. Διέφεραν **μόνο** σε
δηλωτικά δεδομένα: collection, tenant guard, display field (`number` vs `name`), labels,
και 3-4 entity-specific πεδία.

Το ότι ανήκουν στην ίδια οικογένεια δεν είναι δική μου ερμηνεία — ο κώδικας ήδη τα
μεταχειρίζεται ως αδέρφια: `propagateSpaceAllocationCodeChange`, `linkedSpaces`,
τα δίδυμα `requireParkingInTenant` / `requireStorageInTenant`, τα κατοπτρικά `trash` routes.

### 1.1 Υπήρχε ήδη μερικό SSoT — δεν το χρησιμοποιούσαν

Το `defineRoute` (ADR-602, `src/lib/api/define-route.ts`) καλύπτει ήδη τη σύνθεση
rate-limit → withAuth → try/catch → parse → envelope, και το χρησιμοποιούν 20+ routes.
**Κανένα από τα δύο space routes δεν είχε μεταναστεύσει.** Αυτό όμως καλύπτει μόνο το
cross-cutting μέρος· η **επιχειρησιακή** επανάληψη (updateData, cascades, audit) έμενε.

### 1.2 Μηδενική κάλυψη tests

Κανένα test δεν άγγιζε αυτά τα δύο production auth routes πριν από αυτό το ADR.

---

## 2. Decision

**`src/lib/api/space-entity-route.ts`** — `createSpaceEntityRoutes(config)` επιστρέφει
`{ PATCH, DELETE, GET }`. **Σύνθεση, όχι επανυλοποίηση**: κάθε primitive μένει εκεί που ζει
(`withStandardRateLimit`, `withAuth`, `safeParseBody`, `withVersionCheck`, `softDelete`,
`linkEntity`, `propagateSpaceAllocationCodeChange`, `logAuditEvent`, `ApiError`/`apiSuccess`).

**`src/lib/api/space-entity-fields.ts`** — το **καθαρό** μέρος (zod κοινό σχήμα +
`mapCommonSpaceFields` + `resolveAllocationCodeChange`), σκόπιμα **χωριστό αρχείο**:
το route module είναι `server-only` και τραβά το Next/Firebase-Admin graph, που κάνει
την καθαρή λογική **μη-testable** σε απλό jest περιβάλλον (`ReferenceError: Request is not defined`).

### 2.1 Το wire contract είναι ΠΑΓΩΜΕΝΟ

Τα `message` strings, τα status codes και τα audit payload shapes περνούν **αυτούσια**
ανά entity (`SpaceEntityMessages`) αντί να παράγονται με template. Λόγος: τα δύο routes
**δεν ήταν συνεπή μεταξύ τους** —

| | parking | storages |
|---|---|---|
| 400 | `'Parking spot ID is required'` | `'Storage ID is required'` ← όχι «Storage unit» |
| logger | `'Error updating parking spot'` | `'Error updating storage'` ← όχι «storage unit» |
| message | `'Parking spot updated'` | `'Storage unit updated'` |

Η κεντρικοποίηση **δεν επιτρέπεται** να ξαναγράψει σιωπηλά ό,τι λαμβάνουν ήδη οι clients
(ίδια αρχή με το ADR-602: «byte-identical envelope»). Η ασυνέπεια είναι πλέον **δηλωμένο
δεδομένο** αντί για κρυφό copy-paste drift — ορατή και διορθώσιμη όποτε αποφασιστεί.

### 2.2 Permissions είναι σταθερές, όχι config

`units:units:update` / `:delete` / `:view` είναι hard-coded στο factory. Και τα δύο space
entities ζουν κάτω από το ίδιο RBAC resource· απόκλιση εκεί θα ήταν **απόφαση ασφαλείας**,
όχι ρύθμιση, και πρέπει να γίνει ρητά.

### 2.3 Σημασιολογία πεδίων που ΔΕΝ επιτρέπεται να μετακινηθεί

Ένα Firestore write path που αλλάζει τον χειρισμό `undefined` / `null` / `''`
**διαφθείρει έγγραφα σιωπηλά** αντί να αποτύχει θορυβωδώς. Κλειδώθηκε:

- `undefined` = «δεν δόθηκε» → το κλειδί παραλείπεται, η αποθηκευμένη τιμή μένει ανέπαφη.
- ρητό `null` ή κενό string → γράφεται `null`.
- display field / `type` / `status` → **truthy** guard: κενό αγνοείται, δεν μηδενίζεται.
- `area` / `price` → `0` είναι έγκυρο (falsy αλλά σωστό)· μη-αριθμός → `null`.

Το `floor` κανονικοποιούνταν με **δύο διαφορετικές γραφές** στα δύο routes· επαληθεύτηκε
ότι είναι **σημασιολογικά ταυτόσημες** σε όλες τις εισόδους (number / string / blank / null)
πριν ενοποιηθούν.

### 2.4 Μία μοναδική χοάνη σφαλμάτων

Το `ConflictError` (SPEC-256A) πιάνεται τώρα και για τα **δύο** ρήματα. Το DELETE δεν κάνει
version check άρα δεν μπορεί να το σηκώσει — ο κλάδος είναι **αδρανής** εκεί. Μία χοάνη που
δεν μπορεί να αποκλίνει είναι ασφαλέστερη από δύο που μπορούν.

---

## 3. Consequences

### Θετικά
- `parking/[id]`: **246 → 71** γρ. · `storages/[id]`: **238 → 65** γρ.
- Νέο space entity = ~60 γραμμές config, όχι 240 γραμμές αντιγραφής.
- Πρώτη κάλυψη tests σε αυτό το write path (**25 tests**).
- Μια αλλαγή στο pipeline (π.χ. νέο audit πεδίο) πάει σε **ένα** σημείο.

### Όρια
- Τα `route.ts` list/create (`/api/parking`, `/api/storages`, 298/291 γρ.) **δεν** μεταφέρθηκαν —
  έχουν μόνο 2 μικρά clones (schema shapes), όχι κοινό pipeline. Ξεχωριστή δουλειά.
- Τα `trash/` δίδυμα δεν εξετάστηκαν σε αυτόν τον κύκλο.
- Το factory **δεν** χτίστηκε πάνω στο `defineRoute` (ADR-602). Συνθέτει τα ίδια primitives
  απευθείας, γιατί το `defineRoute` δεν εκθέτει το «guard + load existing doc» prologue που
  χρειάζονται και τα δύο ρήματα. ⚠️ Πιθανή μελλοντική ευθυγράμμιση.

---

## 4. File impacts

### Νέα
- `src/lib/api/space-entity-route.ts` (369 γρ.) — handler factory (`server-only`)
- `src/lib/api/space-entity-fields.ts` (118 γρ.) — καθαρό schema + field mapping
- `src/lib/api/__tests__/space-entity-route-fields.test.ts` — 25 regression anchors

### Modified
- `src/app/api/parking/[id]/route.ts` (246 → 71)
- `src/app/api/storages/[id]/route.ts` (238 → 65)
- `.ssot-registry.json` — νέο module `space-entity-route`

---

## 5. Verification

| Έλεγχος | Αποτέλεσμα |
|---|---|
| `npx jest src/lib/api/__tests__` | ✅ 49/49 (25 νέα + 24 `define-route`) |
| `npm run jscpd:diff` (4 αρχεία) | ✅ καθαρό — 3 γύροι μέχρι το μηδέν |
| `npm run test:registry-golden` | ✅ |

**Δεν έτρεξε `tsc`** — απαγορεύεται σε πράκτορες (N.17).

⚠️ **ΔΕΝ επαληθεύτηκε runtime.** Δεν έγινε κλήση στα endpoints. Η ισοδυναμία τεκμηριώνεται
από ανάγνωση γραμμή-προς-γραμμή + τα 25 unit tests στο μέρος που μπορεί να απομονωθεί
(field mapping / cascade trigger). Το factory wiring (wrappers, audit, envelope) στηρίζεται
σε επιθεώρηση. **Συνιστάται smoke test** σε ένα PATCH + DELETE ανά entity πριν το production.

### Ο ίδιος ο έλεγχος N.18 έπιασε 3 γύρους δικών μου sibling clones
1. τα δύο zod schemas (→ `SPACE_COMMON_UPDATE_FIELDS`)
2. το `guard + load` prologue PATCH/DELETE (→ `guardAndLoad`)
3. ο σκελετός mutation handler (→ `buildMutationHandler`)

Απόδειξη ότι το CHECK 3.28 δουλεύει ακριβώς όπως προβλέπει το ADR-584: πιάνει
structural clones **εντός ενός diff**, ανεξάρτητα ονόματος.

---

## 6. Changelog

| Date | Change |
|---|---|
| 2026-12-08 | **Τύπος θέσης — ΕΝΑ λεξιλόγιο, «Άγνωστος» παντού** (ADR-588 Φ4δ, 5g, απόφαση Giorgio «όπως οι μεγάλοι», μέσω συντονιστή 57) <!-- f4d-parking-one-type-vocabulary -->. **Απόδειξη (audit, μόνο ανάγνωση, 2026-12-08):** κάθε γραφέας του `type` — φόρμες (`parking-tab-forms` · `ParkingTabContent` · καρτέλα «Γενικά»), φίλτρα, seed (`api/admin/seed-parking`) — και ο mapper ανάγνωσης γνωρίζουν **μόνο** τους 5 τύπους της ρίζας· στο Firestore `parking_spots` = **2 έγγραφα, 2 στη ρίζα, 0** με underground/covered/open/compact/vip/reserved. Τα locales όμως είχαν `parking:types` = 11 φύλλα (5 νεκρά) και `parking:general.types` = 8 (υποσύνολο-διπλότυπο, με `reserved` που δεν είναι καν τύπος). **Απόφαση:** τα 6 επιπλέον ΣΒΗΝΟΥΝ (el + en)· ολόκληρο το `general.types` σβήνει (0 αναγνώστες). **Η ρίζα:** `PARKING_TYPES` γίνεται `as const` και ο `ParkingSpotType` **παράγεται** από αυτήν, με ΕΝΑΝ guard `isParkingSpotType` (μοτίβο `PARKING_LOCATION_ZONES`). **Σβήνουν τα αντίγραφα:** `firestore-mappers.VALID_PARKING_TYPES` (⇒ guard) · τοπικό `PARKING_TYPES` του `report-builder/domain-defs-spaces` · το ομώνυμο `PARKING_TYPES` του `parking-general-tab-config`, που **σκίαζε** τη ρίζα (⇒ `PARKING_TYPE_OPTIONS` παραγόμενο, όπως οι ζώνες) · ο χειρόγραφος χάρτης του `parkingFiltersConfig` (η ετικέτα παράγεται, με τη σύμβαση τελείας των φίλτρων). **Εμφάνιση:** ΕΝΑ `parkingTypeDisplayKey(raw)` για κάρτες (grid **και** list — ως τώρα ρωτούσαν διαφορετικά λεξιλόγια), κατανομή του `ParkingPageContent` και αναφορές: τύπος της ρίζας ⇒ το κλειδί του, οτιδήποτε άλλο ⇒ `parking:types.unknown`. **Ορατή αλλαγή:** η θέση χωρίς τύπο έδειχνε στην κάρτα εφευρημένο «Κανονική» (εφεδρεία `standard` στο view-model) ενώ στα στατιστικά «Άγνωστος»· πλέον «Άγνωστος» **παντού** (μια τιμή που λείπει δεν εφευρίσκεται στην προβολή — η προεπιλογή `standard` της **φόρμας δημιουργίας** μένει, είναι προεπιλογή εισόδου). Το grid έπαψε να δείχνει ωμά underground/covered/open/compact/vip. **Κάδοι ωμών εγγράφων:** `parkingTypeBucketOf` / `parkingZoneBucketOf` + ΝΕΑ σταθερά `UNKNOWN_PARKING_ZONE_BUCKET` στο `report-data-aggregator` (τιμή εκτός ρίζας ⇒ ο ΕΝΑΣ κάδος, όχι δικό της κομμάτι στην πίτα). ⚠️ Ο κάδος ζώνης ΔΕΝ είναι το `locationZone.none`: εκείνο είναι **δηλωμένη** τιμή («Καμία»), ο κάδος η **απουσία** τιμής. **Tests:** `parking-label-keys.test.ts` (Κ1 · Κ3 κλειδί εμφάνισης · **Κ4 locale ↔ ρίζα, el ΚΑΙ en, δύο κατευθύνσεις** · Κ5 κάδοι) · ΝΕΟ `domain/cards/parking/__tests__/useParkingCardModel.type-label.test.ts` (Κ6). **Ανοιχτά (επόμενες φάσεις):** Φ4δ-2 επικύρωση `z.enum(PARKING_TYPES)` στο σύνορο του API (σήμερα `z.string().max(50)`) + καταχώριση `parking-spot-type` στο CHECK 3.73 · Φ4ε αναφορές «Χώροι» (τρίτο λεξιλόγιο `reports:spaces.parking.*`) · Φ4ζ report builder (`report-builder-domains:domains.parking.enums`). |
| 2026-12-08 | **Ετικέτες τύπου και ζώνης θέσης — ΕΝΑΣ τρόπος «τιμή ⇒ κλειδί»** (ADR-588 Φ4γ, 5f) <!-- f4c-parking-label-keys -->. **Το σφάλμα:** οι χάρτες `PARKING_TYPE_LABELS` / `PARKING_LOCATION_ZONE_LABELS` του `types/parking.ts` έδιναν `parking.types.X` / `parking.locationZone.X` (τελεία, χωρίς ns) και ο μοναδικός καταναλωτής τους, η λίστα θέσεων του έργου (`ProjectParkingTab`), τα τύπωνε **χωρίς** `t()` ⇒ ο άνθρωπος έβλεπε το κλειδί. Το ίδιο έκανε και η κάρτα «κατανομή ανά τύπο» του `ParkingPageContent`, μέσω του ομώνυμου χάρτη της οικογένειας AdvancedFilters. **Θεραπεία:** ΝΕΟ leaf `lib/parking/parking-label-keys.ts` (`parkingTypeLabelKey` · `parkingZoneLabelKey` ⇒ `parking:…`, **με** ns, ώστε το ίδιο κλειδί να το λύνει κάθε `t`, και των πωλήσεων με `COMMON_NAMESPACES` · `parkingTypeLabelKeyOf(raw)` ⇒ κλειδί ή `null`, ποτέ ψεύτικο κλειδί). Καμία `t()` μέσα (CHECK 3.34 G). **Σβήνουν** οι δύο χάρτες του `types/parking.ts`. Ο χάρτης του `parkingFiltersConfig` **μένει** (η τελεία είναι σύμβαση της οικογένειας φίλτρων, `i18n/filter-label.ts`) και χάνει μόνο το `export`. **Ο κάδος «χωρίς τύπο»:** ΝΕΟ κλειδί `parking:types.unknown` (el + en) και η ΜΙΑ σταθερά `UNKNOWN_PARKING_TYPE_BUCKET`, που τη γράφει το `useParkingStats.getType` και τη διαβάζει το `parkingTypeLabelKeyOf` ⇒ «Άγνωστος» αντί για ωμό `unknown`. Τιμή που δεν είναι ούτε τύπος θέσης ούτε ο κάδος ⇒ `null` ⇒ το `labelFor` του `ParkingPageContent` δείχνει την ωμή τιμή δεδομένων, **σκόπιμα**: ποτέ ψεύτικο κλειδί, ποτέ σιωπηλό «Άγνωστος» πάνω σε πραγματική (άγνωστη) τιμή. **Ενοποίηση:** τα template κλειδιά των `ParkingTabContent` · `useParkingTabState` · `parking-tab-forms` · `ParkingNode` · `parking-general-tab-config` (`labelKey`, και το «Καμία» ως `parking:locationZone.none`) περνούν από τους βοηθούς. Τα τρία αρχεία πωλήσεων (`SalesParkingCard` · `ParkingDetailPanel` · `SalesAvailableParkingPageContent`) ζητούν `[...COMMON_NAMESPACES, 'parking']` και χάνουν την ωμή εφεδρεία `defaultValue: spot.type/locationZone` (CHECK 3.97). CHECK 3.73: το `bound` του `parking-location-zone` μειώνεται κατά 1 (δεν είναι ratchet). Tests: `lib/parking/__tests__/parking-label-keys.test.ts` (Κ1: κάθε τύπος, ζώνη και ο κάδος `unknown` υπάρχουν σε el ΚΑΙ en · Κ3: `labelFor`) · `projects/tabs/__tests__/ProjectParkingTab.labels.test.tsx` (Κ2: το πραγματικό component δείχνει την ετικέτα, ποτέ το κλειδί) · προσαρμογή `parking-general-payload.test.ts` · `ParkingGeneralTab.zone.test.tsx`. |
| 2026-12-07 | **Η ζώνη θέσης parking — ΜΙΑ ρίζα, ΕΝΑ σχήμα πεδίου, ΕΝΑΣ guard** <!-- parking-location-zone-ssot -->. Το PATCH `/api/parking/[id]` δεχόταν `locationZone: z.string().max(100)` ⇒ **οποιοδήποτε κείμενο** γραφόταν στο Firestore· το POST είχε χειρόγραφο `z.enum` των πέντε τιμών. Τώρα: ρίζα `PARKING_LOCATION_ZONES` `as const` στο `types/parking.ts` (ο τύπος `ParkingLocationZone` **παράγεται** από αυτήν, μοτίβο `PARKING_POSITIONS`) + guard `isParkingLocationZone` · `PARKING_LOCATION_ZONE_FIELD = z.enum(ρίζα)` στο `lib/api/space-entity-fields.ts` — το POST προσθέτει `.optional()`, το PATCH `.nullable().optional()` (`null` = καθαρισμός, όπως πριν). ⚠️ **Αλλαγή συμπεριφοράς (σκόπιμη)**: PATCH με άγνωστη ζώνη ή `''` ⇒ **400** αντί για σιωπηλή εγγραφή (κανένας καλών δεν στέλνει σήμερα τη ζώνη στο PATCH· το POST στέλνει `|| undefined`). Το σχήμα + ο mapper πεδίων του PATCH μετακόμισαν **αυτούσια** στο `api/parking/[id]/_update-fields.ts` (`UpdateParkingSchema` · `mapParkingExtraFields`) ώστε να δοκιμάζονται· το `route.ts` κρατά τα ίδια exports. Κλείστηκαν **πέντε** αντίγραφα: mapper ανάγνωσης (`VALID_LOCATION_ZONES` + `as`) · report builder (ομώνυμο τοπικό `PARKING_LOCATION_ZONES`) · `ParkingZoneChart` (`PARKING_ZONES`) · guard στον πίνακα αντικειμενικής · cast από URL στο `entity-code/suggest` (άγνωστη ⇒ αγνοείται ⇒ `PK`). Λεξιλόγιο `parking-location-zone` στο μητρώο CHECK 3.73. Test: `lib/api/__tests__/parking-location-zone-field.test.ts`. |
| 2026-11-04 | **ADR-931 — τρίτο είδος: `common_space`.** Το `entityKind` έγινε `SpaceEntityKind` από τον ΕΝΑ πίνακα `SPACE_ENTITY_CAPABILITIES` (`lib/spaces/space-entity-kinds.ts`)· τα βήματα που αφορούν μόνο μεταβιβάσιμους χώρους (εμπορικά, allocation code, φρουρός παρακολουθήματος, κάτοψη αγγελιών) ρωτούν `isTransferableSpaceKind`, ποτέ το όνομα. Νέο προαιρετικό `resolveAsyncFields` (πεδία που κρίνονται απέναντι στη βάση πριν τη γραφή). `SpaceWriteConfig` απαιτεί πλέον `entityKind`. |
| 2026-07-25 | Initial. 9 clone blocks → `createSpaceEntityRoutes` + καθαρό field module· 484 → 136 γρ. στα routes· 25 πρώτα tests· καταχώρηση στο `.ssot-registry.json`. |
