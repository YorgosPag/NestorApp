/**
 * @fileoverview **Το μητρώο λήξεων, όπως το βλέπει η οθόνη** — μεταφορά, όχι κρίση (ADR-915 Φ4γ).
 * @related services/document-registry/document-registry.service.ts · app/api/document-registry/route.ts ·
 *   services/mandate/mandate-catalog.client.ts (το ιδίωμα)
 * @module services/document-registry/document-registry.client
 *
 * 🔑 **Καμία κρίση εδώ.** Κατάσταση, ασυμφωνία, αντικατάσταση και «τι σταματά» υπολογίζονται **στον διακομιστή**, με
 *    **ένα** `asOf` (Ελλάδα). Ένας δεύτερος υπολογισμός στον πελάτη θα σήμαινε δύο ρολόγια: το «έληξε» θα άλλαζε με
 *    το ρολόι του υπολογιστή του χρήστη.
 *
 * ⚠️ Ο `apiClient` πετά σε μη-2xx — εδώ μεταφράζεται σε **ρητή ένωση**, ώστε η οθόνη να μην πιάνει εξαιρέσεις.
 */

import { ApiClientError, apiClient, isClientRefusal } from '@/lib/api/enterprise-api-client';
import { createModuleLogger } from '@/lib/telemetry';
import type { DocumentRegistryResponse } from '@/services/document-registry/document-registry.types';
import type { FactsDeclarationBody } from '@/lib/document-validity/facts-declaration';
import type { UpkeepDeclarationBody } from '@/lib/document-validity/upkeep-declaration-request';
import type { UpkeepItem } from '@/lib/document-validity/property-upkeep';
import type { CustodyKind } from '@/lib/workspace/custody-scope';
import type { IssuanceAssignmentBody, IssuanceSendBody } from '@/lib/document-validity/issuance-request';
import type { IssuanceBiddingResponse, IssuanceRequestBody } from '@/lib/document-validity/issuance-bidding-request';
import type { IssuanceDelivery } from '@/lib/document-validity/issuance-delivery';
import type { IssuanceStage } from '@/lib/document-validity/issuance-stage';
import type { OwnerDirectAssignmentInput, OwnerDirectIssuanceReading } from '@/lib/document-validity/issuance-owner-direct-request';
import type { IssuanceOpenItemsResponse } from '@/lib/document-validity/issuance-open-item';
import type { IssuancePreview } from '@/types/issuance-invitation';
import type { DocumentKind } from '@/config/document-validity/document-validity';
import type { InvitationNoticeOutcome } from '@/server/invitations/invitation-notice';
import type { IssuanceDocumentRequests, IssuanceRequestEntityType } from '@/types/issuance-document-request';

const logger = createModuleLogger('document-registry.client');

/** Η διαδρομή ανάγνωσης — ΕΝΑ σημείο. Η εμβέλεια είναι η εταιρεία του συνδεδεμένου, πάντα (`ctx.companyId`). */
export const DOCUMENT_REGISTRY_URL = '/api/document-registry';

/** Τι έγινε με την ανάγνωση, όπως το βλέπει η οθόνη. */
export type RegistryLoad =
  | { readonly kind: 'ready'; readonly registry: DocumentRegistryResponse }
  | { readonly kind: 'failed'; readonly message: string };

/** **Φέρε το μητρώο.** */
export async function fetchDocumentRegistry(): Promise<RegistryLoad> {
  try {
    return { kind: 'ready', registry: await apiClient.get<DocumentRegistryResponse>(DOCUMENT_REGISTRY_URL) };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    logger.error('Το μητρώο λήξεων δεν φορτώθηκε', { error: message });
    return { kind: 'failed', message };
  }
}

/** ADR-915 §26 — ο ρητός υπεύθυνος εγγράφων ακινήτου: ΕΝΑ σημείο για τη διαδρομή. */
export const OBLIGOR_DESIGNATIONS_URL = `${DOCUMENT_REGISTRY_URL}/obligor-designations`;

/** Τι έγινε με τον ορισμό, όπως το βλέπει η οθόνη — `code` = ο κωδικός άρνησης του διακομιστή, αν υπάρχει. */
export type ObligorDesignationSave =
  | { readonly kind: 'saved' }
  | { readonly kind: 'failed'; readonly code: string | null };

/**
 * Ο κωδικός άρνησης + **ένα** log στο σωστό επίπεδο: ονομασμένη άρνηση (4xx, π.χ. `NO_EMAIL`) ⇒ `warn` — την λέει η οθόνη·
 * βλάβη (5xx · δίκτυο) ⇒ `error`. Το κριτήριο είναι του `apiClient` (`isClientRefusal`), όχι δεύτερο εδώ.
 */
function logActionFailure(failure: string, cause: unknown, context: Record<string, string>): string | null {
  const code = cause instanceof ApiClientError ? cause.errorCode ?? null : null;
  const meta = { error: cause instanceof Error ? cause.message : String(cause), code, ...context };
  if (isClientRefusal(cause)) logger.warn(failure, meta);
  else logger.error(failure, meta);
  return code;
}

/**
 * Μία εγγραφή του μητρώου (§26 · §27): ο `apiClient` πετά σε μη-2xx — εδώ γίνεται **ρητή ένωση** με τον κωδικό άρνησης,
 * ώστε η οθόνη να διαλέξει μήνυμα χωρίς να πιάνει εξαιρέσεις. Ένα σημείο για όλες τις πράξεις.
 */
async function putRegistryAction(url: string, body: object, failure: string, context: Record<string, string>): Promise<ObligorDesignationSave> {
  try {
    await apiClient.put(url, body);
    return { kind: 'saved' };
  } catch (cause) {
    return { kind: 'failed', code: logActionFailure(failure, cause, context) };
  }
}

/** **Όρισε** (ή, με `null`, επανάφερε στην αυτόματη επιλογή) τον υπεύθυνο του ακινήτου. */
export async function saveObligorDesignation(propertyId: string, contactId: string | null): Promise<ObligorDesignationSave> {
  return putRegistryAction(OBLIGOR_DESIGNATIONS_URL, { propertyId, contactId }, 'Ο υπεύθυνος του ακινήτου δεν ορίστηκε', {});
}

/** ADR-915 §33 — «Συμπλήρωση στοιχείων» εγγράφου: ΕΝΑ σημείο για τη διαδρομή. */
export const DOCUMENT_FACTS_URL = `${DOCUMENT_REGISTRY_URL}/document-facts`;

/** **Δήλωσε** έκδοση · τυπωμένη λήξη · κατηγορία ενός αρχείου — ο διακομιστής κρίνει ξανά με τον ΙΔΙΟ κριτή. */
export async function saveFactsDeclaration(body: FactsDeclarationBody): Promise<ObligorDesignationSave> {
  return putRegistryAction(DOCUMENT_FACTS_URL, body, 'Τα στοιχεία του εγγράφου δεν αποθηκεύτηκαν', { kind: body.kind });
}

/** ADR-915 §35 — η απόφαση μόνιμης υποχρέωσης ακινήτου: ΕΝΑ σημείο για τη διαδρομή. */
export const UPKEEP_DECLARATIONS_URL = `${DOCUMENT_REGISTRY_URL}/upkeep-declarations`;

/**
 * §36 — τι έφερε η ανάγνωση της καρτέλας ακινήτου. `unavailable` = ονομασμένη άρνηση (ακίνητο ξένο · ανύπαρκτο ·
 * αποσυρμένο): η ενότητα **σιωπά**, όπως και η καρτέλα δεν προσφέρει πράξεις σε αποσυρμένο. `failed` = βλάβη.
 * §37 — `canDecide`: ο server λέει αν το PUT θα επιτραπεί, με τον ΙΔΙΟ κανόνα (Google Drive `capabilities`).
 */
export interface PropertyUpkeepReady {
  readonly items: readonly UpkeepItem[];
  readonly canDecide: boolean;
  /** §47.1 — ο δρόμος ανάθεσης του κατόχου: `company` ⇒ φόρμα του μητρώου · `personal` ⇒ ADR-945 (χωρίς βιβλίο επαφών). */
  readonly assignment: CustodyKind;
  /** ADR-945 §8.4 Φ3α — οι ανοιχτές απευθείας αναθέσεις του ιδιώτη στον δικό του επαγγελματία (`none` = βιβλίο γραφείου). */
  readonly directIssuance: OwnerDirectIssuanceReading;
}

export type PropertyUpkeepLoad =
  | ({ readonly kind: 'ready' } & PropertyUpkeepReady)
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'failed' };

/** **Φέρε** την ενότητα «Μόνιμες υποχρεώσεις» ενός ακινήτου — η ΙΔΙΑ όψη με το μητρώο, για ένα ακίνητο. */
export async function fetchPropertyUpkeep(propertyId: string): Promise<PropertyUpkeepLoad> {
  try {
    const url = `${UPKEEP_DECLARATIONS_URL}?propertyId=${encodeURIComponent(propertyId)}`;
    const { items, canDecide, assignment, directIssuance } = await apiClient.get<PropertyUpkeepReady>(url);
    return { kind: 'ready', items, canDecide, assignment, directIssuance };
  } catch (cause) {
    logActionFailure('Οι μόνιμες υποχρεώσεις του ακινήτου δεν φορτώθηκαν', cause, { propertyId });
    return isClientRefusal(cause) ? { kind: 'unavailable' } : { kind: 'failed' };
  }
}

/** **Επιβεβαίωσε**, **εξαίρεσε** (με λόγο) ή, με `decision: null`, **αναίρεσε** τη μόνιμη υποχρέωση ενός ακινήτου. */
export async function saveUpkeepDeclaration(body: UpkeepDeclarationBody): Promise<ObligorDesignationSave> {
  return putRegistryAction(UPKEEP_DECLARATIONS_URL, body, 'Η απόφαση μόνιμης υποχρέωσης δεν αποθηκεύτηκε', {
    kind: body.documentKind,
    decision: body.decision ?? 'reask',
  });
}

/** ADR-915 §27 — η ανάθεση έκδοσης: ΕΝΑ σημείο για τη διαδρομή. */
export const ISSUANCE_ASSIGNMENTS_URL = `${DOCUMENT_REGISTRY_URL}/issuance-assignments`;

/** **Μία πράξη** στην ανάθεση (πρόταση · απόφαση · ενημέρωση · απάντηση · ακύρωση). */
export async function saveIssuanceAction(request: IssuanceAssignmentBody): Promise<ObligorDesignationSave> {
  return putRegistryAction(ISSUANCE_ASSIGNMENTS_URL, request, 'Η πράξη ανάθεσης δεν αποθηκεύτηκε', { action: request.action });
}

/** ADR-945 §8.4 — η απευθείας ανάθεση του ιδιώτη στον δικό του επαγγελματία: ΕΝΑ σημείο για τη διαδρομή. */
export const OWNER_DIRECT_ISSUANCE_URL = `${ISSUANCE_ASSIGNMENTS_URL}/owner-direct`;

/** Η απάντηση της πράξης — `accessCode` (§29) **μία** φορά, μόνο στην ανάθεση που τον ζήτησε. */
export interface OwnerDirectSaved {
  readonly outcome: 'changed' | 'unchanged';
  readonly stage: IssuanceStage;
  readonly delivery: IssuanceDelivery | null;
  readonly accessCode: string | null;
}

/**
 * **Μία πράξη** του ιδιώτη (ανάθεση · απόφαση για την προσφορά · ακύρωση) — ο διακομιστής κρίνει με CAS. Ο
 * `apiClient` βάζει μόνος του το `Idempotency-Key` (ADR-872): η αυτόματη επανάληψη δεν στέλνει δεύτερο email.
 */
export async function saveOwnerDirectIssuance(body: OwnerDirectAssignmentInput): Promise<IssuanceMessageResult<OwnerDirectSaved>> {
  try {
    return { kind: 'ok', data: await apiClient.put<OwnerDirectSaved>(OWNER_DIRECT_ISSUANCE_URL, body) };
  } catch (cause) {
    return { kind: 'failed', code: logActionFailure('Η απευθείας ανάθεση δεν αποθηκεύτηκε', cause, { action: body.action, documentKind: body.documentKind }) };
  }
}

/** ADR-945 §7.5 — το αίτημα προσφορών έκδοσης του ιδιώτη: ΕΝΑ σημείο για τη διαδρομή. */
export const ISSUANCE_REQUESTS_URL = `${DOCUMENT_REGISTRY_URL}/issuance-requests`;

/**
 * ADR-945 §7.6 — τι έφερε η ανάγνωση του αιτήματος. `unavailable` = ονομασμένη άρνηση (ακίνητο ξένο · αποσυρμένο ·
 * υπό γραφείο): η ενότητα **σιωπά**, όπως το upkeep (§36). `failed` = βλάβη — η ενότητα το λέει.
 */
export type IssuanceBiddingLoad =
  | ({ readonly kind: 'ready' } & IssuanceBiddingResponse)
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'failed' };

/** **Φέρε** το αίτημα προσφορών ενός (ακινήτου, είδους) — αίτημα, προσφορές του κύκλου, και «μπορώ να πράξω;». */
export async function fetchIssuanceRequest(propertyId: string, documentKind: DocumentKind): Promise<IssuanceBiddingLoad> {
  try {
    const url = `${ISSUANCE_REQUESTS_URL}?propertyId=${encodeURIComponent(propertyId)}&documentKind=${encodeURIComponent(documentKind)}`;
    const { request, bids, canAct } = await apiClient.get<IssuanceBiddingResponse>(url);
    return { kind: 'ready', request, bids, canAct };
  } catch (cause) {
    logActionFailure('Το αίτημα προσφορών δεν φορτώθηκε', cause, { propertyId, documentKind });
    return isClientRefusal(cause) ? { kind: 'unavailable' } : { kind: 'failed' };
  }
}

/** **Μία πράξη** στο αίτημα (πρόσκληση · ανάθεση · ακύρωση) — ο διακομιστής κρίνει με CAS, η οθόνη δεν μαντεύει. */
export async function saveIssuanceRequestAction(body: IssuanceRequestBody): Promise<ObligorDesignationSave> {
  return putRegistryAction(ISSUANCE_REQUESTS_URL, body, 'Η πράξη στο αίτημα προσφορών δεν αποθηκεύτηκε', {
    action: body.action,
    documentKind: body.documentKind,
  });
}

/** ADR-915 §28 — προεπισκόπηση και αποστολή μηνύματος με σύνδεσμο: ΕΝΑ σημείο για τη διαδρομή. */
export const ISSUANCE_MESSAGES_URL = `${ISSUANCE_ASSIGNMENTS_URL}/messages`;

export type IssuanceMessageResult<T> = { readonly kind: 'ok'; readonly data: T } | { readonly kind: 'failed'; readonly code: string | null };

async function postIssuanceMessage<T>(body: IssuanceSendBody & { readonly intent: 'preview' | 'send' }): Promise<IssuanceMessageResult<T>> {
  try {
    return { kind: 'ok', data: await apiClient.post<T>(ISSUANCE_MESSAGES_URL, body) };
  } catch (cause) {
    return { kind: 'failed', code: logActionFailure('Το μήνυμα ανάθεσης δεν ολοκληρώθηκε', cause, { intent: body.intent }) };
  }
}

/** Η προεπισκόπηση — **καμία** εγγραφή στον διακομιστή. */
export function previewIssuanceMessage(body: IssuanceSendBody): Promise<IssuanceMessageResult<{ readonly preview: IssuancePreview }>> {
  return postIssuanceMessage({ ...body, intent: 'preview' });
}

/** Η αποστολή — **ένα** πάτημα του ανθρώπου, ποτέ αυτόματα (§18.5). */
export function sendIssuanceMessage(body: IssuanceSendBody): Promise<IssuanceMessageResult<{ readonly stage: string; readonly delivery: IssuanceDelivery; readonly accessCode: string | null }>> {
  return postIssuanceMessage({ ...body, intent: 'send' });
}

/** ADR-915 §39 — «Νέος σύνδεσμος εισόδου» στον χώρο της ανάθεσης: ΕΝΑ σημείο για τη διαδρομή. */
export const ISSUANCE_SPACE_INVITATION_URL = `${ISSUANCE_ASSIGNMENTS_URL}/space-invitation`;

/** **Ένα** πάτημα ⇒ νέος σύνδεσμος (ο παλιός ακυρώνεται)· ο κωδικός άρνησης είναι και το κλειδί του μηνύματος. */
export async function sendIssuanceSpaceInvitation(
  body: { readonly propertyId: string; readonly documentKind: DocumentKind },
): Promise<IssuanceMessageResult<{ readonly delivery: InvitationNoticeOutcome; readonly expiresAt: string }>> {
  try {
    return { kind: 'ok', data: await apiClient.post(ISSUANCE_SPACE_INVITATION_URL, body) };
  } catch (cause) {
    return { kind: 'failed', code: logActionFailure('Ο νέος σύνδεσμος εισόδου δεν στάλθηκε', cause, { documentKind: body.documentKind }) };
  }
}

/** ADR-943 Φ5β2 — «Αίτημα πληρωμής / Νέος σύνδεσμος» της προκαταβολής: ΕΝΑ σημείο για τη διαδρομή. */
export const ISSUANCE_ADVANCE_LINK_URL = `${ISSUANCE_ASSIGNMENTS_URL}/advance-link`;

/** **Ένα** πάτημα ⇒ νέος σύνδεσμος προκαταβολής στον ιδιοκτήτη· `accessCode` μία φορά, αν ζητήθηκε (§29). */
export async function sendIssuanceAdvanceLink(
  body: { readonly propertyId: string; readonly documentKind: DocumentKind; readonly requireAccessCode: boolean },
): Promise<IssuanceMessageResult<{ readonly delivery: InvitationNoticeOutcome; readonly expiresAt: string; readonly accessCode: string | null }>> {
  try {
    return { kind: 'ok', data: await apiClient.post(ISSUANCE_ADVANCE_LINK_URL, body) };
  } catch (cause) {
    return { kind: 'failed', code: logActionFailure('Ο σύνδεσμος προκαταβολής δεν στάλθηκε', cause, { documentKind: body.documentKind }) };
  }
}

/** ADR-915 §45 Φ4 — οι ανοιχτές αναθέσεις ως εκκρεμότητες (ημερολόγιο · εργασίες CRM): ΕΝΑ σημείο για τη διαδρομή. */
export const ISSUANCE_OPEN_ITEMS_URL = `${DOCUMENT_REGISTRY_URL}/open-items`;

/** Πετά στην αποτυχία — ο καλών (ημερολόγιο) υποβαθμίζεται ομαλά, όπως με κάθε άλλη πηγή του (`Promise.allSettled`). */
export function fetchIssuanceOpenItems(): Promise<IssuanceOpenItemsResponse> {
  return apiClient.get<IssuanceOpenItemsResponse>(ISSUANCE_OPEN_ITEMS_URL);
}

/** ADR-915 §45.15 (1β-γ-2) — «Εφαρμογή στην επαφή» της διόρθωσης ΑΦΜ του ιδιοκτήτη: ΕΝΑ σημείο για τη διαδρομή. */
export const ISSUANCE_OWNER_VAT_URL = `${ISSUANCE_ASSIGNMENTS_URL}/owner-vat`;

/** **Ένα** πάτημα ⇒ μία εφαρμογή (ιδεμποτία στο σύνορο **και** στην πράξη)· ο κωδικός άρνησης είναι και το κλειδί του μηνύματος. */
export async function applyIssuanceOwnerVat(
  body: { readonly propertyId: string; readonly documentKind: DocumentKind; readonly contactId: string; readonly vatNumber: string },
): Promise<IssuanceMessageResult<{ readonly result: 'applied' | 'unchanged' }>> {
  try {
    return { kind: 'ok', data: await apiClient.post(ISSUANCE_OWNER_VAT_URL, body) };
  } catch (cause) {
    return { kind: 'failed', code: logActionFailure('Η διόρθωση ΑΦΜ δεν εφαρμόστηκε', cause, { documentKind: body.documentKind }) };
  }
}

/** ADR-915 §45 Φ3 — «Υπενθύμιση» παράδοσης στον επαγγελματία: ΕΝΑ σημείο για τη διαδρομή. */
export const ISSUANCE_DELIVERY_REMINDER_URL = `${ISSUANCE_ASSIGNMENTS_URL}/delivery-reminder`;

/** **Ένα** πάτημα ⇒ ένα email (ιδεμποτία στο σύνορο)· ο κωδικός άρνησης είναι και το κλειδί του μηνύματος. */
export async function sendIssuanceDeliveryReminder(
  body: { readonly propertyId: string; readonly documentKind: DocumentKind },
): Promise<IssuanceMessageResult<{ readonly delivery: InvitationNoticeOutcome; readonly at: string }>> {
  try {
    return { kind: 'ok', data: await apiClient.post(ISSUANCE_DELIVERY_REMINDER_URL, body) };
  } catch (cause) {
    return { kind: 'failed', code: logActionFailure('Η υπενθύμιση παράδοσης δεν στάλθηκε', cause, { documentKind: body.documentKind }) };
  }
}

/** ADR-942 Φ1 — «Έγγραφα που ζήτησε ο μηχανικός» στο πάνελ της ανάθεσης: ΕΝΑ σημείο για τη διαδρομή. */
export const ISSUANCE_DOCUMENT_REQUESTS_URL = `${ISSUANCE_ASSIGNMENTS_URL}/document-requests`;

/** Το δοχείο του **κατόχου** — εκεί και μόνο εκεί ανεβάζει η οθόνη (ADR-942 Ε2). */
export interface IssuanceUploadTarget {
  readonly entityType: IssuanceRequestEntityType;
  readonly entityId: string;
}

export type IssuanceDocumentRequestsLoad =
  | { readonly kind: 'ready'; readonly panel: IssuanceDocumentRequests; readonly upload: IssuanceUploadTarget }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'failed' };

/** **Φέρε** τα έγγραφα που ζήτησε ο μηχανικός μιας ανάθεσης — `unavailable` ⇒ καμία ενότητα (χωρίς κατάλογο / κάτοχο). */
export async function fetchIssuanceDocumentRequests(propertyId: string, documentKind: DocumentKind): Promise<IssuanceDocumentRequestsLoad> {
  try {
    const url = `${ISSUANCE_DOCUMENT_REQUESTS_URL}?propertyId=${encodeURIComponent(propertyId)}&documentKind=${encodeURIComponent(documentKind)}`;
    const { panel, upload } = await apiClient.get<{ readonly panel: IssuanceDocumentRequests; readonly upload: IssuanceUploadTarget }>(url);
    return { kind: 'ready', panel, upload };
  } catch (cause) {
    logActionFailure('Τα έγγραφα που ζήτησε ο μηχανικός δεν φορτώθηκαν', cause, { propertyId });
    return isClientRefusal(cause) ? { kind: 'unavailable' } : { kind: 'failed' };
  }
}

/** Μετά το ανέβασμα: ο server κρίνει το αρχείο **μόνος του**, το **δίνει** στον μηχανικό (ADR-942 Φ2) και ειδοποιεί όσους το ζήτησαν (ιδεμποτικό). */
export async function announceIssuanceDocumentProvided(
  body: { readonly propertyId: string; readonly documentKind: DocumentKind; readonly fileId: string },
): Promise<IssuanceMessageResult<{ readonly notified: number }>> {
  try {
    return { kind: 'ok', data: await apiClient.post(`${ISSUANCE_DOCUMENT_REQUESTS_URL}/provided`, body) };
  } catch (cause) {
    return { kind: 'failed', code: logActionFailure('Η ειδοποίηση «ανέβηκε έγγραφο» δεν στάλθηκε', cause, { documentKind: body.documentKind }) };
  }
}

/** ADR-942 Φ2 — «Δώσε από τον φάκελο» · «Ανάκληση»: ΕΝΑ σημείο για τη διαδρομή. */
export const ISSUANCE_DOCUMENT_PROVISIONS_URL = `${ISSUANCE_DOCUMENT_REQUESTS_URL}/provisions`;

/** Το γραφείο **δίνει** στον μηχανικό αρχείο που υπήρχε ήδη στον φάκελο — ρητά, αφού είδε τη δήλωση σκοπού. */
export async function giveIssuanceDocument(
  body: { readonly propertyId: string; readonly documentKind: DocumentKind; readonly fileId: string },
): Promise<IssuanceMessageResult<{ readonly outcome: 'given' | 'already-given'; readonly notified: number }>> {
  try {
    return { kind: 'ok', data: await apiClient.post(ISSUANCE_DOCUMENT_PROVISIONS_URL, { action: 'give', ...body }) };
  } catch (cause) {
    return { kind: 'failed', code: logActionFailure('Το αρχείο δεν δόθηκε στον μηχανικό', cause, { documentKind: body.documentKind }) };
  }
}

/** Το γραφείο **ανακαλεί** ένα δόσιμο — το αρχείο δεν ανοίγει πια για τον μηχανικό. */
export async function revokeIssuanceProvision(
  body: { readonly propertyId: string; readonly documentKind: DocumentKind; readonly provisionId: string },
): Promise<IssuanceMessageResult<{ readonly outcome: 'revoked' | 'already-revoked' }>> {
  try {
    return { kind: 'ok', data: await apiClient.post(ISSUANCE_DOCUMENT_PROVISIONS_URL, { action: 'revoke', ...body }) };
  } catch (cause) {
    return { kind: 'failed', code: logActionFailure('Η πρόσβαση του μηχανικού δεν ανακλήθηκε', cause, { documentKind: body.documentKind }) };
  }
}
