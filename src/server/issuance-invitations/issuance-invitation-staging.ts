import 'server-only';

/**
 * @fileoverview ADR-945 §8.4 Φ2β — **η κοινή σταδιοποίηση αποστολής** ενός συνδέσμου ανάθεσης (§28): ανάθεση + πρόσκληση
 *   σε **μία** συναλλαγή, και η παράδοση του email **μετά** το commit. Την καλούν το γραφείο (`issuance-invitation-send.ts`)
 *   και ο ιδιώτης (`server/issuance-invitations/issuance-owner-direct.ts`) — ο ίδιος δρόμος, κανένα δίδυμο.
 * @related services/document-registry/issuance-assignments.server.ts (ο γραφέας) · server/invitations/* (ο πυρήνας) ·
 *   issuance-invitation-kind.ts (η έκδοση)
 * @module server/issuance-invitations/issuance-invitation-staging
 *
 * 🔴 **Ανάθεση και πρόσκληση μαζί ή καθόλου**: η ανάθεση θυμάται το `invitationId` **μόνο** αν η πρόσκληση γράφτηκε, και το
 *    αντίστροφο. Οι αναγνώσεις (ανάθεση · ζωντανές προσκλήσεις) γίνονται εδώ· το `commit()` γράφει, και ο καλών το καλεί
 *    **μετά** από κάθε άλλη ανάγνωση της δικής του συναλλαγής.
 * 🔴 **Το email ποτέ πριν από το commit** — ποτέ μήνυμα για αίτημα που δεν καταγράφηκε.
 */

import type { Firestore, Transaction } from 'firebase-admin/firestore';

import type { LinkVerification } from '@/lib/document-validity/issuance-assignment';
import type { DeliverySlot, IssuanceDeliveryOutcome } from '@/lib/document-validity/issuance-delivery';
import { stageInvitationWithSupersede } from '@/server/invitations/invitation-lifecycle';
import { deliverInvitationEmail, type InvitationNoticeOutcome } from '@/server/invitations/invitation-notice';
import {
  stageIssuanceActions,
  type IssuanceSequenceWrite,
  type StagedIssuanceWrite,
} from '@/services/document-registry/issuance-assignments.server';
import type { ConfirmationEmailResult } from '@/services/email-templates/confirmation-email-shared';
import type { IssuanceInvitationBody } from '@/types/issuance-invitation';

import { issuanceDeliveryCorrelation } from './issuance-delivery-ref';
import { issuanceInvitationsCollection, liveIssuanceInvitationsQuery, type StoredIssuanceInvitation } from './issuance-invitation-kind';

/** Ό,τι σταδιοποιείται: η ακολουθία πράξεων της ανάθεσης και η πρόσκληση **όπως θα γραφτεί** (σχήμα δίσκου). */
export interface IssuanceInvitationStaging {
  readonly assignment: IssuanceSequenceWrite;
  readonly stored: StoredIssuanceInvitation;
}

/**
 * Ανάθεση (ο ΙΔΙΟΣ μειωτής, CAS) + πρόσκληση με supersede — έτοιμα, όχι γραμμένα. Άρνηση της ανάθεσης ⇒ καμία πρόσκληση
 * (ούτε καν ανάγνωση των ζωντανών). Ο καλών αποφασίζει πότε γράφει (`commit`) και γράφει το ιστορικό μετά (`audit`).
 */
export async function stageIssuanceInvitation(tx: Transaction, db: Firestore, staging: IssuanceInvitationStaging): Promise<StagedIssuanceWrite> {
  const assignment = await stageIssuanceActions(tx, db, staging.assignment);
  if (!assignment.outcome.ok) return assignment;
  const { stored } = staging;
  const live = await stageInvitationWithSupersede(tx, {
    collection: issuanceInvitationsCollection(db),
    // ADR-945 §8 Δ4β — γράφεται το σχήμα του ΔΙΣΚΟΥ (κάτοχος επίπεδος · παραλήπτης ως ένωση), ποτέ η όψη.
    invitation: stored,
    liveQuery: liveIssuanceInvitationsQuery(db, stored.assignmentId, stored.audience),
    actorUid: stored.invitedByUid,
    nowValue: stored.createdAt,
  });
  return {
    outcome: assignment.outcome,
    commit: () => {
      assignment.commit();
      live.commit();
    },
    audit: assignment.audit,
  };
}

/** §29 — το αίτημα γράφει τι **ζητά**· ο μειωτής αρνείται αργότερα απάντηση που δεν το απέδειξε. */
export function linkVerificationOf(invitation: Pick<IssuanceInvitationBody, 'accessCode'>): LinkVerification {
  return invitation.accessCode === null ? 'link' : 'access-code';
}

/** Το λεξιλόγιο του αποστολέα **είναι** το λεξιλόγιο που αποθηκεύεται — καμία μετάφραση στη μέση. */
function deliveryOutcomeOf(outcome: InvitationNoticeOutcome): IssuanceDeliveryOutcome {
  return outcome satisfies IssuanceDeliveryOutcome;
}

/**
 * **Ένα** email της ανάθεσης, σε **μία** διεύθυνση (§28 Η-Β9) — μετά το commit, ποτέ δεν πετά. §30: τα γεγονότα του
 * παρόχου (delivered · bounced) γυρίζουν στο ΙΔΙΟ μήνυμα, στη ΣΩΣΤΗ θέση (`slot`).
 */
export async function deliverIssuanceEmail(
  email: string,
  invitation: Pick<IssuanceInvitationBody, 'id' | 'invitedByUid'>,
  compose: (language: unknown) => ConfirmationEmailResult | null,
  slot: DeliverySlot,
): Promise<IssuanceDeliveryOutcome> {
  const outcome = await deliverInvitationEmail({
    invitationId: invitation.id,
    kind: slot.kind === 'recipient' ? 'document-issuance' : 'document-issuance-notice',
    inviteeEmail: email,
    inviterUid: invitation.invitedByUid,
    correlation: issuanceDeliveryCorrelation(invitation.id, slot),
    compose: async (language) => compose(language),
  });
  return deliveryOutcomeOf(outcome);
}
