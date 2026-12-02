# ADR-958 — Κάρτα προεπισκόπησης στο hover: primitive + προεπισκόπηση ακινήτου

| | |
|---|---|
| **Status** | ✅ **ΥΛΟΠΟΙΗΘΗΚΕ** (2026-12-02) — αναμένει ζωντανή επαλήθευση και jest **με έγκριση Giorgio** (§8). |
| **Ημερομηνία** | 2026-12-02 |
| **Τομείς** | UI primitives (`components/ui/floating`) · Ακίνητα (δεδομένα προεπισκόπησης, API) · Μητρώο λήξεων (ADR-915) |
| **Σχετικά** | ADR-915 §43 (η στήλη «Ακίνητο» ως σύνδεσμος) · ADR-750 §21.10 (αγκυρωμένο αναδυόμενο, top layer) · ADR-777 §8.70/§8.80 (δηλωμένη απουσία φωτογραφίας, χάρτης θέσης) · ADR-899 (παράγωγα εικόνων) · ADR-880 (σημείο εστίασης) · ADR-898 Φ3β-3 (`lookupOwnedProjection`) · ADR-300 (`createStaleCache`) · ADR-744 §15 (route slices) |

---

## 1. Το πρόβλημα

Στη σελίδα **«Λήξεις εγγράφων»** (`/o/{companyId}/document-expiry`) η στήλη «Ακίνητο» δείχνει **μόνο όνομα**
(«Μεζονέτα 95 τ.μ.», «ΔΟΚΙΜΗ Γ — Πώληση ΚΑΙ Ενοικίαση»). Πολλές γραμμές αφορούν το ίδιο ή παρόμοια ακίνητα, και ο
χρήστης δεν ξέρει **ποιο** είναι χωρίς να ανοίξει τη σελίδα του. Αίτημα Giorgio (2026-12-02): **μικρογραφία/κάρτα
προεπισκόπησης στο hover**, σε επίπεδο Google · Odoo · Figma · Zillow · Idealista.

## 2. Έρευνα (2026-12-02)

| Πηγή | Τι κρατήσαμε |
|---|---|
| **Wikipedia Page Previews** (Phabricator T70861 · mediawiki.org/Page_Previews) | Καθυστέρηση ~**500 ms** σκόπιμα, ώστε να μην ανοίγουν κάρτες κατά λάθος. Το αίτημα ξεκινά **μέσα** στην αναμονή (διάμεση απόκριση ~115 ms). Οι απαντήσεις μένουν στη μνήμη συνεδρίας, ώστε η σάρωση με το ποντίκι να μη γεννά καταιγίδα αιτημάτων. |
| **WCAG 2.2 SC 1.4.13** (Content on Hover or Focus, AA) | Η κάρτα κλείνει με **Escape**, μένει ανοιχτή όταν ο δείκτης πάει πάνω της (**hoverable**), και **μένει** όσο διαρκεί το hover ή το focus. Ανοίγει και με **focus πληκτρολογίου**. |
| **Radix HoverCard · Chrome «Build an interactive hovercard»** | Σε οθόνη αφής **δεν** υπάρχει κάρτα· το άγγιγμα ακολουθεί τον σύνδεσμο. Ό,τι δείχνει η κάρτα υπάρχει και στον προορισμό. |
| **Odoo** | Δεν υπάρχει στον πυρήνα· η αγορά το λύνει με πρόσθετα «Many2one Quick Info» (εικόνα + ρυθμιζόμενα πεδία). |
| **Zillow / Idealista** | Η κάρτα ξεκινά από τη φωτογραφία, ακολουθούν τύπος, εμβαδόν, θέση. |
| **`interestfor` (Interest Invokers, Chrome 142)** | Η μελλοντική εγγενής λύση. **Απορρίφθηκε** (§6). |

## 3. Απόφαση — τρία στρώματα

### 3.1 Primitive: `components/ui/floating/HoverPreview.tsx`
- Χτισμένο στο **ήδη εγκατεστημένο** `@floating-ui/react` (MIT): `useHover({ mouseOnly, delay: {open: 500, close: 150},
  handleClose: safePolygon() })` · `useFocus({ visibleOnly: true })` · `useDismiss({ escapeKey: true })`.
- **Ένας** χρονισμός (`HOVER_PREVIEW_TIMING`): πρόθεση 150 ms · άνοιγμα 500 ms · κλείσιμο 150 ms.
- **Πρόθεση** (`onIntent`): ο δείκτης ποντικιού **έμεινε** 150 ms ή ήρθε εστίαση. Ο καταναλωτής προφορτώνει.
- Ο πυρήνας θέσης και top layer **εξήχθη** από το `AnchoredPopover` στο `use-top-layer-floating.ts` (N.0.2: ένας
  πυρήνας, δύο καταναλωτές). Η συμπεριφορά του `AnchoredPopover` έμεινε **αυτούσια**.
- ♿ Η κάρτα είναι **συμπληρωματική** (δόγμα Radix HoverCard): δεν παίρνει εστίαση, δεν έχει χειριστήρια, **κανένας ρόλος
  διαλόγου**. Ένα `aria-haspopup="dialog"` θα υποσχόταν διάλογο που δεν ανοίγει ποτέ με Enter. Ο αναγνώστης οθόνης
  φτάνει στην ίδια πληροφορία ακολουθώντας τον σύνδεσμο.

### 3.2 Δεδομένα: ένα SSoT προεπισκόπησης ακινήτου
- **Συμβόλαιο** `lib/properties/property-preview-request.ts`: `PropertyPreview = { facts, cover }`.
  - `facts` = `Pick<PublicListing, 'title'|'type'|'areaSqm'|'areaKind'|'netAreaSqm'|'floor'|'floorKind'|'position'>`,
    δηλαδή το λεξιλόγιο της κάρτας αγγελίας και όχι δεύτερο.
  - `cover` = `photo` (πάντα **παράγωγο**) ή `none`.
- **Υπηρεσία** `services/properties/property-preview.service.ts`. **Κανένας νέος κριτής, καμία νέα ανάγνωση εγγράφου**:
  - κηδεμονία και εύρεση από το `lookupOwnedProjection`, άρα `prop_*` **και** `ownp_*`, με τον ίδιο κριτή
    (`mayAdminister`, CHECK 3.56) που χρησιμοποιεί το μητρώο·
  - στοιχεία από το `ownedListingShape`·
  - εξώφυλλο γραφείου: `listPropertyMedia` → `propertyPhotosOf` (δηλωμένη σειρά) → παράγωγο ADR-899·
  - εξώφυλλο ιδιώτη: `publicationThumbnailOf`.
  - Το `lookupOwnedProjection` επιστρέφει πλέον **και** το έγγραφο του ιδιώτη (`ownerProperty`), ώστε να μη διαβαστεί
    δεύτερη φορά. Η αλλαγή είναι προσθετική, και κανένας υπάρχων καταναλωτής δεν άλλαξε.
  - **Δεν** καλείται το `resolvePublicationFacts`, γιατί η κάρτα δεν δείχνει τα πεδία του.
- **Διαδρομή** `GET /api/property-preview?propertyId=`:
  - `withStandardRateLimit(withAuth(..., { permissions: 'properties:properties:view' }))`·
  - `private, no-store`· «δεν υπάρχει» = «ξένο» = 404.
  - Ζει **έξω** από το `api/properties/[id]/`, γιατί εκείνο το δέντρο είναι ακίνητα γραφείου με
    `requirePropertyInTenantScope`, ενώ αυτή δέχεται και `ownp_*`.
  - `withAuth` και όχι `withPersonalOrOrgAuth`, κατά την αρχή του ελάχιστου δικαιώματος. Επέκταση στον προσωπικό χώρο
    σημαίνει ρητή εγγραφή στο κλειστό σύνολο του ADR-817 §5.
- **Hook** `hooks/properties/usePropertyPreview.ts`:
  - μνήμη συνεδρίας με `createStaleCache` (ADR-300)·
  - **ένα** αίτημα ανά ταυτότητα όσο είναι σε εξέλιξη·
  - `prefetchPropertyPreview` για την πρόθεση·
  - **αποκωδικοποίηση της εικόνας** (`decode()`) με το ΙΔΙΟ `srcset/sizes` που θα ζητήσει η κάρτα.

### 3.3 Κάρτα και σύνδεση
- `components/properties/preview/PropertyPreviewCard.tsx`: εξώφυλλο 3:2 (`LISTING_CARD_ASPECT_CLASS`, `photoPositionClass`).
  - Χωρίς φωτογραφία: `ListingCardNoPhotoCover`, δηλαδή **χάρτης θέσης** ή δηλωμένη απουσία, ποτέ εικονίδιο σπιτιού.
  - Περιεχόμενο: όνομα · τύπος (`PROPERTY_TYPE_I18N_KEYS`) · εμβαδόν (`displayAreaLabel`) · όροφος (`useFloorLabel`).
  - Σταθερό πλαίσιο σε κάθε κατάσταση (φόρτωση · έτοιμη · αποτυχία).
- `PropertyHoverPreview.tsx`: η κάρτα είναι **δυναμικό σύνορο** (`next/dynamic`).
  - Η σελίδα δεν στέλνει κάρτα, χάρτη και λεξιλόγια μέχρι το πρώτο hover.
  - Η κάρτα **δεν** μπαίνει στη στατική κλειστότητα του route slice (ADR-744 §15). Η ετικέτα τύπου είναι δυναμικό κλειδί.
  - Η πρόθεση ζεσταίνει **και** τα δεδομένα **και** το chunk.
- `RegistryPropertyLink` + `preview?: boolean`: ενεργό **μόνο** όπου ο σύνδεσμος **είναι** το ακίνητο, δηλαδή στη στήλη
  «Ακίνητο» του πίνακα και στην τιμή «Ακίνητο» του πλαϊνού πάνελ. **Όχι** στη στήλη «Μπλοκάρει» («Μεταβίβαση»).
- `DocumentRegistryContent` τυλίγεται σε `ListingMapSnapshotProvider`. Ο κρυφός χάρτης ανεβαίνει **μόνο** στο πρώτο
  αίτημα χάρτη, μέσω δυναμικής εισαγωγής.

## 4. Πού ξεπερνάμε τους μεγάλους
1. **Προφόρτωση σε δύο βήματα**: δεδομένα **και** chunk της κάρτας ζητιούνται στα 150 ms, και η εικόνα αποκωδικοποιείται
   πριν το άνοιγμα στα 500 ms.
2. **Ασφαλής διάδρομος** (`safePolygon`) αντί για σκέτη καθυστέρηση κλεισίματος: το ποντίκι πηγαίνει διαγώνια στην κάρτα
   περνώντας πάνω από γειτονικές γραμμές.
3. **Δηλωμένη απουσία**: χάρτης θέσης αντί για ενδεικτική εικόνα.
4. **Top layer**: κανένα `overflow` ή `z-index` προγόνου δεν ψαλιδίζει την κάρτα.

## 5. Πίνακας SSoT που ξαναχρησιμοποιήθηκε (καμία δεύτερη υλοποίηση)
`@floating-ui/react` · `AnchoredPopover.module.css` · `lookupOwnedProjection` · `ownedListingShape` · `listPropertyMedia` ·
`propertyPhotosOf` · `publicationThumbnailOf` · `listingImageSrcSet` · `LISTING_CARD_ASPECT(_CLASS)` · `photoPositionClass` ·
`ListingCardNoPhotoCover` / `MapOrAbsenceCover` · `ListingMapSnapshotProvider` · `resolveListingDisplayArea` ·
`displayAreaLabel` · `PROPERTY_TYPE_I18N_KEYS` · `useFloorLabel` / `hostedFloorRef` · `createStaleCache` · `apiClient`.

Νέο: **μόνο** όσα δεν υπήρχαν: primitive hover, συμβόλαιο/υπηρεσία/διαδρομή/hook προεπισκόπησης, κάρτα. Δύο κλειδιά i18n
(`properties:preview.failed` · `preview.coverAlt`, el + en).

## 6. Εναλλακτικές που απορρίφθηκαν
| Εναλλακτική | Γιατί όχι |
|---|---|
| **Radix HoverCard** (`@radix-ui/react-hover-card`) | Νέα εξάρτηση, ενώ το floating-ui είναι ήδη εγκατεστημένο. Δεν έχει ασφαλή διάδρομο. Το `package.json`/`pnpm-lock.yaml` είχαν αδέσμευτες αλλαγές άλλου πράκτορα. |
| **`interestfor` / `popover=hint`** | Μόνο Chrome. Ίδιο σκεπτικό με την απόρριψη του CSS Anchor Positioning στο ADR-750 §21.10. |
| **Εμπλουτισμός της απάντησης του μητρώου με εικόνα** | Θα πλήρωνε ανάγνωση φωτογραφιών για **κάθε** ακίνητο σε κάθε φόρτωση, για κάρτες που ίσως δεν ανοίξουν. Θα έδενε την προεπισκόπηση σε μία σελίδα αντί να είναι SSoT για κάθε σύνδεσμο ακινήτου. |
| **Επέκταση του `/api/listings/preview`** | Αφορά «πώς θα δει ο αγοραστής την αγγελία» (`coverImage: null` πριν το ράφι). Αλλάζοντας τη σημασία του θα άλλαζε και ο υπάρχων καταναλωτής του. |
| **Το `features/property-hover/`** | Είναι άλλη έννοια: πληροφορίες πάνω στην κάτοψη, χωρίς αιωρούμενο στρώμα και χωρίς χρονισμό. |

## 7. Γνωστά όρια (δηλωμένα)
- Η μνήμη συνεδρίας δεν ακυρώνεται όταν αλλάξει το ακίνητο σε άλλη καρτέλα: ανανεώνεται με επαναφόρτωση σελίδας, όπως
  στο Wikipedia.
- Για ακίνητα γραφείου το σημείο εστίασης της φωτογραφίας δεν διαβάζεται, άρα η εικόνα κεντράρεται. Οι διαστάσεις είναι
  `null`, γιατί το `listPropertyMedia` δεν τις μεταφέρει.
- Σε ακίνητο ιδιώτη χωρίς δημοσιευμένη αγγελία δεν υπάρχει φωτογραφία, άρα εμφανίζεται ο χάρτης ή η απουσία.

## 8. Επαλήθευση
**Τίποτα δεν έτρεξε χωρίς έγκριση** (κανόνας Giorgio 2026-11-05), και ποτέ tsc (N.17).

Προτεινόμενα, προς έγκριση:
- jest:
  - υπηρεσία: κηδεμονία, ξένο → `null`, εξώφυλλο από τη δηλωμένη σειρά, απουσία·
  - αναγνώστης συμβολαίου·
  - hook: μνήμη, ένα αίτημα ανά ταυτότητα·
  - `HoverPreview`: focus ανοίγει, Escape κλείνει, αφή δεν ανοίγει·
  - `AnchoredPopover` (υπάρχουσα `floating.a11y.test.tsx`) μετά την εξαγωγή.
- Ζωντανά στο `/document-expiry`:
  - hover → ~500 ms → κάρτα·
  - διαγώνια κίνηση → μένει ανοιχτή·
  - Tab → ανοίγει, Escape → κλείνει·
  - ακίνητο χωρίς φωτογραφία → χάρτης·
  - ακίνητο ιδιώτη → σωστή κάρτα·
  - αφή → μόνο πλοήγηση.

## Changelog
| Ημερομηνία | Αλλαγή |
|---|---|
| 2026-12-02 | **Jest + πύλες ✅** (έγκριση Giorgio). Τέσσερα νέα αρχεία, **22/22**: `property-preview.service.test.ts` (7) · `property-preview-request.test.ts` (8) · `usePropertyPreview.test.ts` (4: ένα αίτημα ανά ταυτότητα, μνήμη, αποτυχία) · `HoverPreview.test.tsx` (3: Tab ανοίγει · Escape κλείνει · αφή δεν ανοίγει ούτε καλεί `onIntent` · πρόθεση 150 ms, άνοιγμα 500 ms). Το υπάρχον `floating.a11y.test.tsx` (AnchoredPopover) έμεινε πράσινο. Πύλες: i18n-types-freshness 56/56 · i18n-shell-slice 644/644 · rate-limit-policy 43/43 · jest-partition 25/25 · anchor-execution 43/43. **Μένει**: ζωντανά ακίνητο ιδιώτη (`ownp_*`) + πραγματική οθόνη αφής (το jsdom μόνο προσομοιώνει την αφή· το `safePolygon` δεν ελέγχεται χωρίς διάταξη). |
| 2026-12-02 | **Ζωντανή επαλήθευση (dev, `/document-expiry`) + διόρθωση «πτήσης».** Παρατήρηση Giorgio: η κάρτα «ερχόταν πετώντας από την πάνω αριστερή γωνία». **Αιτία**: το floating-ui τοποθετεί με `transform: translate()`, και τα keyframes του `animate-in` γράφουν κι αυτά `transform`, άρα η κίνηση ξεκινούσε από το (0,0). **Θεραπεία**: `use-top-layer-floating` += `transform?: boolean`· το `HoverPreview` τοποθετεί με `left`/`top` (`transform: false`), οπότε το fade αλλάζει μόνο τη διαφάνεια. Το `AnchoredPopover` έμεινε στην προεπιλογή, αμετάβλητο. **Μετρημένο** ανά καρέ (rAF, 430 ms): πρώτο καρέ κρυφό, μετά **μία** θέση, διαφάνεια 0 → 1. Επαληθεύτηκαν επίσης ζωντανά: φωτογραφία (2 ακίνητα) · χάρτης θέσης χωρίς φωτογραφία · αναστροφή προς τα πάνω όταν δεν χωρά · χωρίς εμβαδόν ⇒ δεν γράφεται · Escape κλείνει · Tab ανοίγει · δεύτερη γραμμή ίδιου ακινήτου ⇒ **0** νέα αιτήματα · `GET /api/property-preview` 200. Jest: δεν έτρεξε (αναμένει έγκριση). |
| 2026-12-02 | Αρχική υλοποίηση: primitive `HoverPreview` + εξαγωγή `use-top-layer-floating` (ADR-750 §21.10) · συμβόλαιο/υπηρεσία/`GET /api/property-preview`/hook · `PropertyPreviewCard` (δυναμικό σύνορο) · `RegistryPropertyLink.preview` στον πίνακα και στο πάνελ του μητρώου λήξεων (ADR-915) · `lookupOwnedProjection` += `ownerProperty` · `ListingMapSnapshotProvider` στη σελίδα του μητρώου. |
