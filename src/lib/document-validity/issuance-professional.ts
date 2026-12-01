/**
 * @fileoverview ADR-945 Δ4 / Δ4β — **ποιος είναι ο επαγγελματίας** μιας ανάθεσης έκδοσης: η ΜΙΑ ένωση και οι κρίσεις της.
 * @related issuance-assignment.ts (ο μειωτής) · services/document-registry/issuance-assignment-schema.ts (το σύνορο του δίσκου)
 * @module lib/document-validity/issuance-professional
 *
 * 🔑 **Τρία είδη, ποτέ τρία πεδία.**
 *    - `contact` — το γραφείο διαλέγει από το **βιβλίο επαφών** του.
 *    - `workspace` — ο ιδιώτης διαλέγει από τον κατάλογο `/pro`, όπου κάθε κάρτα είναι **βιτρίνα χώρου**
 *      (`agency_profiles/{companyId}`). Πρότυπο Upwork Agency Contracts: το συμβόλαιο γίνεται με τον **οργανισμό**· το
 *      μέλος που υπογράφει δένεται όταν απαντήσει (ADR-945 Φ3).
 *    - `invitee` — ADR-945 Δ4β: ο ιδιώτης φέρνει **τον δικό του** επαγγελματία, που ίσως δεν έχει καν λογαριασμό
 *      (πρότυπο Houzz Pro / Upwork Direct Contracts). Ζει στα **«οι επαγγελματίες μου»** του κατόχου — **όχι** σε βιβλίο
 *      επαφών (ο ιδιώτης δεν έχει· η `contacts` είναι μόνο εταιρική) — και δουλεύει με τον σύνδεσμο §28 χωρίς λογαριασμό.
 *    Μέχρι το ADR-945 η ταυτότητα ήταν σκέτο `professionalContactId`: τα παλιά έγγραφα διαβάζονται ως `contact` στο
 *    σύνορο του δίσκου — καμία μετανάστευση.
 * ⛔ **Μη γράψεις δίπλα δεύτερο `professionalContactId`.** Δύο πεδία για το ίδιο πρόσωπο αποκλίνουν· ρώτα
 *    {@link professionalContactIdOf} / {@link professionalInviteeIdOf}.
 *
 * **Layering**: leaf — καθαροί τύποι και συναρτήσεις, μηδέν I/O.
 */

export const ISSUANCE_PROFESSIONAL_KINDS = ['contact', 'workspace', 'invitee'] as const;
export type IssuanceProfessionalKind = (typeof ISSUANCE_PROFESSIONAL_KINDS)[number];

export type IssuanceProfessional =
  /** Επαφή του βιβλίου του κατόχου (γραφείο) — ξένη επαφή ≡ ανύπαρκτη (ADR-742). */
  | { readonly kind: 'contact'; readonly contactId: string }
  /** Βιτρίνα χώρου επαγγελματία από τον κατάλογο `/pro` — το `companyId` του **επαγγελματία**, όχι του κατόχου. */
  | { readonly kind: 'workspace'; readonly companyId: string }
  /** ADR-945 Δ4β — ο επαγγελματίας **του ιδιώτη**, από τα «οι επαγγελματίες μου» του ίδιου κατόχου (ξένος ≡ ανύπαρκτος). */
  | { readonly kind: 'invitee'; readonly inviteeId: string };

/** Η επαφή του επαγγελματία — `null` όταν ο επαγγελματίας δεν ζει σε βιβλίο επαφών (βιτρίνα ή επαγγελματίας του ιδιώτη). */
export function professionalContactIdOf(professional: IssuanceProfessional): string | null {
  return professional.kind === 'contact' ? professional.contactId : null;
}

/** ADR-945 Δ4β — ο επαγγελματίας του ιδιώτη· `null` για κάθε άλλο είδος. */
export function professionalInviteeIdOf(professional: IssuanceProfessional): string | null {
  return professional.kind === 'invitee' ? professional.inviteeId : null;
}

/**
 * Σταθερό κλειδί — ταυτότητα προσφοράς, κατάταξης και σύγκρισης. Το πρόθεμα είναι **το νόημα**: επαφή, βιτρίνα και
 * επαγγελματίας του ιδιώτη με το ίδιο αναγνωριστικό δεν συμπίπτουν ποτέ (ίδιο δόγμα με το `user:` του
 * `upkeepDeclarationIdOf`).
 */
export function professionalKeyOf(professional: IssuanceProfessional): string {
  switch (professional.kind) {
    case 'contact':
      return `contact:${professional.contactId}`;
    case 'workspace':
      return `workspace:${professional.companyId}`;
    case 'invitee':
      return `invitee:${professional.inviteeId}`;
  }
}

/**
 * Η τιμή που **ονομάζει** τον επαγγελματία στους πίνακες ονομάτων και στο ιστορικό: για επαφή το σκέτο `contactId`
 * (αμετάβλητο από το §27 — το ήδη γραμμένο ιστορικό διαβάζεται ίδιο), για κάθε άλλο είδος το κλειδί με πρόθεμα.
 */
export function professionalReferenceOf(professional: IssuanceProfessional): string {
  return professional.kind === 'contact' ? professional.contactId : professionalKeyOf(professional);
}

export function sameProfessional(a: IssuanceProfessional, b: IssuanceProfessional): boolean {
  return professionalKeyOf(a) === professionalKeyOf(b);
}
