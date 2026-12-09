/**
 * =============================================================================
 * GET + PUT /api/accounting/setup — Company Setup
 * =============================================================================
 *
 * GET:  Fetch company profile setup
 * PUT:  Save/update company profile setup
 *
 * Auth: withAuth (authenticated users)
 * Rate: standard (60 req/min)
 *
 * 🔑 ADR-964 — **Ενιαία ταυτότητα επιχείρησης**: επωνυμία, ΑΦΜ, ΔΟΥ, ΓΕΜΗ, έδρα, επικοινωνία και ΚΑΔ ζουν
 * **μόνο** στην επαφή της εταιρείας (`companies/{id}.selfContact`). Το GET τα επιστρέφει **συντεθειμένα**
 * (ρόλος ⨝ ταυτότητα, `identitySource`)· το PUT γράφει **μόνο τον ρόλο** και αρνείται με
 * `IDENTITY_LIVES_ON_CONTACT` κάθε πεδίο ταυτότητας — στο σώμα ή στη μάσκα. Τις συνέπειες αλλαγής επωνυμίας,
 * ΓΕΜΗ και έδρας τις κατέχει πλέον η επαφή (`/api/companies/self-contact/identity-changed`).
 *
 * 🔑 ADR-841 §7 Α23 Φ3.2 Γ3 — **μάσκα πεδίων** (Google AIP-134 · Figma · Stripe): ο πελάτης στέλνει
 * όλη τη φόρμα **και** `fields` = ό,τι άλλαξε ο άνθρωπος. Γράφονται **μόνο** αυτά, σε **μία**
 * συναλλαγή μαζί με το ίχνος. Χωρίς `fields` ⇒ πλήρης αντικατάσταση (παλιός πελάτης) · άγνωστο
 * πεδίο ⇒ 400 (AIP-161). Οι συνέπειες κρίνονται από το «πριν/μετά» **της συναλλαγής** — ποτέ από
 * τη φόρμα, ποτέ από δεύτερη ανάγνωση.
 *
 * @module api/accounting/setup
 * @enterprise ADR-ACC-000 §2 Company Data, M-001 Company Setup
 * @enterprise ADR-603 API Route-Handler Factory SSoT
 */

import 'server-only';

import { after } from 'next/server';

import { defineRoute, ok, badRequest } from '@/lib/api/define-route';
import { identityFieldsIn, validateSetupInput } from '@/subapps/accounting/services/setup/company-setup-input';
import { getErrorMessage } from '@/lib/error-utils';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { createModuleLogger } from '@/lib/telemetry';
import { reconcileShowcaseLegalIdentity } from '@/services/company/company-rename.service';
import { createAccountingServices } from '@/subapps/accounting/services/create-accounting-services';
import { createAuditedRepository } from '@/subapps/accounting/services/audited-repository-wrapper';
import { getCompanySetupView } from '@/subapps/accounting/services/repository/accounting-repo-company-setup';
import { ensureFiscalYear } from '@/subapps/accounting/services/fiscal-period-service';
import { fiscalYearOfDay, isAutoOpenableFiscalYear } from '@/subapps/accounting/services/fiscal-year-window';
import { accountingToday } from '@/subapps/accounting/utils/accounting-day';
import type { BusinessStart } from '@/subapps/accounting/types/company';
import type { IAccountingRepository } from '@/subapps/accounting/types/interfaces';
import { parseBusinessStart } from '@/subapps/accounting/services/setup/business-start';
import { parseCompanyVatRegime } from '@/subapps/accounting/services/setup/company-vat-regime';
import {
  changedProfileFields,
  parseProfileFieldMask,
} from '@/subapps/accounting/services/setup/company-profile-field-mask';
import type { CompanySetupInput } from '@/subapps/accounting/types';
import type { CompanyProfileField } from '@/subapps/accounting/types/company';
import type { CompanySetupSaveResult } from '@/subapps/accounting/types/interfaces';
import type { Partner, Member, Shareholder } from '@/subapps/accounting/types/entity';
import {
  validateCompanyEntityArrays,
  deriveShareholderEfkaModes,
} from '@/subapps/accounting/services/validation/entity-arrays-validator';

const logger = createModuleLogger('api/accounting/setup');

/**
 * ADR-841 §7 Α23 — η νομική μορφή του ρόλου τροφοδοτεί τη νομική ταυτότητα της βιτρίνας. Με `after()`: η
 * αλήθεια γράφτηκε, και ο άνθρωπος δεν περιμένει για να δει «Αποθηκεύτηκε». Αποτυχία ⇒ γραμμή `error`, και η
 * επόμενη πράξη το διορθώνει.
 */
function scheduleConsequence(companyId: string, failure: string, task: () => Promise<unknown>): void {
  after(async () => {
    try {
      await task();
    } catch (error) {
      logger.error(failure, { companyId, error: getErrorMessage(error) });
    }
  });
}

/**
 * ADR-ACC-010 §2.1.1 Φ9 — η ΠΡΩΤΕΥΟΥΣΑ διαδρομή της χρήσης (N.7.2 #1, προληπτικά): με τη ρύθμιση της εταιρείας η
 * τρέχουσα χρήση ΥΠΑΡΧΕΙ — ο χρήστης δεν βλέπει ποτέ «δημιουργήστε πρώτα τη χρήση» (Xero / QuickBooks). Ιδεμπότητη:
 * υπάρχουσα (και κλειδωμένη) χρήση μένει άθικτη. Σεβασμός της έναρξης εργασιών (`fiscal-year-window.ts`).
 * Αποτυχία ΔΕΝ ακυρώνει την αποθηκευμένη ρύθμιση: γραμμή `error`, και το δίχτυ του συνόρου καταχώρησης καλύπτει.
 */
async function ensureCurrentFiscalYear(
  repository: IAccountingRepository,
  companyId: string,
  businessStart: BusinessStart | null
): Promise<void> {
  const today = accountingToday();
  const fiscalYear = fiscalYearOfDay(today);
  if (!isAutoOpenableFiscalYear(fiscalYear, today, businessStart)) return;
  try {
    await ensureFiscalYear(repository, fiscalYear, 'setup');
  } catch (error) {
    logger.error('Η τρέχουσα χρήση δεν εξασφαλίστηκε μετά τη ρύθμιση', { companyId, fiscalYear, error: getErrorMessage(error) });
  }
}

/**
 * Τα πεδία του **ρόλου** που τροφοδοτούν τη νομική ταυτότητα της βιτρίνας (`lib/agency/showcase-legal-identity`).
 * ADR-964: αριθμός ΓΕΜΗ, επωνυμία και έδρα ζουν στην επαφή — τις συνέπειές τους τις κατέχει εκείνη.
 */
const LEGAL_IDENTITY_FIELDS: readonly CompanyProfileField[] = ['entityType'];

/** 🔴 Κρίνεται από ό,τι **έγραψε η συναλλαγή** (Γ3) — ποτέ από τη φόρμα, ποτέ από δεύτερη ανάγνωση. */
function scheduleProfileConsequences(companyId: string, saved: CompanySetupSaveResult): void {
  const changed = changedProfileFields(saved.before, saved.after);
  if (changed.some((field) => LEGAL_IDENTITY_FIELDS.includes(field))) {
    scheduleConsequence(companyId, 'Η νομική ταυτότητα της βιτρίνας δεν ανανεώθηκε', () =>
      reconcileShowcaseLegalIdentity(getAdminFirestore(), companyId),
    );
  }
}

// =============================================================================
// GET — Fetch Company Setup
// =============================================================================

export const GET = defineRoute({
  rateLimit: 'standard',
  fallbackError: 'Failed to fetch company setup',
  handler: async ({ auth }) => {
    // ADR-964 — ρόλος + ταυτότητα από ΜΙΑ ανάγνωση· η ταυτότητα υπάρχει και πριν από την πρώτη ρύθμιση.
    const view = await getCompanySetupView(getAdminFirestore(), { companyId: auth.companyId, userId: auth.uid });
    return ok(view);
  },
});

// =============================================================================
// PUT — Save/Update Company Setup
// =============================================================================

export const PUT = defineRoute({
  rateLimit: 'standard',
  fallbackError: 'Failed to save company setup',
  handler: async ({ req, auth }) => {
    const { repository } = createAccountingServices({ companyId: auth.companyId, userId: auth.uid });
    const body = (await req.json()) as Partial<CompanySetupInput> & { fields?: unknown };

    // ADR-964: η ταυτότητα γράφεται ΜΟΝΟ στην επαφή της εταιρείας — λόγος με όνομα, ποτέ σιωπηλή απόρριψη.
    const identityInBody = identityFieldsIn(body as Record<string, unknown>);
    if (identityInBody.length > 0) {
      badRequest('IDENTITY_LIVES_ON_CONTACT', { rejected: identityInBody });
    }

    // Validate required fields
    const validationError = validateSetupInput(body);
    if (validationError) {
      badRequest(validationError);
    }

    // ADR-841 §7 Α23 Φ3.2 Γ3: άγνωστο πεδίο στη μάσκα ⇒ 400, ποτέ γραφή αυθαίρετου κλειδιού (AIP-161).
    const mask = parseProfileFieldMask(body.fields);
    if (mask.kind === 'identity') {
      badRequest('IDENTITY_LIVES_ON_CONTACT', { rejected: mask.rejected });
    }
    if (mask.kind === 'invalid') {
      badRequest('fields contains unknown profile fields', { rejected: mask.rejected });
    }

    // ADR-ACC-023 §1 · ADR-ACC-024 §6.1 α: άκυρη έναρξη ⇒ 400, ποτέ σιωπηλή αποκοπή σε «δεν δηλώθηκε».
    const businessStart = parseBusinessStart((body as Record<string, unknown>).businessStart);
    if (businessStart.kind === 'invalid') {
      badRequest('businessStart must be { date: YYYY-MM-DD, origin: new | continuation } or null');
    }

    // ADR-ACC-003 §22.4: άγνωστο καθεστώς, κωδικός εκτός §8.3 ή αιτία σε κανονικό καθεστώς ⇒ 400.
    const vatRegime = parseCompanyVatRegime(body);
    if (vatRegime.kind === 'invalid') {
      badRequest(vatRegime.reason);
    }

    // Common fields (Firestore compliance: nullable)
    const entityType = (body as Record<string, unknown>).entityType as string ?? 'sole_proprietor';
    const commonFields = {
      profession: body.profession!.trim(),
      bookCategory: body.bookCategory ?? 'simplified',
      vatRegime: vatRegime.kind === 'value' ? vatRegime.vatRegime : 'normal',
      vatExemptionCategory: vatRegime.kind === 'value' ? vatRegime.vatExemptionCategory : null,
      fiscalYearEnd: body.fiscalYearEnd ?? 12,
      currency: 'EUR' as const,
      businessStart: businessStart.kind === 'value' ? businessStart.value : null,
      invoiceSeries: body.invoiceSeries ?? [],
    };

    // Build discriminated union based on entityType
    let data: CompanySetupInput;

    if (entityType === 'ae') {
      const shareCapital = ((body as Record<string, unknown>).shareCapital as number) ?? 0;
      if (shareCapital < 25000) {
        badRequest('AE minimum share capital is €25,000 (Law 4548/2018)');
      }
      data = {
        ...commonFields,
        entityType: 'ae' as const,
        bookCategory: 'double_entry', // Γ' Βιβλία ΥΠΟΧΡΕΩΤΙΚΑ
        shareholders: ((body as Record<string, unknown>).shareholders as Shareholder[]) ?? [],
        shareCapital,
      };
    } else if (entityType === 'epe') {
      data = {
        ...commonFields,
        entityType: 'epe' as const,
        bookCategory: 'double_entry', // Γ' Βιβλία ΥΠΟΧΡΕΩΤΙΚΑ
        members: ((body as Record<string, unknown>).members as Member[]) ?? [],
        shareCapital: ((body as Record<string, unknown>).shareCapital as number) ?? 0,
      };
    } else if (entityType === 'oe') {
      data = {
        ...commonFields,
        entityType: 'oe' as const,
        partners: ((body as Record<string, unknown>).partners as Partner[]) ?? [],
      };
    } else {
      data = {
        ...commonFields,
        entityType: 'sole_proprietor' as const,
        efkaCategory: ((body as Record<string, unknown>).efkaCategory as 1 | 2 | 3 | 4 | 5 | 6) ?? 1,
      };
    }

    // ADR-440: the live write path is the SSoT for partners/members/shareholders.
    // Re-derive ΑΕ EFKA mode server-side (never trust the client for derived fields)
    // and validate the entity arrays (money-affecting: dividend/profit sums = 100%).
    if (data.entityType === 'ae') {
      data = { ...data, shareholders: deriveShareholderEfkaModes(data.shareholders) };
    }
    const entityArraysError = validateCompanyEntityArrays(data);
    if (entityArraysError) {
      badRequest(entityArraysError);
    }

    // ADR-440 · Γ3: audited repository ⇒ μία συναλλαγή — μάσκα πεδίων + ίχνος (ιδιοκτησία).
    const auditedRepository = createAuditedRepository(repository, auth.uid, auth.companyId);
    const saved = await auditedRepository.saveCompanySetup(data, {
      fields: mask.kind === 'fields' ? mask.fields : undefined,
    });

    scheduleProfileConsequences(auth.companyId, saved);
    await ensureCurrentFiscalYear(repository, auth.companyId, saved.after.businessStart ?? null);

    return ok();
  },
});
