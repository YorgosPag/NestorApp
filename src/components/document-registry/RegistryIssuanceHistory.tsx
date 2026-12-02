'use client';

/**
 * @fileoverview ADR-915 §27–§31 · ADR-945 §8.4 Φ3α — **τι έγινε ως τώρα σε μια ανάθεση έκδοσης**: το δηλωμένο προσόν και
 *   οι γραμμές ιστορικού (πρόταση · αίτημα · απόφαση · ενημέρωση με σύνδεσμο · παράδοση του email · υπενθυμίσεις ·
 *   προσφορά · απάντηση). ΕΝΑ σημείο για την κάρτα του γραφείου (`RegistryIssuanceStep`) **και** την κάρτα του ιδιώτη
 *   (`OwnerDirectIssuanceCard`).
 * @related RegistryIssuanceStep.tsx · OwnerDirectIssuanceCard.tsx · issuance-labels.ts (`DELIVERY_HISTORY_KEYS` ·
 *   `LINK_HISTORY_KEYS`) · registry-issuance-quote-lines.tsx
 * @module components/document-registry/RegistryIssuanceHistory
 *
 * 🔑 Εξαγωγή, όχι αντίγραφο (CHECK 3.28): οι συναρτήσεις μετακόμισαν **αυτούσιες** από το `RegistryIssuanceStep.tsx`.
 * 🔑 Ο ιδιώτης δεν έχει βιβλίο επαφών: η απόφασή του (`owner-self`) δεν γράφει γραμμή, και αίτημα έγκρισης με σύνδεσμο
 *    δεν υπάρχει στο βιβλίο του — άρα τα ονόματα του μητρώου (`registry`) δεν ζητούνται ποτέ ({@link NO_REGISTRY_NAMES}).
 */

import React from 'react';
import { ExternalLink } from 'lucide-react';

import { qualificationLookupUrl } from '@/config/document-validity/document-issuers';
import { REGISTRY_AUTHORITY_PRESENTATION } from '@/constants/professional-registries';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { formatDateTime } from '@/lib/intl-formatting';
import type {
  IssuanceApprovalRequest,
  IssuanceAssignmentRecord,
  IssuanceDecision,
  IssuanceNotice,
  IssuanceResponse,
  LinkVerification,
} from '@/lib/document-validity/issuance-assignment';
import type { IssuanceDelivery } from '@/lib/document-validity/issuance-delivery';
import type { IssuanceReminders } from '@/lib/document-validity/issuance-reminder';
import type { IssuanceSpaceStatus } from '@/lib/document-validity/issuance-space';
import type { DocumentRegistryResponse } from '@/services/document-registry/document-registry.types';
import { registryPersonOf } from '@/components/document-registry/registry-obligors';
import { quoteOfferLines, receiptLines } from '@/components/document-registry/registry-issuance-quote-lines';
import { ISSUER_KEYS, NEXT_STEP_KEYS, PROPERTY_MARKET_NS, qualificationText, REGISTRY_NS } from '@/components/document-registry/document-registry-labels';
import {
  CHANNEL_KEYS,
  DELIVERY_ALARM,
  DELIVERY_HISTORY_KEYS,
  DELIVERY_REACHED,
  CREDENTIAL_VOICE_KEYS,
  ISSUANCE_KEYS,
  LINK_HISTORY_KEYS,
  SELF_DECISION_HISTORY_KEYS,
} from '@/components/document-registry/issuance-labels';
import type { IssuanceHost } from '@/types/issuance-invitation';

export type RegistryNames = Pick<DocumentRegistryResponse, 'people'>;
type Names = RegistryNames;
type Translate = ReturnType<typeof useTranslation>['t'];

/** Κανένα όνομα μητρώου — για βιβλίο ιδιώτη, όπου καμία γραμμή δεν ονομάζει επαφή. */
export const NO_REGISTRY_NAMES: RegistryNames = { people: {} };

/** Το όνομα μιας επαφής για **φράση** (διάλογοι) — ποτέ κενό. */
export function registryNameOf(t: Translate, contactId: string, registry: Names): string {
  const person = registryPersonOf(contactId, registry);
  if (!person.reachable) return t(ISSUER_KEYS.obligorUnavailable);
  return person.name ?? t(ISSUER_KEYS.obligorUnnamed);
}

/** Ίδιος αριθμός; — χωρίς κενά και πεζά/κεφαλαία, ώστε το «ΥΠ 2600» να μη «διαφωνεί» με το «υπ2600». */
function sameRegistryNumber(a: string, b: string): boolean {
  const norm = (value: string) => value.replace(/\s+/g, '').toLowerCase();
  return norm(a) === norm(b);
}

/**
 * §39.8 — **ποια δήλωση δείχνει η κάρτα**: όταν ο επαγγελματίας μπήκε στον χώρο και δήλωσε ο ίδιος, η δική του
 * («— δηλωμένο από τον ίδιο»), και του οικοδεσπότη **μόνο** αν διαφέρει. Αλλιώς η δήλωση του οικοδεσπότη.
 * §8.4 Φ3α — ο οικοδεσπότης μιλά με τη φωνή του: «από το γραφείο» ή «από εσάς» (`CREDENTIAL_VOICE_KEYS`).
 */
function credentialTexts(t: Translate, host: IssuanceHost['kind'], record: IssuanceAssignmentRecord, space: IssuanceSpaceStatus | null): { readonly main: string; readonly hostDiffers: string | null } {
  const voice = CREDENTIAL_VOICE_KEYS[host];
  const { qualification, registryNumber } = record.credential;
  const declared = space?.kind === 'entered' ? space.declared : null;
  if (declared === null) {
    const label = qualificationText(t, qualification);
    const main = registryNumber === null ? t(voice.credential, { qualification: label }) : t(voice.credentialWithNumber, { qualification: label, number: registryNumber });
    return { main, hostDiffers: null };
  }
  const registry = t(REGISTRY_AUTHORITY_PRESENTATION[declared.authority].abbreviationKey);
  const differs = registryNumber !== null && !sameRegistryNumber(registryNumber, declared.number);
  return {
    main: t(ISSUANCE_KEYS.credentialBySelf, { registry, number: declared.number }),
    hostDiffers: differs ? t(voice.hostDiffers, { number: registryNumber }) : null,
  };
}

export interface IssuanceCredentialLineProps {
  /** Ποιος δήλωσε το προσόν (§8.4 Φ3α). Υποχρεωτικό: καμία σιωπηλή προεπιλογή «γραφείο». */
  readonly host: IssuanceHost['kind'];
  readonly record: IssuanceAssignmentRecord;
  readonly space: IssuanceSpaceStatus | null;
}

export function IssuanceCredentialLine({ host, record, space }: IssuanceCredentialLineProps): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS, PROPERTY_MARKET_NS]);
  const lookupUrl = qualificationLookupUrl(record.credential.qualification);
  const { main, hostDiffers } = credentialTexts(t, host, record, space);
  return (
    <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
      <span>{main}</span>
      {hostDiffers === null ? null : <span>{hostDiffers}</span>}
      {lookupUrl !== null ? (
        <a href={lookupUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4">
          {t(ISSUANCE_KEYS.verifyRegistry)}<ExternalLink className="size-3" aria-hidden="true" />
          <span className="sr-only">{t(NEXT_STEP_KEYS.opensInNewTab)}</span>
        </a>
      ) : null}
    </span>
  );
}

/**
 * ADR-945 §8.4 Φ3α — **ένα γεγονός του ιστορικού**: η στιγμή του και οι γραμμές του. Οι υπογραμμές (κωδικός · παράδοση του
 * email · «ενημερώθηκαν N» · σημείωση) μένουν **δεμένες** στο γεγονός τους — η ταξινόμηση μετακινεί γεγονότα, ποτέ γραμμές.
 */
interface HistoryEvent {
  readonly at: string;
  readonly lines: readonly React.ReactNode[];
}

function historyEvent(at: string, lines: readonly React.ReactNode[]): HistoryEvent {
  return { at, lines };
}

/**
 * **Χρονολογική σειρά** (Odoo chatter · Google Docs «Ιστορικό εκδόσεων»): σταθερή ταξινόμηση κατά στιγμή· σε ισοπαλία
 * μένει η σειρά δήλωσης (ροή γραφείου). `Array.prototype.sort` είναι σταθερή (ES2019). Στιγμή που δεν διαβάζεται ⇒
 * ισοπαλία, ποτέ εξαφάνιση γραμμής.
 */
function chronologicalLines(events: readonly HistoryEvent[]): React.ReactNode[] {
  const instant = (event: HistoryEvent) => Date.parse(event.at);
  return [...events].sort((a, b) => instant(a) - instant(b) || 0).flatMap((event) => event.lines);
}

/**
 * Η γραμμή παράδοσης του παραλήπτη (§30) — «παραδόθηκε» · «επέστρεψε» · «δεν έφυγε» — από **έναν** χάρτη
 * (`DELIVERY_HISTORY_KEYS`). `null` (δεν κρίθηκε ακόμη) ή `accepted` (μόνο ουρά) δεν λένε τίποτα.
 */
function deliveryLine(t: Translate, key: string, delivery: IssuanceDelivery | null): React.ReactNode {
  const outcome = delivery?.recipient ?? 'accepted';
  if (outcome === 'accepted') return null;
  const tone = DELIVERY_ALARM[outcome] ? 'text-destructive' : 'text-muted-foreground';
  return <li key={key} className={tone}>{t(DELIVERY_HISTORY_KEYS[outcome])}</li>;
}

/** §29 — «με κωδικό πρόσβασης»: η γραμμή που λέει ότι ο σύνδεσμος ζητά και τον κωδικό του δεύτερου καναλιού. */
function codeLine(t: Translate, key: string, verification: LinkVerification | null): React.ReactNode {
  return verification === 'access-code' ? <li key={key}>{t(LINK_HISTORY_KEYS.withAccessCode)}</li> : null;
}

/**
 * §31 — οι υπενθυμίσεις του μηνύματος: ένα γεγονός ανά υπενθύμιση που έφυγε (στη **δική του** στιγμή), και η επόμενη
 * **μόνο** όσο περιμένουμε ακόμη απάντηση (`awaiting`) — μετά την απάντηση, ένα «επόμενη» που η σάρωση θα αποσύρει θα ήταν
 * ψέμα στην οθόνη. Η επόμενη είναι στο μέλλον ⇒ η ταξινόμηση τη βάζει τελευταία, χωρίς ειδική περίπτωση.
 */
function reminderEvents(t: Translate, key: string, reminders: IssuanceReminders | null, awaiting: boolean): HistoryEvent[] {
  if (reminders === null) return [];
  const sent = reminders.sentAt.map((at, index) => historyEvent(at, [<li key={`${key}-${index}`}>{t(LINK_HISTORY_KEYS.reminderSent, { date: formatDateTime(at) })}</li>]));
  const { dueAt } = reminders;
  if (!awaiting || dueAt === null) return sent;
  return [...sent, historyEvent(dueAt, [<li key={`${key}-next`}>{t(LINK_HISTORY_KEYS.reminderNext, { date: formatDateTime(dueAt) })}</li>])];
}

function informedCount(delivery: IssuanceDelivery | null): number {
  return delivery === null ? 0 : Object.values(delivery.coOwners).filter((outcome) => DELIVERY_REACHED[outcome]).length;
}

/** §28 — το αίτημα έγκρισης με σύνδεσμο: σε ποιον, πότε, ποιοι ενημερώθηκαν, και αν **δεν** έφυγε. */
function requestEvents(t: Translate, request: IssuanceApprovalRequest, registry: Names, awaiting: boolean): HistoryEvent[] {
  const count = informedCount(request.delivery);
  return [
    historyEvent(request.at, [
      <li key="request">{t(LINK_HISTORY_KEYS.requestedApproval, { name: registryNameOf(t, request.ownerContactId, registry), date: formatDateTime(request.at) })}</li>,
      codeLine(t, 'request-code', request.verification),
      count > 0 ? <li key="informed">{t(LINK_HISTORY_KEYS.informed, { count: String(count) })}</li> : null,
      deliveryLine(t, 'request-delivery', request.delivery),
    ]),
    ...reminderEvents(t, 'request-reminder', request.reminders, awaiting),
  ];
}

function decisionLines(t: Translate, decision: IssuanceDecision, registry: Names): React.ReactNode[] {
  const date = formatDateTime(decision.at);
  // ADR-945 Δ3 — η απόφαση ιδιώτη ζει ΜΟΝΟ στο δικό του βιβλίο (βλ. `deciderNameOf`) ⇒ ο αναγνώστης είναι ο ίδιος (§8.4 Φ3α).
  if (decision.basis === 'owner-self') {
    return [<li key="decision">{t(SELF_DECISION_HISTORY_KEYS[decision.outcome], { date })}</li>];
  }
  const name = registryNameOf(t, decision.ownerContactId, registry);
  if (decision.basis !== 'owner-link-approval') {
    return [<li key="decision">{t(ISSUANCE_KEYS.decided, { name, channel: t(CHANNEL_KEYS[decision.channel]), date })}</li>];
  }
  return [
    <li key="decision">{t(LINK_HISTORY_KEYS.decidedByLink, { name, date })}</li>,
    decision.verifiedBy === 'access-code' ? <li key="decision-code">{t(LINK_HISTORY_KEYS.verifiedByCode)}</li> : null,
  ];
}

function noticeEvents(t: Translate, notice: IssuanceNotice, awaiting: boolean): HistoryEvent[] {
  const date = formatDateTime(notice.at);
  const line = notice.invitationId === null
    ? t(ISSUANCE_KEYS.noticed, { channel: t(CHANNEL_KEYS[notice.channel]), date })
    : t(LINK_HISTORY_KEYS.noticedByLink, { date });
  return [
    historyEvent(notice.at, [
      <li key="notice">{line}</li>,
      codeLine(t, 'notice-code', notice.verification),
      deliveryLine(t, 'notice-delivery', notice.delivery),
    ]),
    ...reminderEvents(t, 'notice-reminder', notice.reminders, awaiting),
  ];
}

/** Μόνο η απάντηση **με σύνδεσμο** γράφει γραμμή — η καταγραφή του γραφείου φαίνεται ήδη στο στάδιο. */
function responseLines(t: Translate, response: IssuanceResponse): React.ReactNode[] {
  if (response.basis !== 'professional-link') return [];
  const date = formatDateTime(response.at);
  return [
    <li key="response">{response.outcome === 'accepted' ? t(LINK_HISTORY_KEYS.acceptedByLink, { date }) : t(LINK_HISTORY_KEYS.declinedByLink, { date })}</li>,
    response.verifiedBy === 'access-code' ? <li key="response-code">{t(LINK_HISTORY_KEYS.verifiedByCode)}</li> : null,
    response.note === null ? null : <li key="response-note">{t(LINK_HISTORY_KEYS.responseNote, { note: response.note })}</li>,
  ];
}

/**
 * Τα γεγονότα της ανάθεσης **στη σειρά δήλωσης** (= ροή γραφείου, η σειρά της ισοπαλίας). Κάθε γεγονός φέρει τη **δική
 * του** στιγμή από την εγγραφή — κανένα δεν τη δανείζεται από άλλο.
 */
function historyEventsOf(t: Translate, record: IssuanceAssignmentRecord, registry: Names): HistoryEvent[] {
  const { approvalRequest, decision, notice, response, quote, receipt, cancellation } = record;
  const open = cancellation === null;
  return [
    historyEvent(record.proposedAt, [<li key="proposed">{t(ISSUANCE_KEYS.proposedOn, { date: formatDateTime(record.proposedAt) })}</li>]),
    ...(approvalRequest === null ? [] : requestEvents(t, approvalRequest, registry, open && decision === null)),
    ...(decision === null ? [] : [historyEvent(decision.at, decisionLines(t, decision, registry))]),
    ...(notice === null ? [] : noticeEvents(t, notice, open && response === null && quote === null)),
    ...(quote === null ? [] : [historyEvent(quote.at, quoteOfferLines(t, record))]),
    // Το παραστατικό υπάρχει μόνο μαζί με προσφορά (ίδιος κανόνας με το `quoteLines`).
    ...(quote === null || receipt === null ? [] : [historyEvent(receipt.at, receiptLines(t, record))]),
    ...(response === null ? [] : [historyEvent(response.at, responseLines(t, response))]),
  ];
}

/**
 * Τι έγινε ως τώρα — πρόταση · αίτημα · απόφαση · ενημέρωση · προσφορά · απάντηση, **με τη σειρά που έγιναν** και με
 * ημερομηνία **και ώρα** (ADR-945 §8.4 Φ3α), κανάλι και βάση.
 */
export function IssuanceHistoryLines({ record, registry }: { readonly record: IssuanceAssignmentRecord; readonly registry: Names }): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS]);
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-xs text-muted-foreground">
      {chronologicalLines(historyEventsOf(t, record, registry))}
    </ul>
  );
}
