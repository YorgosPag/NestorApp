# ADR-964 — Ενιαία ταυτότητα επιχείρησης: τα στοιχεία και οι ΚΑΔ ζουν ΜΟΝΟ στην επαφή της εταιρείας

- **Κατάσταση:** 🚧 ΣΕ ΥΛΟΠΟΙΗΣΗ — Φ1–Φ5 υλοποιημένες· Φ6 (πίνακας «Για έλεγχο») και Φ7 (πύλη 3.122) εκκρεμούν
- **Ημερομηνία:** 2026-12-09
- **Σχετικά:** ADR-439 (προφίλ λογιστικού) · ADR-951 (επαφή του χώρου, `companies/{id}.selfContact`) · ADR-963 (τραπεζικοί λογαριασμοί — το ίδιο πρότυπο) · ADR-841 §7 Α23 (μάσκα πεδίων, αντίγραφο ΓΕΜΗ, υιοθέτηση επωνυμίας) · ADR-ACC-018 (PDF / snapshot εκδότη) · ADR-ACC-013 (ΚΑΔ) · ADR-249 (name cascade)

---

## 1. Πρόβλημα

Η Ρύθμιση Επιχείρησης (`accounting_settings/{companyId}`) κρατούσε **δικό της αντίγραφο** της ταυτότητας της
εταιρείας — επωνυμία, ΑΦΜ, ΔΟΥ, ΓΕΜΗ, έδρα, τηλέφωνα, email, ιστοσελίδα, κύριο + δευτερεύοντες ΚΑΔ — ενώ η ίδια
πληροφορία ζει στην επαφή της εταιρείας (ADR-951). Οι δύο εκδοχές **είχαν αποκλίνει** (παραγωγή, 2026-12-09: η επαφή
`cont_c4d79d09…` έχει ΚΑΔ 41.00 + 20 δευτερεύοντες· η Ρύθμιση μόνο τον 41.00). Η «αυτόματη συμπλήρωση» ήταν
αντιγραφή μίας φοράς, όχι σύνδεση. Ο ΚΑΔ **δεν** ήταν στο στιγμιότυπο του εκδότη: το PDF τον διάβαζε ζωντανά από το
σημερινό προφίλ (`extractKadFromProfile`) — ένα ήδη εκδομένο παραστατικό μπορούσε να τυπωθεί με άλλο ΚΑΔ.

## 2. Τι κάνουν οι μεγάλοι

- **Odoo**: `res.company.partner_id` — επωνυμία, ΑΦΜ, διεύθυνση, τηλέφωνα, email, ιστοσελίδα είναι πεδία του
  partner· η εταιρεία τα **δείχνει** (related fields). Ένας τόπος εγγραφής.
- **Stripe / Odoo invoices**: ο εκδότης **παγώνει** στην έκδοση (draft → finalize)· αλλαγή στοιχείων δεν αγγίζει
  εκδομένα έγγραφα.
- **ADR-963 (δικό μας)**: ταυτότητα στην επαφή, ρόλος στο Λογιστικό, μία σύνθεση, παγωμένο στιγμιότυπο, μετάβαση
  χωρίς διαγραφές, πύλη.

## 3. Απόφαση

### 3.1 Πού ζει τι

| Πεδίο | Κάτοχος | Αναγνώστης |
|---|---|---|
| Επωνυμία, ΑΦΜ, ΔΟΥ, ΓΕΜΗ | επαφή της εταιρείας | `projectCompanyIdentity` (`src/lib/company/company-identity.ts`) |
| Έδρα, τηλέφωνο, κινητό, email, ιστοσελίδα | επαφή | ίδιο — μέσω `extractContactParty` (κοινό με τον πελάτη τιμολογίου) |
| Κύριος + δευτερεύοντες ΚΑΔ | επαφή (`customFields.activities`) | ίδιο — μέσω `resolveActivities` (ο ΕΝΑΣ αναγνώστης ΚΑΔ) |
| Επάγγελμα (κείμενο παραστατικού), νομική μορφή, ΦΠΑ, βιβλία, σειρές, εταίροι… | Λογιστικό (ρόλος, `accounting_settings/{id}`) | `companyRoleOf` |

### 3.2 Μία σύνθεση (Φ1–Φ2)
- `readCompanyProfileRecord(db, companyId, get?)` (`src/server/company/company-profile-record.server.ts`): διαβάζει
  ρόλο + `companies/{id}` → `selfContactOf` → επαφή. Επαφή ⇒ `identitySource: 'contact'`· χωρίς σύνδεση, επαφή
  που λείπει ή επαφή άλλου χώρου ⇒ `'legacy'` (το παλιό αντίγραφο, **μόνο για ανάγνωση**, `legacyIdentityOf`).
- Με `transactionGetter(tx)` η ίδια ανάγνωση γίνεται **μέσα** στη συναλλαγή του καλούντα
  (`readComposedProfileInTransaction`) — αντίγραφο ΓΕΜΗ, νομική ταυτότητα βιτρίνας.
- Όλοι οι αναγνώστες του ωμού εγγράφου μεταφέρθηκαν: `getCompanySetup`, `company-legal-identity.ts`,
  `company-registry-record`, `showcase-legal-identity-custody`. Οι υπάρχοντες καθαροί αναλυτές
  (`registryDeclarationOf`, `seatDeclarationOf`) δουλεύουν **αμετάβλητοι** πάνω στα συντεθειμένα δεδομένα.

### 3.3 Κλείσιμο της εγγραφής (Φ3)
- Τα πεδία ταυτότητας **βγήκαν** από τους τύπους ρόλου (`CompanyRoleBase` …) ⇒ ο μεταγλωττιστής απαγορεύει την
  εγγραφή τους (`CompanySetupInput` παράγεται από τον ρόλο).
- PUT με πεδίο ταυτότητας στο σώμα ή στη μάσκα ⇒ **400 `IDENTITY_LIVES_ON_CONTACT`** (`identityFieldsIn`,
  `parseProfileFieldMask` → `kind: 'identity'`). Το `validateSetupInput` απαιτεί μόνο επάγγελμα.
- Τα παλιά πεδία του εγγράφου **δεν σβήνονται**· δεν έχουν πια γραφέα (εκτός από το admin
  `migrate-accounting-profile`, εργαλείο παλαιού σχήματος — δηλωμένη εξαίρεση της Φ7).
- **Υιοθέτηση επωνυμίας ΓΕΜΗ** (`legal-name-adoption.service.ts`): γράφει `companyName` στην **επαφή** της
  εταιρείας (με `performerStamp` για το ιστορικό CDC) μέσα στη συναλλαγή· χωρίς επαφή ⇒ `not-adoptable`.

### 3.4 Συνέπειες αλλαγής ταυτότητας (Φ2)
Παλιά τις πυροδοτούσε η αποθήκευση της Ρύθμισης. Πλέον: `ContactsService.updateContactFromForm` →
`runContactSaveConsequences` (`src/services/contacts/contact-save-consequences.ts`) → όταν άλλαξε επωνυμία, ΓΕΜΗ ή
διεύθυνση, `POST /api/companies/self-contact/identity-changed`. Ο server:
1. αγνοεί κάθε επαφή που **δεν** είναι η επαφή του χώρου (`{ applied: false }`)·
2. `reconcileRegistryCopyWithIdentity` — σβήνει (με ίχνος) το αντίγραφο ΓΕΜΗ αν δεν αφορά πια τον αριθμό της επαφής·
3. `propagateCompanyRename` — `companies/{id}.name`, βιτρίνα, δημόσιες αγγελίες.

Ιδεμποτικό από την τρέχουσα κατάσταση (`idempotency: natural`)· δεύτερη κλήση = καμία γραφή. Ο μηχανισμός
«συντρόφου της συναλλαγής του προφίλ» (`CompanyProfileTransactionCompanion`) αφαιρέθηκε — ο μόνος χρήστης του
μεταφέρθηκε εδώ.

### 3.5 Ρύθμιση = προβολή (Φ4)
- `CompanyIdentitySummary` και `CompanyKadSummary` αντικατέστησαν `BasicInfoSection` / `KadSection`: μόνο ανάγνωση,
  σύνδεσμος «Τα στοιχεία ζουν στην επαφή της εταιρείας →» (`CompanyContactLink`, ο ΕΝΑΣ σύνδεσμος — τον χρησιμοποιεί
  και η ενότητα τραπεζικών λογαριασμών). Οι ΚΑΔ ανοίγουν κατευθείαν την καρτέλα `activities`
  (`ENTITY_ROUTES.contacts.withTab` · αναγνώστης `CONTACT_TAB_QUERY_PARAM` στο `useContactDetailsController`).
- Χωρίς επαφή: το παλιό αντίγραφο με σήμανση + η κάρτα σύνδεσης του ADR-951 (`SelfContactRequiredNotice`).
- Το πεδίο ΓΕΜΗ αφαιρέθηκε από τις ενότητες εταίρων/μελών/μετόχων και από την ατομική
  (`GemiNumberField`, `SoleProprietorRegistrySection` σβήστηκαν). Η «αυτόματη συμπλήρωση» αφαιρέθηκε από τη Ρύθμιση
  (το `useContactAutoFill` μένει για τον πελάτη τιμολογίου).
- Το επάγγελμα μένει επεξεργάσιμο· όταν είναι κενό, **προτείνεται** η περιγραφή του κύριου ΚΑΔ (ένα κλικ).
- `GET /api/accounting/setup` → `CompanySetupView { profile, identity }`: η ταυτότητα υπάρχει και πριν από την πρώτη
  ρύθμιση. Ο πελάτης στέλνει **μόνο** τον ρόλο (`setupInputOf`).

### 3.6 Εκδότης παραστατικού (Φ5)
- `InvoiceIssuer` απέκτησε `gemiNumber?` και `kad?: { code, description }`.
- `liveInvoiceIssuer` χτίζει **όλο** τον εκδότη στον server από τη σύνθεση· από τον browser κρατά **μόνο** τον
  ζητούμενο κωδικό ΚΑΔ. Ο κωδικός πρέπει να είναι ΚΑΔ της επαφής (`resolveIssuerKad`): εγγραφή ⇒ 400
  `ISSUER_KAD_NOT_ON_CONTACT`· ανάγνωση πρόχειρου (ο ΚΑΔ αφαιρέθηκε στο μεταξύ) ⇒ ο κύριος.
- Η φόρμα παραστατικού δείχνει επιλογή ΚΑΔ (`IssuerKadSelect`) όταν η επαφή έχει ≥ 2 ΚΑΔ· προεπιλογή ο κύριος.
- Το `freezeIssuerSnapshot` παγώνει ολόκληρο τον εκδότη (άρα και ταυτότητα + ΚΑΔ) στην ίδια εγγραφή με τη μετάβαση
  σε `IMMUTABLE_STATUSES`.
- PDF / email / δημόσια σελίδα: ο ΚΑΔ διαβάζεται **μόνο** από `invoice.issuer.kad`. Το `extractKadFromProfile` και η
  επιλογή `kadCode` καταργήθηκαν. Παραστατικό χωρίς `kad` (πριν από το ADR-964) ⇒ δεν τυπώνεται ΚΑΔ — ποτέ σημερινός.

## 4. Αποκλίσεις από το αρχικό σχέδιο (με λόγο)

1. **Κανένα φιλτράρισμα ΚΑΔ κατά ημερομηνία έκδοσης.** Το `activeFrom` της επαφής είναι η ημερομηνία καταχώρισης
   στη φόρμα, όχι η ημερομηνία έναρξης της δραστηριότητας στην ΑΑΔΕ — φίλτρο πάνω του θα έκρυβε έγκυρους ΚΑΔ.
2. **Η υιοθέτηση επωνυμίας απαιτεί επαφή εταιρείας** — η επωνυμία δεν έχει πια άλλο τόπο εγγραφής.
3. **Η προβολή χρησιμοποιεί `extractContactParty`** (κοινό με τον πελάτη τιμολογίου) αντί για νέο επιλογέα έδρας —
   μία αντιστοίχιση επαφή → μέρος.

## 5. Εκκρεμεί

- **Φ6** — πίνακας «Για έλεγχο»: `compareLegacySetupWithContact`, `GET /api/accounting/setup/identity-review`,
  ενέργειες «Προσθήκη στην επαφή» / «Αγνόησε» (με ίχνος). Καμία αυτόματη διαγραφή.
- **Φ7** — πύλη 3.122 «μία ταυτότητα επιχείρησης».
- Νέα tests: προβολή ταυτότητας (`company-identity`), σύνθεση (`company-profile-record.server`), `issuer-kad`,
  `live-invoice-issuer`, route `identity-changed`, `contact-save-consequences`, ΚΑΔ στην άγκυρα `invoice-freeze-anchor`.
- Ανοιχτό εύρημα: PUT **χωρίς** μάσκα αντικαθιστά το έγγραφο με μόνο τον ρόλο ⇒ σβήνει τα παλιά πεδία ταυτότητας
  (αντίθετα με το §3.3).
- Ανοιχτό εύρημα: ο σπορέας golden δεν συνδέει επαφή εταιρείας ⇒ ο εκδότης του golden έχει κενή ταυτότητα.

## Changelog

- **2026-12-09** — Φ1–Φ5: προβολή ταυτότητας από την επαφή, μία σύνθεση για όλους τους αναγνώστες, κλείσιμο της
  εγγραφής ταυτότητας στη Ρύθμιση (400 `IDENTITY_LIVES_ON_CONTACT`), συνέπειες από την αποθήκευση της επαφής
  (`/api/companies/self-contact/identity-changed`), Ρύθμιση μόνο για ανάγνωση, εκδότης παραστατικού από τον server με
  παγωμένο ΚΑΔ.
- **2026-12-09** — Tests στο νέο συμβόλαιο (11 σουίτες, 227 tests πράσινα): μάσκα/`setupInputOf`, wrapper χωρίς
  ίχνος μετονομασίας, repository με ταυτότητα από επαφή (contact/legacy/ξένος χώρος), υιοθέτηση στην επαφή,
  `reconcileRegistryCopyWithIdentity`, ειδοποίηση `identity-changed`, `useCompanySetup` (`{ profile, identity }`),
  route setup (400 `IDENTITY_LIVES_ON_CONTACT`), εκδότης server στο πάγωμα ακύρωσης. Ο σπορέας golden στέλνει μόνο
  ρόλο (`goldenIssuerSetupBody()`). Κοινό fixture `givenCompanyContact`.
- **2026-12-09** — CHECK 3.34 (shell slice, ADR-744): **(G)** το `company-identity.ts` εισήγαγε `resolveActivities` από
  το `companyMapper.ts` και μέσω `contactMapper` → αναγνωστών διευθύνσεων → `country-codes.ts` έφερνε τα `common:countries.*`
  στο σύγχρονο i18n τεσσάρων διαδρομών. Νέο φύλλο `src/utils/contactForm/fieldMappers/company-activities.ts`
  (`ExtendedCompanyContact` · `getContactValue` · `resolveActivities`, ίδια συμπεριφορά)· `companyMapper` και
  `company-identity` εισάγουν από εκεί. **(F)** Η κάρτα «Η επαφή του χώρου» της Ρύθμισης Λογιστικού (`next/dynamic`
  από το ADR-963) πέρασε σε μητρώο `defineLazySurfaces` (`self-contact-surfaces.tsx`): χρέος εισδοχής 333 → 332,
  απογραφή αναμονών 143 → 144 (ADR-744 §27.4, έγκριση Giorgio 2026-12-09).
