# ADR-961 — Reels οντοτήτων (Α): «Δημιουργία Reel» από την καρτέλα της οντότητας

| | |
|---|---|
| **Status** | 📝 **ΣΕ ΥΛΟΠΟΙΗΣΗ** — Φ1 (εταιρεία του χώρου) ✅ commit `6a177d7dae` 2026-12-04 (tests 28/28 · jscpd καθαρό · shell slice σφράγιση 140)· ζωντανή επαλήθευση εκκρεμεί. **Φ2 αγγελία (Δ54/Δ55) — δεσμευμένη** (Ρ11–Ρ16· jest 55 σουίτες / 631 ✅ · jscpd καθαρό · CHECK 3.34 σφράγιση 141 / εισδοχή 332)· ζωντανή δοκιμή ⏳ (δεσμεύτηκε πριν από αυτήν: απόφαση Giorgio μέσω συντονιστή, «μηδέν αναμονή»). Έργο (Δ54) ⏳. |
| **Ημερομηνία** | 2026-12-04 |
| **Γονικό** | ADR-956 (ομπρέλα βίντεο, §10 «Reels οντοτήτων (Α)») |
| **Σχετικά** | ADR-957 §3.14–3.17 (player · εξαγωγή MP4 · ζώνες/εξώφυλλο · `TimelineStudioPreview`) · ADR-951 (`selfContact`) · ADR-912 §12 (ενέργειες κεφαλίδας) · ADR-744 §27 (τεμπέλικες επιφάνειες, CHECK 3.34) |
| **Αφορμή** | Χάρτης συντονισμού βίντεο, γραμμή Β (`HANDOFFS/2026-12-04_VIDEO_COORDINATION_handoff.md`) · έγκριση Giorgio 2026-12-04 (σχέδιο + παράθυρο πάνω στην καρτέλα, επιλογή (α)) |

---

## 1. Το πρόβλημα

Ο προσαρμογέας «εταιρεία → χρονολόγιο» (`src/features/video-studio/company/*`) και η προεπισκόπηση της μηχανής υπήρχαν,
αλλά **καμία οθόνη του χρήστη δεν τα ένωνε**: ζούσαν μόνο στη σελίδα διαχειριστή `/admin/video-preview`, με δοκιμαστικό
reel. Η ADR-956 Δ58(1) ορίζει το σημείο: κουμπί στην κοινή κεφαλίδα της οντότητας, που ανοίγει το κοινό στούντιο ήδη γεμάτο.

## 2. Αποφάσεις

| # | Απόφαση |
|---|---|
| Ρ1 | **Κουμπί = ενέργεια της κοινής κεφαλίδας**: νέο `ActionType` `'video'` στο `entity-action-presets.ts` (`Clapperboard`, δευτερεύουσα έμφαση, προτεραιότητα 75 — αμέσως μετά το `showcase`). Καμία οθόνη δεν φτιάχνει δικό της κουμπί. |
| Ρ2 | **Ποιος το βλέπει (εταιρεία)**: μόνο στην επαφή που **είναι** η εταιρεία του χώρου, με την **ΜΙΑ** κρίση της κεφαλίδας (`useWorkspaceSelfContactHeader().isSelf` → `isContactWorkspaceSelf`), και μόνο εκτός επεξεργασίας. Η πρόσβαση δεν γράφει τίποτα, άρα δεν χρειάζεται ρόλο. (ADR-956 Δ11) |
| Ρ3 | **Παράθυρο πάνω στην καρτέλα** (Giorgio, επιλογή (α)): ~~`Dialog` `size="xl"`~~ → από 2026-12-04 **επιφάνεια πλήρους παραθύρου** `FullscreenOverlay` (ADR-957 §3.20 (δ) μέρος 2), όχι νέα διαδρομή. Ο χρήστης δεν φεύγει από την οντότητα· ένα Esc = ένα επίπεδο προς τα έξω (σε κινητό πρώτα το κάτω φύλλο). Τα παιδιά αποδίδονται μόνο όσο είναι ανοιχτή. Η κεντρική σελίδα «Βίντεο» (Δ58(2)) είναι άλλη εργασία. |
| Ρ4 | **Πρώτα ο κριτής**: το παράθυρο δείχνει ό,τι αποφάσισε το `buildCompanyVideoTimelines` (που καλεί το `companyVideoReadiness`): `incomplete` ⇒ «τι λείπει» (λογότυπο · «2 από 3» φωτογραφίες · παρουσίαση)· `self-contact-unusable` / `no-self-contact` ⇒ ο λόγος. Τα `missingSubjects` = **συμβουλή**, ποτέ φράχτης. Κανένας δεύτερος κριτής. |
| Ρ5 | **Επιλογές**: γλώσσα (μόνο όσες έχουν παρουσίαση, Δ19· προεπιλογή η γλώσσα της οθόνης αν υπάρχει, αλλιώς η πρώτη — `pickReelLanguage`) και τρόπος εμφάνισης (`COMPANY_PRESENTATION_MODES`, με εξήγηση του επιλεγμένου). Και τα δύο με το κοινό `ChoiceField` (Radio σε `<fieldset>`, όχι Select, για 2–4 επιλογές). |
| Ρ6 | **Ο ΙΔΙΟΣ player / εξαγωγή / ζώνες / εξώφυλλο**: ~~`TimelineStudioPreview` (ADR-957 §3.17)~~ → από 2026-12-04 ο **`VideoEditorWorkspace`** (ADR-957 §3.20· engine `use-timeline-player-engine` + `PlayerStage` + `PlayerTransport`· το `TimelineStudioPreview` και ο compact `TimelinePreviewPlayer` **αποσύρθηκαν**) με `autoPlay`, `exit` close και τη γλώσσα + τον τρόπο (μαζί με τη συμβουλή θεμάτων) ως **πρώτη καρτέλα** του πάνελ ιδιοτήτων. Οι καταστάσεις «όχι έτοιμο» (άχρηστη · κενά · φόρτωση · σφάλμα) = απλό πλαίσιο με κεφαλίδα + κλείσιμο + σώμα που κυλά. Κλειδί = γλώσσα + τρόπος ⇒ νέο χρονολόγιο = νέα εξαγωγή, ποτέ παλιά κατάσταση. Αρχεία `company-reel-{el|en}.mp4` / `company-reel-{el|en}-cover.webp`. |
| Ρ7 | **Οι εικόνες φορτώνονται ΜΙΑ φορά**: οι πηγές βγαίνουν από τη βασική κατασκευή (επαφή + ταυτότητα), όχι από τον τρόπο εμφάνισης ⇒ αλλαγή τρόπου/γλώσσας δεν ξαναφορτώνει. Καμία νέα ανάγνωση Firestore: η επαφή είναι ήδη φορτωμένη στην καρτέλα. |
| Ρ8 | **Μέτρηση κειμένου = η γραμματοσειρά του αποδότη**: νέο `timelineCanvasFont` (`paint-layers.ts`, το ΕΝΑ `ctx.font` της μηχανής) + `createCanvasTextMeasure` (`canvas-text-measure.ts`). Πριν, το string ήταν inline στο `paintTextLayer`· ένα δεύτερο χειρόγραφο αντίγραφο θα μετρούσε άλλη γραμματοσειρά από αυτή που ζωγραφίζει, και γραμμές θα χάνονταν σιωπηλά. |
| Ρ9 | **Τεμπέλικη επιφάνεια**: `video-studio-surfaces.tsx` (δηλωμένο στο `lazyRouteRegistries`)· η κεφαλίδα προσαρτά το παράθυρο στο **πρώτο** κλικ. Η μηχανή, ο player και τα namespaces `video-studio` / `files-media` δεν μπαίνουν στο slice κάθε σελίδας επαφών (CHECK 3.34). Χωρίς fallback μέσα στην κεφαλίδα (μετατόπιση διάταξης). |
| Ρ10 | **i18n**: νέο namespace `video-studio` (el + en, `namespace-loaders.ts` + `SUPPORTED_NAMESPACES`)· η ετικέτα του κουμπιού στο `contacts-core:header.actions.createReel`· τα ονόματα ειδών φωτογραφιών από το ΕΝΑ λεξιλόγιο (`common-photos:photoManager.companyGallery.subjects.*`)· η απαρίθμηση με το `formatList` (`@/lib/intl-formatting`). |
| Ρ11 | **Κοινό κιτ, όχι αντίγραφο (Φ2)**: `company-video-{frame,captions,scenes}.ts` → `features/video-studio/reel-kit/reel-{frame,captions,scenes}.ts` (`git mv`, ονόματα `REEL_*` · `ReelSceneKit` · `reelSceneKit` · `reelTextRegion` · `ReelTextMeasure`)· `introScene`/`closingScene` με `logoAssetId: string \| null` + προαιρετικό `qr`· νέο `figureCardScene` (κάτοψη σε λευκή κάρτα, `REEL_PALETTE.paper`). Snapshot ταυτότητας γραμμένο **πριν** την αλλαγή: η εταιρεία βγάζει **ταυτόσημες** στρώσεις. Το κέλυφος (`FullscreenOverlay` + `VideoEditorWorkspace` + «όχι έτοιμο») → `components/video-studio/ReelStudioOverlay.tsx`, κοινό για `CompanyReelDialog` και `ListingReelDialog`. |
| Ρ12 | **Ποιος βλέπει το κουμπί (αγγελία)**: νέα πράξη `'createReel'` στο `LISTING_ACTIONS` (`lib/owner-property/listing-permissions.ts`) — NOTHING = όχι · OWNER = ναι · AGENCY = ναι· κρίση **μόνο** με `mayPerform(property, actor, 'createReel')` πάνω στον υπάρχοντα κανόνα θεματοφυλακής (CHECK 3.56). Κανένας δεύτερος κανόνας, κανένα `canCreateListingReel`, το `listing-custody.ts` ανέγγιχτο (πρότυπο: `spatial-tour/tour-authority.ts` `manageTour`). |
| Ρ13 | **Δύο κεφαλίδες, ένα κουμπί**: `components/video-studio/listing/ListingReelAction.tsx` (preset `'video'` μέσω `EntityHeaderActions`, τεμπέλικη προσάρτηση) μπαίνει στην κεφαλίδα ιδιώτη (`OwnerPropertyHeader`) **και** κάτω από την κάρτα της εντολής (`MandateDetailContent`). Ετικέτα = **ένα** κλειδί για τις δύο: `property-market:offer.detail.createReel`. Για τη σελίδα γραφείου τα πεδία θεματοφυλακής ταξιδεύουν στη γραμμή: `MandateCatalogRow extends Pick<OwnerProperty, 'authorUserId' \| 'authorCompanyId'>`, γεμάτα από τον καθαρό `toMandateCatalogRow` — καμία μαντεψιά από το `user.companyId`, καμία αλλαγή στην υπηρεσία. |
| Ρ14 | **Κριτής αγγελίας** (`listing/listing-video-readiness.ts`): κενά `not-published` · `photos` (< 3) · `price` (όχι `priced` κατά `resolveDisplayPrice`) · `no-public-origin`. Δεδομένα **μόνο** από `PublicListing` μέσω του συνόρου ανάγνωσης (CHECK 3.74)· ό,τι λείπει από την κάρτα στοιχείων παραλείπεται. Συμβουλές (όχι φράχτης): `floorplan` · `tour3d`. |
| Ρ15 | **Αδημοσίευτη αγγελία** (απόφαση συντονιστή): `PublicListing` absent ⇒ κενό `not-published` **και για τους δύο** τύπους θεματοφυλακής. **Ιδιώτης** ⇒ επιπλέον `no-public-origin` όταν το `publicUrl(listingDetailHref(id))` (`lib/http/public-origin.ts`) είναι `null` ή δεν περνά το `isPubliclyReachableHttps` (ίδιο κριτήριο με ADR-923 §5.13 Σ7)· ποτέ `window.location.origin`. **Γραφείο** ⇒ καμία εξάρτηση από origin. Το `ShowcaseQrPanel` είναι η βιτρίνα του γραφείου, όχι η ίδια σελίδα ⇒ άλλος δρόμος. |
| Ρ16 | **Εμφάνιση κατά θεματοφυλακή**: γραφείο ⇒ κάρτα κλεισίματος της εταιρείας (`companyClosingCard`, εξαγόμενο από `company-video-timeline.ts`: λογότυπο χώρου + όνομα + τηλ. + website), **χωρίς QR**. Ιδιώτης ⇒ ουδέτερη παλέτα, **χωρίς** λογότυπο και τηλέφωνο, κάρτα κλεισίματος **μόνο QR** προς τη δημόσια σελίδα (`qrPngDataUrl`, στρώση `image`). Σκηνές: εισαγωγή (εξώφυλλο + τίτλος + τιμή) · gallery · κάτοψη `floorplans[0]` · στοιχεία · κλείσιμο. |

## 3. Αρχεία

| Αρχείο | Ρόλος |
|---|---|
| `src/core/entity-headers/entity-action-presets.ts` | `'video'` (Ρ1) |
| `src/components/contacts/details/workspace-self/useWorkspaceSelfContactHeader.tsx` | `isSelf` (Ρ2) |
| `src/components/contacts/details/ContactDetailsHeader.tsx` | κουμπί + προσάρτηση στο πρώτο κλικ (Ρ2 · Ρ9) |
| `src/features/video-studio/company/useCompanyReel.ts` | κατάσταση στούντιο · `pickReelLanguage` (Ρ5 · Ρ7) |
| `src/components/video-studio/company/CompanyReelDialog.tsx` | παράθυρο (Ρ3 · Ρ4 · Ρ6) |
| `src/components/video-studio/company/CompanyReelGaps.tsx` | «τι λείπει» · λόγος αδυναμίας · συμβουλή (Ρ4) |
| `src/components/video-studio/company/CompanyReelOptions.tsx` | γλώσσα + τρόπος (Ρ5) |
| `src/components/video-studio/video-studio-surfaces.tsx` | τεμπέλικη επιφάνεια (Ρ9) |
| `src/lib/media/video-composer/{paint-layers,canvas-text-measure,index}.ts` | `timelineCanvasFont` · `createCanvasTextMeasure` (Ρ8) |
| `src/features/video-studio/reel-kit/reel-{frame,captions,scenes}.ts` | κοινό κιτ σκηνών (Ρ11) |
| `src/features/video-studio/reel-kit/reel-templates.ts` | πρότυπα Reel: κατάλογος δεδομένων (ADR-956 Φ1-Β) |
| `src/features/video-studio/reel-kit/useReelTemplateFonts.ts` | γραμματοσειρές του προτύπου ΠΡΙΝ από τη μέτρηση |
| `src/features/video-studio/reel-kit/useReelTemplatePreviews.ts` | μικρογραφίες των προτύπων: ένα καρέ του ΔΙΚΟΥ του βίντεο ανά πρότυπο (ADR-956 Δ60, Ε10) |
| `src/components/video-studio/ReelTemplateChoice.tsx` | επιλογέας προτύπου ως κάρτες (`ChoiceField` + `visualOf`), κοινός εταιρείας/αγγελίας |
| `src/components/video-studio/ReelStudioOverlay.tsx` | κοινό κέλυφος στούντιο (Ρ11) |
| `src/lib/owner-property/listing-permissions.ts` | πράξη `'createReel'` (Ρ12) |
| `src/features/video-studio/listing/listing-video-readiness.ts` | κριτής αγγελίας · URL δημόσιας σελίδας (Ρ14 · Ρ15) |
| `src/features/video-studio/listing/listing-video-timeline.ts` | χρονολόγιο αγγελίας · κλείσιμο γραφείου/ιδιώτη (Ρ16) |
| `src/features/video-studio/listing/useListingReel.ts` | κατάσταση στούντιο αγγελίας |
| `src/components/video-studio/listing/{ListingReelAction,ListingReelDialog,ListingReelGaps,listing-reel-surface-props}.tsx/.ts` | κουμπί · παράθυρο · «τι λείπει» · τύποι μόνο (Ρ13) |
| `src/components/video-studio/listing/ListingReelPhotoOrder.tsx` | ποιες φωτογραφίες, με ποια σειρά (ADR-956 Δ59) |
| `src/components/owner-property/OwnerPropertyHeader.tsx` | κουμπί στην κεφαλίδα ιδιώτη (Ρ13) |
| `src/components/mandate/MandateDetailContent.tsx` · `src/lib/mandate/mandate-catalog-row.ts` · `src/components/mandate/catalog/mandate-catalog-labels.ts` | κουμπί στη σελίδα εντολής γραφείου · πεδία θεματοφυλακής στη γραμμή (Ρ13) |

## 4. Εκκρεμούν

- **Ζωντανή επαλήθευση (2026-12-04, dev :3000, χώρος `comp_9c7c1a50`)**:
  - ✅ Εταιρεία του χώρου, ελλιπής: κουμπί «Δημιουργία Reel» → τεμπέλικο παράθυρο με κριτή «Φωτογραφίες εταιρείας: 0 από 3
    απαιτούμενες» + «Παρουσίαση εταιρείας, σε τουλάχιστον μία γλώσσα»· καμία κονσόλα σφάλματος· παράθυρο χωρίς scroll.
  - ✅ Άλλη εταιρεία: κανένα κουμπί Reel.
  - ✅ Πλήρης εταιρεία — **στους εξομοιωτές Firebase** (dev :3001, χώρος `comp_alpha_emulator`, μετά το `382404bd44`),
    όλα από το UI: επαφή + σύνδεση ως επαφή χώρου + 3 φωτογραφίες + λογότυπο χώρου (Ρυθμίσεις εταιρείας) ⇒ ο κριτής
    `ready`. Καμβάς 1080×1920 με autoplay· ΕΛ 545 καρέ / 0:18 · EN 536 / 0:17 · «Κάρτες κειμένου» 734 / 0:24 (η αλλαγή
    ξαναρχίζει την αναπαραγωγή)· παράθυρο 1009px = 90vh (παράθυρο 1121px) με εσωτερική κύλιση· εξαγωγή
    `company-reel-en.mp4` 2,15 MB σε ~40s. (Η δοκιμή στην παραγωγή μένει μπλοκαρισμένη από το Storage quota-exceeded του
    bucket — εκτός κώδικα, απόφαση Giorgio με τη Google.)
  - ✅ `prefers-reduced-motion` ⇒ όχι autoplay («Καρέ 1 / 545» και μετά από 4s, κουμπί «Αναπαραγωγή») — ⚠️ **ΜΕ
    ΠΡΟΣΟΜΟΙΩΣΗ**: παράκαμψη του `window.matchMedia` στη σελίδα πριν το άνοιγμα, **όχι** πραγματική ρύθμιση του
    λειτουργικού.
  - Παρατήρηση (εκτός εργασίας): το λογότυπο του χώρου εμφανίζεται ως σπασμένη εικόνα στην καρτέλα — μάλλον Storage.
- Ζωντανή επαλήθευση του Reel μέσα στο κέλυφος επεξεργαστή (ADR-957 §3.20 (δ) μέρος 2): **πλατύ ✅** · **κινητό = CI 3.119**
  (στιγμιότυπο #11).
- **Φ2 αγγελία — ζωντανή δοκιμή (2026-12-04, εξομοιωτές, dev :3003, headless Playwright μέσα από το UI)**:
  - ✅ Ιδιώτης (`ext.owner`): αγγελία από τη φόρμα 6 βημάτων (διαμέρισμα · πώληση 150.000 € · κλάση Β · χωρίς θέση ·
    χωρίς μέσα) → `POST /api/owner-properties` 200 → `/offers/<ownp>`: κουμπί «Δημιουργία Reel» ορατό (1)· κλικ ⇒ τεμπέλικο
    στούντιο με «Λείπουν στοιχεία»: **φωτογραφίες 0 από 3** + **`no-public-origin`** (localhost, Ρ15)· η τιμή **δεν** ζητήθηκε
    (σωστά: έχει τιμή)· καμία κονσόλα σφάλματος· κανένα αίτημα σε `*.googleapis.com` (ο χάρτης είναι OpenStreetMap).
  - ℹ️ Το `not-published` **δεν προκύπτει** σε αυτή τη ροή: η αγγελία ιδιώτη βγαίνει `lifecycle: listed` με προβολή
    `public_listings` ήδη στην καταχώρηση. Το κενό μένει φρουρός για προβολή που λείπει· καλύπτεται από jest.
  - ✅ **(β) διορθώθηκε στον κώδικα (2026-12-05, λωρίδα Δ)**: πράξη = σώμα **ενός** κλειδιού
    (`_shared/listing-amendments.ts`)· το πλήρες προσχέδιο με `energy` συνεχίζει ως προσχέδιο. Άγκυρα:
    `owner-property-declarations-route.test.ts` (ADR-961 §4 β, κόκκινο πριν τη διόρθωση). Ρίζα: `9101d9a8a4` (το `energy` μπήκε
    στο προσχέδιο, ADR-777 §8.94.11), όχι το `e51d83f41c`. Το «ίδιος κίνδυνος για `commonCharges`/`objectiveValueDeclarations`»
    δεν ισχύει: δεν είναι πεδία του προσχεδίου. Η ζωντανή επανάληψη του (β) εκκρεμεί. Ιστορικό ευρήματος:
    **(β) Ιδιώτης με 3 φωτογραφίες (χρονολόγιο + QR) — ΜΠΛΟΚ ΕΚΤΟΣ ΒΙΝΤΕΟ: η αποθήκευση ενότητας αγγελίας ΔΕΝ γράφει
    το `publishedFileIds`.** Ίδια αγγελία `ownp_df081ed6…`: «Μέσα αγγελίας» → 3 PNG στον φάκελο `pdos_ed1248d6…` (μικρογραφίες
    200) → «Δημοσίευση» ×3 (η φόρμα: «Δημοσιεύονται 3 από 24») → «Αποθήκευση». Τεκμήρια:
    (1) σώμα `PATCH /api/owner-properties/ownp_df081ed6…` = **πλήρες προσχέδιο** με `publishedFileIds:[3 ids]`,
    `energy:{class:"B",…}` και `_edit.changed:["publishedFileIds"]`· (2) απάντηση 200 **χωρίς** κλειδί `publishedFileIds`·
    (3) έγγραφο στον εξομοιωτή (μόνο GET): **κανένα** `publishedFileIds`, `contentEdit.at` **αμετάβλητο** (19:52:45, η
    γέννηση) ενώ το `updateTime` άλλαξε (20:06:35) ⇒ γράφτηκε **άλλη** πράξη, όχι το περιεχόμενο. Αιτία (ανάγνωση κώδικα,
    όχι διόρθωση): `route.ts` του `[ownerPropertyId]` καλεί `respondToListingAmendment` **πριν** από το
    `ownerPropertyDraftFromRequest`· το `_shared/listing-amendments.ts:91` διαλέγει πράξη με `body[key] !== undefined`,
    και το `energy` (γρ. 76) είναι **και** πεδίο του προσχεδίου (`owner-property-edit.ts:54`, `energy: 'whole'`) ⇒ κάθε
    αποθήκευση ενότητας που στέλνει `energy` δρομολογείται ως διόρθωση ΠΕΑ και τα υπόλοιπα πεδία πετιούνται σιωπηλά.
    Ίδιος κίνδυνος για `commonCharges` / `objectiveValueDeclarations` αν μπουν ποτέ στο προσχέδιο. **Νέα εργασία
    (owner-property), όχι της Φ2**· το Reel έδειξε σωστά «0 από 3» + `no-public-origin`.
  - ⏳ **(γ) Γραφείο (`admin.civil`, κεφαλίδα εντολής) — δεν κλείνει τοπικά μέσα από το UI.** Δεν φταίει ροή email
    συναίνεσης: η καταχώριση από το γραφείο δέχεται και βεβαίωση γραφείου (`AGENCY_ATTESTATION`). Φταίει ο φράχτης
    μεσιτείας που προηγείται. Το `/o/alpha-techniki/listings/mandates/new` λέει «Το γραφείο σου δεν έχει δηλώσει μεσιτική
    δραστηριότητα»· το `settings/brokerage` λέει «Δεν έχει δηλωθεί» και ζητά αριθμό ΓΕΜΗ (που λείπει από το προφίλ της
    εταιρείας) + μητρώο Επιμελητηρίου + εκπρόσωπο. Η δήλωση μένει `pending` μέχρι το `approve` του
    `/api/admin/organization-capabilities/brokerage` (`BYPASS_ROLES`). Στους εξομοιωτές **δεν υπάρχει** λογαριασμός
    `super_admin` (`scripts/lib/emulator/personas.ts`), ούτε σπόρος της ικανότητας `brokerage_listings`. Άρα η εντολή, και
    μαζί της το κουμπί, δεν φτάνει από το UI χωρίς σπορέα, που η εντολή της δοκιμής απαγορεύει. Το κουμπί στην
    κεφαλίδα εντολής καλύπτεται από jest (`mayPerform(…, 'createReel')` + `MandateCatalogRow`).
  - ⏳/jest: το σενάριο «δημόσιο origin» (`NEXT_PUBLIC_APP_URL`, δεύτερη εκκίνηση) **ακυρώθηκε** — ένας server, εντολή
    Giorgio· το κριτήριο `isPubliclyReachableHttps` καλύπτεται από jest.
- ⏳ **Χρώματα γραφείου (ADR-956 Δ16)** — **δεν υπάρχει πεδίο** χρωμάτων γραφείου στο μοντέλο· το Reel γραφείου χρησιμοποιεί
  την παλέτα της εταιρείας. Κανένα πεδίο δεν εφευρέθηκε.
- ✅ **Το κουμπί αγγελίας ΕΙΝΑΙ το κοινό preset (Ρ1), με ΜΙΑ κρίση**: `ListingReelAction.tsx:37` (`mayPerform(…, 'createReel')`)
  + `:39` (`createEntityAction('video', …)` μέσα από `EntityHeaderActions`), το ίδιο με την εταιρεία
  (`ContactDetailsHeader.tsx:194`). Το χρησιμοποιούν και οι δύο σελίδες: `OwnerPropertyHeader` και `MandateDetailContent.tsx:219`.
  Δεν μοιράζονται **κέλυφος σελίδας**: ο ιδιώτης έχει δικό του `<header>`· η σελίδα εντολής δεν έχει κεφαλίδα, τίτλος της είναι
  η κοινή κάρτα καταλόγου (`MandateCatalogRow titleAs="h1"`) και το κουμπί κάθεται κάτω από αυτήν. Κοινό κέλυφος σελίδας
  αγγελίας = απόφαση σχεδίασης σελίδων (ADR-777/864), **εκτός ADR-961**: θα άλλαζε DOM και διάταξη χωρίς όφελος για το Reel.
- ⏳ **«Βόλτα στο 3D»**: το `PublicListing.models` (glTF) δεν έχει έτοιμη πηγή καρέ ⇒ μόνο συμβουλή `tour3d`.
- Έργο (Δ54): ίδιο κουμπί, άλλος προσαρμογέας.

## 5. Changelog

| Ημερομηνία | Αλλαγή |
|---|---|
| 2026-12-04 | Δημιουργία· Φ1 εταιρεία του χώρου (Ρ1–Ρ10). Tests/tsc/πύλες **δεν** εκτελέστηκαν (N.(-2)). |
| 2026-12-04 | Φ1 δεσμεύτηκε στο κοινό commit `6a177d7dae` (Α+Β+Γ1)· τύπος props σε αρχείο μόνο-τύπων (`company-reel-surface-props.ts`) ώστε το στούντιο να μη μπαίνει στο slice των επαφών· σφράγιση `lazyRouteMountSeal` 139 → 140. |
| 2026-12-04 | Ζωντανή επαλήθευση Φ1: ελλιπής εταιρεία ✅ · άλλη εταιρεία ✅ · πλήρης/reduced-motion ⏳ (Storage quota-exceeded, εκτός κώδικα)· §4 χωρίς μπαγιάτικες γραμμές· σημείωση μετάβασης σε κέλυφος επεξεργαστή (ADR-957 §3.20). |
| 2026-12-04 | Ζωντανή επαλήθευση Φ1 στους εξομοιωτές (μετά τη διόρθωση πολλών φωτογραφιών `382404bd44`, ADR-956): πλήρης εταιρεία ✅ (γλώσσα/τρόπος, αναπαραγωγή, 90vh + κύλιση, εξαγωγή MP4) · reduced-motion ✅ **με προσομοίωση `matchMedia`**, όχι από το λειτουργικό. Ο κριτής ζήτησε σωστά και το λογότυπο του χώρου (Ρ4). |
| 2026-12-04 | **Reel μέσα στο κέλυφος επεξεργαστή** (ADR-957 §3.20 (δ) μέρος 2): `CompanyReelDialog` = `FullscreenOverlay` + `VideoEditorWorkspace` (`exit` close · γλώσσα + τρόπος ως πρώτη καρτέλα · `autoPlay` · κλειδί γλώσσα:τρόπος)· καταστάσεις «όχι έτοιμο» σε απλό πλαίσιο· το κουμπί κλεισίματος = `VideoEditorExitButton` (ένα, όχι αντίγραφο). Ρ3 · Ρ6 ενημερώθηκαν· `TimelineStudioPreview` + `TimelinePreviewPlayer` αποσύρθηκαν, αντικαταστάθηκαν από τον `VideoEditorWorkspace`. ⚠️ Σε κινητό η αλλαγή γλώσσας/τρόπου ξαναστήνει τον επεξεργαστή ⇒ το κάτω φύλλο κλείνει (η καρτέλα γυρίζει στις επιλογές). Ζωντανή επαλήθευση ⏳. |
| 2026-12-04 | **Φ2 — Reel αγγελίας** (Ρ11–Ρ16): κοινό κιτ `reel-kit/*` (`git mv`) + κοινό κέλυφος `ReelStudioOverlay`· snapshot ταυτότητας εταιρείας πριν την εξαγωγή· πράξη `'createReel'` στο `listing-permissions`· κριτής + χρονολόγιο αγγελίας (γραφείο = κάρτα εταιρείας χωρίς QR · ιδιώτης = ουδέτερο, μόνο QR)· `not-published` για όλους, `no-public-origin` μόνο ιδιώτης· κουμπί σε `OwnerPropertyHeader` και `MandateDetailContent` (πεδία θεματοφυλακής στο `MandateCatalogRow`). Ζωντανή δοκιμή ⏳. |
| 2026-12-04 | Φ2 — CHECK 3.34: δήλωση `ListingReelDialog` → video-studio και σφράγιση `lazyRouteMountSeal` 140 → 141 (μετρημένο με `--measure`)· route slices ξαναπαράχθηκαν (`offers__offerId` · `o__workspace__listings__mandates__ownerPropertyId`: `createReel`). **Εύρημα**: ο γεννήτορας αρνιόταν ήδη στο HEAD — το harness `(bare)/test-harness/video-editor-layout` (`1368d77b3a`, ADR-957 §3.20 (δ) μέρος 1, λωρίδα Α, ξενιστής της πύλης 3.119) καλεί `useTranslation('video-studio')` χωρίς εισδοχή. Δηλώθηκε ως **ξεχωριστή** καταχώριση στο `lazyAdmissionDebt` (ίδιο σχήμα με τα άλλα `(bare)/test-harness/*`) και `lazyAdmissionSeal` 331 → 332· ο κώδικας του harness δεν αλλάχθηκε. Έγκριση: συντονιστής. |
| 2026-12-04 | Φ2 — ζωντανή δοκιμή (α) ✅ · (β) ⏳ σφάλμα owner-property: το `energy` του πλήρους προσχεδίου δρομολογεί το PATCH ως διόρθωση ΠΕΑ (`_shared/listing-amendments.ts:91`) και πετά το `publishedFileIds` — νέα εργασία, όχι Φ2 · (γ) ⏳ φράχτης μεσιτείας χωρίς `super_admin` στους εξομοιωτές (§4). |
| 2026-12-04 | §4: το «⏳ δύο κεφαλίδες αγγελίας» διορθώθηκε σε ✅. Η ανάγνωση έδειξε ότι το κουμπί είναι ήδη το κοινό preset `'video'` με μία κρίση `mayPerform` (Ρ1 τηρείται). Το κοινό κέλυφος σελίδας αγγελίας μεταφέρθηκε εκτός ADR-961 (απόφαση σχεδίασης ADR-777/864). Αλλαγή μόνο κειμένου, κανένας κώδικας. |
| 2026-12-05 | Λωρίδα Δ — §4 (β) ⏳→✅ στον κώδικα: `respondToListingAmendment` αναγνωρίζει πράξη μόνο σε σώμα **ενός** κλειδιού· το πλήρες προσχέδιο με `energy` δεν δρομολογείται πια ως διόρθωση ΠΕΑ (ρίζα `9101d9a8a4`). Άγκυρα jest κόκκινη πριν, πράσινη μετά (2 σουίτες, 55/55)· jscpd:diff καθαρό. Ζωντανή επανάληψη εκκρεμεί. |
| 2026-12-06 | **Φ2 — επιλογή + σειρά φωτογραφιών του Reel αγγελίας** (ADR-956 Δ59): πρώτη καρτέλα «Επιλογές» + ενότητα «Φωτογραφίες»· το κοινό κέλυφος `ReelEditor` δέχεται `sessionSources` (recipe συνεδρίας, ADR-957 Δ3)· χωρίς αυτό (Reel εταιρείας) ⇒ όπως πριν. |
| 2026-12-07 | **Πρότυπα Reel, Φ1-Β Βήματα 1–4** (ADR-956 Δ60): κατάλογος `reel-templates.ts` · πρότυπο στον kit των σκηνών · `template?` στο Reel εταιρείας (αγγελία: classic ως το επόμενο βήμα). |
| 2026-12-07 | **Πρότυπα Reel, Φ1-Β Βήμα 5** (ADR-956 Δ60) <!-- f1b-step5-template-cards -->: κάρτες προτύπου με μικρογραφία στις «Επιλογές» του Reel εταιρείας, πρώτες, πάνω από το σχήμα (`useReelTemplatePreviews` · `ReelTemplateChoice`). Αγγελία: classic ως το επόμενο βήμα. |
