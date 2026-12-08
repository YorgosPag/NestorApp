# ADR-963 — Ενιαίοι τραπεζικοί λογαριασμοί: ΜΙΑ ταυτότητα στην επαφή, ο ρόλος τιμολόγησης στο Λογιστικό

- **Κατάσταση:** 📝 ΠΡΟΤΑΣΗ — αναμένει έγκριση Giorgio (καμία αλλαγή σχήματος/κώδικα/δεδομένων ακόμη)
- **Ημερομηνία:** 2026-12-08
- **Σχετικά:** ADR-951 (επαφή του χώρου) · ADR-ACC-008 (συμφωνία τράπεζας) · ADR-ACC-018 §15 / §15.2 / §17.3 (οδηγίες πληρωμής, snapshot) · ADR-ACC-003 §22 · ADR-195 (ιστορικό) · ADR-017/210 (enterprise IDs)
- **Κανόνας IBAN σε αυτό το έγγραφο:** μόνο τα τελευταία ψηφία (`…4966983`).

---

## 1. Πρόβλημα

Ο ίδιος λογαριασμός της εταιρείας ζει σε **δύο** μητρώα που δεν γνωρίζονται:

| | Επαφές → Τραπεζικά | Λογιστικό → Ρύθμιση |
|---|---|---|
| Διαδρομή | `contacts/{contactId}/bank_accounts/{bacc_…}` | `accounting_bank_accounts/{bacc_…}` |
| Γραφέας | `BankAccountsServerService` (`/api/contacts/[id]/bank-accounts`) + AI handler + resolve/procurement | `accounting-repo-bank-accounts.ts` (`/api/accounting/bank-accounts`) |
| Αναλλοίωτες | **χωρίς transaction**: διπλός IBAN = read-then-write, «κύριος» = batch χωρίς ανάγνωση εντός συναλλαγής | **σε transaction**: μοναδικός ενεργός IBAN, ακριβώς ένας προεπιλεγμένος |
| BIC ↔ IBAN | ❌ κανένας έλεγχος (ούτε μορφής) | ✅ `isValidBIC` + `bicAgreementWithIBAN` |
| IBAN μεταβλητό | ναι (PATCH) | όχι (νέο IBAN = νέος λογαριασμός) |
| Κανόνες Firestore | client **create/update/delete** για όποιον βλέπει την επαφή, χωρίς ρόλο | client create/update/delete με `canCreateAccounting()` κ.λπ. (ενώ το σχόλιο λέει «γραφέας μόνο ο server») |
| Ιστορικό | ✅ `bank-account-audit.ts` → ιστορικό επαφής | ✅ audited repository wrapper |

Αποτέλεσμα: διπλή πληκτρολόγηση, ασυμφωνία (π.χ. δικαιούχος «…Α.Ε.» vs «…ΑΝΩΝΥΜΗ ΕΤΑΙΡΙΑ»), και το τιμολόγιο τυπώνει ό,τι λέει το Λογιστικό, όχι ό,τι λέει η επαφή.

## 2. Τρέχουσα κατάσταση (μετρημένη 2026-12-08 — κώδικας + παραγωγή, μόνο ανάγνωση)

### 2.1 Κώδικας
1. **Σύνδεση χώρου ↔ επαφής υπάρχει ήδη**: `companies/{companyId}.selfContact = { contactId, linkedAt, linkedBy }` (ADR-951, μοντέλο Odoo `res.company.partner_id`, ένας γραφέας `self-contact-store.server.ts`, πύλη CHECK 3.118). ⇒ **ΔΕΝ** χρειάζεται νέο `accountingSetup.companyContactId` — θα ήταν δεύτερη αλήθεια για το ίδιο γεγονός. Η πρόταση «το ΑΦΜ υπάρχει ήδη στις επαφές» της Ρύθμισης είναι η `suggestSelfContact` του ίδιου ADR.
2. **Snapshot τιμολογίου υπάρχει** (`issuer.bankAccounts: InvoicePaymentAccount[] = {bankName, iban, bic, holderName}`), μοτίβο Stripe draft→finalize: ζωντανό όσο `draft/rejected`, παγωμένο στα `IMMUTABLE_STATUSES = {sent, accepted, cancelled}`. **Κενά:**
   - ο γραφέας της **διαβίβασης** που παγώνει το snapshot **δεν υπάρχει** (το λέει ρητά το `invoice-issuer-snapshot.ts`, ADR-ACC-018 §15.2/§17.3)·
   - το snapshot **δεν** κρατά `accountId` (άρα κανείς δεν μπορεί να ρωτήσει «χρησιμοποιήθηκε αυτός ο λογαριασμός;») ούτε το **RF** (παράγεται κάθε φορά από `series+number` — σταθερό σήμερα, αλλά εξαρτάται από τον αλγόριθμο).
3. **Αυτόματη συμπλήρωση αριθμού/υποκαταστήματος**: `components/banking/BankAccountForm.tsx:137-148` κόβει θέσεις 7–11 του IBAN ως «υποκατάστημα» και 7+ ως «αριθμό» — λάθος υπόθεση (το BBAN δεν είναι αριθμός λογαριασμού τράπεζας).
4. **Placeholder**: `components/banking/IBANInput.tsx:77` έχει hardcoded `'GR16 0110 1250 …'` ως προεπιλογή — κοινό component, άρα λάθος και στις **δύο** φόρμες (και παραβίαση N.11).
5. **Επικύρωση IBAN**: `validateIBAN` (`types/contacts/banking.ts`) κάνει mod-97 + μήκος για **12** χώρες· άγνωστη χώρα ⇒ μόνο 15–34. Μηνύματα σφάλματος hardcoded ελληνικά (N.11).
6. **AI handler** (`banking-handler.ts` set_primary) γράφει **απευθείας** στο subcollection, παρακάμπτοντας τον γραφέα.
7. `/api/deletion-guard/[entityType]/[entityId]` υπάρχει· δεν ξέρει τραπεζικούς λογαριασμούς.

### 2.2 Παραγωγή (`comp_9c7c1a50…`)
- `selfContact.contactId = cont_c4d79d09…` ✅ ήδη συνδεδεμένο (2026-11-28).
- `accounting_bank_accounts`: 5 έγγραφα — 1 ενεργός (Πειραιώς `…4966983`, BIC PIRBGRAA, «Κύριος λογαριασμός», στα τιμολόγια + προεπιλογή) + 4 ανενεργοί: Εθνική `…0695`, Πειραιώς `…678901` (PIABORAA ❌), Πειραιώς `…678901` (PIRBGRAA) — **ίδιο IBAN δύο φορές**, Eurobank `…345678`.
- `contacts/cont_c4d79d09…/bank_accounts`: 1 έγγραφο — Πειραιώς `…4966983`, **`isPrimary: true`** (όχι «όχι» όπως φάνηκε στο UI — να ελεγχθεί η οθόνη), `accountNumber: "2231-…"`, `branch: "2231"` (λάθος αυτόματα), δικαιούχος «…ΑΝΩΝΥΜΗ ΕΤΑΙΡΙΑ».
- `accounting_invoices`: 17 — **16 `draft`, 1 `cancelled`** (A-2, χωρίς λογαριασμούς). **Κανένα δεν έχει διαβιβαστεί.** Τα πρόχειρα με αποθηκευμένους λογαριασμούς (A-7, A-9, A-10) έχουν το παλιό ζεύγος δοκιμαστικών — αλλά είναι ζωντανά: κάθε ανάγνωση τα ξαναχτίζει από το μητρώο.
- `accounting_bank_transactions`: **0** ⇒ καμία κίνηση δεν κρατά `accountId`.

## 3. Τι κάνουν οι μεγάλοι (και γιατί)

- **Odoo** (το πλησιέστερο, και αυτό που ήδη ακολουθεί το ADR-951): η ταυτότητα του λογαριασμού είναι **`res.partner.bank`** δεμένη σε `partner_id`· οι λογαριασμοί της εταιρείας είναι απλώς οι `res.partner.bank` του `res.company.partner_id`. Ο **λογιστικός** ρόλος ζει σε **άλλο** αντικείμενο, το `account.journal` (τύπου bank) με `bank_account_id → res.partner.bank`: εκεί είναι ο λογαριασμός καθολικού, η συμφωνία, οι κινήσεις. Το τιμολόγιο κρατά `partner_bank_id`.
- **SAP S/4**: «House Bank / House Bank Account» (λογιστικό, με G/L) ξεχωριστά από τα bank details του Business Partner — ίδια διάκριση ταυτότητας / λογιστικού ρόλου.
- **Stripe / Xero / QuickBooks**: τα στοιχεία πληρωμής **παγώνουν** στο finalize του τιμολογίου· 1–3 λογαριασμοί ανά τιμολόγιο.

**Το κοινό δίδαγμα:** *μία ταυτότητα (ποιος λογαριασμός, ποιος κάτοχος) — πολλοί ρόλοι, ο καθένας στο δικό του bounded context, δεμένοι με αναφορά, όχι με αντίγραφο.*

⚠️ **Αβέβαιο, δεν το ισχυρίζομαι:** αν ο περιορισμός μοναδικότητας του Odoo (`sanitized_acc_number, partner_id`) εξαιρεί τους αρχειοθετημένους. Δεν επηρεάζει την απόφαση — βλ. §5 Ε4.

## 4. Απόφαση (προτεινόμενη)

### 4.1 Σχήμα — «ταυτότητα στην επαφή, ρόλος στο Λογιστικό, ίδιο id»

**Α. Ταυτότητα (SSoT)** — `contacts/{contactId}/bank_accounts/{bacc_…}` (υπάρχον έγγραφο, εμπλουτισμένο):

| Πεδίο | Σημείωση |
|---|---|
| `iban` | κανονικοποιημένο· **αμετάβλητο** μετά τη δημιουργία (υιοθετείται ο κανόνας του Λογιστικού — αλλαγή IBAN = νέος λογαριασμός· αντι-BEC) |
| `bankName`, `bankCode` (BIC), `holderName`, `accountType`, `currency`, `notes`, `accountNumber?`, `branch?` | `accountNumber/branch` μόνο αν τα γράψει ο χρήστης |
| `isPrimary`, `isActive` | ο «Κύριος» είναι έννοια **της επαφής** |
| **νέο** `companyId` | denormalized από την επαφή — για κανόνες χωρίς `get()` και για `collectionGroup` ερωτήματα (π.χ. «ποιος άλλος κάτοχος έχει αυτό το IBAN;» για ανίχνευση απάτης) |
| **νέο** `ibanNormalized` | ίδιο με `iban` σήμερα· ρητό κλειδί μοναδικότητας |
| `createdBy`, `createdAt`, `updatedAt` | ως έχουν |

**Β. Ρόλος τιμολόγησης/λογιστικής** — `accounting_bank_accounts/{bacc_…}` (υπάρχουσα συλλογή, **με το ΙΔΙΟ id** με τον λογαριασμό της επαφής, 1:1 — το «journal» του Odoo):

| Μένει | Φεύγει (διαβάζεται από την επαφή) |
|---|---|
| `accountId` (= id λογαριασμού επαφής), `companyId`, `ownerContactId` (= `selfContact.contactId` τη στιγμή της δημιουργίας), `showOnInvoices`, `isDefaultForInvoices`, `label` (εσωτερική), `sortOrder`, `createdBy/At`, `updatedAt` | `iban`, `bankName`, `bankCode`, `holderName`, `type`, `currency`, `isActive`, `notes` |

Ο αναγνώστης του Λογιστικού (`listBankAccounts`) γίνεται **σύνθεση**: λογαριασμοί της επαφής του χώρου ⨝ ρόλος τιμολόγησης ανά id. Οι καταναλωτές (`selectInvoicePaymentAccounts`, συμφωνία τράπεζας, UI) συνεχίζουν να παίρνουν **`BankAccountConfig`** — ο τύπος γίνεται **προβολή** (read model), όχι αποθηκευμένο αντίγραφο. Μηδέν αλλαγή στους καταναλωτές του PDF/QR/δημόσιας σελίδας.

**Γιατί ίδιο id και όχι πεδία στο ίδιο έγγραφο (εναλλακτική Ε1):** (α) οι κανόνες ασφαλείας διαφέρουν — τα τραπεζικά της επαφής τα αλλάζει όποιος διαχειρίζεται επαφές, τη «στα τιμολόγια/προεπιλογή» μόνο ρόλος λογιστικού· με ίδιο έγγραφο χρειάζεται κανόνας ανά πεδίο, εύθραυστο· (β) η αναλλοίωτη «ένας προεπιλεγμένος ανά **εταιρεία**» ζει φυσικά σε συλλογή με `companyId`, ενώ «ένας κύριος ανά **επαφή**» στο subcollection — κάθε transaction διαβάζει **μόνο** το δικό της σύνολο· (γ) οι τραπεζικές κινήσεις (ADR-ACC-008) κρατούν `accountId` = αυτό το id χωρίς αλλαγή· (δ) είναι ακριβώς ο διαχωρισμός Odoo/SAP. Το ίδιο id κάνει τη σύνδεση **δομική** (καμία στήλη-δείκτης να ξεσυγχρονιστεί).

### 4.2 Ένας γραφέας, μία υπηρεσία

- Νέο `src/server/banking/bank-account-writer.server.ts` — **ο ΕΝΑΣ γραφέας** της ταυτότητας (αντικαθιστά τη λογική του `BankAccountsServerService`, που γίνεται λεπτό adapter ώστε AI handler / resolve / procurement να μην αλλάξουν υπογραφή). Κάθε πράξη = **μία** `runTransaction` που διαβάζει τους λογαριασμούς του κατόχου και επιβάλλει: μοναδικός ενεργός IBAN, ακριβώς ένας κύριος όσο υπάρχει ενεργός, ανενεργός ≠ κύριος.
- Το `accounting-repo-bank-accounts.ts` μένει γραφέας **μόνο του ρόλου**· η δημιουργία από τη Ρύθμιση καλεί τον γραφέα ταυτότητας **και** γράφει τον ρόλο **στην ίδια συναλλαγή** (Firestore transaction καλύπτει και τις δύο διαδρομές).
- Απενεργοποίηση στην ταυτότητα ⇒ **στην ίδια συναλλαγή** `showOnInvoices=false`, `isDefaultForInvoices=false` και επαναλύση προεπιλογής (`resolveInvoiceDefault`, υπάρχει). Επανενεργοποίηση ⇒ επιστρέφει **χωρίς** να τυπώνεται (υπάρχων αντι-BEC κανόνας).
- AI handler `set_primary` → περνά από τον γραφέα (κλείνει η παράκαμψη).
- **Live ενημέρωση**: και οι δύο οθόνες ακούν `onSnapshot` (το `BankAccountsService.subscribeToAccounts` υπάρχει· το `useCompanyBankAccounts` περνά από refetch σε subscription της επαφής του χώρου + του ρόλου).

### 4.3 Επικύρωση (μία μονάδα, server + client)
- `validateIBAN` → πλήρης πίνακας μηκών **SWIFT IBAN Registry** (όλες οι χώρες, όχι 12) + mod-97· σφάλματα ως **κωδικοί** (`iban.length`, `iban.checksum`, …) → i18n.
- BIC: μορφή ISO 9362 (8/11) **και** `bicAgreementWithIBAN` = `mismatch` ⇒ άρνηση **και στις Επαφές** (σήμερα μόνο στο Λογιστικό). Το `PIABORAA` θα απορριπτόταν.
- Ο κωδικός τράπεζας GR (θέσεις 5–7) → τράπεζα + προτεινόμενος BIC (υπάρχει στο `greek-banks`).
- **Αφαιρείται** η αυτόματη συμπλήρωση αριθμού/υποκαταστήματος.
- Placeholder: `IBANInput` χωρίς hardcoded προεπιλογή· κλειδί i18n `banking:form.ibanPlaceholder = "GR00 0000 0000 0000 0000 0000 000"`.
- Το «lenient» μονοπάτι του AI (checksum warning) μένει — αλλά λογαριασμός με `ibanChecksumWarning` **δεν** μπορεί να γίνει `showOnInvoices` (δεν τυπώνουμε IBAN που δεν περνά mod-97).

### 4.4 Snapshot τιμολογίου (invariant 1)
- `InvoicePaymentAccount` += `accountId` (αναφορά, για «χρησιμοποιήθηκε;») — **ποτέ** δεν διαβάζεται για εκτύπωση· η εκτύπωση διαβάζει μόνο τα αντιγραμμένα πεδία.
- Νέο `Invoice.paymentReference` (RF, ISO 11649) — γράφεται στο πάγωμα.
- **Γραφέας παγώματος**: ένα `freezeIssuerSnapshot(tx, invoice)` που καλείται **μέσα** στη συναλλαγή που αλλάζει `mydata.status` σε `sent` (και στην ακύρωση πρόχειρου με χρήση). Σήμερα **καμία** διαδρομή δεν κάνει `sent` ⇒ το φτιάχνουμε ως SSoT + τεστ που αποδεικνύει ότι κάθε μετάβαση σε `IMMUTABLE_STATUSES` περνά από εκεί (άγκυρα/πύλη τύπου 3.1xx), ώστε η μελλοντική διαβίβαση myDATA να μην μπορεί να το ξεχάσει.

### 4.5 Διαγραφή (invariant 2)
- Καμία οριστική διαγραφή από client (κλείνουν οι κανόνες). Οριστική μόνο μέσω `/api/deletion-guard/bank-account/{id}` με μηδέν αναφορές σε: `accounting_invoices` (`issuer.bankAccounts[].accountId` — denormalized `paymentAccountIds: string[]` για ερώτημα `array-contains`), `accounting_bank_transactions.accountId`, `accounting_import_batches.accountId`. Το DELETE των Επαφών παραμένει soft (ως σήμερα).

### 4.6 Ασφάλεια (invariant 5)
- `contacts/{id}/bank_accounts`: `allow read` ίδιος μισθωτής· **`allow write: if false`** (μόνο Admin SDK — όπως ήδη ισχύει στην πράξη, αφού όλοι οι γραφείς είναι server).
- `accounting_bank_accounts`: `allow read: canReadAccounting(...)`· **`allow write: if false`**.
- API: ρόλος — επαφές: όποιος σήμερα επεξεργάζεται επαφή· **ρόλος τιμολόγησης** (`showOnInvoices`/`isDefaultForInvoices`) και κάθε πράξη στον λογαριασμό της **επαφής του χώρου**: μόνο ρόλοι λογιστικού/διαχειριστή (ο λογαριασμός που τυπώνεται στα τιμολόγια είναι στόχος BEC).
- Νέα πύλη «ένας γραφέας τραπεζικών λογαριασμών» (στο πρότυπο 3.113/3.118): κανείς δεν γράφει τις δύο διαδρομές έξω από τους δηλωμένους γραφείς.

### 4.7 Ιστορικό (invariant 6)
Κάθε πράξη (ταυτότητα **και** ρόλος) γράφει γραμμή ιστορικού **στην επαφή** μέσω `entity-audit.service` (ADR-195), με IBAN **μασκαρισμένο** (`maskIBAN`). Το «στα τιμολόγια / προεπιλογή» εμφανίζεται κι αυτό στο ιστορικό της επαφής της εταιρείας.

### 4.8 UI
- **Ένα** component φόρμας: `components/banking/BankAccountForm` (των Επαφών) — το `BankAccountDialog` του Λογιστικού γίνεται σύνθεση: ίδια φόρμα + τμήμα «Τιμολόγηση» (στα τιμολόγια · προεπιλογή · εσωτερική ετικέτα), ορατό μόνο με δικαίωμα.
- Επαφές (μόνο στην επαφή του χώρου): σήματα «Τυπώνεται στα τιμολόγια» / «Προεπιλογή τιμολογίων» + σύνδεσμος «Ρύθμιση τιμολόγησης →».
- Επεξήγηση όρων (tooltip/βοήθεια): *Κύριος* = ο κύριος λογαριασμός του προσώπου (επαφή)· *Προεπιλογή τιμολογίων* = πρώτος στα τιμολόγια και στο QR (Λογιστικό). Αν δεν υπάρχει προεπιλογή ⇒ πρόταση «Ορισμός του Κύριου ως προεπιλογής».
- Ο χώρος **χωρίς** `selfContact` ⇒ η Ρύθμιση δείχνει την υπάρχουσα κάρτα σύνδεσης του ADR-951 αντί για τη λίστα (δεν υπάρχει κάτοχος ⇒ δεν υπάρχουν λογαριασμοί)· καμία αυτόματη σύνδεση.

### 4.9 Πέρα από τους μεγάλους (προτάσεις — ΟΧΙ μέρος της πρώτης υλοποίησης χωρίς ρητό «ναι»)
1. **Ανίχνευση αλλαγής IBAN εκτύπωσης (anti-BEC)**: όταν αλλάζει ο προεπιλεγμένος λογαριασμός τιμολογίων, απαιτείται επιβεβαίωση από δεύτερο φορέα ή επαν-αυθεντικοποίηση, και ειδοποίηση με email στον διαχειριστή. Το Odoo δεν το κάνει· οι τράπεζες το κάνουν.
2. **Διασταύρωση κατόχου**: `collectionGroup('bank_accounts')` με το ίδιο IBAN σε **άλλη** επαφή του χώρου ⇒ προειδοποίηση («ο λογαριασμός είναι ήδη καταχωρισμένος στον Χ»).
3. **Επαλήθευση ονόματος δικαιούχου** (EU Instant Payments Regulation — Verification of Payee, υποχρεωτικό για PSP από 10/2025): άγκιστρο για μελλοντική κλήση VoP μέσω τράπεζας/παρόχου.

## 5. Εναλλακτικές που απορρίφθηκαν

| # | Εναλλακτική | Γιατί όχι |
|---|---|---|
| Ε1 | Πεδία τιμολόγησης στο ίδιο έγγραφο της επαφής | Ανάμικτοι κανόνες ανά πεδίο· «ένας ανά εταιρεία» σε subcollection επαφής· διαφορετικό bounded context (βλ. §4.1) |
| Ε2 | Αμφίδρομος συγχρονισμός δύο αντιγράφων | Το ρητά απαγορευμένο· δύο αλήθειες + race |
| Ε3 | Νέο `accountingSetup.companyContactId` | Διπλότυπο του `companies.selfContact` (ADR-951, ήδη ενεργό στην παραγωγή) |
| Ε4 | Μοναδικότητα IBAN σε **όλους** (και ανενεργούς) | Σήμερα υπάρχουν 2 ανενεργοί με ίδιο IBAN· και το επανενεργοποιήσιμο μοτίβο θέλει μοναδικότητα **μεταξύ ενεργών** (ήδη κανόνας Λογιστικού). Νέα δημιουργία με IBAN που υπάρχει **ανενεργός** ⇒ προσφέρεται «Επανενεργοποίηση» αντί για δεύτερο έγγραφο |
| Ε5 | Μετακίνηση όλων σε top-level `bank_accounts` συλλογή | Θα έσπαγε κάθε καταναλωτή του subcollection (AI, resolve, procurement, UI)· το `companyId` στο έγγραφο + `collectionGroup` δίνει τα ίδια οφέλη |

## 6. Σχέδιο μεταφοράς (script, μόνο μετά από έγκριση)

`scripts/migrations/2026-12-adr-963-unify-bank-accounts.ts` — Admin SDK, **`--dry-run` προεπιλογή**, `--execute` ρητό, ανά `companyId`.

1. **Backup**: export JSON των `accounting_bank_accounts` (του μισθωτή), `contacts/{selfContact}/bank_accounts`, και των `issuer`/`mydata` των τιμολογίων του μισθωτή → τοπικό αρχείο εκτός repo (IBAN αυτούσια μόνο στο backup, ποτέ σε log).
2. **Προϋπόθεση**: `selfContact` υπάρχει· αλλιώς ο μισθωτής παραλείπεται με αναφορά.
3. **Ταίριασμα** ανά (κάτοχος, IBAN κανονικοποιημένο):
   - Πειραιώς `…4966983`: υπάρχει και στα δύο ⇒ **κρατείται το έγγραφο της επαφής** `bacc_99ae…` ως ταυτότητα· BIC/δικαιούχος: **προτείνεται** ο δικαιούχος του Λογιστικού («…Α.Ε.», αυτός που τυπώνεται σήμερα — ⚠️ απόφαση Giorgio, Ε-ερώτημα 2)· `isPrimary: true`· `accountNumber/branch → null`. Ρόλος: νέο `accounting_bank_accounts/bacc_99ae…` με `showOnInvoices: true`, `isDefaultForInvoices: true`, `label: "Κύριος λογαριασμός"`. Το παλιό `bacc_7cb6…` → **μαρκάρεται** `supersededBy: bacc_99ae…` + ανενεργό (όχι διαγραφή· 0 κινήσεις το αναφέρουν).
   - Οι 4 ανενεργοί δοκιμαστικοί: δημιουργούνται στην επαφή **ως ανενεργοί**, με το **ίδιο** id (`bacc_…`) ώστε ο ρόλος τους να μείνει στη θέση του (`showOnInvoices: false`)· τα αντίγραφα πεδίων ταυτότητας αφαιρούνται από το Λογιστικό. Το διπλό `…678901` → ⚠️ Ε-ερώτημα 1.
4. **Τιμολόγια**: κανένα δεν είναι παγωμένο (16 draft, 1 cancelled χωρίς λογαριασμούς) ⇒ **κανένα backfill στιγμιοτύπου δεν χρειάζεται**· το script το **ελέγχει** και αποτυγχάνει αν βρει παγωμένο τιμολόγιο με λογαριασμούς χωρίς `accountId` (τότε συμπληρώνει `accountId` με ταίριασμα IBAN, χωρίς να αγγίξει κανένα τυπωμένο πεδίο).
5. **Idempotent**: κάθε βήμα ελέγχει την τελική κατάσταση (ίδιο id + ίδια πεδία ⇒ skip)· σφραγίδα `migrations/adr-963:{companyId}`. Δεύτερη εκτέλεση ⇒ αναφορά «0 αλλαγές».
5α. **Χώρος της ταυτότητας (ADR-742)**: ταυτότητα **χωρίς** `companyId` ⇒ συμπληρώνεται ο χώρος της μεταφοράς· ταυτότητα με **άλλο** `companyId` (κρίση μέσω `isPayloadOwnedByCompany`) ⇒ **σύγκρουση**, ο χώρος παραλείπεται — η μεταφορά **ποτέ** δεν αλλάζει σιωπηλά τον χώρο ενός εγγράφου.
6. Αγγίζει **μόνο** τις παραπάνω διαδρομές. Καμία εγγραφή Εσόδων-Εξόδων, κατηγορία, έργο.
7. Η αναφορά dry-run: πίνακας «θα δημιουργηθεί / θα συγχωνευθεί / θα μείνει / θα παραλειφθεί», IBAN μόνο τελευταία 4.

**Σειρά ανάπτυξης** (commit ≠ deploy, ADR-865/CHECK 3.86): (1) κώδικας που διαβάζει **και** τα δύο σχήματα (παλιό πλήρες έγγραφο Λογιστικού ή νέα σύνθεση) → (2) migration → (3) κανόνες `write: if false` → (4) αφαίρεση του κλάδου ανάγνωσης παλιού σχήματος. Έτσι καμία στιγμή η παραγωγή δεν τυπώνει κενό λογαριασμό.

## 7. Δοκιμές
- Unit: IBAN (σωστά ανά χώρα, λάθος check digits, λάθος μήκος, άγνωστη χώρα), BIC (μορφή, `PIABORAA` vs Πειραιώς ⇒ άρνηση), κανονικοποίηση, λύτης κύριου/προεπιλογής (υπάρχει `resolveInvoiceDefault`).
- Integration (emulator): δημιουργία/επεξεργασία/απενεργοποίηση από Επαφές → εμφάνιση στη Ρύθμιση και αντίστροφα· διπλός ενεργός IBAN ⇒ 409· ανενεργός δεν γίνεται προεπιλογή/κύριος· ταυτόχρονες «ορισμός προεπιλογής» ⇒ ακριβώς μία.
- Τιμολόγιο: πάγωμα ⇒ αλλαγή/απενεργοποίηση λογαριασμού δεν αλλάζει PDF/QR/RF/δημόσια σελίδα.
- Migration: dry-run σε αντίγραφο (emulator με εισαγωγή του backup) + δεύτερη εκτέλεση = 0.
- Rules: άλλος μισθωτής ούτε διαβάζει ούτε γράφει· client write απορρίπτεται και στις δύο διαδρομές.

## 8. Κίνδυνοι
| Κίνδυνος | Μέτρο |
|---|---|
| Χώρος χωρίς `selfContact` χάνει τους λογαριασμούς τιμολογίων | Ο αναγνώστης δέχεται **και** το παλιό σχήμα μέχρι το βήμα 4 της ανάπτυξης· το script αναφέρει τους χώρους χωρίς σύνδεση |
| Αποσύνδεση/αλλαγή `selfContact` μετά | Ο ρόλος κρατά `ownerContactId`· αλλαγή επαφής χώρου ⇒ οι ρόλοι της παλιάς επαφής απενεργοποιούνται ρητά (ο γραφέας του ADR-951 ρωτά) |
| Αμετάβλητο IBAN στις Επαφές σπάει ροή διόρθωσης τυπογραφικού | UI «Νέος λογαριασμός με διορθωμένο IBAN» + απενεργοποίηση του λάθους, σε ένα βήμα |
| Αύξηση μεγέθους αρχείων (N.7.1) | Ο νέος γραφέας χωρίζεται σε invariants (καθαρές) / transaction / adapter |
| Τα πρόχειρα A-7/A-9/A-10 θα δείξουν τον νέο λογαριασμό | Σωστό εκ σχεδιασμού (ζωντανά πρόχειρα, μοτίβο Stripe)· ήδη συμβαίνει σήμερα |

## 9. Ανοιχτά ερωτήματα προς Giorgio
1. Οι δύο ανενεργοί Πειραιώς `…678901` (PIABORAA / PIRBGRAA): μεταφορά **και των δύο** ως ανενεργών (προτείνω — μοναδικότητα μόνο μεταξύ ενεργών, Ε4), ή συγχώνευση σε έναν;
2. Δικαιούχος του συγχωνευμένου Πειραιώς: «ΠΑΓΩΝΗΣ Ενεργειακή Κατασκευαστική Α.Ε.» (Λογιστικό, τυπώνεται σήμερα) ή «…ΑΝΩΝΥΜΗ ΕΤΑΙΡΙΑ» (επαφή); Πρέπει να είναι **ακριβώς** όπως τον ξέρει η τράπεζα.
3. Οι προτάσεις §4.9 (anti-BEC επιβεβαίωση, διασταύρωση κατόχου, VoP): μέσα στην εργασία ή χωριστά;

## Changelog
- 2026-12-08 — Πρόταση (Φάση 1: έλεγχος κώδικα + ανάγνωση παραγωγής). Καμία αλλαγή κώδικα/δεδομένων.
- 2026-12-08 — **ΕΓΚΡΙΘΗΚΕ** από Giorgio («οκ»), εργασία στο `main`. Αποφάσεις §9: (1) και οι δύο ανενεργοί `…678901` μεταφέρονται ως ανενεργοί (μοναδικότητα μόνο μεταξύ ενεργών)· (2) δικαιούχος «ΠΑΓΩΝΗΣ Ενεργειακή Κατασκευαστική Α.Ε.»· (3) §4.9 χωριστά, όχι σε αυτή την εργασία.
- 2026-12-08 — **Βήμα 1 (§4.3 επικύρωση) ✅**: νέο `config/banking/iban-registry.ts` (SWIFT IBAN Registry, όλες οι χώρες)· `validateIBAN` επιστρέφει `errorCode` (`empty|characters|country|length|checksum`) αντί ελληνικού κειμένου, χώρα εκτός μητρώου απορρίπτεται, `accountNumber`→`bban`· `LENIENT_IBAN_ERROR_CODES` αντί σύγκρισης συμβολοσειρών· οι Επαφές κρίνουν BIC (μορφή + `bicAgreementWithIBAN`) όπως το Λογιστικό· αφαιρέθηκε η αυτόματη συμπλήρωση αριθμού/υποκαταστήματος (`BankAccountForm`)· `IBANInput` χωρίς hardcoded placeholder/σφάλματα (`banking:iban.placeholder`, `banking:iban.errors.*`). Tests: `banking-iban.test.ts`, `bank-account-validation.test.ts` (28/28 μαζί με `banking-bic`). ⏳ Απομένει η αναπαραγωγή του `src/types/i18n.ts` (CHECK 3.33) πριν το commit.
- 2026-12-08 — **Βήμα 2 (§4.2) ✅**: **ο ΕΝΑΣ γραφέας** `server/banking/bank-account-writer.server.ts` — κάθε πράξη (`createBankAccount` · `updateBankAccount` · `setPrimaryBankAccount` · `deactivateBankAccount`) = μία `runTransaction` που διαβάζει την επαφή (`readOwnedContactDocsInTransaction`: ξένη ≡ ανύπαρκτη) **και** όλους τους λογαριασμούς του κατόχου, κρίνει τις αναλλοίωτες και γράφει μόνο τις διαφορές `isPrimary`· κάθε εγγραφή στον στόχο γράφει και `companyId` + `ibanNormalized` (σταδιακό backfill). Ο πρώτος ενεργός γίνεται κύριος αυτόματα· απενεργοποίηση του κύριου ⇒ ο παλαιότερος ενεργός· ρητό «κύριος» σε ανενεργό ⇒ 422· διαφορετικό IBAN σε PATCH ⇒ 422 (ίδιο IBAN με άλλη μορφή = «καμία αλλαγή»). Νέα: `lib/selection/resolve-exclusive-choice.ts` (ΕΝΑΣ λύτης «ακριβώς ένας» — το `resolveInvoiceDefault` αναθέτει σε αυτόν, ίδια συμπεριφορά) · `server/banking/bank-account-errors.ts` (μετακινήθηκαν `DuplicateBankAccountError`/`BicIbanMismatchError` από το repo Λογιστικού + `IbanImmutableError`, `InactivePrimaryError`, `InvalidBankAccountInputError`, `BankAccountOwnerNotFoundError`, `BankAccountNotFoundError`) · `server/banking/bank-account-invariants.ts` (καθαρές· τις χρησιμοποιεί **και** το `accounting-repo-bank-accounts.ts`). Το `BankAccountsServerService` έγινε λεπτός adapter (`ErrorResult += status` από το `httpStatus` της άρνησης)· οι διαδρομές Επαφών επιστρέφουν `result.status` (διπλός ενεργός IBAN πλέον **409**, όχι 400). AI `set_primary` μέσω γραφέα — **έκλεισε παράκαμψη χωρίς έλεγχο μισθωτή**. Άγκυρες: `contact-writer-performer-stamp` (ο νέος γραφέας δηλωμένος· οι δύο παλιές εξαιρέσεις αφαιρέθηκαν ως μπαγιάτικες), `ownership-callsite-coverage-anchor` (καταχώρηση adapter → σχόλιο μετακόμισης). Tests: `server/banking/__tests__/bank-account-invariants.test.ts` (νέο) + `banking-handler.test.ts` (ανάθεση στον γραφέα, άρνηση ξένης επαφής).
- 2026-12-08 — **Βήμα 3 (§4.1 · §4.2 Λογιστικό) ✅**: το `BankAccountConfig` έγινε **προβολή**, όχι αποθηκευμένο αντίγραφο. Νέα: `server/banking/bank-account-projection.ts` (καθαρή σύνθεση ταυτότητα ⨝ ρόλος — κανόνες: ρόλος άλλου κατόχου αγνοείται· ταυτότητα χωρίς ρόλο σκιάζεται από **ενεργό** παλιό έγγραφο με ίδιο IBAN ώστε κάθε λογαριασμός να εμφανίζεται μία φορά· παλιό με `supersededBy` κρυφό· `ibanChecksumWarning` ⇒ ποτέ στα τιμολόγια· τύπος `other` της επαφής ⇒ `checking` στην προβολή) · `server/banking/bank-account-identity-tx.server.ts` (τα **στάδια** του ΕΝΟΣ γραφέα ταυτότητας: «διάβασε + κρίνε» και `commit()` αργότερα, επειδή το Firestore θέλει όλες τις αναγνώσεις πριν από τις γραφές — μοτίβο `prepareBrandLogoSwap`) · `server/banking/bank-account-invoice-role.server.ts` (ο **ΕΝΑΣ** γραφέας του ρόλου: γράφει μόνο `showOnInvoices`/`isDefaultForInvoices`/`label`/`sortOrder`/`ownerContactId`/`companyId` και ξαναλύνει την προεπιλογή με `resolveInvoiceDefault` πάνω στην προβολή **μετά** την πράξη). Ο `bank-account-writer.server.ts` έγινε λεπτός (στάδιο + commit) και η **απενεργοποίηση ταυτότητας από οποιαδήποτε οθόνη αποσύρει τον ρόλο στην ίδια συναλλαγή** (showOnInvoices/default=false + νέα προεπιλογή)· νέο `reactivateBankAccount`. Το `accounting-repo-bank-accounts.ts` δεν γράφει πια πεδία ταυτότητας: δημιουργία/αλλαγή/(επαν)απενεργοποίηση = **μία** συναλλαγή «στάδιο ταυτότητας στην επαφή του χώρου + ρόλος». Νέες αρνήσεις: `SelfContactRequiredError` (409, χώρος χωρίς επαφή), `UnverifiedIbanOnInvoicesError` (422), `LegacyBankAccountPendingMigrationError` (409 — παλιό πλήρες έγγραφο **δεν** αλλάζει πριν τη μεταφορά· ποτέ δεύτερος γραφέας για το παλιό σχήμα). Νέος λογαριασμός με IBAN ενεργού παλιού εγγράφου ⇒ 409 (ίδιος κανόνας μοναδικότητας). Το `withBankAccountErrors` μεταφράζει **κάθε** `DomainRefusal` με τον δικό του κωδικό και στέλνει `code` (όνομα άρνησης) — η οθόνη μπορεί πλέον να ξεχωρίσει τα τρία 409 (Βήμα 8). Η επιστροφή κάθε πράξης = ανάγνωση της προβολής **μετά** τη συναλλαγή. Άγκυρα `contact-writer-performer-stamp`: η εξαίρεση `.ref` μετακόμισε στο αρχείο σταδίων. Test: `server/banking/__tests__/bank-account-projection.test.ts` (γραμμένο, **δεν** έτρεξε — αναμένει έγκριση). ⚠️ Ανοιχτό (§8): όταν αλλάζει η επαφή του χώρου, οι ρόλοι της παλιάς **αγνοούνται** από την προβολή (ασφαλές)· η ρητή απενεργοποίησή τους από τον γραφέα του ADR-951 δεν έγινε.
- 2026-12-08 — **Βήμα 4 (§4.4 πάγωμα) ✅**: `InvoicePaymentAccount += accountId` (το γράφει το `selectInvoicePaymentAccounts` — αναφορά, **ποτέ** για εκτύπωση· η δημόσια όψη αντιστοιχίζει ρητά πεδία, άρα δεν διαρρέει)· `Invoice += paymentReference` (RF όπως τυπώθηκε) + `paymentAccountIds[]` (για `array-contains`). Νέο καθαρό `subapps/accounting/services/payments/invoice-payment-freeze.ts` (`frozenPaymentFieldsOf`, ιδεμποτικό) και **ο ΕΝΑΣ γραφέας παγώματος** `freezeIssuerSnapshot` στο `invoice-issuer-snapshot.ts` (= `withCurrentIssuerSnapshot` + πεδία παγώματος). Η ακύρωση πρόχειρου (`DELETE` Path A → `cancelled`, η **μόνη** σημερινή μετάβαση σε `IMMUTABLE_STATUSES`) γράφει τα πεδία παγώματος **στην ίδια** `updateInvoice` με την κατάσταση. Το `invoicePaymentReference` προτιμά το αποθηκευμένο RF (παγωμένο ⇒ ποτέ ξαναπαραγωγή). `paymentReference`/`paymentAccountIds` μπήκαν στα `SERVER_OWNED_INVOICE_FIELDS` (κόβονται από POST/PATCH). Άγκυρα `app/api/accounting/invoices/__tests__/invoice-freeze-anchor.test.ts`: κάθε αρχείο που γράφει `mydata` σε `IMMUTABLE_STATUSES` (`mydata: {…status}` ή `'mydata.status'`) πρέπει να καλεί `freezeIssuerSnapshot` — με αυτοέλεγχο ανιχνευτή. Tests: `invoice-payment-freeze.test.ts` (νέο) · `invoice-payment-accounts.test.ts` (αναμένει `accountId`). **Δεν έτρεξαν** — αναμένουν έγκριση. Σημ.: η «συναλλαγή» της ADR εδώ = μία ατομική εγγραφή (το repository δεν εκθέτει `tx` για τιμολόγια)· η ανάγνωση των λογαριασμών γίνεται αμέσως πριν.
- 2026-12-08 — **Βήμα 5 (§4.5 deletion-guard) ✅**: νέος τύπος `bank-account` στο `config/deletion-registry.ts` (`EntityType` · `DELETION_REGISTRY` · `getEntityCollection` → ρόλος Λογιστικού) με τρεις εξαρτήσεις: `accounting_invoices.paymentAccountIds` (array-contains — **μόνο παγωμένα**, αυτά γράφει το Βήμα 4· τα πρόχειρα ξαναχτίζονται ζωντανά) · `accounting_bank_transactions.accountId` · `accounting_import_batches.accountId`. `skipCompanyFilter: true` και στις τρεις, με λόγο: τα `bacc_…` είναι μοναδικά σε όλη την πλατφόρμα, ο κάτοχος κρίνεται **πριν**, και φίλτρο `companyId` θα έκρυβε παλιές παρτίδες χωρίς `companyId` (ψευδές «καμία αναφορά»). `/api/deletion-guard/bank-account/{id}`: δικαίωμα `crm:contacts:delete`· ορατότητα = ο λογαριασμός ανήκει στην **προβολή** της εταιρείας (`readCompanyBankAccounts` — ΕΝΑ κριτήριο με το Λογιστικό· ξένο ≡ ανύπαρκτο 404). Η οριστική διαγραφή **δεν** υλοποιείται: `executeDeletion` αρνείται τον τύπο (405 `DELETION_NOT_SUPPORTED`) — η ταυτότητα ζει σε υποσυλλογή, έξοδος = απενεργοποίηση.
- 2026-12-08 — **Βήμα 6 (§4.6 κανόνες + πύλη) ✅ (κώδικας· ⏳ ανάπτυξη κανόνων ΜΕΤΑ τη μεταφορά)**: `firestore.rules` — `contacts/{id}/bank_accounts`: η ανάγνωση μένει (ίδια με την επαφή), `allow create, update, delete: if false` (ο browser ήδη έγραφε μόνο μέσω API — επαληθεύτηκε: `BankAccountsService` = `fetch`)· `accounting_bank_accounts`: `canReadAccounting`, `allow create, update, delete: if false`. Σουίτα κανόνων `accounting-bank-accounts.rules.test.ts` + μητρώο κάλυψης: ο **ίδιος** πίνακας με τις φορολογικές περιόδους (`fiscalPeriodMatrix` — ανάγνωση role_dual, κάθε εγγραφή `server_only`), όχι κλώνος. **Νέα πύλη CHECK 3.121** «ένας γραφέας των τραπεζικών λογαριασμών» (πρότυπο 3.118): `scripts/check-bank-account-authority.js` + `scripts/__tests__/bank-account-authority-gate.test.js` + `docs/gates/3.121.md` + `addThread('3.121')` στο `run-checks-parallel.js` + `npm run bank-account-authority:report` / `test:bank-account-authority`. Κ1 σταθερές `COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS` / `SUBCOLLECTIONS.BANK_ACCOUNTS` μόνο σε δηλωμένους κατόχους **ανά σταθερά** (γραφείς + αναγνώστες με λόγο· κρίνεται και το μητρώο της σταθεράς ώστε το `API_ROUTES.ACCOUNTING.BANK_ACCOUNTS` να μη μετρά) · Κ2 διαδρομή με το χέρι · Κ3 εξαίρεση με λόγο · Κ4 καλωδίωση γραφέων · Κ5 κανόνες (και οι δύο διαδρομές) / MCP / AI κλειστά. ⏳ **Εκκρεμεί πριν το commit**: αναπαραγωγή του πίνακα πυλών στο `CLAUDE.md` (`scripts/generate-gate-index.js` — CHECK 3.66 θα μπλοκάρει πύλη που τρέχει χωρίς γραμμή)· δεν έτρεξε (αγγίζει κοινό αρχείο — ερώτηση προς Giorgio). ⚠️ **Σειρά ανάπτυξης (§6)**: οι κανόνες `if false` αναπτύσσονται **μετά** τη μεταφορά· ο κώδικας του Βήματος 3 είναι ήδη Admin SDK, άρα δεν εξαρτάται από αυτούς.
- 2026-12-08 — **Βήμα 7 (§4.7 Ιστορικό) ✅ (κώδικας· tests γραμμένα/ενημερωμένα, ΔΕΝ έτρεξαν)**: νέο ΕΝΑ σημείο `src/server/banking/bank-account-history.server.ts` — `bankAccountHistoryLabel` (η ΜΙΑ ετικέτα «Τράπεζα (GR16 **** … 695)», πάντα μέσω `maskIBAN`) · `historyValueOf` (μασκάρει κάθε πεδίο `…iban`) · `createdAccountChanges` · `deactivatedAccountChanges` · `invoiceRoleChanges` (στα τιμολόγια · προεπιλογή · ετικέτα, μόνο όσα άλλαξαν) · `accountingAccountChanges` (διαφορά προβολής «πριν → μετά») · `recordBankAccountHistory` (→ `EntityAuditService.recordChange` στην επαφή-κάτοχο· καμία αλλαγή ⇒ καμία γραμμή). **Διορθώθηκαν τρεις διαρροές πλήρους IBAN στο μόνιμο Ιστορικό**: POST `/api/contacts/[id]/bank-accounts` (`${bankName} (${iban})`) · DELETE `…/[accountId]` (ίδιο) · AI `banking-handler` (`auditWrite({iban})` + `recordBankingAudit(formatIBAN)`). Το PATCH (`buildUpdateAuditChanges`) μασκάρει πλέον και το πεδίο `iban`. **ADR-742**: το `getExistingAccount(companyId, contactId, accountId)` ρωτά πρώτα `readOwnedContactDocs` — ξένη επαφή ⇒ `null` = 404, ίδιο με «δεν υπάρχει» (πριν: ανάγνωση λογαριασμού ΠΡΙΝ τον έλεγχο μισθωτή = μαντείο ύπαρξης). **Η ρύθμιση Λογιστικού γράφει πλέον Ιστορικό στην επαφή του χώρου**: η συναλλαγή επιστρέφει `{accountId, contactId, before}` (`before` = `composeBankAccount(stage.before, ρόλος)`), και μετά το commit το `recordSaved` διαβάζει την προβολή και γράφει τη διαφορά — δηλαδή ό,τι αποφάσισε ο διακομιστής (απόσυρση στην απενεργοποίηση, μετακίνηση προεπιλογής). Το ίχνος `BANK_ACCOUNT_*` του Λογιστικού μασκάρει ήδη (επαληθεύτηκε). Test του AI handler: το mock του `@/types/contacts/banking` πήρε `maskIBAN`. ⏳ **Έξω από το βήμα (προτάθηκαν, δεν αγγίχθηκαν)**: `src/app/api/contacts/resolve/resolve-helpers.ts:264` (`logger.warn({iban})`) και `src/components/banking/BankAccountForm.tsx:211` (`logger.info({iban})`) γράφουν πλήρες IBAN σε logs· το αποτέλεσμα των εργαλείων AI `add`/`list` επιστρέφει `formatIBAN` (πλήρες) στο κανάλι.
- 2026-12-08 — **Βήμα 8 (§4.8 UI) ✅ (κώδικας· tests γραμμένα, ΔΕΝ έτρεξαν)**. Έλεγχος SSoT πριν τον κώδικα· επαναχρησιμοποιήθηκαν `FormField`/`InfoLabel` (ADR-242), `useWorkspaceIdentity(View)` + `isContactWorkspaceSelf` (ADR-951), `SelfContactSection` (η κάρτα σύνδεσης, όχι αντίγραφο), `APP_ROUTES.accountingSetup`, `ApiError.errorCode` (ADR-284), `BankAccountsService.subscribeToAccounts`, `firestoreQueryService.subscribe`.
  - **«Κύριος = όχι» — ρίζα**: το POST των Επαφών έγραφε στο Ιστορικό το `isPrimary` **του αιτήματος** (false), ενώ ο γραφέας κάνει αυτόματα κύριο τον πρώτο ενεργό ⇒ η βάση έλεγε `true`, το Ιστορικό «όχι». Ο adapter επιστρέφει πλέον `isPrimary` = `primaryAccountId === accountId` (απόφαση του γραφέα) και το `createdAccountChanges` γράφει «Ναι/Όχι» (πριν: ωμό boolean). Η απεικόνιση (`docToBankAccount`/κάρτα/φόρμα) ήταν σωστή.
  - **Βρέθηκε λάθος του Βήματος 3**: το `withBankAccountErrors` έστελνε τον κωδικό ως `details.code` ⇒ έφτανε στο σώμα, αλλά ο client διαβάζει **μόνο** `errorCode` (`errorFieldsFrom`) ⇒ η οθόνη δεν τον έβλεπε ποτέ. Τώρα `throw new ApiError(status, message, error.name)`. Οι Επαφές στέλνουν τον ίδιο κωδικό (`bank-account-refusal-response.ts` — ΕΝΑ σημείο για POST/PATCH/DELETE, πριν δύο αντίγραφα· adapter `ErrorResult.code`).
  - **ΕΝΑ λεξιλόγιο αρνήσεων**: `config/banking/bank-account-refusal-codes.ts` (ισομορφική ρίζα)· κάθε κλάση του `bank-account-errors.ts` δηλώνει `this.name = '…' satisfies BankAccountRefusalCode`· `components/banking/bank-account-refusals.ts` = `Record<κωδικός, κλειδί>` (νέα άρνηση χωρίς μετάφραση ⇒ σφάλμα τύπου)· `services/banking/bank-account-mutation-error.ts` = ΕΝΑΣ τύπος σφάλματος (κωδικός HTTP + άρνηση) για `apiClient` (Λογιστικό) **και** `fetch` (Επαφές). Τα τρία 409 (διπλό IBAN · χώρος χωρίς επαφή · παλιό έγγραφο) μεταφράζονται πια χωριστά· οι Επαφές δεν δείχνουν πια το αγγλικό κείμενο του server (N.11). Οι τρεις `fetch` του `BankAccountsService` → ένας `sendBankAccountMutation`.
  - **ΜΙΑ φόρμα**: `components/banking/bank-account-identity-state.ts` (καθαρή: παράγωγη/χειροκίνητη τράπεζα, **όλα** τα σφάλματα ανά πεδίο, BIC↔IBAN, καθαρισμός) + `BankAccountIdentityFields.tsx` (IBAN κλειδωμένο στην επεξεργασία, τράπεζα, BIC, δικαιούχος, τύπος, προαιρετικά νόμισμα/αριθμός/υποκατάστημα, σημειώσεις). `BankAccountForm` (Επαφές) = πεδία + «Κύριος/Ενεργός» με επεξήγηση· `BankAccountDialog` (Λογιστικό) = ΙΔΙΑ πεδία + τμήμα «Τιμολόγηση». Ενοποιήθηκε και το λεξιλόγιο τύπου («Όψεως» στο Λογιστικό ≠ «Τρεχούμενος» στις Επαφές για το ίδιο `checking` → ΕΝΑ, `banking:account.types`). Τα κλειδιά ταυτότητας/σφαλμάτων του `accounting-setup.json` (`form.*`, `types.*`, 9 `errors.*`) αφαιρέθηκαν ως νεκρά. Η φόρμα των Επαφών δεν γράφει πια πλήρες IBAN σε log (πρώην `BankAccountForm.tsx:211`).
  - **Ζωντανή λίστα**: `services/banking/company-bank-account-change-signal.ts` — ακούει τις ΔΥΟ πηγές της προβολής (ταυτότητα στην επαφή του χώρου + ρόλοι) και στέλνει **σήμα**· το `useCompanyBankAccounts` ξαναδιαβάζει την προβολή του server (invalidate-then-refetch) — καμία δεύτερη σύνθεση στον browser. «Κερδίζει η τελευταία αίτηση» (αύξων αριθμός) ⇒ καμία παλιά απάντηση πάνω σε νεότερη.
  - **Ρύθμιση Λογιστικού**: χώρος χωρίς `selfContact` ⇒ η κάρτα σύνδεσης ADR-951 αντί για λίστα (καμία αυτόματη σύνδεση· άρνηση `SelfContactRequiredError` ⇒ ανανέωση ταυτότητας χώρου)· σύνδεσμος «τα στοιχεία ζουν στην επαφή»· `<details>` «Κύριος ή Προεπιλογή;»· **πρόταση** «Ορισμός ως προεπιλογή» όταν λείπει προεπιλογή (ο Κύριος, αλλιώς ο πρώτος ενεργός — ποτέ αυτόματα, BEC)· σήμα «Κύριος» στη γραμμή· άγκυρα `#bank-accounts` (`BANK_ACCOUNTS_SECTION_ANCHOR` / `ACCOUNTING_BANK_ACCOUNTS_HREF` στο `appRoutes.ts`). Η προβολή εκθέτει `isPrimary` (μόνο ανάγνωση).
  - **Επαφή του χώρου**: `useWorkspaceInvoiceRoles` (ίδια προβολή, μόνο όταν η επαφή ΕΙΝΑΙ ο χώρος· χωρίς δικαίωμα Λογιστικού ⇒ τίποτα) ⇒ σήματα «Στα τιμολόγια» / «Προεπιλογή τιμολογίων» στην `BankAccountCard` + σύνδεσμος «Ρύθμιση τιμολόγησης →».
  - Tests (γραμμένα, **δεν έτρεξαν**): `components/banking/__tests__/bank-account-identity-state.test.ts` · `components/banking/__tests__/bank-account-refusals.test.ts` (κάθε κωδικός μεταφρασμένος σε el+en) · `subapps/accounting/components/setup/__tests__/bank-account-form-state.test.ts`.
  - ⏳ `src/types/i18n.ts` (CHECK 3.33) θέλει αναπαραγωγή — δεν αγγίχθηκε (εντολή). ⚠️ Τυφλό σημείο CHECK 3.121: η πύλη κρίνει τις **σταθερές** `COLLECTIONS.*`/`SUBCOLLECTIONS.*`, όχι το κλειδί-συμβολοσειρά `'ACCOUNTING_BANK_ACCOUNTS'` του `firestoreQueryService` (το νέο σήμα είναι μόνο ανάγνωση· οι κανόνες αρνούνται εγγραφή).
- 2026-12-08 — **Βήμα 9 (§6 μεταφορά) — ΓΡΑΜΜΕΝΟ, ΔΕΝ ΕΤΡΕΞΕ ΟΥΤΕ ΣΕ ΞΗΡΟ**. Μοτίβο `background-scale-migration`: η **απόφαση** καθαρή στο `server/banking/bank-account-unification-migration.ts` (jest), ο **εκτελεστής** `scripts/migrations/2026-12-adr-963-unify-bank-accounts.ts --company comp_… [--execute]`.
  - Ανά παλιό έγγραφο: ίδιο id με ταυτότητα ⇒ μόνο ρόλος · ίδιο IBAN ⇒ **συγχώνευση** (ρόλος στο id της επαφής, παλιό `supersededBy` + ανενεργό) · κανένα ταίρι ⇒ ταυτότητα στην επαφή με το **ίδιο** id. Αποφάσεις §9 ενσωματωμένες: δικαιούχος του Λογιστικού νικά (§9.2)· και οι δύο ανενεργοί `…678901` μεταφέρονται (§9.1, μοναδικότητα μόνο σε ενεργούς). Αριθμός/υποκατάστημα σβήνουν **μόνο** όταν αποδεικνύονται παραγωγή του παλιού κόφτη (`isAutoDerivedBranchPair`: θέσεις 7–11 του IBAN) — ποτέ κάτι γραμμένο από άνθρωπο.
  - Κύριος και προεπιλογή από τους **ίδιους** λύτες με τους γραφείς (`resolvePrimaryAccount` · `resolveInvoiceDefault` πάνω στην `projectCompanyBankAccounts` μετά το σχέδιο).
  - Παγωμένα τιμολόγια: μόνο `accountId` + `paymentAccountIds` με ταίρι IBAN σε **ακριβώς μία** ταυτότητα· τα τυπωμένα πεδία ανέγγιχτα.
  - Κάθε αμφισημία (ενεργό παλιό ⇔ ανενεργή ταυτότητα · δύο ενεργοί με ίδιο IBAN · ίδιο id με άλλο IBAN · τιμολόγιο χωρίς μοναδικό ταίρι) ⇒ `conflicts` ⇒ ο χώρος **παραλείπεται χωρίς καμία γραφή**.
  - Εκτελεστής: αντίγραφο JSON **εκτός repo** (`~/nestor-backups/adr-963/`, ή `--backup-dir`) πριν από οτιδήποτε· αναγνώσεις + κρίση + γραφές σε **μία** συναλλαγή (ξηρό ⇒ `readOnly`)· μετά το `--execute` ξαναχτίζει το σχέδιο και αποτυγχάνει αν δεν είναι **άδειο** (ιδεμποτία από την κατάσταση)· σε log/αναφορά μόνο `maskIBAN`, σφάλμα ⇒ μόνο το **όνομα** της άρνησης (τα μηνύματα κουβαλούν IBAN).
  - Για τον εκτελεστή, δύο ελάχιστες προσθήκες στους ήδη δηλωμένους κατόχους: `StoredAccount.raw` (το έγγραφο ως έχει — αντίγραφο/απόδειξη κόφτη) και `invoiceRoleRef` (το ΕΝΑ σημείο του εγγράφου ρόλου, το χρησιμοποιεί και ο γραφέας).
  - ⚠️ **Απόκλιση από §6.5**: η σφραγίδα `migrations/adr-963:{companyId}` **δεν** γράφεται — δεν υπάρχει συλλογή `migrations` στο έργο και δεν δημιουργήθηκε χωρίς έγκριση· η ιδεμποτία κρίνεται από την κατάσταση (δεύτερο σχέδιο άδειο). Ιστορικό (§4.7) για τις αλλαγές της μεταφοράς **δεν** γράφεται.
  - Test (γραμμένο, **δεν έτρεξε**): `server/banking/__tests__/bank-account-unification-migration.test.ts` — σενάριο παραγωγής §2.2 με συνθετικά IBAN, ιδεμποτία, συγκρούσεις, τιμολόγιο.
- 2026-12-08 — **Commit `dfd37caf82` + διορθώσεις πυλών**: (α) CHECK 3.7 `tenant-document-ownership`: η μεταφορά έγραφε `companyId` σε κάθε ταυτότητα με διαφορετικό χώρο — τώρα `identityTenant` (§6, σημείο 5α): λείπει ⇒ συμπλήρωση, ξένος ⇒ σύγκρουση· (β) CHECK 3.7 `date-local`: `nowISO()` στους γραφείς ταυτότητας/ρόλου· (γ) CHECK 3.34: η κάρτα `SelfContactSection` στο `BankAccountsGuidance.tsx` φορτώνεται με `next/dynamic` **μόνο** όταν ο χώρος δεν έχει επαφή — το `org-structure` δεν μπαίνει στο σύγχρονο i18n της Ρύθμισης Λογιστικού (η σφράγιση 143 ζευγών **δεν** ανέβηκε)· (δ) το `adr603-batch3.route.test.ts` (ακύρωση προχείρου) πήρε `getBankAccounts`, εκδότη και σειρά/αριθμό — η ακύρωση πλέον παγώνει (§4.4) — και ελέγχει ότι τα παγωμένα πεδία γράφονται στην ίδια εγγραφή. Νέα tests μεταφοράς: ξένος χώρος ⇒ σύγκρουση· χωρίς χώρο ⇒ συμπλήρωση.
- **Επόμενα βήματα**: έγκριση tests → ξηρό τρέξιμο σε `comp_9c7c1a50…` → (εντολή) `--execute` → ανάπτυξη κανόνων `if false` → αφαίρεση κλάδου ανάγνωσης παλιού σχήματος (§6 σειρά ανάπτυξης).
