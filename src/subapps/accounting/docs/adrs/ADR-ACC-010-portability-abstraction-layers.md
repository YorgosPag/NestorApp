# ADR-ACC-010: Portability & Abstraction Layers

| Metadata | Value |
|----------|-------|
| **Status** | DRAFT |
| **Date** | 2026-02-09 |
| **Category** | Accounting / Architecture |
| **Author** | Γιώργος Παγώνης + Claude Code (Anthropic AI) |
| **Parent** | [ADR-ACC-000](./ADR-ACC-000-founding-decision.md) |
| **Module** | Cross-cutting (All Modules) |

---

## 1. Context

Η λογιστική εφαρμογή σχεδιάζεται ως **αποσπώμενη υπο-εφαρμογή** (portable subapp) του NestorApp. Αυτό σημαίνει:

1. **Σήμερα**: Λειτουργεί μέσα στο NestorApp (Next.js + Firebase + Vercel)
2. **Αύριο**: Μπορεί να αποσπαστεί και να λειτουργήσει:
   - Ως **standalone SaaS** για ατομικές επιχειρήσεις
   - Με **διαφορετικό backend** (PostgreSQL αντί Firestore)
   - Με **διαφορετικό auth** (NextAuth αντί Firebase Auth)
   - Ως **white-label** product

### Αρχιτεκτονική Φιλοσοφία

```
┌──────────────────────────────────────────────────────┐
│                   ACCOUNTING SUBAPP                  │
│                                                      │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐       │
│  │ UI Layer   │ │ Business   │ │ Data Layer │       │
│  │ (React)    │ │ Logic      │ │ (Abstract) │       │
│  └─────┬──────┘ └─────┬──────┘ └─────┬──────┘       │
│        │              │              │               │
│  ══════╪══════════════╪══════════════╪═══════════    │
│        │       ABSTRACTION BOUNDARY  │               │
│  ══════╪══════════════╪══════════════╪═══════════    │
│        ▼              ▼              ▼               │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐       │
│  │ UI Kit     │ │ Host App   │ │ Repository │       │
│  │ Adapter    │ │ Services   │ │ Adapter    │       │
│  └────────────┘ └────────────┘ └────────────┘       │
└──────────────────────────────────────────────────────┘
        │              │              │
        ▼              ▼              ▼
  ┌──────────┐  ┌──────────┐  ┌──────────┐
  │ Shadcn/  │  │ NestorApp│  │ Firestore│
  │ Radix UI │  │ Services │  │ / Postgres│
  └──────────┘  └──────────┘  └──────────┘
```

---

## 2. Abstraction Interfaces

### 2.1 Repository Layer (Data Access)

```typescript
/**
 * Κεντρικό interface για όλες τις data operations.
 * Κάθε module χρησιμοποιεί αυτό — ποτέ direct Firestore calls.
 */
interface IAccountingRepository {
  // === Journal Entries === (ευθυγραμμίστηκε με τον κώδικα 2026-10-14: ο μισθωτής ζει
  //     στον κατασκευαστή του adapter — `new FirestoreAccountingRepository(tenant)` — όχι σε κάθε κλήση)
  createJournalEntry(data: CreateJournalEntryInput): Promise<{ id: string }>;
  getJournalEntry(entryId: string): Promise<JournalEntry | null>;
  updateJournalEntry(entryId: string, updates: UpdateJournalEntryInput): Promise<void>;
  deleteJournalEntry(entryId: string): Promise<void>;

  /** ΣΕΛΙΔΑ για την οθόνη. ⚠️ ΟΧΙ για υπολογισμούς (βλ. §2.1.1). */
  listJournalEntries(filters: JournalEntryFilters, page?: PageRequest): Promise<PaginatedResult<JournalEntry>>;  // §2.1.1 Φάση 3β: δρομέας

  /** ΟΛΕΣ οι εγγραφές μιας εμβέλειας, για υπολογισμό — πετά, ποτέ μερικό (§2.1.1). */
  collectJournalEntries(query: JournalLedgerQuery): Promise<JournalEntry[]>;

  // === Invoices ===
  createInvoice(
    companyId: string,
    invoice: CreateInvoiceInput
  ): Promise<Invoice>;

  getInvoice(
    companyId: string,
    invoiceId: string
  ): Promise<Invoice | null>;

  getInvoices(
    companyId: string,
    filters: InvoiceFilters
  ): Promise<PaginatedResult<Invoice>>;

  getNextInvoiceNumber(
    companyId: string,
    series: string
  ): Promise<number>;

  // === Bank Transactions ===
  importBankTransactions(
    companyId: string,
    batch: BankImportBatch
  ): Promise<ImportResult>;

  getBankTransactions(
    companyId: string,
    filters: BankTransactionFilters
  ): Promise<PaginatedResult<BankTransaction>>;

  // === Fixed Assets ===
  createFixedAsset(
    companyId: string,
    asset: CreateFixedAssetInput
  ): Promise<FixedAsset>;

  getFixedAssets(
    companyId: string,
    filters: FixedAssetFilters
  ): Promise<PaginatedResult<FixedAsset>>;

  // === EFKA ===
  getEfkaPayments(
    companyId: string,
    year: number
  ): Promise<EFKAPayment[]>;

  createEfkaPayment(
    companyId: string,
    payment: CreateEFKAPaymentInput
  ): Promise<EFKAPayment>;

  // === Tax ===
  getTaxCalculation(
    companyId: string,
    year: number
  ): Promise<TaxResult | null>;

  saveTaxCalculation(
    companyId: string,
    year: number,
    result: TaxResult
  ): Promise<void>;

  // === Reports / Aggregations ===
  getIncomeExpenseSummary(
    companyId: string,
    year: number,
    quarter?: 1 | 2 | 3 | 4
  ): Promise<IncomeExpenseSummary>;

  getVATSummary(
    companyId: string,
    year: number,
    quarter: 1 | 2 | 3 | 4
  ): Promise<VATQuarterSummary>;
}
```

#### 2.1.1 Σελίδα ≠ καθολικό (2026-10-14)

**Περιστατικό**: `FAILED_PRECONDITION` στον ΦΠΑ τριμήνου (ADR-870 changelog 2026-10-14). Η διερεύνηση έδειξε
ότι **κάθε** οικονομικός υπολογισμός διάβαζε τη σελίδα της οθόνης:

| Λάθος | Αποτέλεσμα |
|---|---|
| `listJournalEntries` με όριο 50 στον ΦΠΑ, στον φόρο, στο accounting-service ×4 και στο tax dashboard | σύνολα από τις 50 πρώτες εγγραφές |
| `period` δηλωμένο στο `JournalEntryFilters`, **ποτέ** εφαρμοσμένο | οι 6 αναφορές = όλες οι εγγραφές όλων των εποχών· στο P&L η «τρέχουσα / προηγούμενη / πέρσι» ήταν **ίδια** |
| `safeFirestoreOperation(…, fallback)` | σφάλμα ανάγνωσης ⇒ κενή λίστα ⇒ **«ΦΠΑ 0 €»** χωρίς μήνυμα |
| οι αναφορές κρατούσαν μόνο `ACTIVE` | ακυρωμένο τιμολόγιο = **−X** (η αρχική `REVERSED` εκτός, η αντιλογιστική `−X` μέσα) |

**Απόφαση** (πρακτική SAP / Xero / QuickBooks: η λίστα της οθόνης είναι άλλη λειτουργία από τη σάρωση για υπολογισμό):

- `collectJournalEntries({ scope, type? })` (`services/repository/accounting-repo-journal-ledger.ts`):
  `scope` = `{ kind: 'period', period }` (κλειστό διάστημα `YYYY-MM-DD` στο `date`) **ή**
  `{ kind: 'fiscalYear', fiscalYear, quarter? }`. Δεν έχει `pageSize`, άρα το κόψιμο είναι αδύνατο από τον τύπο. Σελιδοποίηση με το SSoT
  `processAdminBatch`. **Χωρίς** fallback. Ανώτατο όριο `JOURNAL_LEDGER_SCAN_CEILING` που **πετά**
  `JournalLedgerScanLimitError`, ποτέ κόψιμο.
- SSoT `services/journal/journal-ledger.ts`: `loadLedger` (μία σάρωση, διαχωρισμός έσοδα/έξοδα, σύνολα
  με `roundToTwo`) και `loadPeriodEntries` για τις αναφορές. Αντικατέστησε 7 αντίγραφα του «δύο κλήσεις και άθροισμα».
- SSoT των αναφορών: `journal-ledger.ts` → `groupNetAmount` / `shareOf` (ομαδοποίηση ανά κατηγορία ή πελάτη)·
  `reports/report-tax-basis.ts` → `loadPeriodTaxBasis` (καθολικό περιόδου + πληρωμένος ΕΦΚΑ) και
  `estimateSimplifiedIncomeTax`. Ήταν δίδυμα στο P&L και στη Σύνοψη Φόρων (jscpd). Η κλίμακα μεταφέρθηκε **αυτούσια**,
  με νούμερα καρφωμένα στο test. Η ευθυγράμμισή της με το `tax-config` είναι ανοιχτό εκκρεμές.
- **Storno**: μετρούν **και** η αρχική **και** η αντιλογιστική, η καθεμία στην περίοδό της. Καμία αναφορά
  δεν φιλτράρει `status`. Το `matching-engine` κρατά το φίλτρο, γιατί ζητά ανοιχτή εγγραφή για αντιστοίχιση, όχι σύνολο.
- Το `period` / `searchText` αφαιρέθηκαν από το `JournalEntryFilters`: η λίστα δεν πρέπει να διαφημίζει φίλτρο που δεν εφαρμόζει.

**Φύλακες**:
- `journal/__tests__/journal-ledger-boundary.test.ts`: **κλειστό σύνολο** καλούντων της σελίδας (route οθόνης,
  categories, matching-engine), καθένας με λόγο.
- `repository/__tests__/journal-ledger-index.test.ts`: άγκυρα ισοτιμίας δεικτών. Το CHECK 3.91 **δεν βλέπει**
  τη σάρωση, γιατί το `.get()` ζει μέσα στο `processAdminBatch`. Η άγκυρα εκτελεί την `buildLedgerQuery` για τα 6 σχήματα.
- `repository/__tests__/accounting-repo-journal-ledger.test.ts`: >1 παρτίδα, όρια περιόδου, μισθωτής, σφάλμα που
  δεν γίνεται κενό, ανώτατο όριο, storno = 0.

**Φάση 2 (2026-10-14) — τράπεζα, αντιστοίχιση, κλίμακα φόρου.** Ίδια ασθένεια, τρία ακόμη σημεία:

| Λάθος | Αποτέλεσμα |
|---|---|
| Τραπεζική συμφωνία: `listBankTransactions({ dateRange }, 10000)` — το `dateRange` **δεν** εφαρμοζόταν | «τρέχουσα / προηγούμενη / πέρσι» = οι ίδιες 10.000 νεότερες κινήσεις· σφάλμα ⇒ «καμία κίνηση» |
| Αντιστοίχιση: 100 νεότερα απλήρωτα + 100 μερικώς + 100 εγγραφές· το ερώτημα τιμολογίων **χωρίς δείκτη** | το παλιότερο απλήρωτο (αυτό που πληρώνεται τώρα) δεν εξεταζόταν· στην παραγωγή **κανένα** τιμολόγιο υποψήφιο |
| P&L / Σύνοψη Φόρων: δική τους κλίμακα ατομικής (2024) στο κέρδος **τριμήνου**, ΕΦΚΑ όλου του έτους | υποεκτίμηση τριμήνου, ΕΠΕ με έως 44% αντί 22%, 2026 με κλίμακα 2024 |

**Αποφάσεις:**
- **Μηχανισμός σάρωσης ένας**: `repository/accounting-repo-scan.ts` (`scanLedger`, `assertLedgerPeriod`,
  `LedgerScanLimitError`, `LEDGER_SCAN_CEILING`). Πάνω του: `collectJournalEntries`, `collectBankTransactions`
  (`BankLedgerScope` = `period` | `matchGroup`), και τα υποψήφια αντιστοίχισης.
- **Στένεμα υποψηφίων, όχι μεγαλύτερο όριο** (Xero «exact amount first», SAP open-item selection): δύο κανάλια,
  πλήρη και τα δύο — (α) ερώτημα εύρους στη ζώνη ανοχής (`amountBandFor` = ακριβές αντίστροφο του `scoreAmount`,
  με άγκυρα που το αποδεικνύει ανά λεπτό)· (β) τιμολόγια που αναγράφονται στο κείμενο της τράπεζας
  (`extractInvoiceReferences`) — εκεί που οι χρήστες του Xero παραπονιούνται ότι αγνοείται η αιτιολογία. **Κανόνας
  εισόδου** = το ίδιο κριτήριο: ποσό εντός ανοχής Ή ρητή αναφορά. Έτσι το στένεμα δεν κρύβει τίποτα που θα περνούσε.
  SSoT «ανοιχτό ποσό τιμολογίου»: `utils/invoice-open-amount.ts` (βαθμολόγηση + ανάκτηση).
- **Φόρος αναφορών κατά IAS 34 §30(γ)**: κέρδος περιόδου × εκτιμώμενος μέσος ετήσιος πραγματικός συντελεστής της
  χρήσης (πραγματικά ετήσια για κλεισμένη, `yearToDateProgress` για τρέχουσα), κατά νομική μορφή μέσω του
  `TaxEngine` (`services/tax/entity-tax-profile.ts`). Μόνο φόρος εισοδήματος (IAS 12) — χωρίς προκαταβολή / τέλος.
  ~~ΕΦΚΑ = όσα **πληρώθηκαν μέσα** στην περίοδο~~ → **2026-11-07**: ΕΦΚΑ = οι εγγραφές κατηγορίας `efka` του
  Βιβλίου Ε-Ε μέσα στην περίοδο (`ledgerTaxTotals`, ADR-ACC-006 §7.1)· οι εγγραφές πληρωμών **δεν** αφαιρούνται ξανά.
  Περίοδος που διασχίζει χρήσεις ⇒ συντελεστής ανά έτος.
  Το `ReportGeneratorDeps.asOf` κάνει την αναφορά αναπαραγώγιμη.

**Φύλακες (Φάση 2):** η άγκυρα συνόρου έγινε πίνακας ανά σελίδα (`listJournalEntries` · `listBankTransactions` ·
`listInvoices`)· το `matching-engine` **βγήκε** από το κλειστό σύνολο. `bank-and-candidates-index.test.ts`
(ισοτιμία δεικτών, κοινός καταγραφέας `recordQueryShape` στο `test-utils/firestore-indexes`)·
`matching-candidates.test.ts` (ζώνη ⊇ αποδεκτά, αναφορές, κανόνας εισόδου, σφάλμα ≠ κενό, N:M)·
`report-tax-basis.test.ts` (IAS 34 με ανεξάρτητα υπολογισμένα νούμερα).

**Φάση 3 (2026-10-15) — υπόλοιπο πελάτη, ηλικίωση, πιστωτικό όριο.** Η διερεύνηση βρήκε πολύ περισσότερα από τη σελίδα:

| Λάθος | Αποτέλεσμα |
|---|---|
| `listInvoices({ customerId, fiscalYear }, 1000)` — σύνθετο ερώτημα **χωρίς δείκτη**, με fallback | `FAILED_PRECONDITION` ⇒ «κανένα τιμολόγιο» ⇒ **υπόλοιπο 0 € που γραφόταν** σε κάθε αλλαγή τιμολογίου |
| έγγραφο `accounting_customer_balances/{customerId}` αλλά υπόλοιπο **ανά χρήση** | κάθε χρήση έσβηνε την άλλη· ο έλεγχος πιστωτικού ορίου διάβαζε όποια γράφτηκε τελευταία |
| `listCustomerBalances(έτος)` — επίσης **χωρίς δείκτη**, fallback `[]` | λίστα υπολοίπων και αναφορά ηλικίωσης **πάντα κενές** |
| ακυρωμένο (void) τιμολόγιο μετρούσε | οφειλή που δεν υπάρχει |
| πιστωτικό με χρήση της ημέρας έκδοσης, επανυπολογισμός στη χρήση του τιμολογίου | πιστωτικό τον Ιανουάριο για τιμολόγιο Δεκεμβρίου: το 2025 μένει χρεωμένο, το 2026 αρνητικό |
| το αρχικό μένει `unpaid` μετά το πιστωτικό | υπόλοιπο 0 € με ηλικίωση X € στο «>120»· και πιστωτικά/πιστωμένα/ακυρωμένα **υποψήφια αντιστοίχισης** εισπράξεων |
| μαζική συμφωνία: σελίδα 1.000 + μία σάρωση ανά πελάτη (N+1) | — |
| `getCustomerBalance` χωρίς έλεγχο `companyId` (Admin SDK) | υπόλοιπο ξένου μισθωτή αναγνώσιμο με γνωστό id |
| `new Date()` / `todayLocalDate()` στον διακομιστή (UTC) | 00:00–03:00 ώρα Ελλάδας η «σήμερα» ήταν χθες |
| μήνυμα πιστωτικού ορίου σκληρογραμμένα ελληνικά (N.11)· το `defineRoute` **πετούσε** το `errorCode` | ο πελάτης δεν μπορούσε να μεταφράσει την άρνηση |

**Απόφαση (Giorgio, 2026-10-15: «όπως οι μεγάλοι»)** — SAP FI-AR open items · Xero / QuickBooks aged receivables:
- **Διαχρονικό, σε ημερομηνία αναφοράς, όχι ανά χρήση.** `CustomerBalance.fiscalYear` → `asOf` (`YYYY-MM-DD`, ημέρα Αθήνας).
  Ταυτότητα: Σ ηλικίωσης = καθαρό υπόλοιπο = τιμολογήθηκαν − πληρώθηκαν − πιστώθηκαν.
- **Κατά ημερομηνία από τα πρωτογενή** (πιο έξυπνο από το Xero, που για παλιά ημερομηνία δεν ξαναχτίζει τις
  πληρωμές): ανοιχτό στις `asOf` = μικτό − πληρωμές ως τις `asOf` − πιστωτικά ως τις `asOf`. Η αναφορά ηλικίωσης
  ξαναχτίζει έτσι την εικόνα **κάθε** περιόδου σύγκρισης στο τέλος της (ή σήμερα, αν είναι σε εξέλιξη).
- **Πιστωτικό ⇒ συμψηφισμός με το τιμολόγιό του** μέσω `relatedInvoiceId` (SAP invoice reference / Xero allocation),
  υπολογιστικά, χωρίς επανεγγραφή φορολογικού παραστατικού· το περίσσευμα = πίστωση υπέρ του πελάτη (αρνητικό στοιχείο,
  στον κάδο της ημερομηνίας του). Ακυρωμένο = δεν εκδόθηκε.
- **Πιστωτικό όριο: έκθεση ΖΩΝΤΑΝΑ** από τα παραστατικά (SAP credit exposure)· το αποθηκευμένο δίνει μόνο τις ρυθμίσεις,
  και η σάρωση γίνεται μόνο όταν υπάρχει ενεργό όριο. Απόρριψη = `POLICY_CREDIT_LIMIT_EXCEEDED` (ADR-284) + δομημένα ποσά.
- **Η αποθηκευμένη προβολή μετά από εγγραφή δεν ρίχνει το αίτημα** (`refreshCustomerBalance`): το τιμολόγιο υπάρχει
  ήδη, ένα 500 θα έφερνε επανάληψη ⇒ διπλό τιμολόγιο. Σε σφάλμα δεν γράφεται τίποτα· τη διορθώνει η συμφωνία.

**Υλοποίηση:**
- `repository/accounting-repo-invoice-ledger.ts` — `collectInvoices({ scope })`, `scope` = `customer` | `receivables`,
  πάντα με `asOf` (αποκλειστικό όριο = επόμενη ημέρα, ώστε να πιάνεται και πλήρες ISO), πάνω στο `scanLedger`.
- `receivables/receivables-ledger.ts` — SSoT: `buildOpenItems` · `summarizeReceivables` · `ageOpenItems` (6 κάδοι SAP,
  ημέρες με `daysBetweenDateKeys`, ανεξάρτητα ζώνης) · `groupInvoicesByCustomer`.
- `utils/invoice-open-amount.ts` — `isCollectibleInvoice` (όχι πιστωτικό / ακυρωμένο / πιστωμένο): το μοιράζονται το
  καθολικό απαιτήσεων **και** τα υποψήφια αντιστοίχισης.
- `utils/accounting-day.ts` — `accountingToday()` (ημέρα Αθήνας)· το χρησιμοποιεί και η βάση φόρου των αναφορών.
- `balance-service.ts` — `computeCustomerBalance` (χωρίς εγγραφή) · `refreshCustomerBalance` · `reconcileAllBalances`
  (**μία** σάρωση + ομαδοποίηση, φραγμένη παραλληλία εγγραφών, μηδενισμός πελατών χωρίς πια παραστατικά) ·
  `checkCreditLimit` (δομημένο, χωρίς κείμενο).
- `accounting-repo-balances.ts` — χωρίς fallback· έλεγχος μισθωτή στην ανάγνωση· λίστα χωρίς χρήση.
- `lib/api/define-route.ts` — το `errorCode` του `ApiError` φτάνει πλέον στον πελάτη (ισοτιμία με `ApiErrorHandler`).
- `InvoiceForm` → `invoice-submit-error.ts` → `translatePolicyError`.
- +3 δείκτες (βλ. `pending-ratchet-work.md`: deploy **πριν** το push, μετά μία συμφωνία).

**Φύλακες (Φάση 3):** `receivables-ledger.test.ts` (νούμερα υπολογισμένα με το χέρι: διαχρονικό, κατά ημερομηνία,
void, συμψηφισμός, περίσσευμα πίστωσης, ταυτότητα, όρια κάδων) · `balance-service.test.ts` (σφάλμα ≠ 0, καμία εγγραφή σε
σφάλμα, μία σάρωση, πιστωτικό όριο) · `invoice-ledger-index.test.ts` (ισοτιμία δεικτών + το παλιό σχήμα **δεν** έχει
δείκτη + όριο ημέρας) · `define-route.test.ts` (`errorCode` στο σώμα). Το `balance-service` **βγήκε** από το κλειστό
σύνολο της άγκυρας συνόρου.

**Φάση 3β (2026-10-15) — σελιδοποίηση των λιστών οθόνης.** Οι λίστες ημερολογίου / τιμολογίων / τράπεζας / παγίων
επέστρεφαν `hasNext` **χωρίς δρομέα**, άρα η 2η σελίδα δεν ζητιόταν ποτέ. Η διερεύνηση βρήκε κι άλλα:

| Λάθος | Αποτέλεσμα |
|---|---|
| `safeFirestoreOperation(…, { items: [] })` στις 4 λίστες | σφάλμα (π.χ. δείκτης) ⇒ «κανένα τιμολόγιο / καμία κίνηση» χωρίς μήνυμα |
| οθόνη τιμολογίων «έτος + τύπος» / «έτος + κατάσταση πληρωμής», κάρτα πώλησης `propertyId`: **χωρίς δείκτη** | `FAILED_PRECONDITION` ⇒ κενή λίστα, σιωπηλά |
| `hasNext = (μήκος === pageSize)` | ψεύτικη «επόμενη» όταν το σύνολο ήταν ακριβώς πολλαπλάσιο |
| `categories/[id]` DELETE: «χρησιμοποιείται;» από τη σελίδα, φίλτρο `category` **χωρίς δείκτη**, με fallback | «αχρησιμοποίητη» ⇒ **οριστική διαγραφή** κατηγορίας σε χρήση |
| `useFixedAssets` διάβαζε `data.assets` (η διαδρομή στέλνει `data.items`) | το μητρώο παγίων έδειχνε **πάντα** «κανένα πάγιο» |
| φίλτρο κατηγορίας παγίων με δικό του λεξιλόγιο (`computer_equipment`, `tools`…)· η φόρμα αποθήκευε άλλο (`buildings`, `computers`…) χωρίς μεταφράσεις | κάθε επιλογή φίλτρου ⇒ κενό· ωμά κλειδιά στη λίστα |
| φίλτρο τράπεζας `matched` / `manual` (δεν υπάρχουν: `auto_matched` / `manual_matched`) | «καμία κίνηση» |
| τρίμηνο ημερολογίου στελνόταν `Q1` ⇒ `parseInt` = `NaN` ⇒ αγνοούνταν | «Q1» έδειχνε όλο το έτος |
| φίλτρα δηλωμένα αλλά ανεφάρμοστα (`mydataStatus`, `issueDateRange`, `searchText`, `acquisitionDateRange`, `category`/`paymentMethod` ημερολογίου) | η λίστα διαφήμιζε φίλτρα που δεν εφάρμοζε |
| συμφωνία: φίλτρο «χωρίς αντιστοίχιση» **στον πελάτη**, πάνω στις 50 νεότερες | παλιότερες ανοιχτές κινήσεις αόρατες |
| `income-by-customer`: `'Χωρίς Πελάτη'` σκληρογραμμένο στον διακομιστή (N.11) | ελληνικά και στα αγγλικά |

**Αποφάσεις** (Google AIP-158 / AIP-160 · Stripe `starting_after` + `has_more` · Firestore keyset):
- **Δρομέας keyset, όχι offset και όχι `startAfter(snapshot)`**: SSoT `lib/admin-keyset-page.ts` (`readKeysetPage`).
  Ταξινόμηση `(πεδίο, __name__)` στην ίδια φορά — tie-breaker ώστε εγγραφές ίδιας ημερομηνίας να μη χάνονται /
  διπλασιάζονται· ο δείκτης `(…, πεδίο ↓)` καλύπτει σιωπηρά το `__name__ ↓` ⇒ **κανένας** δείκτης για το tie-breaker.
  Ο δρομέας κρατά **τιμές** (όχι έγγραφο): καμία επιπλέον ανάγνωση, επιβιώνει σε διαγραφή της γραμμής.
  `limit + 1` ⇒ `hasNext` μετρημένο. Αδιαφανές token μέσω του υπάρχοντος `lib/api/page-token.ts`.
- **Ο δρομέας δένεται στο ερώτημα** (AIP-158): αποτύπωμα (sha256 της κανονικής JSON φίλτρων + ταξινόμησης). Token
  άλλων φίλτρων / χαλασμένο ⇒ 400 `INVALID_PAGE_TOKEN`, ποτέ «πρώτη σελίδα» σιωπηλά.
- **Κλειστό σύνολο συνδυασμών φίλτρων ανά λίστα** (AIP-160: η υπηρεσία δηλώνει τι φιλτράρει):
  `repository/accounting-list-specs.ts` — όσοι συνδυασμοί ζητά το UI, όχι το καρτεσιανό γινόμενο. Εκτός συνόλου ⇒
  400 `UNSUPPORTED_LIST_FILTER`, **πριν** από τη βάση. Μηχανή: `repository/accounting-repo-list.ts`
  (`buildListQuery` · `readAccountingListPage`) — **χωρίς** fallback.
- **Είσοδος αυστηρή**: `_shared/list-request-context.ts` — `readPageRequest` (`pageSize` 1..200, αλλιώς 400) ·
  `optionalEnumParam` / `optionalIntParam` / `optionalFiscalYearParam` / `optionalQuarterParam` (400, όχι τυφλό `as`) ·
  `respondWithPage` (αρνήσεις ⇒ 400 με `errorCode`). Τα λεξιλόγια έγιναν **ρίζες** σε χρόνο εκτέλεσης
  (`ENTRY_TYPES`, `INVOICE_TYPES`, `INVOICE_PAYMENT_STATUSES`, `TRANSACTION_DIRECTIONS`, `MATCH_STATUSES`,
  `ASSET_CATEGORIES`, `ASSET_STATUSES` — ο τύπος παράγεται από τον πίνακα)· το `VALID_INVOICE_TYPES` της διαδρομής καταργήθηκε.
- **Πελάτης**: SSoT `hooks/useCursorPagedList.ts` («φόρτωση περισσότερων», append) — ταυτότητα = endpoint + φίλτρα ·
  απάντηση παλιάς ταυτότητας πετιέται · ένα «περισσότερα» τη φορά · ADR-300 cache πρώτης σελίδας · ρητό
  `error { status, code }`. Τα `useJournalEntries` / `useBankTransactions` / `useFixedAssets` / νέο `useInvoices` είναι
  λεπτά περιτυλίγματα. UI: `components/shared/PagedListSection.tsx` (φόρτωση → σφάλμα → κενό → γραμμές) +
  `PagedListFooter.tsx` (`pagedListErrorKey`: κωδικός → i18n). Η συμφωνία στέλνει το φίλτρο κατάστασης στον διακομιστή.
- `hasJournalEntriesInCategory` — ερώτημα ύπαρξης (μόνο ισότητες ⇒ συγχώνευση μονοπεδιακών δεικτών), χωρίς fallback.
- `CustomerIncomeRow.customerName: string | null` — `null` = χωρίς πελάτη· η ετικέτα στην απόδοση (`reports.noCustomer`).
- +6 δείκτες (τιμολόγια ×4, τράπεζα ×1, πάγια ×1) — deploy **πριν** το push.

**Φύλακες (Φάση 3β):** `lib/__tests__/admin-keyset-page.test.ts` (όλες οι σελίδες = όλες οι εγγραφές για 6 μεγέθη,
με ισοπαλία στο όριο · `hasNext` μετρημένο · ξένος / χαλασμένος δρομέας) · `accounting-list-index.test.ts` (κάθε
δηλωμένος συνδυασμός ⇒ δείκτης, εκτελώντας τον πραγματικό `buildListQuery`· κανένα νεκρό φίλτρο) ·
`accounting-repo-list.test.ts` (αρνήσεις πριν από τη βάση · σφάλμα ≠ κενό) · `hooks/__tests__/useCursorPagedList.test.tsx`
(αγώνας φίλτρων · διπλό «περισσότερα» · σφάλμα ρητό · κανένας βρόχος). Η άγκυρα συνόρου απέκτησε `listFixedAssets`·
το `categories/[id]` **βγήκε**.

**⚠️ Γνωστά κενά, δηλωμένα (θέλουν απόφαση — αλλάζουν νούμερα):**
- ~~`depreciation-engine.bookDepreciations` υπολογίζει από τη σελίδα ενεργών παγίων (50)~~ — **έκλεισε στη Φάση 4**.
- Οι **κάρτες σύνοψης** των σελίδων (σύνολα εσόδων/εξόδων, ανεξόφλητο υπόλοιπο, αξία παγίων…) και το
  `AccountingDashboard` αθροίζουν **τις γραμμές που έχουν φορτωθεί**, όχι το σύνολο του φίλτρου. Πρακτική Xero /
  QuickBooks: σύνοψη από άθροισμα στον διακομιστή, ανεξάρτητη από τη σελίδα.
- `CreateAPYCertificateDialog` διαβάζει `data.invoices` (πεδίο που δεν υπάρχει) και στέλνει `vatNumber` (φίλτρο που δεν
  υπάρχει) ⇒ «κανένα επιλέξιμο τιμολόγιο». Μετά τη Φάση 3β η διαδρομή απαντά 400 αντί για «όλα».

**Φάση 4 (2026-10-15) — αποσβέσεις χρήσης.** Το κενό της 3β ήταν το μικρότερο από όσα βρέθηκαν:

| Λάθος | Αποτέλεσμα |
|---|---|
| `bookDepreciations` ← `listFixedAssets({ status: 'active' })` = σελίδα 50 | με >50 πάγια αποσβένονταν μόνο τα 50 νεότερα |
| φίλτρο `active` | πάγιο εκποιημένο μέσα στη χρήση: **0 €** αντί για τους μήνες ως την εκποίηση |
| υπόλοιπο αρχής = το μεταβλητό `accumulatedDepreciation`· εγγραφή με **τυχαίο** id + `accumulated += …` | 2η εκτέλεση = **διπλή** απόσβεση· παλιά χρήση μετά από νεότερη = λάθος ποσά· πάγιο καταχωρημένο αργά = απόσβεση σαν καινούργιο |
| εγγραφή και ενημέρωση παγίου = δύο ανεξάρτητες εγγραφές | σφάλμα ανάμεσα ⇒ μισή καταχώριση |
| συντελεστές **μόνο** στη φόρμα· το `POST /assets` αποθήκευε τον συντελεστή του πελάτη, χωρίς έλεγχο κατηγορίας/ημερομηνιών | ο πελάτης όριζε το φορολογικό ποσοστό |
| μέτρηση μηνών από τον μήνα έναρξης | +1 μήνας στην πρώτη χρήση — ο ΚΦΕ αρ.24 παρ.6 λέει «από τον **επόμενο** μήνα» |

Κανένα ποσό δεν είχε καταχωρηθεί: το `runYearEndDepreciation` **δεν έχει καλούντα** (ούτε route ούτε cron).

**Αποφάσεις (Giorgio 2026-10-15: «όπως οι μεγάλοι» — SAP AFAB / Xero «run depreciation»):**
- **Ο πίνακας αποσβέσεων παράγεται από τα στοιχεία του παγίου** (`engines/depreciation-schedule.ts`, καθαρό SSoT): ίδιο
  πάγιο + ίδια χρήση = ίδιο ποσό, σε όποια σειρά κι όσες φορές. Τα `accumulatedDepreciation` / `netBookValue` του
  παγίου είναι πλέον **προβολή** του κλεισίματος της νεότερης καταχωρημένης χρήσης (`lastDepreciatedFiscalYear`).
- **Έλεγχος περιόδου δηλωμένος** (SAP period control): `DEPRECIATION_PERIOD_CONTROL` = έναρξη τον επόμενο μήνα ·
  ο μήνας εκποίησης μετρά. Συντελεστές: `ASSET_DEPRECIATION_RATES` (**ίδιες τιμές**) στο `config/depreciation-config.ts`·
  τον συντελεστή του νέου παγίου τον αποφασίζει ο διακομιστής (`createFixedAsset`).
- **Πλήρης σάρωση**: `collectFixedAssets({ scope: { kind: 'depreciationYear', fiscalYear } })`
  (`repository/accounting-repo-fixed-asset-ledger.ts`) = `depreciationStartDate < 1/1 της επόμενης`, **κάθε**
  κατάσταση· ποιο έχει απόσβεση το λέει ο πίνακας. `inactive` εκτός (ΠΟΛ 1073/2015 — δεν κρατάμε διαστήματα αδράνειας).
- **ΕΝΑΣ γραφέας, ατομικός, ιδεμπότητος**: `postDepreciation` (`repository/accounting-repo-depreciation.ts`) — id
  `generateDeterministicDepreciationRecordId(μισθωτής, πάγιο, χρήση)` (ο τυχαίος `generateDepreciationId`
  καταργήθηκε)· σε **μία** συναλλαγή: ανάγνωση εγγραφής + παγίου (έλεγχος μισθωτή), `compute` πάνω στο **φρέσκο**
  πάγιο, `create` της εγγραφής (ποτέ `set`), προβολή μόνο για χρήση ≥ της νεότερης, ίχνος `DEPRECIATION_POSTED`
  (`fixed_asset`) από τον audited wrapper. Υπάρχει ήδη ⇒ `already_posted`, καμία εγγραφή.
- **Εκτέλεση**: μόνο για χρήση που **έληξε** (`DepreciationRunError('FISCAL_YEAR_NOT_ENDED')`, πριν από κάθε ανάγνωση) ·
  συναλλαγές σε ομάδες των 20 · διακοπή ⇒ η επανεκτέλεση ολοκληρώνει · `DepreciationRunResult { posted, alreadyPosted,
  totalDepreciation }`. Η πρόβλεψη (`forecastDepreciations`) διαβάζει τον **ίδιο** πίνακα.
- +1 δείκτης `accounting_fixed_assets (companyId ↑, depreciationStartDate ↑)` — deploy **πριν** το push.

**Φύλακες (Φάση 4):** `depreciation-schedule.test.ts` (νούμερα με το χέρι: επόμενος μήνας, εκποίηση, αργή καταχώριση,
πλαφόν, Σ χρήσεων = αποσβέσιμη αξία στο λεπτό, άκυρα = σφάλμα) · `depreciation-run.test.ts` (πραγματικό audited
repository σε verified fake: 120 πάγια, επανεκτέλεση = 0 νέα, εκποιημένο/inactive/μελλοντικό/ξένο, αντίστροφη σειρά,
διακοπή + συνέχιση, ανταγωνιστής ανάμεσα σε ανάγνωση και commit, σφάλμα ⇒ καμία εγγραφή) ·
`depreciation-engine.test.ts` · `accounting-repo-fixed-asset-ledger.test.ts` (>1 παρτίδα, όρια, μισθωτής, σφάλμα ≠ κενό,
όριο, συντελεστής διακομιστή) · `fixed-asset-ledger-index.test.ts` (ισοτιμία δεικτών) · `adr603-batch.route.test.ts`
(αρνήσεις εισόδου) · χρυσό id στο `enterprise-id.service.test.ts`. Μεταλλάξεις 3/3 (χωρίς έλεγχο ύπαρξης · χωρίς φραγή
προβολής · μήνας έναρξης μετρά) ⇒ κόκκινο. Το `depreciation-engine` **βγήκε** από το κλειστό σύνολο της άγκυρας συνόρου.

**⚠️ Ανοιχτά της Φάσης 4:** ~~καλών της εκτέλεσης~~ · ~~καταχώριση στο Βιβλίο Ε-Ε~~ — **έκλεισαν στη Φάση 5**· τα υπόλοιπα
πέρασαν στα «Ανοιχτά» της Φάσης 5.

**Φάση 5 (2026-10-15) — η εκτέλεση ΤΡΕΧΕΙ και ΦΤΑΝΕΙ στα έξοδα.** Μετά τη Φάση 4 η εκτέλεση ήταν σωστή αλλά νεκρή:

| Λάθος | Αποτέλεσμα |
|---|---|
| `runYearEndDepreciation` χωρίς κανέναν καλούντα (route / cron / UI) | καμία απόσβεση δεν καταχωρούνταν ποτέ |
| `DepreciationRecord.journalEntryId` πάντα `null` — καμία εγγραφή Ε-Ε | φόρος / P&L / Ε3 (`loadLedger`) δεν έβλεπαν αποσβέσεις ⇒ φορολογητέο **υψηλότερο** από το σωστό |
| το ίχνος `DEPRECIATION_POSTED` γραφόταν από τον **audited wrapper**, που τον χρησιμοποιεί **μόνο** το `setup` | κάθε route (`createAccountingServices` = ακατέργαστο repository) θα καταχώριζε **χωρίς ίχνος** |
| «ΜΙΑ φορά ανά (πάγιο, χρήση)», χωρίς διόρθωση | λάθος κόστος / ημερομηνία μετά την καταχώριση = **αδιόρθωτο** για πάντα |
| `PATCH` / `DELETE /journal/[id]` χωρίς έλεγχο προέλευσης · `POST /journal` `passthrough` με κατηγορία `depreciation` | σβήσιμο της εγγραφής = χαμένο έξοδο που η επανεκτέλεση βρίσκει «ήδη καταχωρημένο» · χειροκίνητη απόσβεση + εκτέλεση = **διπλό** έξοδο |

**Αποφάσεις (Giorgio 2026-10-15: «όπως οι μεγάλοι», εγκρίθηκε το σχέδιο και ότι οι αποσβέσεις μπαίνουν στα έξοδα):**
- **Σύγκλιση, όχι «γράψε μία φορά»** — SAP AFAB: test run → update run → **repeat run** (περνά ΜΟΝΟ τη διαφορά· η παλιά
  εγγραφή δεν αλλάζει)· Xero: **rollback** από τη νεότερη χρήση. Και τα δύο είναι η ΙΔΙΑ πράξη: `book` = «καταχωρημένο →
  σωστό», `reverse` = «καταχωρημένο → 0». Η ΑΠΟΦΑΣΗ ζει στο καθαρό `engines/depreciation-booking.ts`
  (`decideDepreciation`, `assetProjectionAt`, `depreciationJournalLineFor`, `postingPeriodBlocker`)· ο ΕΝΑΣ γραφέας
  (`postDepreciation`) μόνο διαβάζει και γράφει.
- **Εγγραφή Ε-Ε**: έξοδο `depreciation` **31/12** της χρήσης (Δ' τρίμηνο, περίοδος 12), **μία ανά πάγιο** (ADR-ACC-007 §12
  #2), ΦΠΑ 0 / μη εκπιπτόμενος, `paymentMethod: 'non_cash'` (νέο, μόνο από το σύστημα), myDATA / Ε3 από το SSoT κατηγοριών,
  περιγραφή = όνομα παγίου (δεδομένο, όχι κείμενο κώδικα), `source: { kind: 'depreciation', depreciationRecordId, assetId,
  fiscalYear, revision }`. Id **ντετερμινιστικό** `generateDeterministicDepreciationJournalEntryId(εγγραφή, αναθεώρηση)` +
  `create` ⇒ δεύτερη εκτέλεση της ίδιας αναθεώρησης = σύγκρουση, ποτέ διπλό έξοδο.
- **Ατομικότητα**: εγγραφή απόσβεσης + εγγραφή Ε-Ε + προβολή παγίου + ίχνος (γεγονός παγίου **και** `JOURNAL_CREATED`)
  σε **μία** συναλλαγή. `DepreciationRecord` += `revision`, `journalEntryIds[]` (άθροισμα στο βιβλίο = `annualDepreciation`).
  `FixedAsset` += `depreciatedFiscalYears[]` (η αναίρεση ξέρει σε ποια χρήση γυρίζει η προβολή, χωρίς ερώτημα).
- **Αναίρεση**: αντιλογιστική εγγραφή (αρνητικό ποσό, storno — η αρχική δεν σβήνεται), μόνο για τη **νεότερη**
  καταχωρημένη χρήση του παγίου (αλλιώς `refused: LATER_YEAR_POSTED`)· η προβολή γυρίζει στο κλείσιμο της προηγούμενης.
- **Κλείδωμα χρήσης**: η περίοδος `YYYY-12` πρέπει να είναι `OPEN` — προέλεγχος στη μηχανή **και** ξανά μέσα στη
  συναλλαγή (`DepreciationPeriodClosedError`), ώστε κλείσιμο ΚΑΤΑ τη διάρκεια της εκτέλεσης να μη γράψει τίποτα.
  Καταχώριση μόνο για χρήση που **έληξε**· προεπισκόπηση **πάντα**.
- **Το ίχνος το γράφει ο γραφέας**, πάντα (`services/audit/depreciation-audit.ts`: `DEPRECIATION_POSTED` /
  `DEPRECIATION_ADJUSTED` / `DEPRECIATION_REVERSED` + `JOURNAL_CREATED`)· ο audited wrapper απλώς περνά την κλήση.
- **Routes**: `GET /api/accounting/assets/depreciation-run?fiscalYear=` (προεπισκόπηση, standard) · `POST …/depreciation-run`
  και `POST …/depreciation-run/reversal` (`{ fiscalYear }` strict, **sensitive**, `requiredGlobalRoles: ADMINISTRATIVE_ROLES`
  — Xero: μόνο Adviser). `Idempotency-Key` από το `withAuth` (CHECK 3.92) **πάνω** από την ιδεμπότητα των δεδομένων.
  Αρνήσεις ⇒ 409 `FISCAL_YEAR_NOT_ENDED` / `PERIOD_NOT_FOUND` / `PERIOD_NOT_OPEN`, 422 `INVALID_DEPRECIATION_TERMS`.
- **Φρουρός Βιβλίου Ε-Ε** (`services/journal/journal-subsystem-ownership.ts`, SAP reconciliation accounts): εγγραφή με
  `source` ή κατηγορία `depreciation` ⇒ `PATCH`/`DELETE` 403 `JOURNAL_ENTRY_SUBSYSTEM_OWNED`· χειροκίνητο `POST` 422
  `JOURNAL_CATEGORY_SUBSYSTEM_OWNED` (μετρημένο: 0 τέτοιες εγγραφές στη βάση).
- **UI**: «Αποσβέσεις χρήσης» στη σελίδα παγίων (`DepreciationRunDialog` + `DepreciationPreviewTable` +
  `useDepreciationRun`): χρήση → προεπισκόπηση (σωστό / καταχωρημένο / διαφορά) → επιβεβαίωση → αποτέλεσμα· αναίρεση με
  επιβεβαίωση. Καμία αριθμητική στον πελάτη.
- **Προεπισκόπηση χωρίς δείκτη**: `readDepreciationRecords` διαβάζει με **ταυτότητα** (`getAll` ντετερμινιστικών id, παρτίδες
  των 100) — κανένα ερώτημα, κανένας νέος δείκτης.

**Τι αλλάζει στα νούμερα:** τα έξοδα της χρήσης αυξάνονται κατά τις αποσβέσεις ⇒ καθαρό / φορολογητέο εισόδημα μειώνεται ⇒
φόρος −(απόσβεση × οριακός συντελεστής). ΦΠΑ πληρωτέος: **καμία** αλλαγή (ΦΠΑ 0· εμφανίζεται μόνο ως καθαρό στη στήλη 0%
των εισροών, όπως ΕΦΚΑ / τέλος επιτηδεύματος). Ταμειακή ροή: καμία (η κατηγορία εξαιρείται ήδη). Συντελεστές / κανόνες
φόρου: **αμετάβλητοι**. Μετρημένο 2026-10-15: 0 πάγια, 0 εγγραφές αποσβέσεων, 0 περίοδοι στη βάση ⇒ κανένα **υπάρχον** νούμερο
δεν μετακινείται.

**Φύλακες (Φάση 5):** `depreciation-booking.test.ts` (Δ1–Δ6: πρώτη καταχώριση, ιδεμπότητα, repeat run ±, rollback, προβολή,
κανόνας περιόδου) · `depreciation-run.test.ts` (+Ε7 βιβλίο / `loadLedger`, Ε8 repeat run, Ε9 rollback + ξανά-καταχώριση ≠
διπλό, Ε10 περίοδος κλειστή και κλείσιμο ΚΑΤΑ την εκτέλεση, Ε11 ίχνος χωρίς wrapper / όχι διπλό) · `depreciation-engine.test.ts`
(ορχήστρωση, αρνήσεις πριν από κάθε ανάγνωση, προεπισκόπηση) · `depreciation-run.route.test.ts` (ρόλος, σώμα, κωδικοί,
φρουροί Ε-Ε) · `useDepreciationRun.test.tsx` · χρυσό id στο `enterprise-id.service.test.ts`. **Μεταλλάξεις 8/8 κόκκινες**
(χωρίς εγγραφή Ε-Ε · αγνοεί το καταχωρημένο · rollback χωρίς φραγή νεότερης · γραφέας χωρίς έλεγχο περιόδου · φρουρός Ε-Ε
ανοιχτός · id χωρίς αναθεώρηση · ίχνος εκτός γραφέα · σφάλμα πράξης σβήνεται από την ανανέωση).

**⚠️ Ανοιχτά (μετά τη Φάση 5):**
- **Πρόβλεψη φόρου τρέχουσας χρήσης** (`estimateTax`) χωρίς προγραμματισμένες αποσβέσεις ως την εκτέλεση ⇒ πρόβλεψη υψηλότερη
  από τον τελικό φόρο. Οι μεγάλοι διαφωνούν (SAP προβλέπει, QuickBooks όχι) — **απόφαση Giorgio** (αλλάζει νούμερο φόρου).
- ~~**Περίοδοι χωρίς μισθωτή**~~ — **έκλεισε στη Φάση 6** (παρακάτω).
- Ροή εκποίησης · διαστήματα αδράνειας · `getDepreciationRecords` (χωρίς φίλτρο μισθωτή, fallback `[]`, χωρίς καλούντα).

**Φάση 6 (2026-10-15) — λογιστικές περίοδοι ΑΝΑ ΜΙΣΘΩΤΗ.** Το κενό ήταν μεγαλύτερο από όσο έγραφε η Φάση 5. Μετρημένο στον
κώδικα (0 περίοδοι στη βάση ⇒ μετάπτωση κενή):

| # | Λάθος | Συνέπεια |
|---|---|---|
| 1 | id εγγράφου = `YYYY-MM`, **χωρίς** `companyId` στο έγγραφο | κλείσιμο / κλείδωμα ενός μισθωτή ίσχυε για **όλους** (τιμολόγια, Ε-Ε, τράπεζα, αποσβέσεις) |
| 2 | `getFiscalPeriod` χωρίς έλεγχο μισθωτή | ο μισθωτής Β διάβαζε / έκλεινε την περίοδο του Α |
| 3 | `listFiscalPeriods` φίλτραρε `companyId` σε έγγραφα **χωρίς** `companyId` (και χωρίς δείκτη) | λίστα **πάντα κενή** ⇒ ο έλεγχος «υπάρχει ήδη χρήση;» δεν έπιανε ποτέ |
| 4 | `createFiscalPeriods` = `batch.set` | δεύτερο `POST` της ίδιας χρήσης ξανάγραφε **κλειδωμένες** περιόδους ως `OPEN` |
| 5 | μετάβαση = ανάγνωση **έξω** από συναλλαγή + τυφλό `update`· ίχνος **μετά** και μόνο από τον wrapper (τα routes δεν τον χρησιμοποιούν) | κλείδωμα + ξανάνοιγμα ταυτόχρονα ⇒ ξεκλείδωτη κλειδωμένη· μετάβαση **χωρίς** ίχνος |
| 6 | κανόνες: διαχειριστής έγραφε από τον browser κάθε μετάβαση (και LOCKED → OPEN)· το `create` δεν έδενε το docId με τον μισθωτή | παράκαμψη της μηχανής καταστάσεων και του ίχνους |
| 7 | routes `POST` / `PATCH` χωρίς ρόλο | κάθε συνδεδεμένος κλείδωνε / ξανάνοιγε περιόδους |
| 8 | `getPeriodForDate` με `new Date(dateStr).getMonth()` | ζώνη διακομιστή: `…T23:30Z` στις 30/11 = Δεκέμβριος στην Αθήνα, Νοέμβριος στον διακομιστή· `2026-13-01` ⇒ περίοδος κλεισίματος |

**Αποφάσεις (σαφής πρακτική — SAP OB52 posting periods ανά company code · Xero / QuickBooks lock date ανά οργανισμό, μόνο
Adviser / admin):**
- **Κλειδί ≠ διεύθυνση.** `periodId` μένει το επιχειρηματικό κλειδί `YYYY-MM` (`01–12`, `13` = κλείσιμο) **μέσα** στον μισθωτή
  — το βλέπουν API (`/fiscal-periods/2026-12`) και ίχνος. Διεύθυνση εγγράφου = `generateDeterministicFiscalPeriodId(companyId,
  κλειδί)` (`fp_`, χρυσό id, `DETERMINISTIC_ONLY`· ο τυχαίος `generateFiscalPeriodId`, χωρίς καλούντα, **καταργήθηκε**).
  `FiscalPeriod.companyId` **υποχρεωτικό**· το γράφει **μόνο** ο γραφέας από το `TenantContext` (`FiscalPeriodDraft` = χωρίς).
- **SSoT κλειδιού**: `services/fiscal-period-keys.ts` (`fiscalPeriodKey`, `fiscalPeriodKeysOf`, `fiscalPeriodKeyForDate`) —
  ήταν γραμμένο σε τρία σημεία. Ημέρα εγγραφής: `accountingDayOf` (`utils/accounting-day.ts`): σκέτη ημέρα αυτούσια
  (επικυρωμένη ημερολογιακά), στιγμή με ώρα = ημέρα **Αθήνας**.
- **ΕΝΑΣ γραφέας**: `repository/accounting-repo-fiscal-periods.ts` (έφυγε από το `accounting-repo-balances.ts`):
  - `getFiscalPeriod` = διεύθυνση του μισθωτή + `ownedOrNull` (δεύτερη ζώνη: ξένο / κενό / απόν `companyId` = ανύπαρκτο)·
  - `listFiscalPeriods` = `getAll` των 13 γνωστών διευθύνσεων — **κανένα ερώτημα, κανένας δείκτης** (CHECK 3.91: −1 σημείο
    στη baseline)· σφάλμα = σφάλμα, ποτέ `[]`·
  - `createFiscalPeriods(fiscalYear, drafts)` = συναλλαγή: έστω **μία** υπάρχουσα ⇒ `FiscalYearExistsError`, αλλιώς `create`
    όλων — ποτέ αντικατάσταση·
  - `transitionFiscalPeriod(periodId, { action, userId, reason })` **αντικαθιστά** το `updateFiscalPeriod`: η απόφαση
    (`services/fiscal-period-transitions.ts`, ο **ένας** πίνακας OPEN→CLOSED · CLOSED→LOCKED · CLOSED→OPEN) τρέχει **μέσα**
    στη συναλλαγή πάνω στη φρέσκια περίοδο· εγγραφή + ίχνος `PERIOD_CLOSED` / `PERIOD_LOCKED` / `PERIOD_REOPENED`
    (`metadata: { from, to, reason }`) στην **ίδια**. Ο audited wrapper απλώς περνά την κλήση (όπως το `postDepreciation`).
    `closePeriod` / `lockPeriod` / `reopenPeriod` **καταργήθηκαν** (το route καλεί τον γραφέα)· ο wrapper έχασε το
    `periodStatusToEventType`.
- **Σφάλματα με κωδικό** (`api/accounting/_shared/fiscal-period-errors.ts`): 404 `FISCAL_PERIOD_NOT_FOUND` (ανύπαρκτη **ή** ξένη —
  ίδια απάντηση) · 409 `FISCAL_PERIOD_INVALID_TRANSITION` · 409 `FISCAL_YEAR_EXISTS`. Πριν: σκέτο `Error` ⇒ 500.
- **Ρόλος**: `POST /fiscal-periods` και `PATCH /fiscal-periods/[periodId]` ⇒ `requiredGlobalRoles: ADMINISTRATIVE_ROLES` (Xero:
  lock dates μόνο Adviser). Ανάγνωση: κάθε συνδεδεμένος του μισθωτή. Όρια έτους δημιουργίας από το SSoT `fiscal-year-param`
  (2000–2100· ήταν 2020–2100 γραμμένο τοπικά).
- **Κανόνες Firestore**: `read` = `canReadAccounting(companyId)`· `create, update, delete` = `if false` (μόνο Admin SDK).
  Μήτρα `fiscalPeriodMatrix()` = `roleDualMatrix()` με **όλα** τα κελιά εγγραφής `server_only` (παράγονται από τη βάση, N.18).
- **Καλούντες αμετάβλητοι στην υπογραφή**: `validatePostingAllowed` / `getPeriodForDate` (τιμολόγια, Βιβλίο Ε-Ε, τράπεζα
  `bank/match`, αντιλογισμός `reversal-service`) παίρνουν τον μισθωτή από το repository ⇒ απομονώνονται **αυτόματα**.
- **Αποσβέσεις**: `depreciationPeriodIdFor` = `fiscalPeriodKey(χρήση, 12)`· ο γραφέας διαβάζει την περίοδο από
  `fiscalPeriodRef` + `ownedFiscalPeriodOf` μέσα στη συναλλαγή· `postingPeriodBlocker(period)` με **ένα** όρισμα (έφυγε η
  σημασιολογία «περίοδος χωρίς `companyId` = χωρίς έλεγχο»).

**Τι αλλάζει στα νούμερα:** **τίποτα** — αλλάζει **ποιος** κλειδώνει ποια περίοδο. Μετρημένο 2026-10-15: 0 περίοδοι στη βάση ⇒
καμία μετάπτωση, κανένας νέος δείκτης για deploy.

**Φύλακες (Φάση 6):** `fiscal-periods-tenant.test.ts` (Π1 δύο μισθωτές = δύο «2026-12» · Π2 κλείδωμα Α ≠ Β, ο Β δεν βλέπει /
κλείνει την περίοδο του Α · Π3 λίστα 13 με σειρά και ημερομηνίες · Π4 δεύτερη δημιουργία ⇒ άρνηση, η κλειδωμένη μένει, ούτε
μία νέα · Π5 ξένο / κενό / απόν `companyId` στη δική μου διεύθυνση · Π6 μεταβάσεις + ίχνος, άκυρες ⇒ τίποτα, κλείδωμα **κατά**
το ξανάνοιγμα ⇒ άρνηση · Π7 ημερομηνία ⇒ περίοδος, ζώνη Αθήνας, άκυρες) · `depreciation-run.test.ts` (+Ε12: κλειστή περίοδος
**άλλου** μισθωτή δεν μπλοκάρει· ξένο έγγραφο στη δική μου διεύθυνση = `PERIOD_NOT_FOUND`) · `adr603-batch.route.test.ts` (403
χωρίς διοικητικό ρόλο, 404/409 με κωδικό) · χρυσό id `fp_`. **Μεταλλάξεις 11/11 κόκκινες** (id χωρίς μισθωτή · χωρίς
`ownedOrNull` · δημιουργία χωρίς έλεγχο ύπαρξης · έγγραφο χωρίς `companyId` · μετάβαση χωρίς ίχνος · μετάβαση από κάθε
κατάσταση · ημέρα χωρίς επικύρωση · ημέρα UTC αντί Αθήνας · αποσβέσεις με καθολική διεύθυνση · `PATCH` / `POST` χωρίς ρόλο).

**⚠️ Ανοιχτά (μετά τη Φάση 6):**
- ~~Τα μηνύματα `reason` του `validatePostingAllowed` / ετικέτες μηνών του `createFiscalYear` σε ελληνικό κείμενο~~ — **έκλεισε
  στη Φάση 7** (παρακάτω).
- Η περίοδος 13 (κλείσιμο) δεν έχει ακόμη ρητή ανάθεση εγγραφής (`getPeriodForDate` δίνει πάντα 1–12, σωστά).
- Η σουίτα κανόνων (`accounting-fiscal-periods.rules.test.ts`) τρέχει μόνο στο CI (emulator) — **δεν** εκτελέστηκε τοπικά.

**Φάση 7 (2026-10-16) — η άρνηση καταχώρησης είναι ΚΩΔΙΚΟΣ, όχι πρόταση.** Ως τώρα το `validatePostingAllowed` επέστρεφε έτοιμη
ελληνική πρόταση με την ετικέτα μήνα που είχε **αποθηκεύσει** η περίοδος («Η περίοδος Μάρτιος 2026 είναι κλεισμένη…»), και τα
routes την έστελναν ωμή: Ε-Ε / τιμολόγια 422 `{ error: <ελληνικά> }`, τράπεζα 403 με δικό της κωδικό ξαναϋπολογισμένο από το
`periodStatus`. Μετρημένα **τρία λεξιλόγια** για την ίδια ερώτηση: κείμενο (Ε-Ε/τιμολόγια) · `PERIOD_CLOSED/LOCKED/NOT_FOUND`
(τράπεζα) · `PERIOD_NOT_FOUND/PERIOD_NOT_OPEN` (αποσβέσεις). 🔴 **Σφάλμα που βρέθηκε**: το ομαδικό ταίριασμα τράπεζας έστελνε
`PERIOD_CLOSED` και για περίοδο που **δεν υπάρχει** (ο τριαδικός τελεστής είχε μόνο δύο κλάδους).

Πρακτική Xero / QuickBooks / Stripe: σταθερός κωδικός από τον server, δομημένα στοιχεία, κείμενο **μόνο** στον πελάτη.
- **ΕΝΑ λεξιλόγιο**: `POSTING_PERIOD_DENIALS = PERIOD_NOT_FOUND | PERIOD_CLOSED | PERIOD_LOCKED` (`types/fiscal-period.ts`). Το
  `BANK_PERIOD_00x` του `bank-match-errors` δένεται σε αυτό με `satisfies` (όχι αντίγραφο)· το `DepreciationRunBlocker` =
  `FISCAL_YEAR_NOT_ENDED | PostingPeriodDenial` — το `PERIOD_NOT_OPEN` **καταργήθηκε** (η αναίρεση/καταχώριση λέει πλέον *ποιο*
  από τα δύο: κλεισμένη ⇒ ξανανοίγεται, κλειδωμένη ⇒ οριστικό — διαφορετική ενέργεια για τον άνθρωπο).
- **ΕΝΑΣ κανόνας**: `postingPeriodDenialOf(period)` (`fiscal-period-transitions.ts`, συνολικός `Record` ανά κατάσταση ⇒ νέα
  κατάσταση = σφάλμα τύπου). Τον καλούν `validatePostingAllowed`, ο προέλεγχος της μηχανής αποσβέσεων **και** ο γραφέας μέσα στη
  συναλλαγή (`postingPeriodBlocker` διαγράφηκε).
- **Αποτέλεσμα** = discriminated union: `{ allowed: true, periodId, periodStatus: 'OPEN' }` |
  `{ allowed: false, denial, postingDate, periodId, periodStatus, fiscalYear, periodNumber }` — κανένα `reason`.
- **HTTP**: `assertPostingAllowed` (`_shared/fiscal-period-errors.ts`) ⇒ `ApiError(409, <τεχνικό>, denial, details)`. **409, όχι
  422**: το αίτημα είναι σωστό, η **κατάσταση** της περιόδου το αρνείται — ίδια σύμβαση με μεταβάσεις (Φ6) και αποσβέσεις (Φ5).
  Η τράπεζα κρατά το RFC 9457 σχήμα της, με `code = denial` και `meta = postingDenialDetailsOf(…)`· 403 → 409 για τον ίδιο λόγο.
- **Πελάτης**: `utils/posting-period-denial.ts` — `postingPeriodDenialMessage(body, t)` ⇒ `accounting:fiscalPeriods.postingDenials.<κωδικός>`
  (el + en), ή `null` για να συνεχίσει ο καλών (πιστωτικό όριο κ.λπ.). Συνδεδεμένο σε `JournalEntryForm` και
  `invoice-submit-error` (που παίρνει πλέον δύο μεταφραστές: πολιτικής + λογιστικής).
- **Ετικέτα περιόδου**: παράγεται από `fiscalYear` + `periodNumber`, **δεν αποθηκεύεται**. Μήνας = `formatCalendarMonth` (CLDR,
  ονομαστική «Μάρτιος 2026» — ο απλός `{ month: 'long' }` δίνει γενική «Μαρτίου»)· η 13η = `fiscalPeriods.adjustmentPeriod`.
  Το πεδίο `FiscalPeriod.label` **αφαιρέθηκε** από τον τύπο και από τη γέννηση: ελέγχθηκε ότι τον διάβαζε **μόνο** το
  `validatePostingAllowed` (κανένας πελάτης του `GET /fiscal-periods`). Έγγραφα που τυχόν το έχουν το κρατούν ως άχρηστο πεδίο.

**Φύλακες (Φάση 7):** `fiscal-periods-tenant.test.ts` Π8 (OPEN/CLOSED/LOCKED/χωρίς χρήση ⇒ ακριβές αποτέλεσμα· καμία
αποθηκευμένη ετικέτα) · `adr603-batch2` (Ε-Ε: 409 + `errorCode` για **κάθε** κωδικό, καμία εγγραφή· τιμολόγιο: 409, κανένα
τιμολόγιο) · `adr603-batch3` (τράπεζα μονό: κάθε κωδικός · ομαδικό: `PERIOD_NOT_FOUND`, όχι `PERIOD_CLOSED`) ·
`depreciation-booking` Δ6 / `depreciation-engine` / `depreciation-run` Ε10 / `depreciation-run.route` / `useDepreciationRun`
(CLOSED ≠ LOCKED) · `posting-period-denial.test.ts` (κάθε κωδικός έχει el+en · CLDR ονομαστική · 13η · `null` για ξένους
κωδικούς). **Μεταλλάξεις 8/8 κόκκινες** (CLOSED→LOCKED · LOCKED→CLOSED · NOT_FOUND→CLOSED στον κανόνα · route με σταθερό
CLOSED · με σταθερό LOCKED · χωρίς details · τράπεζα μονό · τράπεζα ομαδικό).

**Παράπλευρο (CHECK 3.28):** οι δύο φόρμες είχαν **δίδυμο** πόδι (σφάλμα + Άκυρο + Υποβολή) — υιοθέτησαν το SSoT `FormActions`
και έγιναν σημασιολογικό `<form>`. ⚠️ Το `FormActions` υποβάλλει με Enter (ADR-598)· σε φόρμα που **καταχωρεί** παραστατικό αυτό
θα εξέδιδε τιμολόγιο με αύξοντα αριθμό από ένα Enter στην ποσότητα. Xero / QuickBooks δεν αποθηκεύουν με Enter στον editor ⇒
νέο `submitOnlyExplicitly` στο SSoT `form-keyboard.ts` (§3): Enter σε πεδίο = τίποτα, Ctrl/⌘+Enter = ρητή υποβολή
(`form-keyboard.test.tsx`).

**Τι αλλάζει στα νούμερα:** **τίποτα** — ίδιες αρνήσεις, ίδιες περίοδοι· αλλάζει μόνο **πώς** λέγονται.

**⚠️ Ανοιχτά (μετά τη Φάση 7):**
- Τα `label` του `getYearEndChecklist` (6 βήματα) είναι ακόμη ελληνικό κείμενο στον κώδικα (N.11) — ίδια θεραπεία (κλειδί ανά `step`).
- Τα υπόλοιπα `detail` του `bank/match` (`TRANSACTION_NOT_FOUND`, `ALREADY_MATCHED`, `VERSION_CONFLICT`, ποσό) είναι ελληνικά· ο
  πελάτης τράπεζας δεν υπάρχει ακόμη — όταν γραφτεί, μεταφράζει τον `code`, όχι το `detail`.
- Οι τύποι i18n (`src/types/i18n.ts`, CHECK 3.33) παράγονται **από το ευρετήριο**: `npm run generate:i18n-types:index` **μετά** το
  stage των locales, τη στιγμή του commit.

**Φάση 8 (2026-11-07) — καταχωρημένη εγγραφή διορθώνεται με ΑΝΤΙΛΟΓΙΣΜΟ, ποτέ με διαγραφή.** Η ζωντανή επαλήθευση της ΕΦΚΑ
(«γράψε 10 €, έλεγξε, αντιλόγισέ τα») **δεν μπορούσε να γίνει**: για χειροκίνητη εγγραφή **δεν υπήρχε αντιλογισμός** — ούτε
στην οθόνη ούτε στο API. Μετρημένο στον κώδικα:
- ο μόνος αντιλογισμός ήταν της ακύρωσης τιμολογίου (`reverseJournalEntryForCancelledInvoice`): `createJournalEntry` (τυχαίο id)
  **και μετά** `updateJournalEntry` — δύο ανεξάρτητες εγγραφές ⇒ σφάλμα ανάμεσα = storno χωρίς σήμανση στην αρχική, και η επανάληψη
  έγραφε **δεύτερο** storno· ημέρα **UTC** (`isoNow().split('T')`)· η περίοδος του storno δεν ελεγχόταν **ποτέ**·
- `DELETE /journal/[id]` **έσβηνε** κάθε χειροκίνητη εγγραφή και `PATCH` **ξανάγραφε ποσά/ημερομηνία/κατηγορία** — το βιβλίο έχανε
  το ίχνος του λάθους (η οθόνη δεν τα χρησιμοποιούσε, το API τα πρόσφερε)·
- `POST /journal` είναι `passthrough` ⇒ δεχόταν `isReversal: true` / `status` / `originalEntryId` από τον πελάτη: «αντιλογισμός»
  χωρίς αρχική, και αμετάβλητος για πάντα.

🏆 **Πρότυπο:** SAP FB08 (storno με αναφορά στο αρχικό + κωδικός λόγου · «κλειστή περίοδος ⇒ ημερομηνία σε ανοιχτή» · παραστατικά
άλλου υποσυστήματος αντιλογίζονται **μόνο** από εκεί: VF11 / MR8M / AA) · DATEV Generalumkehr (ίδιοι λογαριασμοί, αρνητικό
πρόσημο — τα σύνολα κινήσεων μένουν καθαρά) · GoBD / §146(4) AO (καμία διαγραφή, καμία αλλαγή ποσού — διόρθωση που φαίνεται ως
διόρθωση) · SAP FB02 (σε καταχωρημένο παραστατικό αλλάζει μόνο κείμενο). ⚠️ Ο ν. 4308/2014 (άρθρα 3, 6) **δεν** απαγορεύει ρητά τη
διαγραφή· το άρθρο 3 §2 ζητά παρακολούθηση **κάθε μεταβολής**. Η απαγόρευση εδώ είναι η πρακτική των μεγάλων + ο γερμανικός νόμος,
όχι ρητή ελληνική διάταξη — γραμμένο για να μην επικαλεστεί κανείς ανύπαρκτο άρθρο.

**Τι έγινε:**
- **ΕΝΑΣ γραφέας** `accounting-repo-journal-reversal.reverseJournalEntry` — μία συναλλαγή: storno (`create`) + σήμανση αρχικής
  `REVERSED` + ίχνος `JOURNAL_REVERSED` (αρχική) & `JOURNAL_CREATED` (storno) (`audit/journal-reversal-audit.ts`). Όλες οι αποφάσεις
  πάνω στα **φρέσκα** έγγραφα. Καλούντες: το βιβλίο **και** η ακύρωση τιμολογίου — δεύτερος δρόμος δεν υπάρχει.
- **Ιδεμπότητα από κατασκευής:** id storno = `generateDeterministicJournalReversalEntryId(αρχική)` (νέος κρίκος
  `enterprise-id-accounting-generators.ts`) ⇒ διπλό κλικ / επανάληψη / δύο ταυτόχρονα αιτήματα = σύγκρουση, ποτέ δεύτερο storno·
  ήδη αντιλογισμένη ⇒ `already_reversed` με **το ίδιο** storno· `REVERSED` χωρίς σύνδεσμο (παλιά δεδομένα) ⇒ επίσης αντιλογισμένη.
- **Πολιτική** (`journal/journal-reversal-policy.ts`, καθαρή, και για τον πελάτη): άρνηση `IS_REVERSAL` (όχι storno του storno) ·
  `SUBSYSTEM_OWNED` (αποσβέσεις) · `INVOICE_LINKED` (από το βιβλίο — η ακύρωση τιμολογίου **επιτρέπεται**) · `DOCUMENT_LINKED`
  (εγγραφή επιβεβαιωμένου παραστατικού εξόδου — ερώτημα `companyId` + `journalEntryId`, +1 δείκτης). Ημερομηνία: της αρχικής αν
  η περίοδός της είναι ανοιχτή, αλλιώς σήμερα (Αθήνα, `accountingToday`) με `crossPeriodReversal` / `originalPeriod` /
  `reversalPeriod`· καμία ανοιχτή ⇒ `JournalReversalPeriodError` ⇒ **η ίδια** απάντηση με κάθε καταχώρηση (Φ7: 409 + κωδικός +
  στοιχεία). Η ακύρωση τιμολογίου γράφει **σήμερα** (το πιστωτικό είναι σημερινό γεγονός) και ελέγχει τη σημερινή περίοδο **πριν**
  αλλάξει το τιμολόγιο.
- **Storno:** ίδια πεδία και περιγραφή, αντίθετα ποσά (χωρίς `-0`), λόγος δομημένος (`cancellationReasonCode` / `cancellationNotes` +
  νέο `reversalTrigger`) — όχι ελληνικό κείμενο μέσα στην περιγραφή.
- **API:** `POST /journal/[id]/reversal` (διοικητικός ρόλος, `sensitive`, λόγος από `JOURNAL_REVERSAL_REASON_CODES`, `OTHER` ⇒
  σημείωση υποχρεωτική) · **`DELETE /journal/[id]` αφαιρέθηκε** — και μαζί το `deleteJournalEntry` από interface / repository /
  wrapper: η διαγραφή είναι **δομικά** αδύνατη, όχι απαγορευμένη σε μία διαδρομή · `PATCH` = **μόνο** `description` / `notes`
  (`JOURNAL_EDITABLE_FIELDS`, zod `strict` ⇒ 400· ο τύπος `UpdateJournalEntryInput` δεν δέχεται ποσά) · `POST /journal` με πεδίο
  γενεαλογίας (`JOURNAL_LINEAGE_FIELDS`) ⇒ 422 `JOURNAL_LINEAGE_FIELDS_FORBIDDEN`.
- **Οθόνη:** στήλη «Ενέργειες» — κουμπί «Αντιλογισμός» όπου επιτρέπεται, «Από τιμολόγιο» / «Από αποσβέσεις» όπου όχι· σήματα
  «Αντιλογίστηκε» / «Αντιλογισμός» (κείμενο, όχι μόνο χρώμα). Ο διάλογος δείχνει **πριν** την επιβεβαίωση ποιο σύνολο μειώνεται
  (έσοδα / έξοδα / **ΕΦΚΑ** — με το ίδιο `isEfkaContribution` του φόρου) και τον κανόνα ημερομηνίας. 🧠 **Πέρα από SAP / DATEV:**
  «Αντιλογισμός και διόρθωση» — μετά το storno ανοίγει η φόρμα με τα στοιχεία της αρχικής για να περαστεί αμέσως η σωστή (εκεί
  είναι δύο χωριστές χειροκίνητες πράξεις). Αποτέλεσμα πάνω από το βιβλίο: ημερομηνία storno + σημείωση cross-period.

**Φύλακες (Φάση 8):** `journal-reversal.test.ts` (Α1 storno + σήμανση + ίχνος, σύνολα φόρου → 0 **και η ΕΦΚΑ** · Α2 ιδεμπότητα,
παλιό `REVERSED` · Α3 τέσσερις αρνήσεις + τιμολόγιο από την ακύρωσή του · Α4 ξένος μισθωτής · Α5 κλειστή αρχική ⇒ σήμερα + σήμανση,
καμία ανοιχτή ⇒ άρνηση χωρίς εγγραφή · Π καθαρή πολιτική) · `adr603-batch2` (DELETE δεν υπάρχει · PATCH ποσού/ημερομηνίας/
κατηγορίας/ΦΠΑ ⇒ 400 · PATCH κειμένου ⇒ 200 · POST με γενεαλογία ⇒ 422) · `depreciation-run.route` Ρ4 · `enterprise-id.service`
(χρυσό id `je_7db81e23-…`).

**Τι αλλάζει στα νούμερα:** **τίποτα** για όσα υπάρχουν· ένα storno μηδενίζει την αρχική **στην περίοδο του storno**.

**⚠️ Ανοιχτά (μετά τη Φάση 8):**
- **Συμφωνία τράπεζας:** ο δεσμός κίνησης ↔ εγγραφής ζει **μόνο** στην κίνηση (`matchedEntityId`, και στα N:M ως πίνακας
  `matchedEntities`) ⇒ από την εγγραφή δεν φαίνεται αν είναι συμφωνημένη. SAP / Xero αρνούνται αντιλογισμό συμψηφισμένου /
  reconciled στοιχείου πριν την αποσύνδεση. Θέλει **αντίστροφο δεσμό** που γράφει ο matching engine — όχι μισό φρουρό με ερώτημα που
  βλέπει μόνο το 1:1.
- **Αντιλογισμός από το παραστατικό εξόδου** (SAP MR8M): σήμερα `DOCUMENT_LINKED` ⇒ άρνηση. Το σωστό: storno της εγγραφής **και**
  επαναφορά του παραστατικού στην ίδια συναλλαγή, μαζί με τον επιμερισμό κόστους έργου (ADR-917).
- Η ακύρωση τιμολογίου (void / πιστωτικό + ενημέρωση τιμολογίου) **δεν** είναι ακόμη μία συναλλαγή· ο αντιλογισμός μέσα της είναι.

**Φάση 9 (2026-11-07) — η χρήση ΥΠΑΡΧΕΙ πριν τη χρειαστεί κανείς.** Η ζωντανή επαλήθευση της ΕΦΚΑ (Φ8) σταμάτησε στην
παραγωγή: η ΑΕ **δεν είχε χρήση 2026** ⇒ `PERIOD_NOT_FOUND` σε **κάθε** καταχώρηση (βιβλίο, τιμολόγια, ακύρωση, παραστατικά,
τράπεζα, αντιλογισμός). Χρήση γεννιόταν **μόνο** από `POST /fiscal-periods`, που **καμία οθόνη δεν καλούσε**· το μήνυμα
«Δημιουργήστε πρώτα τη χρήση» ζητούσε πράξη που ο χρήστης δεν μπορούσε να κάνει. Και το άνοιγμα χρήσης **δεν άφηνε ίχνος**.

Πρότυπο: **Xero / QuickBooks** — ο χρήστης δεν «δημιουργεί χρήση», οι περίοδοι απλώς υπάρχουν· **SAP OB52** — άνοιγμα /
κλείσιμο από διαχειριστή. Συνδυασμός: το σύστημα ανοίγει προληπτικά ό,τι είναι προφανές, ο διαχειριστής κρατά τα υπόλοιπα.

- **ΕΝΑΣ γραφέας, τρεις προελεύσεις:** το `createFiscalPeriods` έγινε `openFiscalYear(fiscalYear, drafts, { origin, ifExists })`
  — μία συναλλαγή: καμία περίοδος ⇒ `create` όλων **+ ίχνος `FISCAL_YEAR_OPENED`** (`metadata.origin` ∈ `setup` / `posting` /
  `manual`) · όλες υπάρχουν ⇒ `refuse` = `FiscalYearExistsError` (ρητή πράξη) ή `accept` = `'existing'` χωρίς εγγραφή (εξασφάλιση)
  · **μερική** (ή ξένο έγγραφο στη διεύθυνσή μου) ⇒ `FiscalYearIncompleteError` (409) — **ποτέ** σιωπηλή επισκευή.
  Ταυτόχρονες εξασφαλίσεις: η δεύτερη συναλλαγή ξανατρέχει, βλέπει όλες ⇒ `'existing'` (ντετερμινιστικές διευθύνσεις).
- **Παράθυρο αυτόματου ανοίγματος** (`services/fiscal-year-window.ts`, καθαρό): `[max(τρέχον − 1, έτος έναρξης εργασιών),
  τρέχον + 1]`, «τρέχον» = ημέρα **Αθήνας**. `−1`: παραστατικά Δεκεμβρίου τον Ιανουάριο · `+1`: ημερομηνίες επόμενου έτους στα
  τέλη Δεκεμβρίου · ποτέ πριν την έναρξη εργασιών. Εκτός (τυπογραφικό `2062`, μεταφορά ιστορικού) ⇒ μόνο ρητή πράξη.
- **Πρωτεύουσα διαδρομή (N.7.2 #1):** `PUT /api/accounting/setup` ⇒ `ensureFiscalYear(τρέχον, 'setup')` μετά την αποθήκευση·
  αποτυχία = γραμμή `error`, **δεν** ακυρώνει τη ρύθμιση.
- **Δίχτυ (N.7.2 #4):** `validatePostingAllowed` — καμία περίοδος ⇒ `openFiscalYearAutomaticallyFor` (μέσα στο παράθυρο) ⇒ νέος
  έλεγχος. Καλύπτει **όλα** τα σύνορα καταχώρησης χωρίς αλλαγή στους καλούντες. Ο αντιλογισμός (ο γραφέας ελέγχει μέσα στη
  συναλλαγή του) εξασφαλίζει τη χρήση του «σήμερα» **πριν** τη συναλλαγή.
- Κλεισμένη / κλειδωμένη χρήση **υπάρχει** ⇒ δεν αγγίζεται ποτέ· η άρνηση `PERIOD_CLOSED` / `PERIOD_LOCKED` μένει ως είχε.

**Φύλακες (Φάση 9):** `fiscal-year-window.test.ts` (όρια παραθύρου, έναρξη εργασιών) · `fiscal-periods-tenant.test.ts` Π9 (ίχνος
με προέλευση · δίχτυ μέσα / έξω από το παράθυρο · ιδεμπότητα χωρίς δεύτερο ίχνος · κλειδωμένη άθικτη · ανά μισθωτή · μερική ⇒
άρνηση χωρίς επισκευή)· Π6/Π8 προσαρμόστηκαν (ίχνος ανοίγματος · έτος εκτός παραθύρου) · `accounting-setup-route.test.ts` Χ1–Χ3.

**Φάση 9-Β (2026-11-07) — η διοικητική όψη (SAP OB52 / Xero «Lock dates»).** Ενότητα «Λογιστικές χρήσεις» στη «Ρύθμιση
Επιχείρησης» (`FiscalPeriodsSection` + `FiscalPeriodActionDialog` + `useFiscalPeriods`) πάνω στα **υπάρχοντα** endpoints
(`GET`/`POST /fiscal-periods`, `PATCH /fiscal-periods/[periodId]`) — κανένα νέο route:
- Οι 13 περίοδοι της επιλεγμένης χρήσης με κατάσταση· χρήση που δεν υπάρχει ⇒ «Άνοιγμα χρήσης {έτος}» (origin `manual`).
- Ενέργειες **μόνο** σε διαχειριστή (`useCapability('admin_access')`, ο ΕΝΑΣ κριτής ADR-801)· την απόφαση την παίρνει πάντα ο
  διακομιστής (`ADMINISTRATIVE_ROLES` + κατάσταση μέσα στη συναλλαγή).
- Ποια κουμπιά ⇒ `fiscalPeriodActionsFrom(status)`, παράγωγο του **ίδιου** πίνακα `TRANSITIONS` του γραφέα (ποτέ δεύτερος
  πίνακας στο UI)· LOCKED ⇒ κανένα.
- Επιβεβαίωση **μόνο** σε διάλογο της εφαρμογής (ποτέ `window.confirm`)· λόγος υποχρεωτικός στην επαναφορά (ο μόνος που
  αποθηκεύεται)· το κλείδωμα δηλώνεται ΟΡΙΣΤΙΚΟ.
- Μετά από πράξη — επιτυχή **ή** απορριφθείσα — η λίστα **ξαναδιαβάζεται** (όχι αισιόδοξη ενημέρωση: η κατάσταση περιόδου
  είναι λογιστικός φραγμός).
- Το `PERIOD_NOT_FOUND` (καταχώρηση + αποσβέσεις, el/en) οδηγεί πλέον στη «Ρύθμιση Επιχείρησης → Λογιστικές χρήσεις».
Φύλακας: `fiscal-period-actions.test.ts` (προσφορά = ό,τι δέχεται ο γραφέας, για κάθε κατάσταση).

**⚠️ Ανοιχτά (μετά τη Φάση 9):**
- Ο `FiscalYearPicker` δείχνει `[τρέχον−5, τρέχον]`· παλαιότερο έτος ανοίγει μόνο μέσω API.
- Το μοντέλο υποθέτει **ημερολογιακή** χρήση· το προφίλ έχει ήδη `fiscalYearEnd` (μήνας) που **δεν** διαβάζεται από τις
  περιόδους. Μη ημερολογιακή / πρώτη χρήση ≠ 12 μήνες θέλει έρευνα νόμου (ν.4308/2014) πριν από οποιαδήποτε αλλαγή.

### 2.2 Contact Provider (CRM Integration)

```typescript
/**
 * Αφαίρεση εξάρτησης από NestorApp CRM.
 * Σήμερα: Firestore contacts collection
 * Αύριο: Standalone contacts table ή εξωτερικό CRM
 */
interface IContactProvider {
  /** Αναζήτηση επαφής κατά όνομα */
  searchContacts(
    query: string,
    options?: ContactSearchOptions
  ): Promise<ContactResult[]>;

  /** Επαφή κατά ID */
  getContact(contactId: string): Promise<ContactResult | null>;

  /** Επαφή κατά ΑΦΜ */
  getContactByVat(vatNumber: string): Promise<ContactResult | null>;

  /** Λίστα όλων (paginated) */
  listContacts(
    filters?: ContactListFilters
  ): Promise<PaginatedResult<ContactResult>>;

  /** Δημιουργία νέας επαφής */
  createContact(input: CreateContactInput): Promise<ContactResult>;

  /** Ενημέρωση στοιχείων */
  updateContact(
    contactId: string,
    updates: UpdateContactInput
  ): Promise<ContactResult>;
}

/** Ελαχιστοποιημένο interface — μόνο ό,τι χρειάζεται η λογιστική */
interface ContactResult {
  id: string;
  displayName: string;
  companyName: string | null;
  vatNumber: string | null;
  taxOffice: string | null;        // ΔΟΥ
  profession: string | null;
  address: ContactAddress | null;
  email: string | null;
  phone: string | null;
  contactType: 'individual' | 'company';
}
```

### 2.3 Document Analyzer (AI Integration)

```typescript
/**
 * Αφαίρεση εξάρτησης από OpenAI.
 * Σήμερα: OpenAI gpt-4o / gpt-4o-mini
 * Αύριο: Claude, Gemini, local LLM, ή manual mode
 */
interface IDocumentAnalyzer {
  /** Αναγνώριση τύπου εγγράφου */
  classifyDocument(
    imageUrl: string
  ): Promise<DocumentClassification>;

  /** Εξαγωγή δεδομένων από παραστατικό */
  extractDocumentData(
    imageUrl: string,
    documentType: DocumentType
  ): Promise<ExtractedDocumentData>;

  /** Κατηγοριοποίηση δαπάνης */
  categorizeExpense(
    description: string,
    vendorName: string | null,
    amount: number
  ): Promise<ExpenseCategorization>;
}

interface DocumentClassification {
  type: DocumentType;
  confidence: number;           // 0-1
}

interface ExpenseCategorization {
  categoryId: string;           // e.g., 'supplies'
  confidence: number;
  suggestedE3Code: string;
  suggestedMyDataCode: string;
}
```

### 2.4 Auth Provider

```typescript
/**
 * Αφαίρεση εξάρτησης από Firebase Auth.
 * Σήμερα: Firebase Auth
 * Αύριο: NextAuth, Clerk, Supabase Auth, ή custom
 */
interface IAuthProvider {
  /** Τρέχων χρήστης */
  getCurrentUser(): AuthUser | null;

  /** Company ID του τρέχοντος χρήστη */
  getCurrentCompanyId(): string | null;

  /** Έλεγχος role */
  hasPermission(permission: AccountingPermission): boolean;

  /** Subscribe σε auth state changes */
  onAuthStateChanged(
    callback: (user: AuthUser | null) => void
  ): () => void;
}

interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

type AccountingPermission =
  | 'accounting:read'
  | 'accounting:write'
  | 'accounting:invoices:create'
  | 'accounting:invoices:void'
  | 'accounting:mydata:submit'
  | 'accounting:tax:calculate'
  | 'accounting:settings:manage'
  | 'accounting:admin';
```

### 2.5 Notification Provider

```typescript
/**
 * Αφαίρεση εξάρτησης από Telegram/Email channels.
 * Σήμερα: Telegram + Mailgun
 * Αύριο: Push notifications, SMS, in-app only
 */
interface INotificationProvider {
  /** Αποστολή ειδοποίησης */
  sendNotification(notification: AccountingNotification): Promise<void>;

  /** Μαζικές ειδοποιήσεις (reminders) */
  sendBatchNotifications(
    notifications: AccountingNotification[]
  ): Promise<BatchNotificationResult>;
}

interface AccountingNotification {
  type:
    | 'vat_deadline'
    | 'efka_payment_due'
    | 'tax_installment_due'
    | 'invoice_overdue'
    | 'mydata_submission_failed'
    | 'certificate_reminder';
  recipientId: string;
  title: string;
  body: string;
  priority: 'high' | 'medium' | 'low';
  channels: ('app' | 'telegram' | 'email')[];
  metadata: Record<string, string>;
}
```

### 2.6 File Storage Provider

```typescript
/**
 * Αφαίρεση εξάρτησης από Firebase Storage.
 * Σήμερα: Firebase Storage
 * Αύριο: S3, Cloudflare R2, local disk
 */
interface IFileStorageProvider {
  /** Upload αρχείου (τιμολόγιο PDF, expense photo) */
  uploadFile(params: FileUploadParams): Promise<FileUploadResult>;

  /** Download URL */
  getDownloadUrl(path: string): Promise<string>;

  /** Διαγραφή αρχείου */
  deleteFile(path: string): Promise<void>;

  /** Λίστα αρχείων */
  listFiles(
    prefix: string,
    options?: FileListOptions
  ): Promise<FileListResult>;
}

interface FileUploadParams {
  file: File | Buffer;
  path: string;                   // e.g., 'accounting/{companyId}/invoices/INV-2026-001.pdf'
  contentType: string;
  metadata?: Record<string, string>;
}
```

---

## 3. Dependency Injection

### 3.1 Accounting Context (Provider Pattern)

```typescript
interface AccountingProviders {
  repository: IAccountingRepository;
  contacts: IContactProvider;
  documentAnalyzer: IDocumentAnalyzer;
  auth: IAuthProvider;
  notifications: INotificationProvider;
  fileStorage: IFileStorageProvider;
}

/**
 * React Context — inject μία φορά στο root, χρήση παντού.
 */
const AccountingContext = createContext<AccountingProviders | null>(null);

function useAccounting(): AccountingProviders {
  const ctx = useContext(AccountingContext);
  if (!ctx) {
    throw new Error(
      'useAccounting must be used within AccountingProvider'
    );
  }
  return ctx;
}
```

### 3.2 NestorApp Adapter (Current Implementation)

```typescript
/**
 * Σημερινή υλοποίηση: NestorApp + Firebase
 */
const nestorProviders: AccountingProviders = {
  repository: new FirestoreAccountingRepository(db),
  contacts: new NestorContactProvider(db),
  documentAnalyzer: new OpenAIDocumentAnalyzer(openaiConfig),
  auth: new FirebaseAuthProvider(auth),
  notifications: new NestorNotificationProvider(telegramBot, mailgun),
  fileStorage: new FirebaseStorageProvider(storage),
};

function NestorAccountingApp() {
  return (
    <AccountingContext.Provider value={nestorProviders}>
      <AccountingRouter />
    </AccountingContext.Provider>
  );
}
```

### 3.3 Standalone Adapter (Future)

```typescript
/**
 * Μελλοντική υλοποίηση: Standalone + PostgreSQL
 */
const standaloneProviders: AccountingProviders = {
  repository: new PostgresAccountingRepository(pgPool),
  contacts: new PostgresContactProvider(pgPool),
  documentAnalyzer: new ClaudeDocumentAnalyzer(claudeConfig),
  auth: new NextAuthProvider(nextAuth),
  notifications: new EmailOnlyNotificationProvider(resend),
  fileStorage: new S3StorageProvider(s3Client),
};
```

---

## 4. Module Boundary Rules

### 4.1 Import Rules

```
ALLOWED (inside accounting subapp):
  ✅ import { useAccounting } from '@/subapps/accounting/providers'
  ✅ import { JournalEntry } from '@/subapps/accounting/types'
  ✅ import { calculateIncomeTax } from '@/subapps/accounting/services/tax-engine'
  ✅ import { Button } from '@/components/ui/button'   (shared UI kit)

FORBIDDEN (direct host dependencies):
  ❌ import { db } from '@/lib/firebase'
  ❌ import { collection, getDocs } from 'firebase/firestore'
  ❌ import { useAuth } from '@/hooks/useAuth'
  ❌ import { sendTelegramMessage } from '@/services/telegram'
```

### 4.2 Folder Structure

```
src/subapps/accounting/
├── docs/
│   └── adrs/                          ← ADR τεκμηρίωση
│
├── types/
│   ├── index.ts                       ← Re-exports
│   ├── journal.ts                     ← JournalEntry, Category, etc.
│   ├── invoice.ts                     ← Invoice, InvoiceLine, etc.
│   ├── tax.ts                         ← TaxResult, TaxBracket, etc.
│   ├── efka.ts                        ← EFKAPayment, EFKAConfig, etc.
│   ├── bank.ts                        ← BankTransaction, etc.
│   ├── assets.ts                      ← FixedAsset, DepreciationRecord
│   └── mydata.ts                      ← MyDataDocument, SubmissionResult
│
├── interfaces/
│   ├── index.ts                       ← Re-exports
│   ├── repository.ts                  ← IAccountingRepository
│   ├── contact-provider.ts            ← IContactProvider
│   ├── document-analyzer.ts           ← IDocumentAnalyzer
│   ├── auth-provider.ts               ← IAuthProvider
│   ├── notification-provider.ts       ← INotificationProvider
│   └── file-storage-provider.ts       ← IFileStorageProvider
│
├── providers/
│   ├── AccountingContext.tsx           ← React Context + useAccounting()
│   └── index.ts
│
├── adapters/
│   ├── nestor/                        ← NestorApp-specific implementations
│   │   ├── FirestoreAccountingRepository.ts
│   │   ├── NestorContactProvider.ts
│   │   ├── OpenAIDocumentAnalyzer.ts
│   │   ├── FirebaseAuthProvider.ts
│   │   ├── NestorNotificationProvider.ts
│   │   ├── FirebaseStorageProvider.ts
│   │   └── index.ts
│   │
│   └── standalone/                    ← Future standalone implementations
│       └── README.md                  ← Migration guide
│
├── config/
│   ├── account-categories.ts          ← Category definitions (ACC-001)
│   ├── vat-rates.ts                   ← VAT config (ACC-004)
│   ├── tax-scales.ts                  ← Tax brackets (ACC-009)
│   ├── efka-rates.ts                  ← EFKA config (ACC-006)
│   ├── depreciation-rates.ts          ← Asset rates (ACC-007)
│   └── mydata-mappings.ts             ← myDATA codes (ACC-003)
│
├── services/
│   ├── journal-service.ts             ← Business logic: entries
│   ├── invoice-service.ts             ← Business logic: invoicing
│   ├── vat-engine.ts                  ← VAT calculations
│   ├── tax-engine.ts                  ← Income tax calculations
│   ├── efka-service.ts                ← EFKA tracking
│   ├── depreciation-engine.ts         ← Asset depreciation
│   ├── bank-reconciliation-service.ts ← Bank matching
│   ├── mydata-service.ts              ← ΑΑΔΕ API
│   └── expense-tracker-service.ts     ← AI document processing
│
├── hooks/
│   ├── useJournalEntries.ts
│   ├── useInvoices.ts
│   ├── useVATSummary.ts
│   ├── useTaxEstimate.ts
│   ├── useEfkaPayments.ts
│   ├── useFixedAssets.ts
│   ├── useBankReconciliation.ts
│   └── useMyDataStatus.ts
│
├── components/
│   ├── journal/                       ← Βιβλίο Ε-Ε
│   ├── invoices/                      ← Τιμολόγηση
│   ├── expenses/                      ← Expense Tracker
│   ├── vat/                           ← ΦΠΑ Dashboard
│   ├── tax/                           ← Φόρος Εισοδήματος
│   ├── efka/                          ← ΕΦΚΑ Tracker
│   ├── assets/                        ← Πάγια
│   ├── bank/                          ← Τράπεζα
│   ├── reports/                       ← Αναφορές
│   └── shared/                        ← Shared components
│
├── pages/                             ← Route pages
│   ├── AccountingDashboard.tsx
│   ├── JournalPage.tsx
│   ├── InvoicesPage.tsx
│   └── ...
│
├── i18n/
│   ├── el.ts                          ← Ελληνικά
│   └── en.ts                          ← English (μελλοντικό)
│
└── index.ts                           ← Public API entry point
```

### 4.3 Public API (entry point)

```typescript
// src/subapps/accounting/index.ts

// Types — χρήσιμα εκτός subapp
export type {
  JournalEntry,
  Invoice,
  TaxResult,
  EFKAPayment,
  FixedAsset,
  BankTransaction,
} from './types';

// Interfaces — για custom adapters
export type {
  IAccountingRepository,
  IContactProvider,
  IDocumentAnalyzer,
  IAuthProvider,
  INotificationProvider,
  IFileStorageProvider,
  AccountingProviders,
} from './interfaces';

// Provider — για host app integration
export {
  AccountingProvider,
  useAccounting,
} from './providers';

// Config — reusable
export {
  ACCOUNT_CATEGORIES,
  VAT_RATES,
  TAX_SCALES,
  EFKA_RATES,
  DEPRECIATION_RATES,
} from './config';

// Root component
export { AccountingApp } from './AccountingApp';
```

---

## 5. Internationalization (i18n)

### 5.1 Self-contained Strategy

```typescript
/**
 * Η λογιστική εφαρμογή έχει τα ΔΙΚΑ ΤΗΣ i18n strings.
 * ΔΕΝ εξαρτάται από τα i18n του NestorApp.
 *
 * Phase 1: Μόνο ελληνικά (hardcoded)
 * Phase 2: i18n με namespace 'accounting'
 */
const accountingStrings = {
  el: {
    dashboard: {
      title: 'Λογιστικό',
      income: 'Έσοδα',
      expenses: 'Έξοδα',
      profit: 'Κέρδος',
      vat: 'ΦΠΑ',
      tax: 'Φόρος',
    },
    journal: {
      newEntry: 'Νέα Εγγραφή',
      date: 'Ημερομηνία',
      description: 'Περιγραφή',
      amount: 'Ποσό',
      category: 'Κατηγορία',
      vatRate: 'Συντελεστής ΦΠΑ',
      netAmount: 'Καθαρό Ποσό',
      taxableAmount: 'Φορολογητέο',
    },
    invoice: {
      create: 'Νέο Τιμολόγιο',
      series: 'Σειρά',
      number: 'Αριθμός',
      customer: 'Πελάτης',
      total: 'Σύνολο',
      status: 'Κατάσταση',
      draft: 'Πρόχειρο',
      issued: 'Εκδόθηκε',
      sent: 'Στάλθηκε',
      paid: 'Πληρώθηκε',
      voided: 'Ακυρωμένο',
    },
    // ... rest of strings
  },
};
```

### 5.2 Phase 1 Approach (MVP)

- Ελληνικά **hardcoded** σε components (const strings)
- Αφαίρεση εξάρτησης από `next-intl` ή `i18next`
- Εύκολη μετατροπή: Extract strings → i18n namespace

### 5.3 Phase 2 Approach (Internationalization)

```typescript
import { useAccountingTranslation } from '../i18n';

function JournalEntryForm() {
  const t = useAccountingTranslation();

  return (
    <form>
      <label>{t('journal.date')}</label>
      <label>{t('journal.description')}</label>
      <label>{t('journal.amount')}</label>
    </form>
  );
}
```

---

## 6. UI Kit Abstraction

### 6.1 Shared UI Components

Η λογιστική εφαρμογή χρησιμοποιεί τα **NestorApp UI components** (Shadcn/Radix), αλλά μέσω re-exports:

```typescript
// src/subapps/accounting/components/shared/ui.ts

/**
 * Re-export UI components.
 * Αν αποσπαστεί η εφαρμογή, αλλάζει ΜΟΝΟ αυτό το αρχείο.
 */
export { Button } from '@/components/ui/button';
export { Input } from '@/components/ui/input';
export { Label } from '@/components/ui/label';
export { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
export {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
export {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
export {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
export { Badge } from '@/components/ui/badge';
export { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
```

### 6.2 Χρήση

```typescript
// Inside accounting components:
import { Button, Card, Table } from '../shared/ui';
// NOT:
// import { Button } from '@/components/ui/button';  ← ❌ direct dependency
```

### 6.3 Migration Impact

Αν αποσπαστεί η εφαρμογή, **αλλάζει μόνο 1 αρχείο** (`shared/ui.ts`):

```typescript
// Standalone version:
export { Button } from './standalone-ui/button';
export { Input } from './standalone-ui/input';
// ...
```

---

## 7. Configuration Portability

### 7.1 Company Configuration

```typescript
/**
 * Εξάρτηση: Company settings.
 * Σήμερα: Firestore settings collection
 * Standalone: Local config ή DB table
 */
interface ICompanyConfigProvider {
  /** Στοιχεία εταιρείας */
  getCompanyInfo(): Promise<CompanyInfo>;

  /** Invoicing settings */
  getInvoicingSettings(): Promise<InvoicingSettings>;

  /** ΕΦΚΑ settings */
  getEfkaConfig(): Promise<EFKAUserConfig>;

  /** Bank accounts */
  getBankAccounts(): Promise<BankAccount[]>;

  /** myDATA credentials */
  getMyDataCredentials(): Promise<MyDataCredentials>;
}

interface CompanyInfo {
  name: string;
  vatNumber: string;
  taxOffice: string;           // ΔΟΥ
  profession: string;
  kadCodes: KADCode[];
  address: CompanyAddress;
  phone: string;
  mobile: string;
  email: string;
}
```

### 7.2 Environment Variables

```
# === ACCOUNTING-SPECIFIC ENV VARS ===

# myDATA API (ACC-003)
AADE_MYDATA_USER_ID=
AADE_MYDATA_SUBSCRIPTION_KEY=
AADE_MYDATA_ENV=production  # production | sandbox

# AI Document Processing (ACC-005)
AI_EXPENSE_PROVIDER=openai    # openai | claude | manual
OPENAI_API_KEY=               # (shared with NestorApp)
OPENAI_VISION_MODEL=gpt-4o

# Bank (ACC-008)
BANK_CSV_ENCODING=windows-1253
```

---

## 8. Migration Strategy

### 8.1 Phase 1: Embedded (Current)

```
NestorApp
  └── src/subapps/accounting/
        ├── adapters/nestor/     ← Firebase implementations
        ├── services/            ← Pure business logic
        ├── components/          ← React UI
        └── config/              ← Config-driven
```

- Shares: Firebase, Auth, UI kit, Routing, i18n infrastructure
- Adapter: `FirestoreAccountingRepository`

### 8.2 Phase 2: Loosely Coupled

```
NestorApp
  └── src/subapps/accounting/
        ├── adapters/nestor/     ← Still Firebase
        ├── interfaces/          ← Clean interfaces defined
        ├── services/            ← Pure business logic (NO Firebase imports)
        └── components/          ← Uses shared/ui.ts (NOT direct @/components)
```

- All Firebase calls go through `IAccountingRepository`
- All contacts through `IContactProvider`
- All AI calls through `IDocumentAnalyzer`
- UI through re-export layer

### 8.3 Phase 3: Extractable

```
packages/accounting/            ← npm package
  ├── src/
  │   ├── types/
  │   ├── interfaces/
  │   ├── services/             ← Pure business logic
  │   ├── config/
  │   └── index.ts
  ├── package.json
  └── tsconfig.json

apps/accounting-standalone/     ← Standalone Next.js app
  ├── src/
  │   ├── adapters/postgres/    ← PostgreSQL implementations
  │   ├── pages/
  │   └── providers.ts
  ├── package.json
  └── next.config.js
```

### 8.4 Migration Checklist

| Step | Description | Risk |
|------|-------------|------|
| 1 | Define all interfaces (Section 2) | None |
| 2 | Create NestorApp adapters (Firestore) | None |
| 3 | Replace direct Firebase calls in services | Low |
| 4 | Create UI re-export layer (shared/ui.ts) | None |
| 5 | Self-contained i18n strings | None |
| 6 | Extract to npm package | Medium |
| 7 | Create standalone app with PostgreSQL adapters | Medium |

---

## 9. Testing Strategy

### 9.1 Unit Tests (Business Logic)

```typescript
/**
 * Services test χωρίς Firebase.
 * Mock τα interfaces, test τη λογική.
 */
describe('TaxEngine', () => {
  it('calculates income tax correctly', () => {
    const result = calculateIncomeTax(36036, TAX_SCALE_2026.brackets);
    expect(result.total).toBe(8073);
  });
});

describe('VATEngine', () => {
  it('calculates quarterly VAT', () => {
    const result = calculateQuarterlyVAT(entries, VAT_RATES_2026);
    expect(result.vatPayable).toBe(1200);
  });
});
```

### 9.2 Integration Tests (Adapters)

```typescript
/**
 * Test adapters μέ emulator ή test DB.
 */
describe('FirestoreAccountingRepository', () => {
  it('creates journal entry', async () => {
    const repo = new FirestoreAccountingRepository(testDb);
    const entry = await repo.createJournalEntry('company-1', mockEntry);
    expect(entry.id).toBeDefined();
  });
});
```

### 9.3 Boundary

```
Pure Business Logic (no mocks needed):
  ✅ calculateIncomeTax()
  ✅ calculateQuarterlyVAT()
  ✅ calculateDepreciation()
  ✅ matchBankTransaction()
  ✅ generateInvoiceNumber()

Adapter Tests (mock/emulator needed):
  ✅ FirestoreAccountingRepository
  ✅ NestorContactProvider
  ✅ OpenAIDocumentAnalyzer
```

---

## 10. Security Considerations

### 10.1 Data Isolation

```typescript
/**
 * ΚΡΙΣΙΜΟ: Κάθε operation πρέπει company-scoped.
 * Το companyId πρέπει ΠΑΝΤΑ να ελέγχεται server-side.
 */
class FirestoreAccountingRepository implements IAccountingRepository {
  async getJournalEntries(
    companyId: string,
    filters: JournalEntryFilters
  ): Promise<PaginatedResult<JournalEntry>> {
    // ✅ ALWAYS scope by companyId
    const ref = collection(
      this.db,
      `accounting/${companyId}/journal_entries`
    );
    // ...
  }
}
```

### 10.2 Sensitive Data

| Data | Χειρισμός |
|------|-----------|
| myDATA credentials | Environment variables only |
| ΑΦΜ πελατών | Encrypted at rest (Firestore default) |
| IBAN | Masked in UI (GR68 **** **** **** 8448) |
| Tax calculations | Company-scoped, no cross-access |

---

## 11. Dependencies Summary

| Αφαίρεση | Interface | NestorApp Adapter | Standalone Adapter |
|---------|-----------|-------------------|-------------------|
| Data Store | `IAccountingRepository` | Firestore | PostgreSQL |
| CRM | `IContactProvider` | NestorApp Contacts | Standalone DB |
| AI | `IDocumentAnalyzer` | OpenAI | Claude / Manual |
| Auth | `IAuthProvider` | Firebase Auth | NextAuth / Clerk |
| Notifications | `INotificationProvider` | Telegram + Mailgun | Email only |
| File Storage | `IFileStorageProvider` | Firebase Storage | S3 / R2 |
| UI Kit | Re-export layer | Shadcn/Radix | Standalone kit |
| i18n | Self-contained | NestorApp i18n | Own strings |
| Config | `ICompanyConfigProvider` | Firestore settings | DB / .env |

---

## 12. Open Questions

| # | Ερώτηση | Status |
|---|---------|--------|
| 1 | NPM monorepo (turborepo/nx) ή απλό folder structure; | DEFAULT: Folder structure (Phase 1-2) |
| 2 | PostgreSQL adapter: Prisma ή Drizzle ORM; | DEFERRED: Phase 3 |
| 3 | Standalone auth: NextAuth ή Clerk; | DEFERRED: Phase 3 |

---

## 13. Decision Log

| Date | Decision | Author |
|------|----------|--------|
| 2026-02-09 | ADR Created — Portability & Abstraction Layers | Γιώργος + Claude Code |
| 2026-02-09 | 6 core interfaces (Repository, Contacts, AI, Auth, Notifications, Storage) | Claude Code |
| 2026-02-09 | Provider pattern (React Context) for dependency injection | Claude Code |
| 2026-02-09 | UI re-export layer (1 file change for standalone) | Claude Code |
| 2026-02-09 | Self-contained i18n: hardcoded EL first, namespace later | Claude Code |
| 2026-02-09 | 3-phase migration: Embedded → Loosely Coupled → Extractable | Claude Code |
| 2026-02-09 | Import rules: ❌ direct Firebase, ✅ via interfaces only | Claude Code |
| 2026-02-09 | Public API via index.ts: types + interfaces + config + provider | Claude Code |
| 2026-02-09 | **Phase 2 implemented** — types/interfaces.ts: IAccountingRepository (CRUD for journal, invoices, bank, assets, EFKA, tax, documents), IVATEngine, ITaxEngine, IDepreciationEngine, IDocumentAnalyzer, IMatchingEngine, IMyDataService, ICSVImportService. AccountingPermission type (15 permissions). Pattern follows ITasksRepository (src/services/crm/tasks/contracts.ts). Imports PaginatedResult from @/lib/pagination. Zero runtime dependencies (pure TypeScript) | Claude Code |
| 2026-02-09 | **Phase 3 implemented** — All 8 interfaces have concrete implementations: `FirestoreAccountingRepository` (26 methods), `VATEngine`, `TaxEngine`, `DepreciationEngine` (constructor injection), `MatchingEngine`, `CSVImportService`, `MyDataServiceStub`, `DocumentAnalyzerStub`. Factory: `createAccountingServices()` in services/index.ts. Helpers: `sanitizeForFirestore()` (recursive undefined→null). Extended host: `firestore-collections.ts` (+9), `enterprise-id.service.ts` (+8). Portability intact: swap `FirestoreAccountingRepository` → PostgreSQL adapter | Claude Code |
| 2026-10-14 | **Σελίδα ≠ καθολικό (§2.1.1)** — νέο `collectJournalEntries` + SSoT `journal-ledger.ts`· ΦΠΑ / φόρος / accounting-service / tax dashboard / 6 αναφορές περνούν σε πλήρη σάρωση που πετά σε σφάλμα· `period` επιτέλους εφαρμόζεται· storno χωρίς φίλτρο `status` στις αναφορές· +2 δείκτες· άγκυρες συνόρου + ισοτιμίας δεικτών. §2.1 (εγγραφές) ευθυγραμμίστηκε με τον κώδικα | Giorgio + Claude Code |
| 2026-10-14 | **Σελίδα ≠ καθολικό, Φάση 2 (§2.1.1)** — κοινό `scanLedger`· `collectBankTransactions` (τραπεζική συμφωνία, αποσύνδεση N:M)· στένεμα υποψηφίων αντιστοίχισης (ζώνη ποσού + αναφορά παραστατικού, κανόνας εισόδου)· φόρος αναφορών κατά IAS 34 ανά νομική μορφή μέσω `TaxEngine`· +3 δείκτες· άγκυρα συνόρου για 3 σελίδες | Giorgio + Claude Code |
| 2026-10-15 | **Σελίδα ≠ καθολικό, Φάση 3 (§2.1.1)** — υπόλοιπο πελάτη = ανοιχτά στοιχεία ΟΛΩΝ των χρήσεων σε ημερομηνία αναφοράς (SAP FI-AR / Xero / QuickBooks), όχι ανά χρήση· `collectInvoices` + SSoT `receivables-ledger`· πιστωτικό συμψηφίζεται με το τιμολόγιό του, void εκτός· πιστωτικό όριο ζωντανά, απόρριψη με κωδικό πολιτικής· μαζική συμφωνία με μία σάρωση· αναφορά ηλικίωσης από τα πρωτογενή ανά περίοδο· υποψήφια αντιστοίχισης μόνο απαιτήσεις· έλεγχος μισθωτή στο `getCustomerBalance`· `accountingToday()`· `defineRoute` στέλνει `errorCode`· +3 δείκτες | Giorgio + Claude Code |

| 2026-10-15 | **Σελίδα ≠ καθολικό, Φάση 4 (§2.1.1)** — αποσβέσεις χρήσης: `collectFixedAssets` (πλήρης σάρωση, και εκποιημένα μέσα στη χρήση)· πίνακας αποσβέσεων από τα στοιχεία του παγίου (`depreciation-schedule.ts`)· έναρξη τον επόμενο μήνα (ΚΦΕ αρ.24 παρ.6)· ΕΝΑΣ ατομικός, ιδεμπότητος γραφέας `postDepreciation` (ντετερμινιστικό id, ίχνος στην ίδια συναλλαγή)· μόνο χρήση που έληξε· SSoT συντελεστών `depreciation-config.ts`, συντελεστής από τον διακομιστή· +1 δείκτης | Giorgio + Claude Code |
| 2026-10-15 | **Σελίδα ≠ καθολικό, Φάση 3β (§2.1.1)** — δρομέας keyset (`lib/admin-keyset-page.ts`, AIP-158, tie-breaker `__name__`, δεμένος στα φίλτρα) για ημερολόγιο / τιμολόγια / τράπεζα / πάγια· κλειστό σύνολο συνδυασμών φίλτρων (`accounting-list-specs.ts`, AIP-160) με άγκυρα δεικτών· χωρίς fallback (σφάλμα ≠ κενό)· αυστηρή είσοδος + λεξιλόγια-ρίζες· `useCursorPagedList` + `PagedListSection`· `hasJournalEntriesInCategory`· διορθώσεις: πάγια `data.assets`, λεξιλόγιο κατηγοριών παγίων, φίλτρο τράπεζας, τρίμηνο `Q1`, συμφωνία με φίλτρο στον διακομιστή, `Χωρίς Πελάτη` (N.11)· κοινό σώμα σελίδας λίστας (`AccountingListBody` + `useAccountingFilterPanel`) και πεδίο φίλτρου χρήσης (`accounting-filter-fields.ts`) αντί για δίδυμα σε 4 σελίδες (CHECK 3.28)· +6 δείκτες | Giorgio + Claude Code |
| 2026-10-15 | **Σελίδα ≠ καθολικό, Φάση 5 (§2.1.1)** — οι αποσβέσεις τρέχουν και φτάνουν στα έξοδα: routes προεπισκόπησης / καταχώρισης / αναίρεσης (διοικητικός ρόλος, sensitive) + οθόνη τέλους χρήσης· εγγραφή Ε-Ε 31/12 ανά πάγιο στην ΙΔΙΑ συναλλαγή με την απόσβεση (ντετερμινιστικό id ανά αναθεώρηση)· σύγκλιση = SAP repeat run (μόνο η διαφορά) + Xero rollback (αντιλογισμός, μόνο νεότερη χρήση)· περίοδος 12 ανοιχτή και μέσα στη συναλλαγή· ίχνος από τον γραφέα (όχι από τον wrapper)· φρουρός Βιβλίου Ε-Ε για εγγραφές υποσυστήματος· `non_cash` | Giorgio + Claude Code |
| 2026-10-15 | **Σελίδα ≠ καθολικό, Φάση 6 (§2.1.1)** — λογιστικές περίοδοι ανά μισθωτή (SAP OB52 ανά company code · Xero lock date ανά οργανισμό): διεύθυνση `generateDeterministicFiscalPeriodId(companyId, YYYY-MM)` + `companyId` στο έγγραφο· ανάγνωση με `ownedOrNull`· λίστα με `getAll` (−1 σημείο χωρίς δείκτη)· δημιουργία όλες-ή-καμία (`FiscalYearExistsError`)· `transitionFiscalPeriod` = απόφαση + εγγραφή + ίχνος `PERIOD_*` σε μία συναλλαγή (αντικαθιστά `updateFiscalPeriod` / `closePeriod` / `lockPeriod` / `reopenPeriod`)· κανόνες: εγγραφές μόνο από τον server· routes εγγραφής με διοικητικό ρόλο, 404/409 με κωδικό· ημέρα εγγραφής = ημέρα Αθήνας· κανένα νούμερο δεν αλλάζει | Giorgio + Claude Code |
| 2026-10-16 | **Σελίδα ≠ καθολικό, Φάση 7 (§2.1.1)** — άρνηση καταχώρησης = κωδικός: ΕΝΑ λεξιλόγιο `POSTING_PERIOD_DENIALS` (τράπεζα με `satisfies`, αποσβέσεις χωρίς `PERIOD_NOT_OPEN`)· ΕΝΑΣ κανόνας `postingPeriodDenialOf`· `ApiError(409, …, denial, details)` αντί για 422 με ελληνικό κείμενο· μήνυμα + ετικέτα περιόδου στον πελάτη (CLDR, el+en)· `FiscalPeriod.label` αφαιρέθηκε· διόρθωση: ομαδικό ταίριασμα τράπεζας έλεγε `PERIOD_CLOSED` για ανύπαρκτη περίοδο· φόρμες Ε-Ε/τιμολογίου → `FormActions` + `submitOnlyExplicitly`· κανένα νούμερο δεν αλλάζει | Giorgio + Claude Code |
| 2026-10-29 | **«Σήμερα» της λογιστικής = Αθήνα, και στα δύο σημεία που έμεναν (§2.1.1 Φάση 3)** — (α) τιμολόγιο πώλησης (`sales-accounting-helpers.buildInvoiceInput`): `issueDate` = `accountingToday()` και `fiscalYear` **από αυτήν** (ήταν ημέρα UTC + `new Date().getFullYear()` ⇒ πώληση 1/1 00:00–02:00 ώρα Ελλάδας έβγαινε 31/12 στην ΠΡΟΗΓΟΥΜΕΝΗ χρήση)· (β) προεπιλογές αναφορών (`report-date-utils`): «τώρα» = `accountingToday`, όλη η αριθμητική σε κλειδιά ημέρας (`addMonthsToDateKey` · `daysBetweenDateKeys`), σύγκριση έτους ψαλιδισμένη (29/2/2028 ⇒ 28/2/2027, όχι η ανύπαρκτη 29/2/2027), custom όρια = υπαρκτές ημέρες (αλλιώς 400), «5 έτη» = 60 ημερολογιακοί μήνες. «Τελευταία ημέρα μήνα» σε `vat-engine` / `fiscal-period-service` / `report-date-utils` → `daysInMonth`. `accountingDayOf` = λεπτή κλήση του `operatorDayOf` (ADR-861). Άγκυρες: `report-date-utils.test.ts` · `invoice-issue-day.test.ts` | Giorgio + Claude Code |
| 2026-10-30 | **Εξαγωγή / πίνακας αναφορών: i18n + σημασιολογία στήλης (§2.1.1 μπλοκ 🧾)** — `services/export/report-table-adapter.ts`: κεφαλίδες, γραμμές και μετρικές ήταν σκληρογραμμένα **αγγλικά** σε CSV / Excel / PDF **και** στον πίνακα της οθόνης (αόρατα στο CHECK 3.8). Τώρα `flattenReportForExport(type, data, t)` — ο `t` του καλούντος (ρητή γλώσσα, όχι το καθολικό `i18next`)· κλειδιά `reports.metrics.*` (+23) · `reports.table.*` (+17, μαζί `aging.*`) · `reports.exportDocument.*` (περίοδος/υποσέλιδο, ημέρες μέσω `formatCalendarDate`) · `reports.export.options`. **Δύο σφάλματα νούμερων που βγήκαν μαζί**: (α) ο πίνακας «μάντευε» τη μορφή από τη ΘΕΣΗ (τελευταία στήλη = «%», προτελευταία = μεταβολή) ⇒ Υπόλοιπο ισοζυγίου / Σύνολο ηλικίωσης ως ποσοστό, πλήθη ως € — τώρα κάθε στήλη δηλώνει ρόλο και κάθε γραμμή μορφή (`cellFormatOf`, ΕΝΑΣ κριτής για οθόνη · PDF · Excel `numFmt`)· (β) ηλικίωση: κάδοι μετατοπισμένοι κατά έναν («0-30» = μη ληξιπρόθεσμα, «31-60» = 1-30 …, «90+» = 61+) — τώρα ένας-προς-έναν με το `AgingBuckets` (6 κάδοι + σύνολο, Xero/QuickBooks). Ένας μορφοποιητής `report-cell-format.ts` (αντικατέστησε και το διπλότυπο `formatMetricValue` του `FinancialReportCard`). Άγκυρα: `services/export/__tests__/report-table-adapter.test.ts` (17 — αυστηρός `t` πάνω στα πραγματικά el/en). | Giorgio + Claude Code |
| 2026-10-30 | **Εξαγωγή αναφορών: ΜΙΑ σωλήνωση, σειριοποιητής ανά μορφή (ADR-584 §9 · CHECK 3.28)** — νέο `services/export/report-export.ts`: `exportReport(format, request)` ισοπεδώνει **μία** φορά (`buildReportDocument`), φορτώνει **κατ' απαίτηση** τον σειριοποιητή της μορφής (jsPDF / ExcelJS εκτός bundle μέχρι να ζητηθούν — το PDF ήταν στατικό import του `ExportBar`), ονομάζει με **έναν** κανόνα (`reportFilename`, ήταν τρία `buildFilename`) και κατεβάζει. Οι `csv/excel/pdf-exporter.ts` είναι πλέον **καθαρές** συναρτήσεις `ReportDocument → Blob` (`*ReportSerializer`), σπασμένες σε βήματα ≤40 γραμμών (Excel/PDF ήταν ~80). Ήταν **δίδυμα** που μέτρησε το CHECK 3.28: υπογραφή πέντε θέσεων + ισοπέδωση σε κάθε εξαγωγέα. `report-table-adapter.ts`: στήλες ως **δήλωση** `[κλειδί, ρόλος]` (`tableColumns`, ΕΝΑ σημείο μετάφρασης κεφαλίδας — ήταν δίδυμο ισοζύγιο ↔ έξοδα ανά κατηγορία) + `currentOnlyRow`. `ExportBar`: τα τρία κουμπιά ως δήλωση `EXPORT_ACTIONS`. Άγκυρα: `services/export/__tests__/report-export.test.ts` (6 — κανόνας ονόματος · ίδιο έγγραφο στον σειριοποιητή · bytes του BOM, όχι `blob.text()` που το αφαιρεί κατά την προδιαγραφή). | Giorgio + Claude Code |
| 2026-11-07 | **Σύνολα φόρου από το καθολικό — ΕΦΚΑ μία φορά (§2.1.1 Φάση 2 · ADR-ACC-006 §7.1)** — νέο `ledgerTaxTotals` + `isEfkaContribution` + `filterLedgerEntries` + `scaleLedgerTaxTotals` στο `journal-ledger.ts`. `PeriodTaxBasis.efkaPaid` → `totals: LedgerTaxTotals` (η ΕΦΚΑ της περιόδου από το βιβλίο, όχι από πληρωμές)· το P&L βγάζει την κατηγορία `efka` από την ανάλυση εξόδων και τη δείχνει ως δική της γραμμή (πριν: μέσα στα έξοδα **και** αφαιρούμενη ξανά από πληρωμές)· η Σύνοψη Φόρων ομοίως. Το `estimateTax` ομαδοποιεί κορυφαίες κατηγορίες μέσω `groupNetAmount` (ήταν δύο χειρόγραφα loops). Tests: `report-tax-basis.test.ts` Φ-1 (βιβλίο) + **Φ-7** (πληρωμές δεν μετρούν δεύτερη φορά)· `tax-engine.test.ts` (γραμμή ΕΦΚΑ, μία αφαίρεση στο `estimateTax`) — γράφτηκαν, εκκρεμεί εκτέλεση με έγκριση Giorgio | Giorgio + Claude Code |
| 2026-11-07 | **Αντιλογισμός εγγραφής, ποτέ διαγραφή (§2.1.1 Φάση 8)** — ΕΝΑΣ ατομικός, ιδεμπότητος γραφέας `reverseJournalEntry` (storno + σήμανση αρχικής + ίχνος σε μία συναλλαγή, ντετερμινιστικό id από την αρχική) για βιβλίο **και** ακύρωση τιμολογίου· ημερομηνία = της αρχικής αν ανοιχτή, αλλιώς σήμερα (Αθήνα) με σήμανση cross-period· αρνήσεις `IS_REVERSAL` / `SUBSYSTEM_OWNED` / `INVOICE_LINKED` / `DOCUMENT_LINKED`· `POST /journal/[id]/reversal` (διοικητικός ρόλος)· `DELETE /journal/[id]` και `deleteJournalEntry` **αφαιρέθηκαν**· `PATCH` μόνο κείμενο· `POST /journal` αρνείται πεδία γενεαλογίας· οθόνη: «Αντιλογισμός» / «Αντιλογισμός και διόρθωση», σήματα κατάστασης, επίπτωση (έσοδα / έξοδα / ΕΦΚΑ) πριν την επιβεβαίωση· +1 δείκτης (`accounting_expense_documents`: `companyId` + `journalEntryId`) | Giorgio + Claude Code |
| 2026-11-07 | **Η χρήση υπάρχει πριν τη χρειαστεί κανείς (§2.1.1 Φάση 9)** — αιτία: η ΑΕ στην παραγωγή χωρίς χρήση 2026 ⇒ κάθε καταχώρηση `PERIOD_NOT_FOUND`, και καμία οθόνη δεν δημιουργούσε χρήση. `createFiscalPeriods` → `openFiscalYear` (ΕΝΑΣ γραφέας: όλες ή καμία + ίχνος `FISCAL_YEAR_OPENED` με προέλευση `setup`/`posting`/`manual` στην ίδια συναλλαγή · `refuse`/`accept` για υπάρχουσα · `FiscalYearIncompleteError` για μερική, ποτέ επισκευή)· `ensureFiscalYear` + `openFiscalYearAutomaticallyFor`· παράθυρο `[max(τρέχον−1, έναρξη), τρέχον+1]` (`fiscal-year-window.ts`)· πρωτεύουσα διαδρομή = `PUT /setup`, δίχτυ = `validatePostingAllowed` + αντιλογισμός. Πρότυπο Xero/QuickBooks (περίοδοι «απλώς υπάρχουν») + SAP OB52 (διαχειριστής για τα υπόλοιπα) | Giorgio + Claude Code |
| 2026-11-07 | **Λογιστικές χρήσεις στη «Ρύθμιση Επιχείρησης» (§2.1.1 Φάση 9-Β)** — `FiscalPeriodsSection` + `FiscalPeriodActionDialog` + `useFiscalPeriods` πάνω στα υπάρχοντα `/fiscal-periods` endpoints: περίοδοι + κατάσταση, «Άνοιγμα χρήσης», κλείσιμο / κλείδωμα / επαναφορά με διάλογο εφαρμογής (λόγος στην επαναφορά), ενέργειες μόνο σε `admin_access`· `fiscalPeriodActionsFrom` παράγωγο του πίνακα μεταβάσεων· `API_ROUTES.ACCOUNTING.FISCAL_PERIODS`· `PERIOD_NOT_FOUND` οδηγεί στην ενότητα | Giorgio + Claude Code |
| 2026-12-10 | **Κείμενο της ενότητας «Λογιστικές χρήσεις» — ευθυγράμμιση με τον κώδικα (Φάση 9)**: έλεγε «η τρέχουσα χρήση **και η επόμενη** ανοίγουν αυτόματα», ενώ η ρύθμιση (`ensureCurrentFiscalYear`) εξασφαλίζει **μόνο την τρέχουσα**· η επόμενη ανοίγει μόνη της **με την πρώτη καταχώριση** που έχει ημερομηνία της (`openFiscalYearAutomaticallyFor`, παράθυρο `fiscal-year-window.ts`). Διορθώθηκε το κείμενο (el/en `accounting.json`), όχι η συμπεριφορά. Η περίοδος 13 «Κλείσιμο» με ημερομηνίες Δεκεμβρίου είναι **σκόπιμη** (ειδική περίοδος, πρότυπο SAP· `getPeriodForDate` προτιμά πάντα τον μήνα). | Giorgio + Claude Code |

---

*ADR Format based on: Michael Nygard's Architecture Decision Records*
