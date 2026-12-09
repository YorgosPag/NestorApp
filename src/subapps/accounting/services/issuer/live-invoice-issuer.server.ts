import 'server-only';

/**
 * @fileoverview **Ο εκδότης τον γράφει ΜΟΝΟ ο server** — ταυτότητα + ΚΑΔ (ADR-964), οδηγίες πληρωμής (§15),
 *   λογότυπο του χώρου (§17.3).
 * @module subapps/accounting/services/issuer/live-invoice-issuer.server
 * @related app/api/accounting/invoices/invoice-issuer-snapshot (ζωντανό/παγωμένο) · repository `createInvoice` (γέννηση)
 *
 * 🔑 **ΕΝΑΣ συνθέτης, κάθε σημείο**: γέννηση · PATCH πρόχειρου · ανάγνωση/αποστολή πρόχειρου. Ό,τι έφερε ο καλών στο
 *    `issuer.bankAccounts` ή στο `issuer.logo` **αντικαθίσταται** — ο browser δεν ορίζει ποτέ ούτε IBAN ούτε bytes.
 * 🔑 Λογαριασμοί από το μητρώο (`resolveInvoicePaymentAccounts`) · λογότυπο από το `companies/{companyId}.brandLogo`
 *    (μόνο τα πεδία της **αναφοράς**, `brandLogoRefOf`).
 * 🔑 **Ταυτότητα (ADR-964)**: επωνυμία, ΑΦΜ, ΔΟΥ, ΓΕΜΗ, έδρα, επικοινωνία και ΚΑΔ από την **επαφή της εταιρείας**
 *    (`readCompanyProfileRecord` — η ΜΙΑ σύνθεση)· επάγγελμα από τον ρόλο του Λογιστικού. Από ό,τι στέλνει ο browser
 *    κρατιέται **μόνο** ο ζητούμενος κωδικός ΚΑΔ (`issuer.kad.code`), που πρέπει να είναι ΚΑΔ της επαφής.
 * 🔑 **Το λογότυπο δεν μπλοκάρει ποτέ την τιμολόγηση**: αποτυχία ανάγνωσης ⇒ `null` + προειδοποίηση. Είναι ασφαλές,
 *    γιατί ο συνθέτης τρέχει μόνο σε **ζωντανό** εκδότη (πρόχειρο): η επόμενη ανάγνωση ξαναρωτά την πηγή.
 */

import { ApiError } from '@/lib/api/ApiErrorHandler';
import { brandLogoRefOf } from '@/lib/company/brand-logo-ref';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { createModuleLogger } from '@/lib/telemetry';
import { readCompanyBrandLogo } from '@/server/company/brand-logo-read.server';
import { readCompanyProfileRecord } from '@/server/company/company-profile-record.server';
import type { BrandLogoRef } from '@/types/company-brand';

import type { BankAccountConfig } from '../../types/bank';
import type { InvoiceIssuer } from '../../types/invoice';
import { resolveInvoicePaymentAccounts } from '../payments/invoice-payment-accounts';
import { resolveIssuerKad } from './issuer-kad';

const logger = createModuleLogger('LiveInvoiceIssuer');

/** Από πού βγαίνουν τα πεδία του server: το μητρώο λογαριασμών, ο χώρος, και ό,τι καθορίζει τις οδηγίες πληρωμής. */
interface LiveIssuerSource {
  readonly readAccounts: () => Promise<BankAccountConfig[]>;
  readonly companyId: string;
  /** Τιμές «από έξω» (`unknown`): το σώμα του αιτήματος είναι `.passthrough()`. */
  readonly subject: { readonly type: unknown; readonly paymentMethod: unknown };
  /**
   * `write` (γέννηση · PATCH): ζητούμενος ΚΑΔ εκτός επαφής ⇒ 400. `read` (ανάγνωση/πάγωμα πρόχειρου): ο ΚΑΔ μπορεί να
   * αφαιρέθηκε από την επαφή στο μεταξύ ⇒ ο κύριος — η ανάγνωση δεν αποτυγχάνει ποτέ για αυτό.
   */
  readonly mode: 'write' | 'read';
}

/** Ο ζητούμενος κωδικός ΚΑΔ — το ΜΟΝΟ πεδίο ταυτότητας που δέχεται ο server από τον καλούντα. */
function requestedKadCode(issuer: InvoiceIssuer): string | null {
  return typeof issuer.kad?.code === 'string' ? issuer.kad.code : null;
}

type IssuerIdentityFields = Omit<InvoiceIssuer, 'bankAccounts' | 'logo'>;

/** Ταυτότητα + ΚΑΔ + επάγγελμα του εκδότη, από τη ΜΙΑ σύνθεση (ADR-964). */
async function currentIssuerIdentity(issuer: InvoiceIssuer, source: LiveIssuerSource): Promise<IssuerIdentityFields> {
  const { identity, stored } = await readCompanyProfileRecord(getAdminFirestore(), source.companyId);
  let kad = resolveIssuerKad(identity, requestedKadCode(issuer));
  if (kad.kind === 'not-on-contact') {
    if (source.mode === 'write') {
      throw new ApiError(400, 'Issuer KAD is not on the company contact', 'ISSUER_KAD_NOT_ON_CONTACT', { requested: kad.requested });
    }
    kad = resolveIssuerKad(identity, null);
  }
  return {
    name: identity.businessName, vatNumber: identity.vatNumber, taxOffice: identity.taxOffice,
    address: identity.address, city: identity.city, postalCode: identity.postalCode,
    phone: identity.phone, mobile: identity.mobile, email: identity.email, website: identity.website,
    gemiNumber: identity.gemiNumber,
    profession: typeof stored?.profession === 'string' ? stored.profession : '',
    kad: kad.kind === 'resolved' ? kad.kad : null,
  };
}

/** Η αναφορά στο **τρέχον** λογότυπο του χώρου, ή `null` (κανένα · άκυρο · αποτυχία ανάγνωσης). */
async function currentIssuerLogo(companyId: string): Promise<BrandLogoRef | null> {
  try {
    return brandLogoRefOf(await readCompanyBrandLogo(companyId));
  } catch (error) {
    logger.warn('Issuer logo read failed', { companyId, error: error instanceof Error ? error.message : String(error) });
    return null;
  }
}

/** Ο εκδότης με τα πεδία του server **όπως είναι σήμερα** — καθαρή σύνθεση, δεν γράφει. */
export async function liveInvoiceIssuer(issuer: InvoiceIssuer, source: LiveIssuerSource): Promise<InvoiceIssuer> {
  const identity = await currentIssuerIdentity(issuer, source);
  const [bankAccounts, logo] = await Promise.all([
    resolveInvoicePaymentAccounts(source.readAccounts, source.subject, identity.name),
    currentIssuerLogo(source.companyId),
  ]);
  return { ...identity, bankAccounts, logo };
}
