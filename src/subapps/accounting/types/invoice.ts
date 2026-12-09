/**
 * @fileoverview Accounting Subapp — Invoice Types
 * @description Τύποι για τιμολόγια και παραστατικά (ADR-ACC-002)
 * @author Claude Code (Anthropic AI) + Γιώργος Παγώνης
 * @created 2026-02-09
 * @version 1.0.0
 * @see ADR-ACC-002 Invoicing System §3
 * @see ADR-ACC-003 myDATA Integration
 * @compliance CLAUDE.md Enterprise Standards — zero `any`
 */

import type { CurrencyCode } from '@/types/contacts/banking';
import type { BrandLogoRef } from '@/types/company-brand';
import type { CreditCheckResult } from './customer-balance';
import type {
  MyDataDocumentStatus,
  MyDataIncomeType,
  PaymentMethod,
} from './common';

// ============================================================================
// INVOICE TYPE (ADR-ACC-002 §3.1)
// ============================================================================

/**
 * Τύποι παραστατικών που εκδίδει η εφαρμογή
 *
 * - `service_invoice`: ΤΠΥ — Τιμολόγιο Παροχής Υπηρεσιών (myDATA 2.1)
 * - `sales_invoice`: ΤΠ — Τιμολόγιο Πώλησης (myDATA 1.1)
 * - `retail_receipt`: ΑΛΠ — Απόδειξη Λιανικής Πώλησης (myDATA 11.1)
 * - `service_receipt`: ΑΠΥ — Απόδειξη Παροχής Υπηρεσιών (myDATA 11.2)
 * - `credit_invoice`: Πιστωτικό Τιμολόγιο (myDATA 5.1)
 * - `service_invoice_eu`: ΤΠΥ Ενδοκοινοτικό (myDATA 2.2) — Phase 2+
 * - `service_invoice_3rd`: ΤΠΥ Τρίτες Χώρες (myDATA 2.3) — Phase 2+
 */
export const INVOICE_TYPES = [
  'service_invoice',
  'sales_invoice',
  'retail_receipt',
  'service_receipt',
  'credit_invoice',
  'service_invoice_eu',
  'service_invoice_3rd',
] as const;

export type InvoiceType = (typeof INVOICE_TYPES)[number];

/** Καταστάσεις πληρωμής παραστατικού — ρίζα του λεξιλογίου. */
export const INVOICE_PAYMENT_STATUSES = ['unpaid', 'partial', 'paid'] as const;

export type InvoicePaymentStatus = (typeof INVOICE_PAYMENT_STATUSES)[number];

// ============================================================================
// CANCELLATION REASON (Phase 1a — AUDIT A-1, ΑΑΔΕ compliance)
// ============================================================================

/**
 * Λόγοι ακύρωσης/πιστωτικού (SAP/Oracle pattern, ΑΑΔΕ compliance)
 *
 * Ο λόγος αποστέλλεται μαζί με το ακυρωτικό παραστατικό στο myDATA.
 * Όταν ο κωδικός = 'OTHER', το πεδίο cancellationNotes είναι υποχρεωτικό.
 */
export type CancellationReasonCode =
  | 'BILLING_ERROR'
  | 'DUPLICATE'
  | 'ORDER_CANCELLED'
  | 'TERMS_CHANGED'
  | 'GOODS_RETURNED'
  | 'OTHER';

// ============================================================================
// INVOICE LINE ITEM
// ============================================================================

/** Γραμμή τιμολογίου */
export interface InvoiceLineItem {
  /** Αύξων αριθμός γραμμής (1-based) */
  lineNumber: number;
  /** Περιγραφή υπηρεσίας/αγαθού */
  description: string;
  /** Ποσότητα */
  quantity: number;
  /** Μονάδα μέτρησης (π.χ. 'τεμ', 'ώρες', 'τ.μ.') */
  unit: string;
  /** Τιμή μονάδας (χωρίς ΦΠΑ) */
  unitPrice: number;
  /** Συντελεστής ΦΠΑ (24, 13, 6 ή 0) */
  vatRate: number;
  /** Καθαρό ποσό γραμμής (quantity × unitPrice) */
  netAmount: number;
  /** myDATA classification code για αυτή τη γραμμή */
  mydataCode: MyDataIncomeType;
  /**
   * Αιτία εξαίρεσης ΦΠΑ — κωδικός ΑΑΔΕ 1–31 (myDATA v2.0.2 §8.3). Υποχρεωτική όταν `vatRate` = 0
   * (κατηγορία ΦΠΑ 7)· χωρίς αυτήν το παραστατικό δεν διαβιβάζεται (`mydata-preflight.ts`).
   * Optional — backward compatible. Δεν υπάρχει ακόμη πεδίο στη φόρμα (ADR-ACC-003 §22).
   */
  vatExemptionCategory?: number | null;
}

// ============================================================================
// INVOICE PAYMENT
// ============================================================================

/**
 * Είδος κίνησης στο `payments[]` (ADR-ACC-030). Η επιστροφή χρημάτων ΔΕΝ σβήνει την πληρωμή: γράφεται ως νέα
 * κίνηση (Stripe: `charge` + `refund` · Xero: payment + refund) ώστε το ιστορικό να μένει αναλλοίωτο.
 */
export const INVOICE_PAYMENT_KINDS = ['payment', 'refund'] as const;

export type InvoicePaymentKind = (typeof INVOICE_PAYMENT_KINDS)[number];

/** Πληρωμή τιμολογίου — τη γράφει ΜΟΝΟ ο `recordInvoicePayment` (ADR-ACC-030). */
export interface InvoicePayment {
  /** Μοναδικό ID πληρωμής (`ipay_…`, ντετερμινιστικό από πάροχο + αναγνωριστικό παρόχου) */
  paymentId: string;
  /** Ημερομηνία πληρωμής (ISO 8601) */
  date: string;
  /** Ποσό σε EUR — πάντα θετικό· η κατεύθυνση δηλώνεται από το `kind` */
  amount: number;
  /** Τρόπος πληρωμής */
  method: PaymentMethod;
  /** Σημειώσεις πληρωμής */
  notes: string | null;
  /** Είδος κίνησης· απουσία = `payment` (εγγραφές πριν το ADR-ACC-030) */
  kind?: InvoicePaymentKind;
  /** Πάροχος πληρωμών που την εκτέλεσε (π.χ. `everypay`) — απουσία = χειροκίνητη */
  provider?: string;
  /** Αναγνωριστικό της κίνησης στον πάροχο (πληρωμή ή επιστροφή) */
  providerReference?: string;
  /** Η συνεδρία πληρωμής που τη γέννησε (`pchk_…`) */
  checkoutId?: string;
}

// ============================================================================
// ISSUER / CUSTOMER INFO
// ============================================================================

/** Στοιχεία εκδότη (η εταιρεία μας) — snapshot κατά την έκδοση (ADR-ACC-018) */
export interface InvoiceIssuer {
  /** Επωνυμία */
  name: string;
  /** ΑΦΜ */
  vatNumber: string;
  /** ΔΟΥ */
  taxOffice: string;
  /** Διεύθυνση */
  address: string;
  /** Πόλη */
  city: string;
  /** ΤΚ */
  postalCode: string;
  /** Τηλέφωνο */
  phone: string | null;
  /** Κινητό (ADR-ACC-018) */
  mobile: string | null;
  /** Email */
  email: string | null;
  /** Website (ADR-ACC-018 — footer) */
  website: string | null;
  /** Δραστηριότητα/Επάγγελμα */
  profession: string;
  /**
   * Αριθμός ΓΕΜΗ (ADR-964) — από την επαφή της εταιρείας. Απουσία (τιμολόγια πριν από το ADR-964) ⇒ δεν τυπώνεται.
   */
  gemiNumber?: string | null;
  /**
   * Ο ΚΑΔ του παραστατικού (ADR-964) — ένας από τους ΚΑΔ της επαφής, προεπιλογή ο κύριος. Τον γράφει **μόνο ο
   * διακομιστής** (ζωντανός στο πρόχειρο, παγωμένος από τη διαβίβαση). Απουσία ή `null` ⇒ PDF **χωρίς** ΚΑΔ — ποτέ
   * σημερινός ΚΑΔ σε παλιό έγγραφο.
   */
  kad?: InvoiceIssuerKad | null;
  /**
   * Οδηγίες πληρωμής — snapshot των λογαριασμών της στιγμής της έκδοσης (ADR-ACC-018 §15, EN 16931 BG-16).
   * Τον γράφει **μόνο ο διακομιστής** από το μητρώο `accounting_bank_accounts` — ό,τι στείλει ο browser κόβεται.
   * Ο πρώτος είναι ο προεπιλεγμένος (αυτός μπαίνει στο EPC QR).
   */
  bankAccounts: InvoicePaymentAccount[];
  /**
   * Το λογότυπο του χώρου — **αναφορά** σε αμετάβλητα bytes (γενιά GCS + sha256), ADR-ACC-018 §17.3. Ίδιο δόγμα με
   * το `bankAccounts`: το γράφει **μόνο ο διακομιστής** (ζωντανό στο πρόχειρο, παγωμένο από τη διαβίβαση).
   * Απουσία (τιμολόγια πριν τη Φ1β) ή `null` ⇒ PDF **χωρίς** λογότυπο — ποτέ σημερινή τιμή σε παλιό έγγραφο.
   */
  logo?: BrandLogoRef | null;
}

/** Ο ΚΑΔ όπως **τυπώθηκε** στο παραστατικό (ADR-964). */
export interface InvoiceIssuerKad {
  readonly code: string;
  readonly description: string;
}

/**
 * Ένας λογαριασμός πληρωμής όπως **τυπώθηκε** στο τιμολόγιο. `bic`/`holderName` απουσιάζουν από τιμολόγια πριν
 * από 2026-11-10 — ο αναγνώστης πέφτει σε «χωρίς BIC» / επωνυμία εκδότη, ποτέ σε σημερινή τιμή του μητρώου.
 */
export interface InvoicePaymentAccount {
  /** Τράπεζα */
  bankName: string;
  /** IBAN χωρίς κενά — EN 16931 BT-84 */
  iban: string;
  /** BIC — EN 16931 BT-86 */
  bic?: string | null;
  /** Δικαιούχος — EN 16931 BT-85 */
  holderName?: string | null;
  /**
   * Ο λογαριασμός του μητρώου από τον οποίο αντιγράφηκε (`bacc_…`, ADR-963 §4.4) — **αναφορά** για το «χρησιμοποιήθηκε;»
   * (deletion-guard), **ποτέ** για εκτύπωση: το PDF/QR/δημόσια σελίδα διαβάζουν μόνο τα αντιγραμμένα πεδία.
   * Απών σε τιμολόγια πριν το ADR-963.
   */
  accountId?: string;
}

/** Στοιχεία πελάτη/λήπτη */
export interface InvoiceCustomer {
  /** Firestore contact ID (αν υπάρχει) */
  contactId: string | null;
  /** Επωνυμία/Ονοματεπώνυμο */
  name: string;
  /** ΑΦΜ (υποχρεωτικό για ΤΠΥ/ΤΠ, προαιρετικό για ΑΛΠ/ΑΠΥ) */
  vatNumber: string | null;
  /** ΔΟΥ */
  taxOffice: string | null;
  /** Διεύθυνση */
  address: string | null;
  /** Πόλη */
  city: string | null;
  /** ΤΚ */
  postalCode: string | null;
  /** Χώρα (ISO 3166-1 alpha-2, default: 'GR') */
  country: string;
  /** Email (για αποστολή) */
  email: string | null;
}

// ============================================================================
// VAT SUMMARY
// ============================================================================

/** Ανάλυση ΦΠΑ ανά συντελεστή */
export interface VatBreakdown {
  /** Συντελεστής ΦΠΑ */
  vatRate: number;
  /** Καθαρό ποσό για αυτόν τον συντελεστή */
  netAmount: number;
  /** Ποσό ΦΠΑ */
  vatAmount: number;
}

// ============================================================================
// MYDATA METADATA
// ============================================================================

/** myDATA metadata τιμολογίου */
export interface InvoiceMyDataMeta {
  /** Κατάσταση στο myDATA */
  status: MyDataDocumentStatus;
  /** ΜΑΡΚ αριθμός (από ΑΑΔΕ μετά την υποβολή) */
  mark: string | null;
  /** UID παραστατικού στο myDATA */
  uid: string | null;
  /** Authentication code */
  authCode: string | null;
  /** Ημερομηνία υποβολής (ISO 8601) */
  submittedAt: string | null;
  /** Ημερομηνία αποδοχής/απόρριψης */
  respondedAt: string | null;
  /** Μήνυμα σφάλματος (αν rejected) */
  errorMessage: string | null;
}

// ============================================================================
// EMAIL SEND RECORD (ADR-ACC-019)
// ============================================================================

/**
 * Καταγραφή μίας αποστολής τιμολογίου μέσω email.
 * Αποθηκεύεται ως `emailHistory[]` μέσα στο Invoice document (embedded array).
 */
export interface EmailSendRecord {
  /** Timestamp αποστολής (ISO 8601) */
  sentAt: string;
  /** Παραλήπτης email */
  recipientEmail: string;
  /** Subject του email */
  subject: string;
  /** Mailgun message ID (null αν απέτυχε πριν φτάσει στο Mailgun) */
  mailgunMessageId: string | null;
  /** Αποτέλεσμα αποστολής */
  status: 'sent' | 'failed';
  /** Μήνυμα σφάλματος (null αν επιτυχής) */
  error: string | null;
  /** ADR-326 Phase 6.3: how email was resolved (omitted for pre-existing records) */
  resolvedSource?: 'manual' | 'head' | 'backup' | 'dept';
  /** ADR-ACC-018 §16: ο σύνδεσμος πληρωμής που έφυγε με αυτό το email (ανακαλείται αν η αποστολή απέτυχε). */
  paymentLinkShareId?: string | null;
}

// ============================================================================
// INVOICE (ADR-ACC-002 §3 — Πλήρης δομή)
// ============================================================================

/**
 * Πλήρες τιμολόγιο/παραστατικό
 *
 * Firestore path: `accounting_invoices/{invoiceId}`
 *
 * @example
 * ```typescript
 * const invoice: Invoice = {
 *   invoiceId: 'inv_2026_042',
 *   series: 'A',
 *   number: 42,
 *   type: 'service_invoice',
 *   issueDate: '2026-02-09',
 *   dueDate: '2026-03-09',
 *   // ... issuer, customer, lineItems, etc.
 * };
 * ```
 */
export interface Invoice {
  /** Μοναδικό αναγνωριστικό (Firestore doc ID) */
  invoiceId: string;

  // — Αρίθμηση —
  /** Σειρά (π.χ. 'A', 'B') */
  series: string;
  /** Αύξων αριθμός */
  number: number;
  /** Τύπος παραστατικού */
  type: InvoiceType;

  // — Ημερομηνίες —
  /** Ημερομηνία έκδοσης (ISO 8601) */
  issueDate: string;
  /** Ημερομηνία λήξης/πληρωμής (ISO 8601) */
  dueDate: string | null;

  // — Εκδότης & Πελάτης —
  /** Στοιχεία εκδότη */
  issuer: InvoiceIssuer;
  /** Στοιχεία πελάτη */
  customer: InvoiceCustomer;

  // — Γραμμές & Ποσά —
  /** Γραμμές τιμολογίου */
  lineItems: InvoiceLineItem[];
  /** Νόμισμα (default: EUR) */
  currency: CurrencyCode;
  /** Σύνολο καθαρών ποσών */
  totalNetAmount: number;
  /** Σύνολο ΦΠΑ */
  totalVatAmount: number;
  /** Γενικό σύνολο (net + ΦΠΑ) */
  totalGrossAmount: number;
  /** Ανάλυση ΦΠΑ ανά συντελεστή */
  vatBreakdown: VatBreakdown[];

  // — Πληρωμή —
  /** Τρόπος πληρωμής */
  paymentMethod: PaymentMethod;
  /** Κατάσταση πληρωμής */
  paymentStatus: InvoicePaymentStatus;
  /** Καταχωρημένες πληρωμές */
  payments: InvoicePayment[];
  /** Σύνολο πληρωμών (μόνο πληρωμές — οι επιστροφές δεν αφαιρούνται, ADR-ACC-030 §5.10) */
  totalPaid: number;
  /** Σύνολο επιστροφών χρημάτων (παράγωγο, ADR-ACC-030 §5.10). Απόν σε έγγραφα πριν το 2026-11-13 = 0. */
  totalRefunded?: number;
  /** Υπόλοιπο — το μειώνουν πληρωμές και πιστωτικά, **ποτέ** δεν το ξανανοίγει επιστροφή */
  balanceDue: number;

  /**
   * Η αιτιολογία πληρωμής (ISO 11649 RF) **όπως τυπώθηκε** — γράφεται μόνο στο πάγωμα (μετάβαση σε
   * `IMMUTABLE_STATUSES`, ADR-963 §4.4), από τον διακομιστή. Απούσα ⇒ παράγεται από σειρά + αριθμό (πρόχειρο).
   * `null` ⇒ το παραστατικό δεν είχε οδηγίες πληρωμής ή η σειρά δεν επιτρέπει RF.
   */
  paymentReference?: string | null;
  /**
   * Τα `accountId` του παγωμένου `issuer.bankAccounts` — denormalized για ερώτημα `array-contains` («αναφέρεται ο
   * λογαριασμός σε εκδομένο παραστατικό;», ADR-963 §4.5). Γράφεται μόνο στο πάγωμα.
   */
  paymentAccountIds?: string[];

  // — myDATA Integration —
  /** myDATA metadata */
  mydata: InvoiceMyDataMeta;

  // — Σχέσεις —
  /** Αναφορά σε project (Firestore doc ID) */
  projectId: string | null;
  /** Αναφορά σε property (Firestore doc ID) — πωλήσεις ακινήτων (ADR-198) */
  propertyId: string | null;
  /** Αναφορά σε αρχικό τιμολόγιο (για πιστωτικά) */
  relatedInvoiceId: string | null;
  /** Αναφορά σε εγγραφή Ε-Ε (Firestore doc ID) */
  journalEntryId: string | null;

  // — Παρακράτηση Φόρου (ADR-ACC-020) —
  /**
   * Συντελεστής παρακράτησης φόρου (%).
   * Επιτρεπτές τιμές: 0 (καμία), 1 (αντιπρόσωποι), 3 (κατασκευαστικές), 20 (υπηρεσίες ΤΠΥ).
   * Optional — backward compatible με existing invoices. Null = δεν εφαρμόζεται παρακράτηση.
   */
  withholdingRate?: number | null;
  /**
   * Ποσό παρακράτησης φόρου σε EUR (= totalNetAmount × withholdingRate / 100).
   * Αποθηκεύεται ως snapshot — ανεξάρτητο από μελλοντικές αλλαγές συντελεστή.
   * Optional — backward compatible με existing invoices.
   */
  withholdingAmount?: number | null;

  // — Email History (ADR-ACC-019) —
  /**
   * Ιστορικό αποστολών email.
   * Optional — υπάρχει μόνο αν έχει σταλεί τουλάχιστον μία φορά.
   * Backward compatible με existing invoices (απουσία = δεν έχει σταλεί ποτέ).
   */
  emailHistory?: EmailSendRecord[];

  // — Ακύρωση / Πιστωτικό (Phase 1a — AUDIT A-1) —
  /** Κωδικός λόγου ακύρωσης (set κατά void ή credit note) */
  cancellationReason?: CancellationReasonCode;
  /** Ελεύθερο κείμενο ακύρωσης (υποχρεωτικό αν reason='OTHER') */
  cancellationNotes?: string;
  /** ID πιστωτικού τιμολογίου που εκδόθηκε κατά αυτού (bidirectional link) */
  creditNoteInvoiceId?: string;

  // — Dispute (Phase 1b — Q4, SAP B1 pattern) —
  /** Αμφισβητούμενο τιμολόγιο; Παραμένει στο AR balance, εξαιρείται από aging alerts */
  isDisputed?: boolean;
  /** Λόγος αμφισβήτησης (free text) */
  disputeReason?: string;
  /** Ημερομηνία αμφισβήτησης (ISO 8601) */
  disputeDate?: string;

  // — Tenant Isolation (Q3/Q7) —
  /** Company ID for tenant isolation */
  companyId?: string;
  /** User who created this document */
  createdBy?: string;

  // — Metadata —
  /** Σημειώσεις/Παρατηρήσεις */
  notes: string | null;
  /** Φορολογικό έτος */
  fiscalYear: number;
  /** Timestamp δημιουργίας (ISO 8601) */
  createdAt: string;
  /** Timestamp τελευταίας ενημέρωσης (ISO 8601) */
  updatedAt: string;
}

// ============================================================================
// INVOICE SERIES (Σειρές Αρίθμησης)
// ============================================================================

/**
 * Σειρά αρίθμησης τιμολογίων
 *
 * Firestore path: `accounting_invoice_counters/{seriesCode}`
 */
export interface InvoiceSeries {
  /** Κωδικός σειράς (π.χ. 'A', 'B', 'CREDIT') */
  code: string;
  /** Πρόθεμα (π.χ. 'ΤΠΥ-Α', 'ΑΠΥ-Β') */
  prefix: string;
  /** Επόμενος αύξων αριθμός */
  nextNumber: number;
  /** Τύποι παραστατικών που χρησιμοποιούν αυτή τη σειρά */
  documentTypes: InvoiceType[];
  /** Ενεργή; */
  isActive: boolean;
  /** Περιγραφή */
  description: string;
}

// ============================================================================
// INVOICE FILTERS
// ============================================================================

/**
 * Φίλτρα της ΣΕΛΙΔΑΣ οθόνης τιμολογίων. Οι υποστηριζόμενοι συνδυασμοί (κλειστό σύνολο, ο καθένας με δείκτη) ζουν
 * στο `INVOICE_LIST` (`services/repository/accounting-list-specs.ts`).
 * ⚠️ `mydataStatus` / `issueDateRange` / `searchText` αφαιρέθηκαν (2026-10-15): δηλώνονταν, ΔΕΝ εφαρμόζονταν·
 * `customerId` / `projectId`: κανένας καλών, κανένας δείκτης. Για τα τιμολόγια πελάτη: `collectInvoices`.
 */
export interface InvoiceFilters {
  /** Τύπος παραστατικού */
  type?: InvoiceType;
  /** Κατάσταση πληρωμής */
  paymentStatus?: InvoicePaymentStatus;
  /** Φορολογικό έτος */
  fiscalYear?: number;
  /** Φιλτράρισμα ανά property (πωλήσεις ακινήτων — ADR-198) */
  propertyId?: string;
}

// ============================================================================
// INPUT TYPES
// ============================================================================

/**
 * Input για δημιουργία νέου τιμολογίου
 * Εξαιρεί auto-generated πεδία
 */
export type CreateInvoiceInput = Omit<
  Invoice,
  'invoiceId' | 'number' | 'createdAt' | 'updatedAt'
>;

/**
 * **Η απάντηση του `POST /api/accounting/invoices`** — το `data` του φακέλου `created(…)` (ADR-ACC-003 §22.10).
 *
 * 🔑 Ένα συμβόλαιο για δύο πλευρές: ο route το δηλώνει (`created<InvoiceCreatedResponse>`) και η φόρμα το διαβάζει.
 * Ως 2026-11-10 η φόρμα υπέθετε `data.id` ενώ ο διακομιστής έστελνε `invoiceId` ⇒ μετάβαση στο `?view=undefined`
 * και «Invoice not found» μετά από **κάθε** επιτυχή δημιουργία.
 */
export interface InvoiceCreatedResponse {
  readonly invoiceId: string;
  readonly number: number;
  readonly journalEntryId: string | null;
  readonly creditWarning: CreditCheckResult | null;
}

/**
 * Input για ενημέρωση τιμολογίου
 * Όλα τα πεδία προαιρετικά
 */
export type UpdateInvoiceInput = Partial<
  Omit<Invoice, 'invoiceId' | 'series' | 'number' | 'createdAt'>
>;

// ============================================================================
// SERVICE PRESETS (ADR-ACC-011)
// ============================================================================

/**
 * Προκαθορισμένη περιγραφή υπηρεσίας — auto-fill σε γραμμές τιμολογίου
 *
 * Firestore path: `accounting_settings/service_presets` (array μέσα σε single doc)
 */
export interface ServicePreset {
  /** Μοναδικό ID preset (format: 'sp_xxxxx') */
  presetId: string;
  /** Περιγραφή υπηρεσίας (π.χ. "ΠΕΑ — Πιστοποιητικό Ενεργειακής Απόδοσης") */
  description: string;
  /** Μονάδα μέτρησης (π.χ. 'τεμ', 'ώρες', 'τ.μ.') */
  unit: string;
  /** Τιμή μονάδας (0 = variable — ο χρήστης συμπληρώνει) */
  unitPrice: number;
  /** Συντελεστής ΦΠΑ (24, 13, 6 ή 0) */
  vatRate: number;
  /** myDATA classification code */
  mydataCode: MyDataIncomeType;
  /**
   * Αιτία εξαίρεσης ΦΠΑ (κωδικός ΑΑΔΕ §8.3) — **μόνο** όταν `vatRate` = 0. Η γραμμή τιμολογίου την κληρονομεί
   * με την επιλογή της υπηρεσίας (ADR-ACC-003 §22.3). Optional — backward compatible.
   */
  vatExemptionCategory?: number | null;
  /** Ενεργό preset */
  isActive: boolean;
  /** Σειρά ταξινόμησης */
  sortOrder: number;
}

/**
 * Single Firestore document που αποθηκεύει όλα τα presets
 *
 * Firestore path: `accounting_settings/service_presets`
 */
export interface ServicePresetsDocument {
  /** Array με τα presets */
  presets: ServicePreset[];
  /** Timestamp τελευταίας ενημέρωσης (ISO 8601) */
  updatedAt: string;
}
