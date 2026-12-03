/**
 * @fileoverview Τα **props** των τεμπέλικων ενοτήτων της φόρμας αγγελίας (ADR-777 §8.94.11 · ADR-744 §27) — μόνο τύποι.
 * @related ./owner-listing-section-surfaces (το μητρώο) · ./OwnerPropertyEnergyField (το σώμα της ενότητας ΠΕΑ)
 * @module components/owner-property/form/owner-listing-section-surface-props
 *
 * ⚠️ **Γιατί χωριστό αρχείο**: ο γράφος της πύλης 3.34 μετρά και το `import type` ως ακμή· αν το μητρώο εισήγαγε τον τύπο
 *   από το σώμα, θα έσερνε όλη την ενότητα ΠΕΑ (πεδία · εισαγωγή από PDF · φάκελος) στο slice κάθε διαδρομής της φόρμας.
 */

export interface OwnerPropertyEnergyFieldProps {
  /** Ο ιδιώτης-κάτοχος του φακέλου· `null` ⇒ αγγελία γραφείου (καμία εισαγωγή από φάκελο). */
  readonly userId: string | null;
  /** Ο φάκελος της αγγελίας· `null` ⇒ παλιά αγγελία χωρίς φάκελο (ADR-866 dual-read) ⇒ καμία εισαγωγή. */
  readonly dossierId: string | null;
  /** Ο φάκελος υπάρχει ήδη στον διακομιστή (επεξεργασία)· αλλιώς γεννιέται με το πρώτο ανέβασμα. */
  readonly dossierExists: boolean;
}
