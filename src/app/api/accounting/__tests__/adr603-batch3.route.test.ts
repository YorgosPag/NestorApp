/**
 * Contract tests — ADR-603 accounting migration batch-3 (heavy routes).
 *
 * Proves each defineRoute-migrated heavy route is BYTE-IDENTICAL to its previous
 * inline handler: same envelopes, status codes, messages and the contract-risky
 * shapes — through the REAL factory + REAL safeParseBody / safeJsonBody + REAL
 * zod schemas (invoice-schemas, bank-match-validation):
 *
 *   - invoices/[id]:            403 immutability, 409 already-cancelled,
 *                               DELETE dual success shapes (voided / credit_note),
 *                               400 unknown-status, 404, 400 no-fields
 *   - invoices/[id]/send-email: 400 Invalid JSON, 422 (no email / required),
 *                               404, 502 mailgun-fail, success shape
 *   - bank/match:              object-`error` problemResponse passthrough (404/409),
 *                               400 zod union, success `{...result, version}`
 *   - bank/reconcile:          403 segregation (object error) + 403 admin-only
 *                               (string error, checked BEFORE parse), 400/409
 *                               problemResponse, dual success shapes
 *
 * @enterprise ADR-603 API Route-Handler Factory SSoT
 */

jest.mock('next/server', () =>
  jest.requireActual<typeof import('@/test-utils/next-response-json-mock')>('@/test-utils/next-response-json-mock')
    .nextServerJsonMock(),
);

jest.mock('@/lib/middleware/with-rate-limit', () => ({
  withHighRateLimit: <T>(h: T) => h,
  withStandardRateLimit: <T>(h: T) => h,
  withSensitiveRateLimit: <T>(h: T) => h,
  withHeavyRateLimit: <T>(h: T) => h,
  withWebhookRateLimit: <T>(h: T) => h,
  withTelegramRateLimit: <T>(h: T) => h,
}));

var authCtx = {
  uid: 'user_1',
  companyId: 'comp_1',
  email: 'g@example.com',
  globalRole: 'company_admin',
  mfaEnrolled: true,
  isAuthenticated: true as const,
};

/**
 * 🔴 **Ο MOCK ΕΙΝΑΙ ΠΙΣΤΟΣ, ΚΑΙ ΔΕΝ ΗΤΑΝ** (ADR-801 §2.10 / §2.11).
 *
 * Μέχρι τη Φάση Β αγνοούσε τις **επιλογές** του `withAuth`, οπότε η άγκυρα
 * *«non-admin → 403»* περνούσε **επειδή ο handler έκανε τον έλεγχο** — ποτέ επειδή
 * η **διαδρομή** ήταν φρουρημένη. Μόλις ο φρουρός ανέβηκε στη δήλωση, ένα mock που
 * δεν διαβάζει τη δήλωση θα ανέφερε «καμία προστασία» σε **φρουρημένη** διαδρομή.
 *
 * Τιμά πλέον το `requiredGlobalRoles` **και** το `roleRequiredResponse`, δηλαδή
 * ελέγχει την **πραγματική** προστασία. Ίδια θεραπεία με τις δύο σουίτες migration
 * του §2.10.
 */
jest.mock('@/lib/auth', () => ({
  ADMINISTRATIVE_ROLES: ['super_admin', 'company_admin'],
  BYPASS_ROLES: ['super_admin'],
  withAuth: (
    callback: (...args: unknown[]) => Promise<unknown>,
    options?: {
      requiredGlobalRoles?: string | readonly string[];
      roleRequiredResponse?: (roles: readonly string[]) => unknown;
    },
  ) => async (request: unknown, segmentData?: unknown) => {
    const required = options?.requiredGlobalRoles;
    if (required !== undefined) {
      const roles = Array.isArray(required) ? required : [required as string];
      if (!roles.includes(authCtx.globalRole)) {
        // ⚠️ ΤΟ ΕΦΕΔΡΙΚΟ ΠΕΡΝΑΕΙ ΑΠΟ ΤΟ **MOCKΑΡΙΣΜΕΝΟ** `next/server` (ADR-806 §7 #1).
        // Ήταν γραμμένο ως σκέτο `NextResponse.json(...)` — όνομα που **δεν υπάρχει σε
        // αυτή την εμβέλεια**: το `MockNextResponse` ζει στο κλείσιμο του *άλλου*
        // factory. Λανθάνον `ReferenceError`, αόρατο σήμερα μόνο επειδή **κάθε**
        // φρουρημένη διαδρομή της σουίτας δίνει `roleRequiredResponse` ⇒ ο κλάδος δεν
        // αποτιμάται ποτέ. Η πρώτη διαδρομή με `requiredGlobalRoles` ΧΩΡΙΣ δικό της
        // σώμα θα έσκαγε με μήνυμα που δεν λέει τίποτα για την προστασία που δοκιμάζει.
        const { NextResponse } = require('next/server') as typeof import('next/server');
        return options?.roleRequiredResponse
          ? options.roleRequiredResponse(roles)
          : NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
      }
    }
    return callback(request, authCtx, { cache: true }, segmentData);
  },
  logAuditEvent: jest.fn(async () => undefined),
  logFinancialTransition: jest.fn(async () => undefined),
}));

jest.mock('@/lib/telemetry/Logger', () => ({
  createModuleLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));

var repo = {
  // invoices/[id]
  getInvoice: jest.fn(),
  updateInvoice: jest.fn(async () => undefined),
  // ADR-ACC-010 §2.1.1 Φ8: η ακύρωση ρωτά πρώτα αν υπάρχει εγγραφή Ε-Ε (για τον έλεγχο της σημερινής περιόδου).
  getJournalEntryByInvoiceId: jest.fn(async () => null),
  getCompanySetup: jest.fn(async () => null),
  // ADR-963 §4.4: η ακύρωση προχείρου παγώνει τους λογαριασμούς πληρωμής ⇒ ο ζωντανός εκδότης τους διαβάζει.
  getBankAccounts: jest.fn(async () => []),
  // bank
  getBankTransaction: jest.fn(),
  updateBankTransaction: jest.fn(async () => undefined),
};

var matchingEngine = {
  matchTransaction: jest.fn(async () => ({ status: 'matched', confidence: 0.9 })),
  matchGroup: jest.fn(async () => ({ matched: 2 })),
};

jest.mock('@/subapps/accounting/services/create-accounting-services', () => ({
  createAccountingServices: () => ({
    repository: repo,
    matchingEngine,
    service: {},
    vatEngine: {},
    taxEngine: {},
  }),
}));

var svcExtras = {
  refreshCustomerBalance: jest.fn(async () => true),
};

jest.mock('@/subapps/accounting/services', () => ({
  refreshCustomerBalance: (...a: unknown[]) => svcExtras.refreshCustomerBalance(...a),
}));

var reversal = {
  reverseJournalEntryForCancelledInvoice: jest.fn(async () => ({ reversalEntryId: 'rev_1' })),
  createCreditNoteForInvoice: jest.fn(async () => ({
    creditNoteId: 'cn_1',
    creditNoteNumber: 'CN-1',
    reversalEntryId: 'rev_2',
  })),
};

jest.mock('@/subapps/accounting/services/reversal-service', () => ({
  reverseJournalEntryForCancelledInvoice: (...a: unknown[]) => reversal.reverseJournalEntryForCancelledInvoice(...a),
  createCreditNoteForInvoice: (...a: unknown[]) => reversal.createCreditNoteForInvoice(...a),
}));

jest.mock('@/subapps/accounting/services/repository/firestore-helpers', () => ({
  getFiscalYearFromDate: () => 2026,
}));

var bankExtras = {
  validatePostingAllowed: jest.fn(async () => ({ allowed: true, periodId: 'p1', periodStatus: 'OPEN' })),
  logAccountingEvent: jest.fn(async () => undefined),
};

jest.mock('@/subapps/accounting/services/fiscal-period-service', () => ({
  validatePostingAllowed: (...a: unknown[]) => bankExtras.validatePostingAllowed(...a),
}));

jest.mock('@/subapps/accounting/services/accounting-audit-service', () => ({
  logAccountingEvent: (...a: unknown[]) => bankExtras.logAccountingEvent(...a),
}));

// ── send-email dependency mocks ─────────────────────────────────────────────
var mailgun = { result: { success: true, messageId: 'mg_1', error: null } as { success: boolean; messageId: string | null; error: string | null } };
var orgResolver = { result: null as null | { email: string; source: string } };

// ADR-ACC-018 §16 — ο σύνδεσμος πληρωμής του email. Προεπιλογή: κανένας (το email φεύγει όπως πριν).
var paymentLink = {
  minted: null as null | { shareId: string; url: string },
  mint: jest.fn(),
  revoke: jest.fn(async () => undefined),
};

jest.mock('@/server/accounting/public-invoice/invoice-email-payment-link', () => ({
  mintInvoiceEmailPaymentLink: (...a: unknown[]) => { paymentLink.mint(...a); return Promise.resolve(paymentLink.minted); },
  revokeInvoiceEmailPaymentLink: (...a: unknown[]) => paymentLink.revoke(...a),
}));

jest.mock('@/lib/firebaseAdmin', () => ({ getAdminFirestore: () => ({}) }));

// ADR-964 — ο ζωντανός εκδότης παίρνει την ταυτότητα από τη ΜΙΑ σύνθεση (ρόλος ⨝ επαφή της εταιρείας).
// Οι σουίτες εδώ κρίνουν λογαριασμούς/λογότυπο/αποστολή· η ταυτότητα είναι σταθερή και ταιριάζει με το `fullInvoice`.
var companyProfile = {
  record: {
    stored: { profession: 'Μηχανικός' },
    identity: {
      businessName: 'Pagonis', vatNumber: '123456789', taxOffice: 'ΔΟΥ Α', gemiNumber: null,
      address: 'Str 1', city: 'Athens', postalCode: '11111', phone: '210', mobile: null, email: 'i@x.com',
      website: 'x.com', mainKad: { code: '71.11', description: 'Αρχιτεκτονικές υπηρεσίες', type: 'primary', activeFrom: '' },
      secondaryKads: [],
    },
    identitySource: 'contact',
    selfContactId: 'cont_self',
  },
};
jest.mock('@/server/company/company-profile-record.server', () => ({
  readCompanyProfileRecord: jest.fn(async () => companyProfile.record),
}));

// ADR-ACC-018 §17.3 — το λογότυπο του χώρου: ο ζωντανός εκδότης ρωτά την πηγή, το PDF διαβάζει τα bytes της αναφοράς.
var brandLogo = { current: null as null | Record<string, unknown> };
jest.mock('@/server/company/brand-logo-read.server', () => ({
  readCompanyBrandLogo: jest.fn(async () => brandLogo.current),
}));
jest.mock('@/server/company/brand-logo-image.server', () => ({
  readPdfBrandImage: jest.fn(async () => null),
}));

// ADR-ACC-018 §16 — το route φτάνει στο PDF μόνο μέσω του ΕΝΟΣ module εγγράφου (λογότυπο · όνομα · απόδοση).
jest.mock('@/subapps/accounting/services/pdf/invoice-pdf-document', () => ({
  renderInvoicePdfDocument: jest.fn(async () => ({ output: () => new ArrayBuffer(16) })),
  invoicePdfFilename: () => 'A-1_ACME_LTD_20260115.pdf',
}));

jest.mock('@/subapps/accounting/services/email/invoice-email-template', () => ({
  buildInvoiceEmailContent: () => '<p>content</p>',
  buildInvoiceEmailSubject: () => 'Subject',
  buildInvoiceEmailPlainText: () => 'text',
  detectInvoiceEmailLanguage: () => 'el',
  invoiceIssuerEmailFrame: () => ({ companyName: 'Issuer' }),
}));

jest.mock('@/services/email-templates/base-email-template', () => ({
  wrapInBrandedTemplate: () => '<html></html>',
}));

jest.mock('@/services/ai-pipeline/shared/mailgun-sender', () => ({
  sendReplyViaMailgun: jest.fn(async () => mailgun.result),
}));

jest.mock('@/services/org-structure/org-routing-resolver', () => ({
  resolveContactDepartmentEmail: jest.fn(async () => orgResolver.result),
}));

jest.mock('@/subapps/accounting/services/pdf/invoice-pdf-template', () => ({
  renderInvoicePDF: jest.fn(async () => ({ output: () => new ArrayBuffer(16) })),
}), { virtual: true });

jest.mock('@/subapps/accounting/services/pdf/logo-data', () => ({
  PAGONIS_LOGO_BASE64: 'data:image/png;base64,AAAA',
}), { virtual: true });

import type { NextRequest } from 'next/server';
import { GET as invGet, PATCH as invPatch, DELETE as invDelete } from '../invoices/[id]/route';
import { POST as emailPost } from '../invoices/[id]/send-email/route';
import { POST as matchPost } from '../bank/match/route';
import { POST as reconcilePost, PATCH as reconcilePatch } from '../bank/reconcile/route';

interface Envelope {
  status: number;
  json: () => Promise<Record<string, unknown>>;
}
type Seg<T> = { params: Promise<T> };

function req(body?: unknown, url = 'https://app.test/api/accounting/x'): NextRequest {
  return {
    url,
    method: body === undefined ? 'GET' : 'POST',
    json: async () => {
      if (body === '__BAD_JSON__') throw new SyntaxError('bad json');
      return body;
    },
  } as unknown as NextRequest;
}

const seg = (id = 'inv_1'): Seg<{ id: string }> => ({ params: Promise.resolve({ id }) });

function fullInvoice(overrides: Record<string, unknown> = {}) {
  return {
    series: 'A',
    number: '1',
    issueDate: '2026-01-15',
    customer: { name: 'ACME LTD', country: 'GR', contactId: null },
    issuer: {
      name: 'Pagonis', phone: '210', email: 'i@x.com', address: 'Str 1',
      city: 'Athens', postalCode: '11111', website: 'x.com', bankAccounts: [],
    },
    emailHistory: [],
    mydata: { status: 'draft' },
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  authCtx.globalRole = 'company_admin';
  authCtx.email = 'g@example.com';
  repo.getCompanySetup.mockResolvedValue(null);
  bankExtras.validatePostingAllowed.mockResolvedValue({ allowed: true, periodId: 'p1', periodStatus: 'OPEN' });
  mailgun.result = { success: true, messageId: 'mg_1', error: null };
  orgResolver.result = null;
  paymentLink.minted = null;
  brandLogo.current = null;
});

// ADR-ACC-018 §17.3 — το τρέχον λογότυπο του χώρου (πλήρες `companies/{id}.brandLogo`) και η αναφορά που παγώνει.
const LOGO_REF = {
  storagePath: 'companies/comp_1/entities/company/comp_1/domains/admin/categories/photos/files/file_new.png',
  generation: '1700000000000002', sha256: 'b'.repeat(64), contentType: 'image/png', width: 900, height: 300,
};
const CURRENT_BRAND_LOGO = { ...LOGO_REF, fileId: 'file_new', sizeBytes: 4096, updatedAt: '2026-11-24T10:00:00.000Z' };
const OLD_LOGO_REF = { ...LOGO_REF, storagePath: LOGO_REF.storagePath.replace('file_new', 'file_old'), sha256: 'a'.repeat(64) };

// ===========================================================================
// invoices/[id]
// ===========================================================================

describe('invoices/[id] — GET/PATCH/DELETE', () => {
  it('GET found (εκδομένο) → 200 { success:true, data:invoice } — το στιγμιότυπο ως έχει', async () => {
    const issued = fullInvoice({ mydata: { status: 'accepted' }, paymentMethod: 'bank_transfer' });
    repo.getInvoice.mockResolvedValue(issued);
    const res = (await invGet(req(), seg())) as Envelope;
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: issued });
  });

  it('GET πρόχειρο → οι οδηγίες πληρωμής του σημερινού μητρώου, όχι της δημιουργίας (ADR-ACC-018 §15.2)', async () => {
    const stale = [{ bankName: 'X', iban: 'GR00', bic: 'PIABORAA', holderName: 'P', isDefault: true }];
    repo.getInvoice.mockResolvedValue(fullInvoice({ paymentMethod: 'cash', issuer: { ...fullInvoice().issuer, bankAccounts: stale } }));
    const res = (await invGet(req(), seg())) as Envelope;
    expect(res.status).toBe(200);
    // Μετρητά ⇒ ο resolver δεν τυπώνει λογαριασμούς· το παλιό στιγμιότυπο δεν φτάνει στον browser.
    expect(await res.json()).toMatchObject({ data: { issuer: { bankAccounts: [] } } });
  });

  it('GET πρόχειρο → το ΤΡΕΧΟΝ λογότυπο του χώρου, μόνο τα πεδία της αναφοράς (ADR-ACC-018 §17.3)', async () => {
    brandLogo.current = CURRENT_BRAND_LOGO;
    repo.getInvoice.mockResolvedValue(fullInvoice({ paymentMethod: 'cash', issuer: { ...fullInvoice().issuer, logo: OLD_LOGO_REF } }));
    const res = (await invGet(req(), seg())) as Envelope;
    const body = await res.json() as { data: { issuer: { logo: unknown } } };
    expect(body.data.issuer.logo).toEqual(LOGO_REF); // όχι fileId/sizeBytes/updatedAt — και όχι το παλιό
  });

  it('GET πρόχειρο σε χώρο χωρίς λογότυπο → logo null (ποτέ ξένο ή ενσωματωμένο σήμα)', async () => {
    repo.getInvoice.mockResolvedValue(fullInvoice({ paymentMethod: 'cash', issuer: { ...fullInvoice().issuer, logo: OLD_LOGO_REF } }));
    const res = (await invGet(req(), seg())) as Envelope;
    expect(await res.json()).toMatchObject({ data: { issuer: { logo: null } } });
  });

  it('GET εκδομένο → το παγωμένο λογότυπο, ακόμη κι αν άλλαξε το τρέχον του χώρου', async () => {
    brandLogo.current = CURRENT_BRAND_LOGO;
    const issued = fullInvoice({ mydata: { status: 'sent' }, issuer: { ...fullInvoice().issuer, logo: OLD_LOGO_REF } });
    repo.getInvoice.mockResolvedValue(issued);
    const res = (await invGet(req(), seg())) as Envelope;
    expect(await res.json()).toEqual({ success: true, data: issued });
  });

  it('PATCH πρόχειρου με issuer → ο server αντικαθιστά το logo που έστειλε ο browser', async () => {
    brandLogo.current = CURRENT_BRAND_LOGO;
    repo.getInvoice.mockResolvedValue(fullInvoice());
    const forged = { ...fullInvoice().issuer, logo: { ...LOGO_REF, storagePath: 'companies/comp_other/x.png' } };
    const res = (await invPatch(req({ issuer: forged }), seg())) as Envelope;
    expect(res.status).toBe(200);
    const [, update] = repo.updateInvoice.mock.calls[0] as unknown as [string, { issuer: { logo: unknown } }];
    expect(update.issuer.logo).toEqual(LOGO_REF);
  });

  it('GET not found → 404 Invoice not found', async () => {
    repo.getInvoice.mockResolvedValue(null);
    const res = (await invGet(req(), seg())) as Envelope;
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('Invoice not found');
  });

  it('PATCH empty body → 400 No update fields provided', async () => {
    const res = (await invPatch(req({}), seg())) as Envelope;
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('No update fields provided');
  });

  it('PATCH immutable status → 403 exact message', async () => {
    repo.getInvoice.mockResolvedValue({ mydata: { status: 'sent' }, customer: {} });
    const res = (await invPatch(req({ notes: 'x' }), seg())) as Envelope;
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe(
      "Cannot edit invoice with myDATA status 'sent'. Only draft or rejected invoices are editable."
    );
  });

  it('PATCH not found → 404', async () => {
    repo.getInvoice.mockResolvedValue(null);
    const res = (await invPatch(req({ notes: 'x' }), seg())) as Envelope;
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('Invoice not found');
  });

  it('PATCH ok → 200 { data:{ invoiceId, updated:true } }', async () => {
    repo.getInvoice.mockResolvedValue({ mydata: { status: 'draft' }, customer: {} });
    const res = (await invPatch(req({ notes: 'x' }), seg())) as Envelope;
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { invoiceId: 'inv_1', updated: true } });
  });

  it('DELETE already cancelled → 409', async () => {
    repo.getInvoice.mockResolvedValue({ mydata: { status: 'cancelled' } });
    const res = (await invDelete(req({ reasonCode: 'DUPLICATE' }), seg())) as Envelope;
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('Invoice is already cancelled');
  });

  it('DELETE voidable (draft) → 200 action:voided + reversalEntryId', async () => {
    repo.getInvoice.mockResolvedValue({
      mydata: { status: 'draft' }, customer: {}, issueDate: '2026-01-01', issuer: { name: 'Εκδότης' }, series: 'A', number: 1,
    });
    const res = (await invDelete(req({ reasonCode: 'DUPLICATE' }), seg())) as Envelope;
    expect(res.status).toBe(200);
    // ADR-963 §4.4: το πάγωμα γράφεται στην ΙΔΙΑ εγγραφή που ακυρώνει.
    // ADR-964: παγώνει ο εκδότης του SERVER (ταυτότητα της επαφής + ΚΑΔ) — ποτέ το «Εκδότης» που κουβαλούσε το πρόχειρο.
    expect(repo.updateInvoice).toHaveBeenCalledWith('inv_1', expect.objectContaining({
      issuer: expect.objectContaining({
        name: 'Pagonis', vatNumber: '123456789', profession: 'Μηχανικός',
        kad: { code: '71.11', description: 'Αρχιτεκτονικές υπηρεσίες' }, bankAccounts: [],
      }),
      mydata: expect.objectContaining({ status: 'cancelled' }),
      paymentAccountIds: [],
    }));
    expect(await res.json()).toEqual({
      success: true,
      data: { invoiceId: 'inv_1', action: 'voided', cancelled: true, reversalEntryId: 'rev_1' },
    });
  });

  it('DELETE credit-note (sent) → 200 action:credit_note_issued', async () => {
    repo.getInvoice.mockResolvedValue({ mydata: { status: 'sent' }, customer: {}, issueDate: '2026-01-01' });
    const res = (await invDelete(req({ reasonCode: 'GOODS_RETURNED' }), seg())) as Envelope;
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: {
        invoiceId: 'inv_1', action: 'credit_note_issued',
        creditNoteId: 'cn_1', creditNoteNumber: 'CN-1', reversalEntryId: 'rev_2',
      },
    });
  });

  it('DELETE unknown status → 400 Cannot cancel', async () => {
    repo.getInvoice.mockResolvedValue({ mydata: { status: 'weird' } });
    const res = (await invDelete(req({ reasonCode: 'DUPLICATE' }), seg())) as Envelope;
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Cannot cancel invoice with status 'weird'");
  });

  it('DELETE not found → 404', async () => {
    repo.getInvoice.mockResolvedValue(null);
    const res = (await invDelete(req({ reasonCode: 'DUPLICATE' }), seg())) as Envelope;
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('Invoice not found');
  });
});

// ===========================================================================
// invoices/[id]/send-email
// ===========================================================================

describe('invoices/[id]/send-email — POST', () => {
  it('invalid JSON → 400 Invalid JSON body', async () => {
    const res = (await emailPost(req('__BAD_JSON__'), seg())) as Envelope;
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Invalid JSON body');
  });

  it('no recipient + no contact → 422 required', async () => {
    const res = (await emailPost(req({}), seg())) as Envelope;
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe('recipientEmail or customerContactId required');
  });

  it('contactId with no accounting email → 422', async () => {
    orgResolver.result = null;
    const res = (await emailPost(req({ customerContactId: 'c_1' }), seg())) as Envelope;
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe('No accounting email found for contact');
  });

  it('valid email but invoice not found → 404', async () => {
    repo.getInvoice.mockResolvedValue(null);
    const res = (await emailPost(req({ recipientEmail: 'c@x.com' }), seg())) as Envelope;
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('Invoice not found');
  });

  it('mailgun failure → 502 with a GENERIC message; the provider text stays in the log (ADR-603 §Ασπίδα)', async () => {
    repo.getInvoice.mockResolvedValue(fullInvoice());
    mailgun.result = { success: false, messageId: null, error: 'SMTP down: api key key-123 rejected' };
    const res = (await emailPost(req({ recipientEmail: 'c@x.com' }), seg())) as Envelope;
    expect(res.status).toBe(502);
    const payload = await res.json();
    expect(payload.error).toBe('Mailgun delivery failed');
    expect(JSON.stringify(payload)).not.toContain('key-123');
  });

  it('success → 200 { data:{ mailgunMessageId, recipientEmail, subject } }', async () => {
    repo.getInvoice.mockResolvedValue(fullInvoice());
    mailgun.result = { success: true, messageId: 'mg_9', error: null };
    const res = (await emailPost(req({ recipientEmail: 'c@x.com' }), seg())) as Envelope;
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: { mailgunMessageId: 'mg_9', recipientEmail: 'c@x.com', subject: 'Subject' },
    });
  });

  it('ADR-ACC-018 §16: the minted payment link is recorded on the email entry and NOT revoked on success', async () => {
    repo.getInvoice.mockResolvedValue(fullInvoice());
    paymentLink.minted = { shareId: 'shr_1', url: 'https://app.test/shared/tok' };
    const res = (await emailPost(req({ recipientEmail: 'c@x.com' }), seg())) as Envelope;
    expect(res.status).toBe(200);
    expect(paymentLink.mint).toHaveBeenCalledWith(expect.anything(), { uid: expect.any(String), companyId: expect.any(String) },
      expect.objectContaining({ series: 'A' }), 'c@x.com');
    const [, update] = repo.updateInvoice.mock.calls[0] as unknown as [string, { emailHistory: Array<{ paymentLinkShareId: string | null }> }];
    expect(update.emailHistory.at(-1)?.paymentLinkShareId).toBe('shr_1');
    expect(paymentLink.revoke).not.toHaveBeenCalled();
  });

  it('ADR-ACC-018 §17.3: το PDF παίρνει τα bytes της αναφοράς του τιμολογίου, και το πρόχειρο κρατά ό,τι στάλθηκε', async () => {
    brandLogo.current = CURRENT_BRAND_LOGO;
    repo.getInvoice.mockResolvedValue(fullInvoice());
    const { readPdfBrandImage } = jest.requireMock('@/server/company/brand-logo-image.server') as { readPdfBrandImage: jest.Mock };
    const { renderInvoicePdfDocument } = jest.requireMock('@/subapps/accounting/services/pdf/invoice-pdf-document') as { renderInvoicePdfDocument: jest.Mock };
    const image = { bytes: new Uint8Array([1]), format: 'PNG', width: 900, height: 300, sha256: LOGO_REF.sha256 };
    readPdfBrandImage.mockResolvedValueOnce(image);
    const res = (await emailPost(req({ recipientEmail: 'c@x.com' }), seg())) as Envelope;
    expect(res.status).toBe(200);
    expect(readPdfBrandImage).toHaveBeenCalledWith(LOGO_REF, 'comp_1');
    expect(renderInvoicePdfDocument).toHaveBeenCalledWith(expect.objectContaining({ logo: image }));
    const [, update] = repo.updateInvoice.mock.calls[0] as unknown as [string, { issuer: { logo: unknown } }];
    expect(update.issuer.logo).toEqual(LOGO_REF);
  });

  it('ADR-ACC-018 §17.3: εκδομένο χωρίς issuer.logo (πριν τη Φ1β) ⇒ PDF χωρίς λογότυπο', async () => {
    brandLogo.current = CURRENT_BRAND_LOGO;
    repo.getInvoice.mockResolvedValue(fullInvoice({ mydata: { status: 'accepted' } }));
    const { readPdfBrandImage } = jest.requireMock('@/server/company/brand-logo-image.server') as { readPdfBrandImage: jest.Mock };
    const res = (await emailPost(req({ recipientEmail: 'c@x.com' }), seg())) as Envelope;
    expect(res.status).toBe(200);
    expect(readPdfBrandImage).toHaveBeenCalledWith(null, 'comp_1');
  });

  it('ADR-ACC-018 §16: delivery failure revokes the payment link — nobody received it', async () => {
    repo.getInvoice.mockResolvedValue(fullInvoice());
    paymentLink.minted = { shareId: 'shr_2', url: 'https://app.test/shared/tok' };
    mailgun.result = { success: false, messageId: null, error: 'down' };
    const res = (await emailPost(req({ recipientEmail: 'c@x.com' }), seg())) as Envelope;
    expect(res.status).toBe(502);
    expect(paymentLink.revoke).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'shr_2');
  });
});

// ===========================================================================
// bank/match
// ===========================================================================

describe('bank/match — POST', () => {
  const single = { transactionId: 't1', entityId: 'e1', entityType: 'invoice' };

  it('zod invalid → 400 Validation failed', async () => {
    const res = (await matchPost(req({}))) as Envelope;
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Validation failed');
  });

  it('transaction not found → 404 object error TRANSACTION_NOT_FOUND', async () => {
    repo.getBankTransaction.mockResolvedValue(null);
    const res = (await matchPost(req(single))) as Envelope;
    expect(res.status).toBe(404);
    const err = (await res.json()).error as Record<string, unknown>;
    expect(err.code).toBe('TRANSACTION_NOT_FOUND');
    expect(err.status).toBe(404);
  });

  it('already matched → 409 object error ALREADY_MATCHED', async () => {
    repo.getBankTransaction.mockResolvedValue({ matchStatus: 'manual_matched', direction: 'credit', amount: 100 });
    const res = (await matchPost(req(single))) as Envelope;
    expect(res.status).toBe(409);
    expect(((await res.json()).error as Record<string, unknown>).code).toBe('ALREADY_MATCHED');
  });

  // ADR-ACC-010 §2.1.1 Φ7: ο κωδικός είναι ΤΟ `denial` του `validatePostingAllowed` — όχι εκ νέου απόφαση από το
  // `periodStatus`. Ως 2026-10-16 το ομαδικό ταίριασμα έλεγε `PERIOD_CLOSED` και για περίοδο που ΔΕΝ υπάρχει.
  const denied = (denial: 'PERIOD_CLOSED' | 'PERIOD_LOCKED' | 'PERIOD_NOT_FOUND') => ({
    allowed: false, denial, postingDate: '2026-01-05', periodId: null, periodStatus: null, fiscalYear: null, periodNumber: null,
  });
  const unmatched = { matchStatus: 'unmatched', direction: 'credit', amount: 100, version: 0, transactionDate: '2026-01-05' };

  it.each(['PERIOD_CLOSED', 'PERIOD_LOCKED', 'PERIOD_NOT_FOUND'] as const)('μονό: άρνηση περιόδου %s ⇒ 409 με τον ΙΔΙΟ κωδικό, κανένα ταίριασμα', async (denial) => {
    repo.getBankTransaction.mockResolvedValue(unmatched);
    bankExtras.validatePostingAllowed.mockResolvedValue(denied(denial));
    const res = (await matchPost(req(single))) as Envelope;
    expect(res.status).toBe(409);
    const err = (await res.json()).error as Record<string, unknown>;
    expect(err.code).toBe(denial);
    expect(err.meta).toMatchObject({ postingDate: '2026-01-05' });
    expect(repo.updateBankTransaction).not.toHaveBeenCalled();
  });

  it('ομαδικό: ανύπαρκτη περίοδος ⇒ PERIOD_NOT_FOUND (όχι PERIOD_CLOSED)', async () => {
    repo.getBankTransaction.mockResolvedValue(unmatched);
    bankExtras.validatePostingAllowed.mockResolvedValue(denied('PERIOD_NOT_FOUND'));
    const res = (await matchPost(req({
      transactionIds: ['t1'], entityRefs: [{ entityId: 'e1', entityType: 'invoice', amount: 100 }],
    }))) as Envelope;
    expect(res.status).toBe(409);
    const err = (await res.json()).error as Record<string, unknown>;
    expect(err.code).toBe('PERIOD_NOT_FOUND');
    expect(err.meta).toMatchObject({ transactionId: 't1' });
  });

  it('success → 200 { data:{ ...result, version } }', async () => {
    repo.getBankTransaction.mockResolvedValue({ matchStatus: 'unmatched', direction: 'credit', amount: 100, version: 0 });
    const res = (await matchPost(req(single))) as Envelope;
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: { status: 'matched', confidence: 0.9, version: 1 },
    });
    expect(repo.updateBankTransaction).toHaveBeenCalledWith('t1', { version: 1, matchedByName: 'g@example.com' });
  });
});

// ===========================================================================
// bank/reconcile
// ===========================================================================

describe('bank/reconcile — POST reconcile', () => {
  it('not matched → 400 object error NOT_MATCHED', async () => {
    repo.getBankTransaction.mockResolvedValue({ matchStatus: 'unmatched' });
    const res = (await reconcilePost(req({ transactionId: 't1' }))) as Envelope;
    expect(res.status).toBe(400);
    expect(((await res.json()).error as Record<string, unknown>).code).toBe('NOT_MATCHED');
  });

  it('already reconciled → 409 object error ALREADY_RECONCILED', async () => {
    repo.getBankTransaction.mockResolvedValue({ matchStatus: 'reconciled' });
    const res = (await reconcilePost(req({ transactionId: 't1' }))) as Envelope;
    expect(res.status).toBe(409);
    expect(((await res.json()).error as Record<string, unknown>).code).toBe('ALREADY_RECONCILED');
  });

  it('segregation violation (self-matched, non-super_admin) → 403 object error', async () => {
    repo.getBankTransaction.mockResolvedValue({ matchStatus: 'manual_matched', matchedByName: 'g@example.com', version: 0 });
    const res = (await reconcilePost(req({ transactionId: 't1' }))) as Envelope;
    expect(res.status).toBe(403);
    expect(((await res.json()).error as Record<string, unknown>).code).toBe('SEGREGATION_VIOLATION');
  });

  it('success → 200 { data:{ status:reconciled, version } }', async () => {
    repo.getBankTransaction.mockResolvedValue({ matchStatus: 'manual_matched', matchedByName: 'other@x.com', version: 0 });
    const res = (await reconcilePost(req({ transactionId: 't1' }))) as Envelope;
    expect(res.status).toBe(200);
    const payload = await res.json();
    expect(payload.success).toBe(true);
    expect((payload.data as Record<string, unknown>).status).toBe('reconciled');
    expect((payload.data as Record<string, unknown>).version).toBe(1);
  });
});

describe('bank/reconcile — PATCH admin unlock', () => {
  it('non-admin → 403 STRING error, BEFORE zod parse (invalid body still 403)', async () => {
    authCtx.globalRole = 'accountant';
    const res = (await reconcilePatch(req({}))) as Envelope;
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('Only admin can unlock reconciled transactions');
  });

  it('admin + not reconciled → 400 object error NOT_RECONCILED', async () => {
    repo.getBankTransaction.mockResolvedValue({ matchStatus: 'manual_matched' });
    const res = (await reconcilePatch(req({ transactionId: 't1', reason: 'valid reason' }))) as Envelope;
    expect(res.status).toBe(400);
    expect(((await res.json()).error as Record<string, unknown>).code).toBe('NOT_RECONCILED');
  });

  it('admin unlock success → 200 { data:{ status:manual_matched, reason, version } }', async () => {
    repo.getBankTransaction.mockResolvedValue({ matchStatus: 'reconciled', version: 0 });
    const res = (await reconcilePatch(req({ transactionId: 't1', reason: 'valid reason' }))) as Envelope;
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: { transactionId: 't1', status: 'manual_matched', unlockedBy: 'user_1', reason: 'valid reason', version: 1 },
    });
  });
});
