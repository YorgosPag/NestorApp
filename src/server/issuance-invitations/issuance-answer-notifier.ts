import 'server-only';

/**
 * @fileoverview ADR-915 §28 Η-Β10 — **«Απάντησαν»**: ειδοποίηση στο γραφείο όταν ο υπεύθυνος ή ο επαγγελματίας απαντά με
 *   τον σύνδεσμο.
 * @related issuance-invitation-answer.ts (ο καλών) · services/document-registry/registry-expiry-notifier.ts (το ιδίωμα)
 * @module server/issuance-invitations/issuance-answer-notifier
 *
 * | Γεγονός | Προς | Προσγείωση |
 * |---|---|---|
 * | `properties.documentIssuanceAnswered` | όποιος **πρότεινε** + όποιος **έστειλε** (χωρίς διπλά) | γραφείο: «Λήξεις εγγράφων», στον χώρο του · ιδιώτης: «Έγγραφα» της καταχώρησής του, στον προσωπικό χώρο |
 *
 * 🔑 `eventId` = (ανάθεση, σύνδεσμος, παραλήπτης) — ντετερμινιστικό: μία απάντηση ανά σύνδεσμο (μίας χρήσης), άρα μία
 *    ειδοποίηση ανά άνθρωπο· επανάληψη μετά από σφάλμα ⇒ ο orchestrator την απορρίπτει ως διπλότυπη.
 * 🔑 Ο τίτλος ονομάζει το **ακίνητο**, όχι το έγγραφο: η ετικέτα εγγράφου είναι μεταφράσιμη, το αποθηκευμένο κείμενο όχι.
 * 🔑 ADR-945 §8.4 Φ2α — **ο οικοδεσπότης** (`IssuanceNoticeHost`) αποφασίζει χώρο, μισθωτή και προσγείωση, στο ΕΝΑ σημείο
 *    (`landingOf`). Ο ιδιώτης είναι ο μισθωτής του εαυτού του (`tenantId = uid`, ιδίωμα `dossier-engagement-notifier`).
 * ⚠️ **Δεν πετά ποτέ**: η απάντηση έχει ήδη καταγραφεί· μια χαμένη ειδοποίηση δεν την ακυρώνει.
 */

import { getCurrentEnvironment, NOTIFICATION_EVENT_TYPES, SOURCE_SERVICES } from '@/config/notification-events';
import { createBundleTranslate } from '@/i18n/bundle-translate';
import elShared from '@/i18n/locales/el/common-shared.json';
import { documentExpiryHref } from '@/lib/document-validity/document-registry-view';
import { quoteTotalsOf, type IssuanceQuote } from '@/lib/document-validity/issuance-quote';
import type { IssuanceLinkAnswer } from '@/lib/document-validity/issuance-request';
import { formatCalendarDate } from '@/lib/intl-formatting';
import { formatMinorIn } from '@/lib/money/money';
import { viewDestination } from '@/lib/notifications/notification-destination';
import { offerSectionHref } from '@/lib/owner-property/owner-property-routes';
import { createModuleLogger } from '@/lib/telemetry';
import { dispatchNotification } from '@/server/notifications/notification-orchestrator';
import type { OwnedIssuanceInvitation } from '@/types/issuance-invitation';
import { orgWorkspace, personalWorkspace, workspaceTenantId, type WorkspaceRef } from '@/types/workspace-membership';

const logger = createModuleLogger('issuance-answer-notifier');
const FEATURE = 'document-issuance';

/** Η γλώσσα του αποθηκευμένου κειμένου — ρητή στον διακομιστή (ADR-835 §23.6). */
const NOTICE_LOCALE = 'el';

/** Η ελληνική απόδοση για το αποθηκευμένο κείμενο· ο drawer αποδίδει από τα κλειδιά. */
const noticeT = createBundleTranslate({ 'common-shared': elShared }, 'common-shared', NOTICE_LOCALE);

/** 🔑 Κυριολεκτικά κλειδιά (ζουν στο `common-shared`) — έτσι τα βλέπει η άγκυρα προσβασιμότητας τίτλων. */
/**
 * Τι έγινε στον σύνδεσμο: μία απάντηση, ή (§29) **κλείδωμα** μετά από 5 λάθος κωδικούς — όπως το Adobe Sign ειδοποιεί τον
 * αποστολέα. Ίδιο γεγονός, ίδια προτίμηση (`documentIssuanceAnswers`): «κίνηση στον σύνδεσμο που έστειλα».
 * §30 — ή (`delivery-failed`) **το email επέστρεψε**: ο πάροχος δεν μπόρεσε να το παραδώσει (DocuSign «Envelope delivery to a
 * recipient fails»). Ο σύνδεσμος δεν θα απαντηθεί ποτέ — το γραφείο πρέπει να το μάθει χωρίς να κοιτάξει.
 */
export type IssuanceLinkEvent = IssuanceLinkAnswer | 'code-locked' | 'delivery-failed' | IssuanceSpaceEvent;

/**
 * §39 — ο **χώρος της ανάθεσης** (πρόσκληση σε λογαριασμό μετά το «Αναλαμβάνω»): μπήκε · αρνήθηκε · δεν μπήκε ακόμη
 * (υπενθύμιση 3 ημερών, ADR-901 Ε-5). Ίδιο γεγονός και ίδια προσγείωση με τις απαντήσεις — «κίνηση στην ανάθεση που έστειλα».
 */
export type IssuanceSpaceEvent = 'space-entered' | 'space-declined' | 'space-pending';

const TITLE_KEYS: Readonly<Record<IssuanceLinkEvent, string>> = {
  approve: 'documentIssuanceAnswered.approved',
  reject: 'documentIssuanceAnswered.rejected',
  accept: 'documentIssuanceAnswered.accepted',
  decline: 'documentIssuanceAnswered.declined',
  quote: 'documentIssuanceAnswered.quoted',
  'code-locked': 'documentIssuanceAnswered.locked',
  'delivery-failed': 'documentIssuanceAnswered.bounced',
  'space-entered': 'documentIssuanceAnswered.spaceEntered',
  'space-declined': 'documentIssuanceAnswered.spaceDeclined',
  'space-pending': 'documentIssuanceAnswered.spacePending',
};

type BodyKeys = { readonly named: string; readonly unnamed: string };

/** Το σώμα κάθε γεγονότος — με όνομα του αποδέκτη, ή χωρίς (επαφή χωρίς όνομα). Φωνή γραφείου: «Λήξεις εγγράφων». */
const OFFICE_BODY_KEYS: Readonly<Record<IssuanceLinkEvent, BodyKeys>> = {
  approve: { named: 'documentIssuanceAnswered.body', unnamed: 'documentIssuanceAnswered.bodyUnnamed' },
  reject: { named: 'documentIssuanceAnswered.body', unnamed: 'documentIssuanceAnswered.bodyUnnamed' },
  accept: { named: 'documentIssuanceAnswered.body', unnamed: 'documentIssuanceAnswered.bodyUnnamed' },
  decline: { named: 'documentIssuanceAnswered.body', unnamed: 'documentIssuanceAnswered.bodyUnnamed' },
  quote: { named: 'documentIssuanceAnswered.body', unnamed: 'documentIssuanceAnswered.bodyUnnamed' },
  'code-locked': { named: 'documentIssuanceAnswered.lockedBody', unnamed: 'documentIssuanceAnswered.lockedBodyUnnamed' },
  'delivery-failed': { named: 'documentIssuanceAnswered.bouncedBody', unnamed: 'documentIssuanceAnswered.bouncedBodyUnnamed' },
  'space-entered': { named: 'documentIssuanceAnswered.spaceEnteredBody', unnamed: 'documentIssuanceAnswered.spaceEnteredBodyUnnamed' },
  'space-declined': { named: 'documentIssuanceAnswered.spaceDeclinedBody', unnamed: 'documentIssuanceAnswered.spaceDeclinedBodyUnnamed' },
  'space-pending': { named: 'documentIssuanceAnswered.spacePendingBody', unnamed: 'documentIssuanceAnswered.spacePendingBodyUnnamed' },
};

/** Οι λόγοι του ιδιώτη: «τα Έγγραφα του ακινήτου σας», ποτέ οθόνη γραφείου. */
const OWNER_ANSWERED: BodyKeys = { named: 'documentIssuanceAnswered.ownerBody', unnamed: 'documentIssuanceAnswered.ownerBodyUnnamed' };

/**
 * ADR-945 §8.4 Φ3α — **η φωνή του σώματος ανά οικοδεσπότη**, δίπλα στην προσγείωση (`landingOf`): ίδια κρίση, ίδιο σημείο.
 * Ολικός χάρτης ⇒ νέος οικοδεσπότης ή νέο γεγονός δεν μεταγλωττίζεται χωρίς λόγια. Τα γεγονότα του χώρου (§39) δεν
 * συμβαίνουν στον ιδιώτη (ο invitee του δεν έχει χώρο, Φ4)· το «μπήκε/αρνήθηκε» δεν ονομάζει οθόνη, το «αναμένεται» ναι.
 */
const BODY_KEYS: Readonly<Record<IssuanceNoticeHost['kind'], Readonly<Record<IssuanceLinkEvent, BodyKeys>>>> = {
  office: OFFICE_BODY_KEYS,
  owner: {
    approve: OWNER_ANSWERED,
    reject: OWNER_ANSWERED,
    accept: OWNER_ANSWERED,
    decline: OWNER_ANSWERED,
    quote: OWNER_ANSWERED,
    'code-locked': { named: 'documentIssuanceAnswered.ownerLockedBody', unnamed: 'documentIssuanceAnswered.ownerLockedBodyUnnamed' },
    'delivery-failed': { named: 'documentIssuanceAnswered.ownerBouncedBody', unnamed: 'documentIssuanceAnswered.ownerBouncedBodyUnnamed' },
    'space-entered': OFFICE_BODY_KEYS['space-entered'],
    'space-declined': OFFICE_BODY_KEYS['space-declined'],
    'space-pending': { named: 'documentIssuanceAnswered.ownerSpacePendingBody', unnamed: 'documentIssuanceAnswered.ownerSpacePendingBodyUnnamed' },
  },
};

/**
 * ADR-945 §8.4 Φ3α — «Ήρθε προσφορά» **με τη σύνοψή της** (σύνολο · είδος · ισχύς · παράδοση), ανά οικοδεσπότη: ο
 * άνθρωπος αποφασίζει αν θα ανοίξει την εφαρμογή **από την ίδια την ειδοποίηση** (Upwork «New proposal», Airbnb).
 */
const QUOTED_BODY_KEYS: Readonly<Record<IssuanceNoticeHost['kind'], BodyKeys>> = {
  office: { named: 'documentIssuanceAnswered.quotedBody', unnamed: 'documentIssuanceAnswered.quotedBodyUnnamed' },
  owner: { named: 'documentIssuanceAnswered.ownerQuotedBody', unnamed: 'documentIssuanceAnswered.ownerQuotedBodyUnnamed' },
};

/**
 * Γεγονότα του ίδιου συνδέσμου που **δεν** είναι η απάντηση — δικό τους κλειδί, αλλιώς το ένα θα έσβηνε το άλλο ως διπλότυπο.
 * §39: τα γεγονότα του χώρου φέρουν το id της **πρόσκλησης σε λογαριασμό** (`einv_…`) — άλλος σύνδεσμος, άλλο κλειδί.
 */
const EVENT_ID_SUFFIX: Readonly<Partial<Record<IssuanceLinkEvent, string>>> = {
  'code-locked': ':locked',
  'delivery-failed': ':bounced',
  'space-entered': ':space-entered',
  'space-declined': ':space-declined',
  'space-pending': ':space-pending',
};

/**
 * ADR-945 §8.4 Φ2α — **ποιος ζήτησε** την έκδοση, άρα πού μαθαίνει ότι απάντησαν: το γραφείο, ή ο ιδιώτης για το ακίνητό
 * του (`propertyId` = η καταχώρησή του, `ownp_*` — το ίδιο id με το υποκείμενο της ανάθεσης).
 */
export type IssuanceNoticeHost =
  | { readonly kind: 'office'; readonly companyId: string }
  | { readonly kind: 'owner'; readonly userId: string; readonly propertyId: string };

/** Ο οικοδεσπότης ενός συνδέσμου — από τον κάτοχο του βιβλίου του (`invitationLedgerOf`), ο ΕΝΑΣ κανόνας για κάθε καλούντα. */
export function issuanceNoticeHostOf(invitation: Pick<OwnedIssuanceInvitation, 'owner' | 'propertyId'>): IssuanceNoticeHost {
  const { owner } = invitation;
  return owner.companyId !== undefined
    ? { kind: 'office', companyId: owner.companyId }
    : { kind: 'owner', userId: owner.userId, propertyId: invitation.propertyId };
}

/**
 * Χώρος + προσγείωση ανά οικοδεσπότη — ο ΕΝΑΣ τόπος της απόφασης. Ιδιώτης ⇒ η ενότητα «Έγγραφα» της καταχώρησής του, όπου
 * ζουν οι υποχρεώσεις και οι εκδόσεις (ADR-946)· το όνομα το ελέγχει ο τύπος `OwnerPropertySectionId`.
 */
function landingOf(host: IssuanceNoticeHost): { readonly workspace: WorkspaceRef; readonly href: string } {
  return host.kind === 'office'
    ? { workspace: orgWorkspace(host.companyId), href: documentExpiryHref() }
    : { workspace: personalWorkspace(host.userId), href: offerSectionHref(host.propertyId, 'documents') };
}

export interface IssuanceAnswerNotice {
  readonly host: IssuanceNoticeHost;
  readonly assignmentId: string;
  readonly invitationId: string;
  readonly answer: IssuanceLinkEvent;
  /** Όποιος πρότεινε και όποιος έστειλε — μπορεί να είναι ο ίδιος άνθρωπος. */
  readonly recipientUids: readonly string[];
  readonly propertyName: string | null;
  readonly respondentName: string | null;
  /**
   * ADR-945 §8.4 Φ3α — η προσφορά **όπως γράφτηκε** με αυτή την απάντηση (μετά τον μειωτή, ποτέ η όψη πριν από αυτήν).
   * Μόνο για `quote`· προαιρετικό ⇒ οι καλούντες άλλων γεγονότων δεν αλλάζουν.
   */
  readonly quote?: IssuanceQuote | null;
}

/** Ντετερμινιστικό: (ανάθεση, σύνδεσμος, παραλήπτης). */
export function issuanceAnswerEventId(assignmentId: string, invitationId: string, recipientUid: string, event: IssuanceLinkEvent): string {
  // Το κλείδωμα και η απάντηση είναι **δύο** γεγονότα του ίδιου συνδέσμου — ίδιο κλειδί θα έσβηνε το ένα ως διπλότυπο.
  const base = `document-issuance:${assignmentId}:${invitationId}:${recipientUid}`;
  return `${base}${EVENT_ID_SUFFIX[event] ?? ''}`;
}

/**
 * Οι όροι της προσφοράς ως **παράμετροι** του σώματος — ουδέτερες γλώσσας όπου γίνεται: το είδος μένει ωμό (`firm` ·
 * `indicative`, το μεταφράζει ICU `select` στο κλειδί), η ημέρα ισχύος ωμή `YYYY-MM-DD` (τη μορφοποιεί ο αποδότης του
 * συρταριού, `localizedParams`), οι εργάσιμες αριθμός για ICU `plural`. Μόνο το ποσό αποδίδεται εδώ (ίδιωμα του
 * `issuance-advance-notifier`). `null` ⇒ προσφορά πριν από τη Φ2 (χωρίς δέσμευση χρόνου) ⇒ το σημερινό σώμα.
 */
function quoteParamsOf(quote: IssuanceQuote): Readonly<Record<string, string>> | null {
  if (quote.deliveryBusinessDays === null) return null;
  return {
    total: formatMinorIn(quoteTotalsOf(quote).totalMinor, NOTICE_LOCALE),
    basis: quote.basis,
    validUntil: quote.validUntil,
    days: String(quote.deliveryBusinessDays),
  };
}

/** Το αποθηκευμένο κείμενο (εφεδρεία · push) μένει ελληνικό με μορφοποιημένη ημέρα· οι `bodyParams` την κρατούν ωμή. */
function storedBodyParams(params: Readonly<Record<string, string>> | undefined): Record<string, string> | undefined {
  if (params === undefined) return undefined;
  return params.validUntil ? { ...params, validUntil: formatCalendarDate(params.validUntil, NOTICE_LOCALE) } : { ...params };
}

/** ADR-945 §8.4 Φ3α — «Ήρθε προσφορά» **με τη σύνοψή της** (γραφείο και ιδιώτης)· κάθε άλλο γεγονός, το σώμα του. */
function bodyOf(notice: IssuanceAnswerNotice): { readonly key: string; readonly params: Readonly<Record<string, string>> | undefined } {
  const named = notice.respondentName === null ? null : { name: notice.respondentName };
  const quoteParams = notice.answer === 'quote' && notice.quote ? quoteParamsOf(notice.quote) : null;
  const keys = quoteParams === null ? BODY_KEYS[notice.host.kind][notice.answer] : QUOTED_BODY_KEYS[notice.host.kind];
  const key = named === null ? keys.unnamed : keys.named;
  const params = quoteParams === null && named === null ? undefined : { ...quoteParams, ...named };
  return { key, params };
}

function copyOf(notice: IssuanceAnswerNotice) {
  const titleKey = TITLE_KEYS[notice.answer];
  const titleParams = { title: notice.propertyName ?? notice.assignmentId };
  const { key: bodyKey, params: bodyParams } = bodyOf(notice);
  return {
    title: noticeT(titleKey, titleParams),
    titleKey,
    titleParams,
    body: noticeT(bodyKey, storedBodyParams(bodyParams)),
    bodyKey,
    ...(bodyParams ? { bodyParams: { ...bodyParams } } : {}),
  };
}

async function announceTo(notice: IssuanceAnswerNotice, recipientUid: string): Promise<'sent' | 'skipped' | 'failed'> {
  const eventId = issuanceAnswerEventId(notice.assignmentId, notice.invitationId, recipientUid, notice.answer);
  const { workspace, href } = landingOf(notice.host);
  try {
    const result = await dispatchNotification({
      eventType: NOTIFICATION_EVENT_TYPES.PROPERTIES_DOCUMENT_ISSUANCE_ANSWERED,
      recipientId: recipientUid,
      tenantId: workspaceTenantId(workspace),
      ...copyOf(notice),
      eventId,
      ...viewDestination(href, workspace),
      source: { service: SOURCE_SERVICES.PROPERTIES, feature: FEATURE, env: getCurrentEnvironment() },
    });
    return result.skipped ? 'skipped' : 'sent';
  } catch (error) {
    logger.error('Η ειδοποίηση απάντησης ανάθεσης δεν στάλθηκε', { eventId, error: error instanceof Error ? error.message : String(error) });
    return 'failed';
  }
}

/** Μία ειδοποίηση ανά άνθρωπο του οικοδεσπότη — ποτέ δύο στον ίδιο. */
export async function announceIssuanceAnswer(notice: IssuanceAnswerNotice): Promise<readonly ('sent' | 'skipped' | 'failed')[]> {
  return Promise.all([...new Set(notice.recipientUids)].map((uid) => announceTo(notice, uid)));
}
