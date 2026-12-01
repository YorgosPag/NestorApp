import 'server-only';

/**
 * @fileoverview ADR-945 §8 Δ4β — **ο ΕΝΑΣ αναγνώστης πλαισίου** του συνδέσμου ανάθεσης: ό,τι χρειάζεται η μηχανή του
 *   συνδέσμου (όψη · απάντηση · υπενθύμιση) για να κρίνει και να δείξει, **ανά βιβλίο**.
 * @related issuance-invitation-answer.ts (ο καταναλωτής) · issuance-invitation-kind.ts (`invitationLedgerOf`) ·
 *   services/document-registry/document-registry.service.ts (γραφείο) · services/document-registry/upkeep-subject.server.ts (ιδιώτης)
 * @module server/issuance-invitations/issuance-link-context
 *
 * 🔑 **Η ραφή είναι εδώ, όχι σε 31 αναγνώσεις.** Μέχρι το Δ4β η μηχανή στεκόταν σε **ολόκληρο** το μητρώο του γραφείου
 *    (`ResolvedLink.registry`). Τώρα στέκεται σε αυτό το πλαίσιο, με **δύο** προσαρμογείς:
 *    - **γραφείο** — το `readDocumentRegistry`, με ακριβώς τα ίδια γεγονότα που διάβαζε πριν·
 *    - **ιδιώτης** — ο ΕΝΑΣ κριτής υποκειμένου (`readUpkeepSubject`), η ολοκλήρωση ανά βιβλίο (`subjectLatestIssuedOn`),
 *      η ανάθεση με τον ΙΔΙΟ κανόνα με τον γραφέα (`readLedgerIssuance`) και «οι επαγγελματίες μου» (`owner_professionals`).
 * 🔒 Οι διαδρομές **μόνο-γραφείου** (προκαταβολή · συνιδιοκτήτες · γέφυρα §39) ζητούν `kind === 'office'` — το πλαίσιο
 *    ιδιώτη **δεν** κουβαλά ούτε όψη γραφείου ούτε ετικέτα μητρώου, άρα δεν μπορούν να το χρησιμοποιήσουν κατά λάθος.
 * 🔑 Αποσυρμένο ακίνητο · ξένο · ανάθεση που δεν διαβάζεται ⇒ `null` (ο καλών λέει `superseded`), ποτέ πλαίσιο με κενά.
 */

import type { Firestore } from 'firebase-admin/firestore';

import { issuanceSigningDayOf } from '@/lib/document-validity/document-registry-view';
import { issuanceKeyOf, type IssuanceAssignmentRecord } from '@/lib/document-validity/issuance-assignment';
import { professionalReferenceOf } from '@/lib/document-validity/issuance-professional';
import { trimmedStringOrNull } from '@/lib/type-guards';
import { readWorkspaceName } from '@/lib/workspace/workspace-catalog';
import { readOwnerProfessional } from '@/server/owner-professionals/owner-professionals.server';
import { readDocumentRegistry } from '@/services/document-registry/document-registry.service';
import type { DocumentRegistryResponse, RegistryPropertyLabel, RegistryPropertyScope } from '@/services/document-registry/document-registry.types';
import { readLedgerIssuance } from '@/services/document-registry/issuance-assignments.server';
import { subjectLatestIssuedOn } from '@/services/document-registry/issuance-latest-issued.server';
import { readUpkeepSubject } from '@/services/document-registry/upkeep-subject.server';
import { resolveUserDisplayName } from '@/services/entity-audit.service';
import type { IssuanceInvitation, OwnedIssuanceInvitation } from '@/types/issuance-invitation';

import { invitationLedgerOf, officeIssuanceInvitationOf } from './issuance-invitation-kind';

/** Το ακίνητο όπως το χρειάζεται ο γραφέας (`IssuanceWrite.property`). */
export interface IssuanceLinkProperty {
  readonly id: string;
  readonly scope: RegistryPropertyScope;
  readonly name: string | null;
}

interface IssuanceLinkContextCore {
  readonly property: IssuanceLinkProperty;
  readonly record: IssuanceAssignmentRecord;
  /** Το νεότερο έγγραφο του είδους στο ακίνητο (`issuedOn`) — ο ΙΔΙΟΣ κανόνας ολοκλήρωσης ανά βιβλίο. */
  readonly latestIssuedOn: string | null;
  /** Ονόματα προσώπων τη στιγμή της ανάγνωσης — ετικέτες ιστορικού και όψης, κλειδί `professionalReferenceOf` / `contactId`. */
  readonly names: Readonly<Record<string, string | null>>;
  /** «Για: <όνομα>» — σε ποιον απευθύνεται ο σύνδεσμος (§28 Η-Β6). */
  readonly recipientName: string | null;
  /** Ποιος ζητά: το όνομα του γραφείου ή του ιδιώτη. */
  readonly hostName: string | null;
  /** §45 — η ημέρα που η συναλλαγή του ακινήτου **χρειάζεται** το έγγραφο· `null` = δεν μπλοκάρει τίποτα. */
  readonly signingDay: string | null;
}

/** Γραφείο — μαζί με την όψη γραφείου και την ετικέτα μητρώου, που ζητούν οι διαδρομές μόνο-γραφείου. */
export interface OfficeLinkContext extends IssuanceLinkContextCore {
  readonly kind: 'office';
  readonly office: IssuanceInvitation;
  readonly label: RegistryPropertyLabel;
}

/** Ιδιώτης — χωρίς όψη γραφείου, χωρίς ετικέτα μητρώου (Δ3: αποφασίζει ο ίδιος, κανένας υπεύθυνος-επαφή). */
export interface OwnerLinkContext extends IssuanceLinkContextCore {
  readonly kind: 'owner';
}

export type IssuanceLinkContext = OfficeLinkContext | OwnerLinkContext;

/** Επαφή → όνομα — η μορφή που ζητά ο γραφέας (`IssuanceWrite.names`). */
function registryNamesOf(people: DocumentRegistryResponse['people']): Readonly<Record<string, string | null>> {
  return Object.fromEntries(Object.entries(people).map(([id, person]) => [id, person.name]));
}

function workspaceNameOf(companyId: string): Promise<string | null> {
  return readWorkspaceName(companyId).then(trimmedStringOrNull, () => null);
}

/** **Γραφείο** — ό,τι ακριβώς διάβαζε πριν το `resolveIssuanceInvitation` από το μητρώο. */
async function readOfficeLinkContext(db: Firestore, office: IssuanceInvitation, now: Date): Promise<OfficeLinkContext | null> {
  const [registry, hostName] = await Promise.all([readDocumentRegistry(db, office.companyId, now), workspaceNameOf(office.companyId)]);
  const issuance = registry.issuance[issuanceKeyOf(office.propertyId, office.documentKind)];
  const label = registry.properties[office.propertyId];
  if (!registry.issuanceKnown || issuance === undefined || label === undefined || issuance.record === null) return null;
  return {
    kind: 'office', office, label,
    property: { id: office.propertyId, scope: label.scope, name: label.name },
    record: issuance.record,
    latestIssuedOn: issuance.latestIssuedOn,
    names: registryNamesOf(registry.people),
    recipientName: registry.people[office.contactId]?.name ?? null,
    hostName,
    // §45 — από το ΙΔΙΟ μητρώο που ήδη διαβάστηκε (καμία δεύτερη ανάγνωση).
    signingDay: issuanceSigningDayOf(registry.rows, office.propertyId, office.documentKind, registry.asOf),
  };
}

/** **Ιδιώτης** — ο ίδιος κριτής υποκειμένου με το route του, η ανάθεση από το ΔΙΚΟ του βιβλίο, ο επαγγελματίας από τα δικά του. */
async function readOwnerLinkContext(db: Firestore, invitation: OwnedIssuanceInvitation, userId: string, inviteeId: string, now: Date): Promise<OwnerLinkContext | null> {
  // Ο σύνδεσμος ενεργεί **για λογαριασμό** του κατόχου του βιβλίου: ο κριτής θεματοφυλακής ξανακρίνει ότι το ακίνητο είναι ακόμη δικό του.
  const subject = await readUpkeepSubject(db, { uid: userId, companyId: null }, invitation.propertyId);
  if (subject.kind !== 'subject' || subject.owner.userId !== userId) return null;
  const [record, issued, professional, hostName] = await Promise.all([
    readLedgerIssuance(db, invitationLedgerOf(invitation), invitation.propertyId, invitation.documentKind),
    subjectLatestIssuedOn(db, subject, invitation.documentKind, now),
    readOwnerProfessional(db, userId, inviteeId),
    resolveUserDisplayName(userId, null),
  ]);
  if (record === null || issued.kind !== 'known') return null;
  const recipientName = professional?.name ?? null;
  return {
    kind: 'owner',
    property: { id: subject.property.id, scope: subject.property.scope, name: subject.property.name },
    record,
    latestIssuedOn: issued.latestIssuedOn,
    names: { [professionalReferenceOf({ kind: 'invitee', inviteeId })]: recipientName },
    recipientName,
    hostName,
    // Το βιβλίο του ιδιώτη δεν έχει ημερολόγιο συναλλαγών (κανένα μητρώο γραφείου) ⇒ τίποτα δεν μπλοκάρει.
    signingDay: null,
  };
}

/** Σύνδεσμος → το πλαίσιό του, ανά βιβλίο — ή `null` (ο σύνδεσμος δεν δείχνει πια σε κάτι που απαντιέται). */
export function readIssuanceLinkContext(db: Firestore, invitation: OwnedIssuanceInvitation, now: Date): Promise<IssuanceLinkContext | null> {
  const office = officeIssuanceInvitationOf(invitation);
  if (office !== null) return readOfficeLinkContext(db, office, now);
  const { owner, recipient } = invitation;
  if (owner.userId === undefined || recipient.kind !== 'invitee') return Promise.resolve(null);
  return readOwnerLinkContext(db, invitation, owner.userId, recipient.inviteeId, now);
}
