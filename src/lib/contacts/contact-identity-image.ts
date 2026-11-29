/**
 * 🖼️ **ΠΟΙΑ ΕΙΚΟΝΑ ΤΑΥΤΟΤΗΤΑΣ ΕΧΕΙ ΑΥΤΗ Η ΕΠΑΦΗ** — μία απάντηση, για κάθε οθόνη (ADR-190 §Display).
 *
 * Ως τις 2026-10-18 η απάντηση ζούσε **μέσα στο** `ContactDetailsHeader` (switch ανά τύπο + cache-buster), ενώ το
 * πλέγμα και η λίστα δεν έδειχναν **καμία** εικόνα. Κάθε νέα οθόνη θα έγραφε δεύτερη εκδοχή του ίδιου switch.
 *
 * Κανόνας (HubSpot · Attio · Google Contacts):
 * - **πρόσωπο** → `photoURL` · σχήμα `person` (κύκλος, γέμισμα με περικοπή)
 * - **εταιρεία / υπηρεσία** → `logoURL` · σχήμα `organization` (στρογγυλεμένο τετράγωνο, **χωρίς** περικοπή)
 * - χωρίς εικόνα → `imageUrl: undefined` ⇒ ο καταναλωτής δείχνει **αρχικά** (ποτέ γενικό εικονίδιο).
 *
 * 🔴 **Ο cache-buster ήταν χαλασμένος**: κολλούσε `?v=…` πάνω σε URL του Firebase που έχει **ήδη** query
 * (`?alt=media&token=…`) ⇒ `token=xxx?v=…`, δηλαδή **άλλο token**. Και το `updatedAt` είναι Timestamp ⇒
 * `?v=[object Object]`. Εδώ η παράμετρος μπαίνει με το URL API και η έκδοση είναι αριθμός.
 *
 * @module lib/contacts/contact-identity-image
 */

import { normalizeToDate } from '@/lib/date-local';
import { isWorkspaceSelfContact } from '@/lib/company/self-contact-ref';
import { fileDisplayUrl } from '@/lib/files/file-display-url';
import type { EntityAvatarSpec } from '@/design-system/primitives/Avatar/entity-avatar.types';
import type { WorkspaceIdentityResponse, WorkspaceIdentityView } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';
import { getContactDisplayName, isIndividualContact } from '@/types/contacts';

/** Η παράμετρος έκδοσης που βάζει ο επιλυτής — ένα όνομα, για όποιον χρειαστεί να την αναγνωρίσει. */
export const CONTACT_IMAGE_VERSION_PARAM = 'v';

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * **Η επαφή του χώρου** (ADR-951 §4.8, Β2) — η ΜΙΑ κρίση `isWorkspaceSelfContact` πάνω στην ταυτότητα του χώρου.
 * Χωρίς ταυτότητα (φορτώνει · εκτός εφαρμογής · βλάβη) ⇒ `false`: η επαφή δείχνεται όπως είναι.
 */
export function isWorkspaceSelfContactId(contactId: string | undefined, workspace?: WorkspaceIdentityView): boolean {
  const identity = readyWorkspaceIdentity(workspace);
  return Boolean(contactId && identity && isWorkspaceSelfContact(contactId, identity.selfContact));
}

export function isContactWorkspaceSelf(contact: Contact, workspace?: WorkspaceIdentityView): boolean {
  return isWorkspaceSelfContactId(contact.id, workspace);
}

/** Η απάντηση, αν ήρθε — αλλιώς `null` (φορτώνει · χωρίς χώρο · βλάβη). */
export function readyWorkspaceIdentity(workspace?: WorkspaceIdentityView): WorkspaceIdentityResponse | null {
  return workspace === undefined || workspace === 'loading' ? null : workspace;
}

/**
 * **Δεν ξέρουμε ακόμη αν αυτή η επαφή είναι ο χώρος** — η ταυτότητα φορτώνει και η επαφή είναι εταιρεία (μόνο
 * εταιρεία δένεται ως χώρος, `self-contact-store`). Τότε **καμία** εικόνα ⇒ αρχικά: το δικό της `logoURL` μπορεί να
 * είναι το κρυφό παλιό ιστορικό (ADR-951 §4.8 — μετρημένο ζωντανά 2026-11-29, φάνηκε το παλιό «A»).
 */
export function isWorkspaceSelfUndecided(contact: Contact, workspace?: WorkspaceIdentityView): boolean {
  return workspace === 'loading' && contact.type === 'company';
}

/** Το URL του λογοτύπου του χώρου — ο ΙΔΙΟΣ δρόμος με τις Ρυθμίσεις (`fileDisplayUrl`), ή `undefined`. */
export function workspaceBrandLogoUrl(workspace?: WorkspaceIdentityView): string | undefined {
  const logo = readyWorkspaceIdentity(workspace)?.brandLogo;
  return logo ? fileDisplayUrl({ storagePath: logo.storagePath, contentType: logo.contentType }) ?? undefined : undefined;
}

/**
 * Το ωμό URL εικόνας ανά τύπο — **χωρίς** cache-buster. Χρήσιμο για σύγκριση με τη συλλογή φωτογραφιών
 * (`multiplePhotoURLs`, `[logoURL, photoURL]`), όπου τα στοιχεία δεν φέρουν ποτέ παράμετρο έκδοσης.
 *
 * 🔑 **Η επαφή του χώρου ΔΕΙΧΝΕΙ το λογότυπο του χώρου** (μοντέλο Odoo `logo = related partner_id.image_1920`):
 *    όψη, όχι αντίγραφο. Χωρίς λογότυπο χώρου ⇒ **καμία** εικόνα (αρχικά). Το δικό της `logoURL` μένει ανέγγιχτο ως
 *    **κρυφό ιστορικό** και ξαναφαίνεται μόνο μετά από αποσύνδεση (απόφαση Giorgio 2026-11-29).
 */
export function contactImageSourceUrl(contact: Contact, workspace?: WorkspaceIdentityView): string | undefined {
  if (isWorkspaceSelfUndecided(contact, workspace)) return undefined;
  if (isContactWorkspaceSelf(contact, workspace)) return workspaceBrandLogoUrl(workspace);
  return isIndividualContact(contact) ? nonEmpty(contact.photoURL) : nonEmpty(contact.logoURL);
}

/**
 * Ατομική φωτογραφία **χωρίς** συλλογή ⇒ μπορεί να αντικαταστάθηκε στην ίδια διαδρομή, άρα ο browser (και η
 * cache μικρογραφιών) πρέπει να ξέρει την έκδοση. Η ίδια συνθήκη με την ιστορική κεφαλίδα (2025-12-04).
 */
function needsVersion(contact: Contact): boolean {
  return isIndividualContact(contact) && Array.isArray(contact.multiplePhotoURLs) && contact.multiplePhotoURLs.length === 0;
}

function withVersion(url: string, contact: Contact): string {
  const version = normalizeToDate(contact.updatedAt)?.getTime();
  if (version === undefined || !/^https?:\/\//i.test(url)) return url;
  const parsed = new URL(url);
  parsed.searchParams.set(CONTACT_IMAGE_VERSION_PARAM, String(version));
  return parsed.toString();
}

/**
 * **Ο επιλυτής**: ό,τι χρειάζεται ένα avatar επαφής — εικόνα (αν υπάρχει), όνομα αρχικών, σπόρος χρώματος, σχήμα.
 * `workspace`: η ταυτότητα του χώρου (`useWorkspaceIdentity`) — η συνάρτηση μένει καθαρή, τη δίνει ο καλών.
 */
export function resolveContactIdentityImage(contact: Contact, workspace?: WorkspaceIdentityView): EntityAvatarSpec {
  const source = contactImageSourceUrl(contact, workspace);
  return {
    name: getContactDisplayName(contact),
    seed: contact.id ?? getContactDisplayName(contact),
    imageUrl: source && needsVersion(contact) ? withVersion(source, contact) : source,
    kind: isIndividualContact(contact) ? 'person' : 'organization',
  };
}
