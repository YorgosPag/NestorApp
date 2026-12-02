import 'server-only';

/**
 * @fileoverview ADR-945 §8.4 Φ2β — **η απευθείας ανάθεση του ιδιώτη στον δικό του επαγγελματία** (Δ4β): ο ιδιώτης δίνει
 *   όνομα + email ενός επαγγελματία εκτός Nestor, και ο επαγγελματίας παίρνει τον σύνδεσμο του §28 για να απαντήσει ή να
 *   δώσει προσφορά (§42). Η απόφαση του ιδιώτη για την προσφορά (§8.4 Φ3α) και η ακύρωση.
 * @related lib/document-validity/issuance-owner-direct-request.ts (σύρμα · αρνήσεις) ·
 *   issuance-invitation-staging.ts (η κοινή σταδιοποίηση με το γραφείο) · server/owner-professionals/* (ο ΕΝΑΣ γραφέας) ·
 *   services/document-registry/personal-issuance-subject.server.ts (ο ΕΝΑΣ κριτής υποκειμένου) ·
 *   app/api/document-registry/issuance-assignments/owner-direct/route.ts (το σύνορο)
 * @module server/issuance-invitations/issuance-owner-direct
 *
 * ```
 * κριτής υποκειμένου ─► σύνδεσμος (token) ─► [συναλλαγή: «οι επαγγελματίες μου» + propose → notify + πρόσκληση] ─► ιστορικό ─► email ─► παράδοση
 * ```
 * 🔴 **Μία συναλλαγή, όλα ή τίποτα**: ο επαγγελματίας γράφεται στα «οι επαγγελματίες μου» **μόνο** αν η ανάθεση και η
 *    πρόσκληση γράφτηκαν, και το αντίστροφο. Η πρόταση `invitee` **δεν** μένει ποτέ `proposed` χωρίς σύνδεσμο (§8.3 #4).
 * 🔴 **Το email ποτέ πριν από το commit.** Το όνομα του ιδιώτη είναι ο οικοδεσπότης του μηνύματος (`host: owner`) — ποτέ
 *    «γραφείο χωρίς όνομα».
 * 🔑 Ο σύνδεσμος γεννιέται **πριν** από τη συναλλαγή (θέλει το id του επαγγελματία, που είναι ντετερμινιστικό): λείπει
 *    το μυστικό ⇒ `secret-missing` και δεν γράφεται **τίποτα**.
 */

import type { Firestore } from 'firebase-admin/firestore';

import { documentRequestLocation } from '@/lib/document-validity/document-request-link';
import { ownerSelfDecision } from '@/lib/document-validity/issuance-actor';
import type { IssuanceAction, IssuanceAssignmentRecord, IssuanceStage } from '@/lib/document-validity/issuance-assignment';
import type { IssuanceDelivery } from '@/lib/document-validity/issuance-delivery';
import type { OwnerDirectAssignmentBody, OwnerDirectRefusal } from '@/lib/document-validity/issuance-owner-direct-request';
import { professionalReferenceOf, type IssuanceProfessional } from '@/lib/document-validity/issuance-professional';
import { publicUrl } from '@/lib/http/public-origin';
import { createModuleLogger } from '@/lib/telemetry';
import {
  ownerProfessionalIdOf, recordOwnerProfessionalWrite, stageOwnerProfessionalUpsert, type OwnerProfessional,
} from '@/server/owner-professionals/owner-professionals.server';
import { readVerifiedAccountEmail } from '@/server/auth/account-email';
import { resolveUserDisplayName } from '@/services/entity-audit.service';
import { recordIssuanceDelivery, writeIssuanceAction, type IssuanceWriteOutcome } from '@/services/document-registry/issuance-assignments.server';
import { ledgerAssignmentIdOf, ownedDirectLedger, type IssuanceLedger } from '@/services/document-registry/issuance-ledger';
import type { IssuanceRequestActor } from '@/services/document-registry/issuance-request.service';
import { resolvePersonalIssuanceSubject, type PersonalIssuanceSubject } from '@/services/document-registry/personal-issuance-subject.server';
import { buildIssuanceEmail } from '@/services/email-templates/issuance-invitation-email';

import { sendIssuanceDecisionNotice } from './issuance-decision-notice';
import { InadmissibleIssuanceInvitationError, mintIssuanceInvitation, type MintedIssuanceInvitation } from './issuance-invitation-kind';
import { deliverIssuanceEmail, linkVerificationOf, stageIssuanceInvitation } from './issuance-invitation-staging';

const logger = createModuleLogger('issuance-owner-direct');

type AssignBody = Extract<OwnerDirectAssignmentBody, { action: 'assign' }>;
type CancelBody = Extract<OwnerDirectAssignmentBody, { action: 'cancel' }>;
type DecideBody = Extract<OwnerDirectAssignmentBody, { action: 'decide' }>;

export type OwnerDirectResult =
  /** `accessCode` (§29): ο ωμός κωδικός, **μία** φορά, για να τον πει ο ιδιώτης τηλεφωνικά — `null` = δεν ζητήθηκε. */
  | { readonly ok: true; readonly outcome: 'changed' | 'unchanged'; readonly stage: IssuanceStage; readonly delivery: IssuanceDelivery | null; readonly accessCode: string | null }
  | { readonly ok: false; readonly refusal: OwnerDirectRefusal };

const refused = (refusal: OwnerDirectRefusal): OwnerDirectResult => ({ ok: false, refusal });

/** Η άρνηση του γραφέα → άρνηση του συρμάτου (ίδιες λέξεις). */
function writeRefusalOf(outcome: Extract<IssuanceWriteOutcome, { ok: false }>): OwnerDirectResult {
  return refused(outcome.refusal);
}

/** Το υποκείμενο, κριμένο — `not-assignable` δεν υπάρχει στο βιβλίο ιδιώτη (μόνο στο μητρώο γραφείου) ⇒ `unavailable`. */
async function resolveSubject(db: Firestore, actor: IssuanceRequestActor, body: OwnerDirectAssignmentBody, now: Date): Promise<PersonalIssuanceSubject | OwnerDirectRefusal> {
  const resolved = await resolvePersonalIssuanceSubject(db, actor, body.propertyId, body.documentKind, now);
  if (resolved.ok) return resolved;
  return resolved.refusal === 'not-assignable' ? 'unavailable' : resolved.refusal;
}

function propertyOf(resolved: PersonalIssuanceSubject) {
  const { property } = resolved.subject;
  return { id: property.id, scope: property.scope, name: property.name };
}

/** Ο σύνδεσμος — ή `null` αν λείπει το μυστικό (τίποτα δεν γράφεται). Μη επιτρεπτό σε αυτό το βιβλίο = σφάλμα κλήσης. */
async function mintLink(actor: IssuanceRequestActor, body: AssignBody, ledger: IssuanceLedger, owner: PersonalIssuanceSubject['owner'], inviteeId: string, nowIso: string): Promise<MintedIssuanceInvitation | null> {
  try {
    return await mintIssuanceInvitation({
      owner, recipient: { kind: 'invitee', inviteeId }, propertyId: body.propertyId, documentKind: body.documentKind,
      assignmentId: ledgerAssignmentIdOf(ledger, body.propertyId, body.documentKind), audience: 'professional',
      email: body.professional.email, actorUid: actor.uid, nowValue: nowIso, requireAccessCode: body.requireAccessCode,
    });
  } catch (error) {
    if (error instanceof InadmissibleIssuanceInvitationError) throw error;
    logger.error('Λείπει το μυστικό των συνδέσμων ανάθεσης — ΔΕΝ στάλθηκε τίποτα');
    return null;
  }
}

/** Πρόταση + ειδοποίηση με τον σύνδεσμο, στην ίδια ανάθεση — η σειρά του μειωτή (`proposed` → `sent`). */
function assignActionsOf(body: AssignBody, professional: IssuanceProfessional, minted: MintedIssuanceInvitation): readonly [IssuanceAction, IssuanceAction] {
  return [
    { kind: 'propose', professional, credential: { qualification: body.qualification, registryNumber: body.registryNumber } },
    { kind: 'notify', channel: 'email', invitationId: minted.invitation.id, note: body.note, verification: linkVerificationOf(minted.invitation) },
  ];
}

interface AssignPlan {
  readonly actor: IssuanceRequestActor;
  readonly body: AssignBody;
  readonly resolved: PersonalIssuanceSubject;
  readonly ledger: IssuanceLedger;
  readonly minted: MintedIssuanceInvitation;
}

/** `unreadable` = στη διεύθυνση του επαγγελματία υπάρχει έγγραφο που δεν διαβάζεται ως δικό του ⇒ καμία εγγραφή. */
type AssignCommit =
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'written'; readonly outcome: IssuanceWriteOutcome; readonly professional: OwnerProfessional };

/** «Οι επαγγελματίες μου» + ανάθεση + πρόσκληση σε **μία** συναλλαγή — ή τίποτα. Ιστορικό μετά το commit. */
async function commitAssign(db: Firestore, plan: AssignPlan, inviteeId: string): Promise<AssignCommit> {
  const { actor, body, resolved, ledger, minted } = plan;
  const professional: IssuanceProfessional = { kind: 'invitee', inviteeId };
  const nowIso = minted.invitation.createdAt;
  const result = await db.runTransaction(async (tx) => {
    const upsert = await stageOwnerProfessionalUpsert(tx, db, resolved.owner.userId, body.professional, nowIso);
    if (!upsert.ok) return null;
    const staged = await stageIssuanceInvitation(tx, db, {
      assignment: {
        ledger,
        writer: { kind: 'owner', uid: actor.uid, name: actor.name, expectedStage: body.expectedStage },
        property: propertyOf(resolved),
        documentKind: body.documentKind,
        latestIssuedOn: resolved.latestIssuedOn,
        actions: assignActionsOf(body, professional, minted),
        names: { [professionalReferenceOf(professional)]: upsert.professional.name },
        nowIso,
      },
      stored: minted.stored,
    });
    if (staged.outcome.ok) {
      upsert.commit();
      staged.commit();
    }
    return { staged, professional: upsert.professional, previous: upsert.previous };
  });
  if (result === null) return { kind: 'unreadable' };
  // ADR-195 — ίχνος μόνο για ό,τι γράφτηκε: ο επαγγελματίας γράφτηκε **μόνο** αν γράφτηκε και η ανάθεση (όλα ή τίποτα).
  if (result.staged.outcome.ok) await recordOwnerProfessionalWrite(result.professional, { performedBy: actor.uid, before: result.previous });
  await result.staged.audit();
  return { kind: 'written', outcome: result.staged.outcome, professional: result.professional };
}

/** Το email προς τον επαγγελματία — μετά το commit, ποτέ δεν πετά. Οικοδεσπότης ο ιδιώτης, με το όνομά του. */
async function deliverAssign(plan: AssignPlan, professional: OwnerProfessional): Promise<IssuanceDelivery> {
  const { body, resolved, minted } = plan;
  const link = publicUrl(documentRequestLocation(minted.token));
  const hostName = await resolveUserDisplayName(resolved.owner.userId, null);
  const facts = {
    host: { kind: 'owner' as const, name: hostName }, propertyLabel: resolved.subject.property.name, documentKind: body.documentKind,
    professionalName: professional.name, credential: { qualification: body.qualification, registryNumber: body.registryNumber }, note: body.note,
  };
  const recipient = await deliverIssuanceEmail(professional.email, minted.invitation, (language) => (link === null ? null : buildIssuanceEmail({
    kind: 'professional', language, facts, expiresAt: minted.invitation.expiresAt, link, accessCode: minted.invitation.accessCode !== null, reminder: null,
  })), { kind: 'recipient' });
  return { recipient, coOwners: {} };
}

async function assign(db: Firestore, actor: IssuanceRequestActor, body: AssignBody, resolved: PersonalIssuanceSubject, now: Date): Promise<OwnerDirectResult> {
  const inviteeId = ownerProfessionalIdOf(resolved.owner.userId, body.professional.email);
  if (inviteeId === null) return refused('unavailable');
  const ledger = ownedDirectLedger(resolved.owner.userId);
  const minted = await mintLink(actor, body, ledger, resolved.owner, inviteeId, now.toISOString());
  if (minted === null) return refused('secret-missing');
  const plan: AssignPlan = { actor, body, resolved, ledger, minted };
  const committed = await commitAssign(db, plan, inviteeId);
  if (committed.kind === 'unreadable') return refused('unavailable');
  const { outcome, professional } = committed;
  if (!outcome.ok) return writeRefusalOf(outcome);
  const delivery = await deliverAssign(plan, professional);
  // §31 — οι υπενθυμίσεις ξεκινούν στην ίδια εγγραφή με την παράδοση, και μόνο αν το μήνυμα έφυγε (ο γραφέας το κρίνει).
  const reminders = body.sendReminders ? { expiresAt: minted.invitation.expiresAt } : null;
  await recordIssuanceDelivery(db, { ledger, propertyId: body.propertyId, documentKind: body.documentKind, invitationId: minted.invitation.id }, delivery, reminders);
  return { ok: true, outcome: outcome.outcome, stage: outcome.stage, delivery, accessCode: minted.accessCode };
}

/**
 * Μία πράξη του ιδιώτη πάνω στην **υπάρχουσα** ανάθεση (ακύρωση · απόφαση για την προσφορά) — ο ΕΝΑΣ γραφέας, writer
 * `owner` με τη CAS «ό,τι είδε ο άνθρωπος». Κανένας νέος σύνδεσμος· το email της απόφασης το στέλνει ο καλών, μετά.
 */
function writeOwnerAction(
  db: Firestore, actor: IssuanceRequestActor, body: CancelBody | DecideBody, resolved: PersonalIssuanceSubject,
  expectedStage: IssuanceStage, action: IssuanceAction, now: Date,
): Promise<IssuanceWriteOutcome> {
  return writeIssuanceAction(db, {
    ledger: ownedDirectLedger(resolved.owner.userId),
    writer: { kind: 'owner', uid: actor.uid, name: actor.name, expectedStage },
    property: propertyOf(resolved),
    documentKind: body.documentKind,
    latestIssuedOn: resolved.latestIssuedOn,
    action,
    names: {},
    nowIso: now.toISOString(),
  });
}

/** Η έκβαση του γραφέα → αποτέλεσμα του συρμάτου, με την παράδοση του email που (ίσως) έφυγε. */
function resultOf(outcome: IssuanceWriteOutcome, delivery: IssuanceDelivery | null): OwnerDirectResult {
  if (!outcome.ok) return writeRefusalOf(outcome);
  return { ok: true, outcome: outcome.outcome, stage: outcome.stage, delivery, accessCode: null };
}

/**
 * Η έκβαση που ανακοινώνεται στον επαγγελματία: η απόφαση (με τη σημείωσή της) ή η ακύρωση. `shareContact` = ο επαγγελματίας
 * έχει ανατεθεί (αποδοχή τώρα, ή ακύρωση **μετά** την αποδοχή) ⇒ παίρνει την επιβεβαιωμένη διεύθυνση του ιδιώτη — πρακτική
 * Thumbtack/Airbnb: η επαφή αποκαλύπτεται με την πρόσληψη, ποτέ πριν. Απόρριψη ή ακύρωση πριν την αποδοχή ⇒ τίποτα.
 */
interface Closure {
  readonly kind: 'decision' | 'cancelled';
  readonly note: string | null;
  readonly shareContact: boolean;
}

/** Το email της έκβασης στον επαγγελματία — μετά το commit, ποτέ δεν πετά. Οικοδεσπότης ο ιδιώτης, με το όνομά του. */
async function deliverClosure(
  db: Firestore, documentKind: DecideBody['documentKind'], resolved: PersonalIssuanceSubject, record: IssuanceAssignmentRecord, closure: Closure,
): Promise<IssuanceDelivery | null> {
  const { userId } = resolved.owner;
  const [hostName, hostEmail] = await Promise.all([
    resolveUserDisplayName(userId, null),
    closure.shareContact ? readVerifiedAccountEmail(userId) : Promise.resolve(null),
  ]);
  const recipient = await sendIssuanceDecisionNotice(db, {
    record,
    closure: closure.kind,
    hostEmail,
    facts: {
      host: { kind: 'owner', name: hostName }, propertyLabel: resolved.subject.property.name, documentKind,
      professionalName: null, credential: record.credential, note: closure.note,
    },
  });
  return recipient === null ? null : { recipient, coOwners: {} };
}

/**
 * Η ακύρωση — και, αν γράφτηκε (`changed`), **το email της** (Thumbtack/Upwork «ο πελάτης ακύρωσε»): όποιος έλαβε
 * «αποδέχτηκε» ή περιμένει απάντηση δεν μένει να δουλεύει για ανάθεση που δεν ισχύει. Επανάληψη ⇒ `unchanged` ⇒ κανένα.
 */
async function cancel(db: Firestore, actor: IssuanceRequestActor, body: CancelBody, resolved: PersonalIssuanceSubject, now: Date): Promise<OwnerDirectResult> {
  const outcome = await writeOwnerAction(db, actor, body, resolved, body.expectedStage, { kind: 'cancel', reason: 'cancelled' }, now);
  const closure: Closure = { kind: 'cancelled', note: null, shareContact: body.expectedStage === 'accepted' };
  const delivery = outcome.ok && outcome.outcome === 'changed' ? await deliverClosure(db, body.documentKind, resolved, outcome.record, closure) : null;
  return resultOf(outcome, delivery);
}

/**
 * §42 — η απόφαση επιτρέπεται **μόνο** από `quoted` (`ALLOWED_FROM`)· αυτή είναι και η CAS του σταδίου. 🔑 Email **μόνο**
 * όταν γράφτηκε κάτι (`changed`): δεύτερο κλικ / επανάληψη ⇒ `unchanged` ⇒ κανένα δεύτερο μήνυμα.
 */
async function decide(db: Firestore, actor: IssuanceRequestActor, body: DecideBody, resolved: PersonalIssuanceSubject, now: Date): Promise<OwnerDirectResult> {
  const outcome = await writeOwnerAction(db, actor, body, resolved, 'quoted', ownerSelfDecision(body.outcome, body.quoteRevision, body.note), now);
  const closure: Closure = { kind: 'decision', note: body.note, shareContact: body.outcome === 'approved' };
  const delivery = outcome.ok && outcome.outcome === 'changed' ? await deliverClosure(db, body.documentKind, resolved, outcome.record, closure) : null;
  return resultOf(outcome, delivery);
}

/** **Η πράξη** — ανάθεση · απόφαση για την προσφορά · ακύρωση, πάνω στο υποκείμενο που έκρινε ο ΕΝΑΣ κριτής. */
export async function actOnOwnerDirectAssignment(db: Firestore, actor: IssuanceRequestActor, body: OwnerDirectAssignmentBody, now: Date): Promise<OwnerDirectResult> {
  const resolved = await resolveSubject(db, actor, body, now);
  if (typeof resolved === 'string') return refused(resolved);
  if (body.action === 'assign') return assign(db, actor, body, resolved, now);
  return body.action === 'decide' ? decide(db, actor, body, resolved, now) : cancel(db, actor, body, resolved, now);
}
