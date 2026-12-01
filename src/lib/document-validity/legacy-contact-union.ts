/**
 * @fileoverview ADR-945 §8 Δ4β — **ένωση στον δίσκο, ή το παλιό `contactId`**: ο ΕΝΑΣ κανόνας ανάγνωσης για πεδία που
 *   γεννήθηκαν ως σκέτη επαφή και έγιναν διακριτή ένωση (`{ kind: 'contact', contactId } | …`).
 * @related services/document-registry/issuance-assignment-schema.ts (`professional` / `professionalContactId`) ·
 *   server/issuance-invitations/issuance-invitation-kind.ts (`recipient` / `contactId`)
 * @module lib/document-validity/legacy-contact-union
 *
 * 🔑 Νέα έγγραφα γράφουν **μόνο** την ένωση (μία πηγή). Παλιά έγγραφα έχουν **μόνο** το `contactId` ⇒ διαβάζονται ως
 *    `contact`, που ήταν και η αλήθεια τους — καμία μετανάστευση. Και τα δύο **και** να διαφωνούν ⇒ `null`
 *    (fail-closed: ποτέ μαντεψιά για το σε ποιον αναφέρεται το έγγραφο).
 *
 * **Layering**: leaf — καθαρό, χωρίς ανάγνωση.
 */

/** Το μέλος «επαφή» κάθε τέτοιας ένωσης — το μόνο που ξέρει να φτιάξει ο κανόνας από το παλιό πεδίο. */
export interface ContactUnionMember {
  readonly kind: 'contact';
  readonly contactId: string;
}

export function unionOrLegacyContact<T extends { readonly kind: string }>(
  stored: T | undefined,
  legacyContactId: string | undefined,
): T | ContactUnionMember | null {
  if (stored === undefined) return legacyContactId === undefined ? null : { kind: 'contact', contactId: legacyContactId };
  if (legacyContactId === undefined) return stored;
  return isContactMember(stored) && stored.contactId === legacyContactId ? stored : null;
}

function isContactMember(value: { readonly kind: string }): value is ContactUnionMember {
  return value.kind === 'contact' && 'contactId' in value && typeof value.contactId === 'string';
}
