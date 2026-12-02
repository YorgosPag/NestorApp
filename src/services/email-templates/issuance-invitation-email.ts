/**
 * @fileoverview ADR-915 §28 — **τα μηνύματα της ανάθεσης έκδοσης**: έγκριση (υπεύθυνος) · ανάθεση (επαγγελματίας) ·
 *   ενημέρωση (συνιδιοκτήτης) · §30 απόδειξη απάντησης · §31 υπενθύμιση (το **ίδιο** μήνυμα, με δικό του θέμα). Ο **ίδιος** συνθέτης χτίζει την προεπισκόπηση και το μήνυμα που φεύγει (§28 Η-Β7).
 * @related issuance-invitation-email-texts.ts (τα λόγια) · invitation-email-shared.ts (ο σκελετός) ·
 *   server/issuance-invitations/issuance-invitation-send.ts (ο καλών)
 * @module services/email-templates/issuance-invitation-email
 *
 * 🔑 **Οι ονομασίες από τα κλειδιά της οθόνης**: έγγραφο (`DOCUMENT_KIND_LABEL_KEYS`) και προσόν (`qualificationText`) —
 *    ό,τι βλέπει το γραφείο, το διαβάζει και ο ιδιοκτήτης.
 * 🔒 **Ελαχιστοποίηση** (§28 Η-Β11): ονόματα μόνο — ποτέ email, τηλέφωνο ή ΑΦΜ τρίτων. Οι συνιδιοκτήτες **ονομάζονται**
 *    στον υπεύθυνο (ξέρει ποιος ενημερώθηκε), αλλά καμία διεύθυνση δεν ταξιδεύει (ποτέ cc).
 */

import 'server-only';

import { DOCUMENT_KIND_LABEL_KEYS, qualificationText, REGISTRY_NS } from '@/components/document-registry/document-registry-labels';
import type { DocumentKind } from '@/config/document-validity/document-validity';
import { createBundleTranslate, type BundleTranslate } from '@/i18n/bundle-translate';
import { resolveHumanLanguage, type HumanLanguage } from '@/i18n/languages';
import elConveyance from '@/i18n/locales/el/conveyance.json';
import elRegistry from '@/i18n/locales/el/document-registry.json';
import elRequest from '@/i18n/locales/el/document-request.json';
import elLegality from '@/i18n/locales/el/legality.json';
import elMarket from '@/i18n/locales/el/property-market.json';
import enConveyance from '@/i18n/locales/en/conveyance.json';
import enRegistry from '@/i18n/locales/en/document-registry.json';
import enRequest from '@/i18n/locales/en/document-request.json';
import enLegality from '@/i18n/locales/en/legality.json';
import enMarket from '@/i18n/locales/en/property-market.json';
import type { IssuanceCredential, LinkVerification } from '@/lib/document-validity/issuance-assignment';
import type { DeliveryReminderMoment } from '@/lib/document-validity/issuance-delivery-reminder';
import type { IssuanceLinkAnswer } from '@/lib/document-validity/issuance-request';
import { formatMinorIn } from '@/lib/money/money';
import { formatOperatorDate, formatOperatorDateTime } from '@/lib/operator-time-format';
import type { IssuanceHost } from '@/types/issuance-invitation';

import type { ConfirmationEmailResult } from './confirmation-email-shared';
import {
  composeInvitationEmail,
  composeNoticeEmail,
  emphasizedInvitationLine,
  invitationDetailLine,
  type InvitationEmailLine,
} from './invitation-email-shared';
import { ADVANCE_LINK_EMAIL_TEXTS, type AdvanceLinkMoment } from './issuance-advance-link-email-texts';
import { ISSUANCE_DECISION_EMAIL_TEXTS, type IssuanceClosureOutcome } from './issuance-decision-email-texts';
import { ISSUANCE_EMAIL_TEXTS, type IssuanceEmailWording, type IssuanceHostVoice } from './issuance-invitation-email-texts';

/** Οι ονομασίες, ανά γλώσσα, από τα **ίδια** locale της οθόνης. */
const LABELS: Readonly<Record<HumanLanguage, BundleTranslate>> = {
  el: createBundleTranslate({ [REGISTRY_NS]: elRegistry, conveyance: elConveyance, legality: elLegality, 'property-market': elMarket, 'document-request': elRequest }, REGISTRY_NS, 'el'),
  en: createBundleTranslate({ [REGISTRY_NS]: enRegistry, conveyance: enConveyance, legality: enLegality, 'property-market': enMarket, 'document-request': enRequest }, REGISTRY_NS, 'en'),
};

/** §31 — το κουμπί άρνησης της σελίδας-συνδέσμου, από το **ίδιο** locale: η υπενθύμιση λέει ό,τι θα δει ο άνθρωπος. */
const DECLINE_BUTTON_KEYS = {
  approval: 'document-request:owner.reject',
  professional: 'document-request:professional.decline',
} as const;

/** ADR-945 §8.4 — **ποιος ζητά**: ο ΕΝΑΣ τύπος με τη σελίδα του συνδέσμου (`IssuanceHost`, `types/issuance-invitation.ts`). */
export type IssuanceEmailHost = IssuanceHost;

/** Ό,τι λέει **κάθε** μήνυμα της ανάθεσης — διαβασμένο από τον διακομιστή, ποτέ από το αίτημα. */
export interface IssuanceEmailFacts {
  readonly host: IssuanceEmailHost;
  readonly propertyLabel: string | null;
  readonly documentKind: DocumentKind;
  readonly professionalName: string | null;
  readonly credential: IssuanceCredential;
  /** Η σημείωση του γραφείου από το πρόχειρο — κείμενο ανθρώπου, πάντα escaped. */
  readonly note: string | null;
}

/** §31 — το μήνυμα είναι **υπενθύμιση** του αιτήματος που έφυγε στις `firstSentAt`· `null` = το ίδιο το αίτημα. */
export type IssuanceEmailReminder = { readonly firstSentAt: string } | null;

export type IssuanceEmailInput =
  /** `accessCode` (§29): ο σύνδεσμος ζητά και κωδικό — το email λέει **πώς** τον παίρνει, ποτέ τον ίδιο. */
  | { readonly kind: 'approval'; readonly language: unknown; readonly facts: IssuanceEmailFacts; readonly coOwnerNames: readonly string[]; readonly expiresAt: string; readonly link: string; readonly accessCode: boolean; readonly reminder: IssuanceEmailReminder }
  | { readonly kind: 'professional'; readonly language: unknown; readonly facts: IssuanceEmailFacts; readonly expiresAt: string; readonly link: string; readonly accessCode: boolean; readonly reminder: IssuanceEmailReminder }
  | { readonly kind: 'co-owner'; readonly language: unknown; readonly facts: IssuanceEmailFacts; readonly leadName: string | null }
  /** §30 — η απόδειξη απάντησης: τι, πότε, πώς αποδείχθηκε· `comment` = το σχόλιο του ίδιου (κείμενο ανθρώπου, escaped). */
  | {
    readonly kind: 'receipt'; readonly language: unknown; readonly facts: IssuanceEmailFacts; readonly answer: IssuanceLinkAnswer;
    readonly answeredAt: string; readonly verifiedBy: LinkVerification; readonly comment: string | null;
    /** §39 — το «Αναλαμβάνω» άνοιξε **χώρο της ανάθεσης**: η απόδειξη φέρει τον σύνδεσμο εισόδου. `null` ⇒ καμία πρόσκληση. */
    readonly space: IssuanceSpaceLink | null;
    /** ADR-943 §5.9 — έγκριση **με προκαταβολή**: η πληρωμή της, με τον ίδιο σύνδεσμο. `null` ⇒ καμία προκαταβολή. */
    readonly advancePayment: IssuanceSpaceLink | null;
  }
  /** §39 — η πρόσκληση στον χώρο της ανάθεσης (επαναποστολή από το γραφείο). */
  | { readonly kind: 'space'; readonly language: unknown; readonly facts: IssuanceEmailFacts; readonly space: IssuanceSpaceLink }
  /**
   * §45 Φ3 — η υπενθύμιση παράδοσης στον επαγγελματία. `spaceLink` = ο χώρος του (μπήκε με λογαριασμό) ⇒ κουμπί·
   * `null` ⇒ μήνυμα χωρίς σύνδεσμο. `dueOn` = η τρέχουσα προθεσμία (`null` = καμία).
   */
  | {
    readonly kind: 'delivery-reminder'; readonly language: unknown; readonly facts: IssuanceEmailFacts;
    readonly moment: DeliveryReminderMoment; readonly dueOn: string | null; readonly spaceLink: string | null;
  }
  /**
   * ADR-943 Φ5β (Ζ-1) — **νέος σύνδεσμος προκαταβολής** (αυτοψία · αίτημα πληρωμής). `amount` = το ποσό ήδη μορφοποιημένο
   * από τον καλούντα· `releaseAt` μόνο στην αυτοψία· `accessCode` = η σελίδα θα ζητήσει τον κωδικό του φακέλου (§29).
   */
  | {
    readonly kind: 'advance-link'; readonly language: unknown; readonly facts: IssuanceEmailFacts; readonly moment: AdvanceLinkMoment;
    readonly amount: string; readonly releaseAt: string | null; readonly expiresAt: string; readonly link: string; readonly accessCode: boolean;
  }
  /**
   * ADR-945 §8.4 Φ3α — **η έκβαση της ανάθεσης** (απόφαση για την προσφορά ή ακύρωση), στον επαγγελματία του συνδέσμου.
   * `quote` = το σύνολο και η αναθεώρηση που κρίθηκε (`null` σε ακύρωση πριν από προσφορά)· `facts.note` = η σημείωση της
   * απόφασης· `hostEmail` = η διεύθυνση του οικοδεσπότη **μόνο** όταν ο καλών αποφάσισε να τη δώσει. Χωρίς κουμπί.
   */
  | {
    readonly kind: 'decision'; readonly language: unknown; readonly facts: IssuanceEmailFacts;
    readonly outcome: IssuanceClosureOutcome; readonly quote: { readonly totalMinor: number; readonly revision: number } | null;
    readonly hostEmail: string | null;
  };

/** Ο σύνδεσμος εισόδου στον χώρο (απόλυτος, έτοιμος από τον καλούντα) και η λήξη του. */
export interface IssuanceSpaceLink {
  readonly link: string;
  readonly expiresAt: string;
}

interface Named {
  readonly language: HumanLanguage;
  readonly w: IssuanceEmailWording;
  /** Το όνομα του οικοδεσπότη (γραφείο ή ιδιώτης), ή η ανώνυμη φράση του είδους του. */
  readonly office: string;
  /** Τα λόγια που ονομάζουν τον οικοδεσπότη — ο ΕΝΑΣ τόπος της επιλογής γραφείου/ιδιώτη. */
  readonly voice: IssuanceHostVoice;
  readonly property: string;
  readonly document: string;
  readonly professional: string;
}

/** Η φωνή του γραφείου — από τα **υπάρχοντα** πεδία του, καμία δεύτερη διατύπωση. */
function officeVoiceOf(w: IssuanceEmailWording): IssuanceHostVoice {
  return {
    professionalIntro: w.professional.intro,
    professionalFootnote: w.professional.footnote,
    noteLabel: w.noteLabel,
    accessCode: w.accessCode,
    reminderAccessCodeHowTo: w.reminder.accessCodeHowTo,
    reminderStop: w.reminder.stop,
    receiptNotYou: w.receipt.notYou,
  };
}

function namedOf(input: IssuanceEmailInput): Named {
  const language = resolveHumanLanguage(input.language);
  const w = ISSUANCE_EMAIL_TEXTS[language];
  const { facts } = input;
  const owner = facts.host.kind === 'owner';
  return {
    language,
    w,
    office: facts.host.name?.trim() || (owner ? w.ownerHost.unnamed : w.unnamedOffice),
    voice: owner ? w.ownerHost : officeVoiceOf(w),
    property: facts.propertyLabel?.trim() || w.unnamedProperty,
    document: LABELS[language](DOCUMENT_KIND_LABEL_KEYS[facts.documentKind]),
    professional: facts.professionalName?.trim() || w.unnamedPerson,
  };
}

/** Ωμό κείμενο ή ασφαλές HTML από την **ίδια** φράση — ο κοινός συνθέτης (τονισμός · `escapeHtml` · μία τελεία). */
function lineOf(phrase: (...values: string[]) => string, values: readonly string[]): InvitationEmailLine {
  return emphasizedInvitationLine(phrase, values);
}

function noteLine(named: Named, note: string | null): InvitationEmailLine[] {
  return note === null ? [] : [invitationDetailLine(named.voice.noteLabel, note)];
}

/** §29 — η γραμμή «πώς παίρνω τον κωδικό», τελευταία πριν το κουμπί. §31: στην υπενθύμιση «αυτόν που σας είπε το γραφείο». */
function accessCodeLines(named: Named, accessCode: boolean, reminder: IssuanceEmailReminder): InvitationEmailLine[] {
  if (!accessCode) return [];
  return [invitationDetailLine(named.w.accessCode.label, reminder === null ? named.voice.accessCode.howTo : named.voice.reminderAccessCodeHowTo)];
}

type LinkEmailKind = keyof typeof DECLINE_BUTTON_KEYS;

/** §31 — πρώτη γραμμή της υπενθύμισης: πότε στάλθηκε το αίτημα. */
function reminderLead(named: Named, reminder: IssuanceEmailReminder): InvitationEmailLine[] {
  return reminder === null ? [] : [invitationDetailLine(named.w.reminder.sentLabel, formatOperatorDate(reminder.firstSentAt, named.language))];
}

/** §31 — τελευταία γραμμή της υπενθύμισης: πώς σταματούν (με την ετικέτα του κουμπιού της σελίδας). */
function reminderStop(named: Named, kind: LinkEmailKind, reminder: IssuanceEmailReminder): InvitationEmailLine[] {
  if (reminder === null) return [];
  const button = LABELS[named.language](DECLINE_BUTTON_KEYS[kind]);
  return [invitationDetailLine(named.w.reminder.stopLabel, named.voice.reminderStop(button))];
}

/** §31 — θέμα και επικεφαλίδα: η υπενθύμιση **λέει** ότι είναι υπενθύμιση, από το θέμα κιόλας. */
function framingOf(named: Named, kind: LinkEmailKind, subject: string, heading: string, reminder: IssuanceEmailReminder): { readonly subject: string; readonly heading: string } {
  return reminder === null ? { subject, heading } : { subject: named.w.reminder.subject(subject), heading: named.w.reminder.heading[kind] };
}

/** Η γραμμή προώθησης του σκελετού — με κωδικό, «όποιος τον έχει απαντά» θα ήταν ψέμα. */
function coreOf<T extends { readonly boundToAddress: (onlyHtml: string) => string }>(named: Named, wording: T, accessCode: boolean): T {
  return accessCode ? { ...wording, boundToAddress: named.voice.accessCode.boundToAddress } : wording;
}

function approvalDetails(named: Named, input: Extract<IssuanceEmailInput, { kind: 'approval' }>): InvitationEmailLine[] {
  const { w, language } = named;
  const { credential } = input.facts;
  const qualification = qualificationText(LABELS[language], credential.qualification);
  const credentialText = credential.registryNumber === null ? qualification : w.approval.registryNumber(qualification, credential.registryNumber);
  return [
    ...reminderLead(named, input.reminder),
    invitationDetailLine(w.approval.professionalLabel, named.professional),
    invitationDetailLine(w.approval.credentialLabel, credentialText),
    ...noteLine(named, input.facts.note),
    ...(input.coOwnerNames.length === 0 ? [] : [invitationDetailLine(w.approval.coOwnersLabel, input.coOwnerNames.join(', '))]),
    invitationDetailLine(w.approval.expiresLabel, formatOperatorDate(input.expiresAt, language)),
    ...accessCodeLines(named, input.accessCode, input.reminder),
    ...reminderStop(named, 'approval', input.reminder),
  ];
}

/**
 * §30 — η απόδειξη. Χωρίς χώρο: χωρίς κουμπί και χωρίς σύνδεσμο (τίποτα να «πατηθεί» από όποιον κι αν τη διαβάσει).
 * §39 — με χώρο: **ένα** κουμπί, προς τον χώρο της ανάθεσης. Ο σύνδεσμος ανοίγει **μόνο** με λογαριασμό στη διεύθυνση
 * της απόδειξης (φρουρός παραλήπτη + απόδειξη γραμματοκιβωτίου), άρα η άμυνα του §30 στην προώθηση μένει ακέραιη.
 */
function receiptEmail(named: Named, input: Extract<IssuanceEmailInput, { kind: 'receipt' }>): ConfirmationEmailResult {
  const { w, language, office, property, document, professional } = named;
  const details = [
    invitationDetailLine(w.receipt.recordedAtLabel, formatOperatorDateTime(input.answeredAt, language)),
    invitationDetailLine(w.receipt.verifiedLabel, input.verifiedBy === 'access-code' ? w.receipt.verifiedByCode : w.receipt.verifiedByLink),
    ...(input.comment === null ? [] : [invitationDetailLine(w.receipt.commentLabel, input.comment)]),
    invitationDetailLine(w.receipt.notYouLabel, named.voice.receiptNotYou(office)),
  ];
  const framing = { language, subject: w.receipt.subject(document, property), heading: w.receipt.heading, intro: lineOf(w.receipt.intro[input.answer], [document, property, professional]) };
  if (input.advancePayment !== null) {
    const pay = w.advancePayment;
    return composeInvitationEmail({
      ...framing,
      details: [
        ...details,
        invitationDetailLine(pay.nextLabel, pay.next),
        invitationDetailLine(pay.expiresLabel, formatOperatorDate(input.advancePayment.expiresAt, language)),
      ],
      link: input.advancePayment.link,
      core: pay,
    });
  }
  if (input.space === null) return composeNoticeEmail({ ...framing, details, footnote: w.receipt.footnote });
  return composeInvitationEmail({
    ...framing,
    details: [...details, ...spaceLines(named, input.space)],
    link: input.space.link,
    core: w.space,
  });
}

/** §39 — «επόμενο βήμα» + η λήξη του συνδέσμου εισόδου. */
function spaceLines(named: Named, space: IssuanceSpaceLink): InvitationEmailLine[] {
  return [
    invitationDetailLine(named.w.space.nextLabel, named.w.space.next),
    invitationDetailLine(named.w.space.expiresLabel, formatOperatorDate(space.expiresAt, named.language)),
  ];
}

/** §39 — η πρόσκληση στον χώρο της ανάθεσης, μόνη της (επαναποστολή από το γραφείο). */
function spaceEmail(named: Named, input: Extract<IssuanceEmailInput, { kind: 'space' }>): ConfirmationEmailResult {
  const { w, language, office, property, document } = named;
  return composeInvitationEmail({
    language, subject: w.space.subject(document, property), heading: w.space.heading,
    intro: lineOf(w.space.intro, [office, document, property]),
    details: spaceLines(named, input.space), link: input.space.link, core: w.space,
  });
}

/**
 * §45 Φ3 — η υπενθύμιση παράδοσης. Με χώρο: **ένα** κουμπί προς τον χώρο (ανοίγει μόνο με τον λογαριασμό του). Χωρίς:
 * κανένας σύνδεσμος — μόνο «παραδώστε ή ενημερώστε το γραφείο».
 */
function deliveryReminderEmail(named: Named, input: Extract<IssuanceEmailInput, { kind: 'delivery-reminder' }>): ConfirmationEmailResult {
  const { language, office, property, document } = named;
  const w = named.w.deliveryReminder;
  const details = [
    ...(input.dueOn === null ? [] : [invitationDetailLine(w.dueLabel, formatOperatorDate(input.dueOn, language))]),
    ...noteLine(named, input.facts.note),
    invitationDetailLine(w.nextLabel, input.spaceLink === null ? w.nextNoSpace : w.nextInSpace),
  ];
  const framing = {
    language, subject: w.subject[input.moment](document, property), heading: w.heading[input.moment],
    intro: lineOf(w.intro[input.moment], [office, document, property]), details,
  };
  return input.spaceLink === null
    ? composeNoticeEmail({ ...framing, footnote: w.footnote })
    : composeInvitationEmail({ ...framing, link: input.spaceLink, core: w });
}

/**
 * ADR-943 Φ5β — **νέος σύνδεσμος προκαταβολής**: ένα κουμπί προς τη σελίδα της προκαταβολής (πληρωμή · χρονολόγιο ·
 * αντίρρηση). Στην αυτοψία λέει **πότε** φεύγουν τα χρήματα και ότι, αν όλα πήγαν καλά, δεν χρειάζεται τίποτα.
 */
function advanceLinkEmail(named: Named, input: Extract<IssuanceEmailInput, { kind: 'advance-link' }>): ConfirmationEmailResult {
  const { language, office, property, document } = named;
  const w = ADVANCE_LINK_EMAIL_TEXTS[language];
  const details = [
    invitationDetailLine(w.amountLabel[input.moment], input.amount),
    ...(input.releaseAt === null ? [] : [invitationDetailLine(w.releaseAtLabel, formatOperatorDateTime(input.releaseAt, language))]),
    invitationDetailLine(w.nextLabel, w.next[input.moment]),
    ...(input.accessCode ? [invitationDetailLine(w.accessCodeLabel, w.accessCodeHowTo)] : []),
    invitationDetailLine(w.expiresLabel, formatOperatorDate(input.expiresAt, language)),
  ];
  return composeInvitationEmail({
    language, subject: w.subject[input.moment](document, property), heading: w.heading[input.moment],
    intro: lineOf(w.intro[input.moment], [office, document, property]), details, link: input.link, core: w,
  });
}

/**
 * ADR-945 §8.4 Φ3α — **η έκβαση της ανάθεσης**: σύνολο · (αναθεώρηση, αν δεν είναι η αρχική) · σημείωση · (email του
 * οικοδεσπότη) · «τι γίνεται τώρα». Ενημερωτικό, χωρίς κουμπί — όπως η απόδειξη §30 χωρίς χώρο.
 */
function decisionEmail(named: Named, input: Extract<IssuanceEmailInput, { kind: 'decision' }>): ConfirmationEmailResult {
  const { language, office, property, document } = named;
  const w = ISSUANCE_DECISION_EMAIL_TEXTS[language];
  const { outcome, quote, hostEmail } = input;
  const details = [
    ...(quote === null ? [] : [invitationDetailLine(w.totalLabel, formatMinorIn(quote.totalMinor, language))]),
    ...(quote !== null && quote.revision > 1 ? [invitationDetailLine(w.revisionLabel, w.revision(String(quote.revision)))] : []),
    ...noteLine(named, input.facts.note),
    ...(hostEmail === null ? [] : [invitationDetailLine(w.contactLabel, hostEmail)]),
    invitationDetailLine(w.nextLabel, hostEmail === null ? w.next[outcome].withoutContact : w.next[outcome].withContact),
  ];
  return composeNoticeEmail({
    language, subject: w.subject[outcome](office, document, property), heading: w.heading[outcome],
    intro: lineOf(w.intro[outcome], [office, document, property]), details, footnote: w.footnote[outcome],
  });
}

/** **Το μήνυμα, στη γλώσσα του παραλήπτη.** Ο σύνδεσμος έρχεται έτοιμος (απόλυτος) από τον καλούντα. */
export function buildIssuanceEmail(input: IssuanceEmailInput): ConfirmationEmailResult {
  const named = namedOf(input);
  const { w, language, office, property, document, professional } = named;
  if (input.kind === 'decision') return decisionEmail(named, input);
  if (input.kind === 'advance-link') return advanceLinkEmail(named, input);
  if (input.kind === 'receipt') return receiptEmail(named, input);
  if (input.kind === 'space') return spaceEmail(named, input);
  if (input.kind === 'delivery-reminder') return deliveryReminderEmail(named, input);
  if (input.kind === 'co-owner') {
    const lead = input.leadName?.trim() || w.unnamedPerson;
    return composeNoticeEmail({
      language, subject: w.coOwner.subject(document, property), heading: w.coOwner.heading,
      intro: lineOf(w.coOwner.intro, [office, professional, document, property, lead]),
      details: noteLine(named, input.facts.note), footnote: w.coOwner.footnote,
    });
  }
  if (input.kind === 'approval') {
    return composeInvitationEmail({
      language, ...framingOf(named, 'approval', w.approval.subject(document, property), w.approval.heading, input.reminder),
      intro: lineOf(w.approval.intro, [office, professional, document, property]),
      details: approvalDetails(named, input), link: input.link, core: coreOf(named, w.approval, input.accessCode),
    });
  }
  return composeInvitationEmail({
    language, ...framingOf(named, 'professional', w.professional.subject(document, property), w.professional.heading, input.reminder),
    intro: lineOf(named.voice.professionalIntro, [office, document, property]),
    details: [
      ...reminderLead(named, input.reminder),
      ...noteLine(named, input.facts.note),
      invitationDetailLine(w.professional.expiresLabel, formatOperatorDate(input.expiresAt, language)),
      ...accessCodeLines(named, input.accessCode, input.reminder),
      ...reminderStop(named, 'professional', input.reminder),
    ],
    link: input.link, core: coreOf(named, { ...w.professional, footnote: named.voice.professionalFootnote }, input.accessCode),
  });
}
