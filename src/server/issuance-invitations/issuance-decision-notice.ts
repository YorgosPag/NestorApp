import 'server-only';

/**
 * @fileoverview ADR-945 §8.4 Φ3α — **το email έκβασης** προς τον επαγγελματία: «αποδέχτηκε / δεν αποδέχτηκε την προσφορά
 *   σας» ή «ακύρωσε την ανάθεση», στη διεύθυνση όπου στάλθηκε ο σύνδεσμός του.
 * @related issuance-answer-receipt.ts (το ιδίωμα: συναλλακτικό μετά το γεγονός) · issuance-owner-direct.ts (ο καλών) ·
 *   services/email-templates/issuance-invitation-email.ts (είδος `decision`)
 * @module server/issuance-invitations/issuance-decision-notice
 *
 * 🔑 **Το ΜΟΝΟ κανάλι**: ο σύνδεσμος καταναλώθηκε με την προσφορά (`already-used`) ή ανακλήθηκε με την ακύρωση, και η όψη
 *    του **δεν** δείχνει έκβαση. Χωρίς το μήνυμα της ακύρωσης, όποιος έλαβε «αποδέχτηκε» θα δούλευε για ανάθεση που δεν ισχύει.
 * 🔑 **Πάντα στη διεύθυνση της πρόσκλησης** (`inviteeEmail` του `notice.invitationId`) — εκεί όπου απάντησε, όχι σε όποια
 *    διεύθυνση έχει σήμερα η επαφή (ίδιος κανόνας με την απόδειξη §30).
 * 🔑 **Χωρίς συσχέτιση παράδοσης**: ένα `bounced` αυτού του μηνύματος **δεν** πρέπει να γραφτεί πάνω στην παράδοση του
 *    αιτήματος (θα έλεγε «το αίτημα επέστρεψε» για μήνυμα που είχε φτάσει). Η έκβαση επιστρέφει στον καλούντα.
 * ⚠️ **Δεν πετά ποτέ** — η απόφαση έχει ήδη καταγραφεί· ένα χαμένο email δεν την ακυρώνει.
 */

import type { Firestore } from 'firebase-admin/firestore';

import type { IssuanceAssignmentRecord } from '@/lib/document-validity/issuance-assignment';
import type { IssuanceDeliveryOutcome } from '@/lib/document-validity/issuance-delivery';
import { quoteTotalsOf } from '@/lib/document-validity/issuance-quote';
import { createModuleLogger } from '@/lib/telemetry';
import { deliverInvitationEmail } from '@/server/invitations/invitation-notice';
import type { IssuanceClosureOutcome } from '@/services/email-templates/issuance-decision-email-texts';
import { buildIssuanceEmail, type IssuanceEmailFacts } from '@/services/email-templates/issuance-invitation-email';

import { issuanceInvitationsCollection, parseOwnedIssuanceInvitation } from './issuance-invitation-kind';

const logger = createModuleLogger('issuance-decision-notice');

/**
 * Ό,τι χρειάζεται το μήνυμα — η ανάθεση **όπως γράφτηκε** και τα γεγονότα του οικοδεσπότη. `closure` = τι ανακοινώνεται: η
 * απόφαση που γράφτηκε στην εγγραφή (`decision`), ή η ακύρωση (`cancelled`). `hostEmail` = η διεύθυνση του οικοδεσπότη
 * **μόνο** όταν ο καλών κρίνει ότι δίνεται (μετά την αποδοχή) — εδώ δεν αποφασίζεται ποτέ.
 */
export interface IssuanceDecisionNotice {
  readonly record: IssuanceAssignmentRecord;
  readonly closure: 'decision' | 'cancelled';
  /** `note` = η σημείωση της απόφασης. */
  readonly facts: IssuanceEmailFacts;
  readonly hostEmail: string | null;
}

type Announced = { readonly outcome: IssuanceClosureOutcome; readonly quote: { readonly totalMinor: number; readonly revision: number } | null };

/**
 * **Τι ακριβώς ανακοινώνεται** — ή `null` όταν δεν υπάρχει τίποτα αληθινό να ειπωθεί. Απόφαση ⇒ θέλει απόφαση **και** την
 * προσφορά της αναθεώρησης που κρίθηκε· ακύρωση ⇒ η προσφορά (αν υπήρξε) δίνει μόνο το σύνολο που ίσχυε.
 */
function announcedOf(notice: IssuanceDecisionNotice): Announced | null {
  const { decision, quote } = notice.record;
  const quoteFacts = quote === null ? null : { totalMinor: quoteTotalsOf(quote).totalMinor, revision: quote.revision };
  if (notice.closure === 'cancelled') return { outcome: 'cancelled', quote: quoteFacts };
  if (decision === null || quote === null || quote.revision !== decision.quoteRevision) return null;
  return { outcome: decision.outcome, quote: quoteFacts };
}

/**
 * **Στείλε την έκβαση** στον επαγγελματία. `null` = δεν υπήρχε τίποτα να σταλεί (καμία απόφαση, καμία προσφορά της
 * αναθεώρησης που κρίθηκε, κανένας σύνδεσμος, ή η πρόσκληση δεν διαβάζεται) — καταγράφεται, δεν πετά.
 */
export async function sendIssuanceDecisionNotice(db: Firestore, notice: IssuanceDecisionNotice): Promise<IssuanceDeliveryOutcome | null> {
  const invitationId = notice.record.notice?.invitationId ?? null;
  const announced = announcedOf(notice);
  if (announced === null || invitationId === null) {
    logger.warn('Έκβαση χωρίς απόφαση, προσφορά ή σύνδεσμο — δεν στάλθηκε email', { invitationId, closure: notice.closure });
    return null;
  }
  const invitation = parseOwnedIssuanceInvitation((await issuanceInvitationsCollection(db).doc(invitationId).get()).data(), invitationId);
  if (invitation === null) {
    logger.error('Η πρόσκληση της έκβασης δεν διαβάζεται — δεν στάλθηκε email', { invitationId });
    return null;
  }
  return deliverInvitationEmail({
    invitationId,
    kind: 'document-issuance-decision',
    inviteeEmail: invitation.inviteeEmail,
    inviterUid: invitation.invitedByUid,
    compose: async (language) => buildIssuanceEmail({
      kind: 'decision', language, facts: notice.facts, outcome: announced.outcome, quote: announced.quote, hostEmail: notice.hostEmail,
    }),
  });
}
