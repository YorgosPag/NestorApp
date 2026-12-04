# ADR-961 — Reels οντοτήτων (Α): «Δημιουργία Reel» από την καρτέλα της οντότητας

| | |
|---|---|
| **Status** | 📝 **ΣΕ ΥΛΟΠΟΙΗΣΗ** — Φ1 (εταιρεία του χώρου) ✅ commit `6a177d7dae` 2026-12-04 (tests 28/28 · jscpd καθαρό · shell slice σφράγιση 140)· ζωντανή επαλήθευση εκκρεμεί. Αγγελία (Δ55) και έργο (Δ54) ⏳. |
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
| Ρ3 | **Παράθυρο πάνω στην καρτέλα** (Giorgio, επιλογή (α)): `Dialog` `size="xl"`. Ο χρήστης δεν φεύγει από την οντότητα. Η κεντρική σελίδα «Βίντεο» (Δ58(2)) είναι άλλη εργασία. |
| Ρ4 | **Πρώτα ο κριτής**: το παράθυρο δείχνει ό,τι αποφάσισε το `buildCompanyVideoTimelines` (που καλεί το `companyVideoReadiness`): `incomplete` ⇒ «τι λείπει» (λογότυπο · «2 από 3» φωτογραφίες · παρουσίαση)· `self-contact-unusable` / `no-self-contact` ⇒ ο λόγος. Τα `missingSubjects` = **συμβουλή**, ποτέ φράχτης. Κανένας δεύτερος κριτής. |
| Ρ5 | **Επιλογές**: γλώσσα (μόνο όσες έχουν παρουσίαση, Δ19· προεπιλογή η γλώσσα της οθόνης αν υπάρχει, αλλιώς η πρώτη — `pickReelLanguage`) και τρόπος εμφάνισης (`COMPANY_PRESENTATION_MODES`, με εξήγηση του επιλεγμένου). Και τα δύο με το κοινό `ChoiceField` (Radio σε `<fieldset>`, όχι Select, για 2–4 επιλογές). |
| Ρ6 | **Ο ΙΔΙΟΣ player / εξαγωγή / ζώνες / εξώφυλλο**: `TimelineStudioPreview` (ADR-957 §3.17) με `autoPlay`. Κλειδί = γλώσσα + τρόπος ⇒ νέο χρονολόγιο = νέα εξαγωγή, ποτέ παλιά κατάσταση. Αρχεία `company-reel-{el|en}.mp4` / `company-reel-{el|en}-cover.webp`. |
| Ρ7 | **Οι εικόνες φορτώνονται ΜΙΑ φορά**: οι πηγές βγαίνουν από τη βασική κατασκευή (επαφή + ταυτότητα), όχι από τον τρόπο εμφάνισης ⇒ αλλαγή τρόπου/γλώσσας δεν ξαναφορτώνει. Καμία νέα ανάγνωση Firestore: η επαφή είναι ήδη φορτωμένη στην καρτέλα. |
| Ρ8 | **Μέτρηση κειμένου = η γραμματοσειρά του αποδότη**: νέο `timelineCanvasFont` (`paint-layers.ts`, το ΕΝΑ `ctx.font` της μηχανής) + `createCanvasTextMeasure` (`canvas-text-measure.ts`). Πριν, το string ήταν inline στο `paintTextLayer`· ένα δεύτερο χειρόγραφο αντίγραφο θα μετρούσε άλλη γραμματοσειρά από αυτή που ζωγραφίζει, και γραμμές θα χάνονταν σιωπηλά. |
| Ρ9 | **Τεμπέλικη επιφάνεια**: `video-studio-surfaces.tsx` (δηλωμένο στο `lazyRouteRegistries`)· η κεφαλίδα προσαρτά το παράθυρο στο **πρώτο** κλικ. Η μηχανή, ο player και τα namespaces `video-studio` / `files-media` δεν μπαίνουν στο slice κάθε σελίδας επαφών (CHECK 3.34). Χωρίς fallback μέσα στην κεφαλίδα (μετατόπιση διάταξης). |
| Ρ10 | **i18n**: νέο namespace `video-studio` (el + en, `namespace-loaders.ts` + `SUPPORTED_NAMESPACES`)· η ετικέτα του κουμπιού στο `contacts-core:header.actions.createReel`· τα ονόματα ειδών φωτογραφιών από το ΕΝΑ λεξιλόγιο (`common-photos:photoManager.companyGallery.subjects.*`)· η απαρίθμηση με το `formatList` (`@/lib/intl-formatting`). |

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

## 4. Εκκρεμούν

- **Ζωντανή επαλήθευση (2026-12-04, dev :3000, χώρος `comp_9c7c1a50`)**:
  - ✅ Εταιρεία του χώρου, ελλιπής: κουμπί «Δημιουργία Reel» → τεμπέλικο παράθυρο με κριτή «Φωτογραφίες εταιρείας: 0 από 3
    απαιτούμενες» + «Παρουσίαση εταιρείας, σε τουλάχιστον μία γλώσσα»· καμία κονσόλα σφάλματος· παράθυρο χωρίς scroll.
  - ✅ Άλλη εταιρεία: κανένα κουμπί Reel.
  - ⏳ Πλήρης εταιρεία (αλλαγή γλώσσας/τρόπου, αναπαραγωγή, εξαγωγή, scroll στα 90vh) και `prefers-reduced-motion` ⇒ όχι
    autoplay: **μπλοκαρισμένα εκτός κώδικα** — το ανέβασμα φωτογραφίας απέτυχε με «Firebase Storage: Quota for bucket
    'pagonis-87766.firebasestorage.app' exceeded, please view quota on https://firebase.google.com/pricing/.
    (storage/quota-exceeded)». Καμία παράκαμψη (emulator / χειροκίνητη εγγραφή)· απόφαση Giorgio με τη Google.
  - Παρατήρηση (εκτός εργασίας): το λογότυπο του χώρου εμφανίζεται ως σπασμένη εικόνα στην καρτέλα — μάλλον Storage.
- Reel → κέλυφος επεξεργαστή ADR-957 §3.20 (Στάδιο 4, Α).
- Αγγελία (`mayAdminister`, Δ55) και έργο (Δ54): ίδιο κουμπί, άλλος προσαρμογέας.

## 5. Changelog

| Ημερομηνία | Αλλαγή |
|---|---|
| 2026-12-04 | Δημιουργία· Φ1 εταιρεία του χώρου (Ρ1–Ρ10). Tests/tsc/πύλες **δεν** εκτελέστηκαν (N.(-2)). |
| 2026-12-04 | Φ1 δεσμεύτηκε στο κοινό commit `6a177d7dae` (Α+Β+Γ1)· τύπος props σε αρχείο μόνο-τύπων (`company-reel-surface-props.ts`) ώστε το στούντιο να μη μπαίνει στο slice των επαφών· σφράγιση `lazyRouteMountSeal` 139 → 140. |
| 2026-12-04 | Ζωντανή επαλήθευση Φ1: ελλιπής εταιρεία ✅ · άλλη εταιρεία ✅ · πλήρης/reduced-motion ⏳ (Storage quota-exceeded, εκτός κώδικα)· §4 χωρίς μπαγιάτικες γραμμές· σημείωση μετάβασης σε κέλυφος επεξεργαστή (ADR-957 §3.20). |
