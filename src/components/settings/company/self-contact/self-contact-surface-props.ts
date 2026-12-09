/**
 * @fileoverview Τα **props** της τεμπέλικης επιφάνειας «Η επαφή του χώρου» (ADR-951 · ADR-963 §4.8 · ADR-744 §27) — μόνο τύποι.
 * @related ./self-contact-surfaces (το μητρώο) · ./SelfContactSection (το σώμα)
 * @module components/settings/company/self-contact/self-contact-surface-props
 *
 * ⚠️ **Γιατί χωριστό αρχείο**: ο γράφος της πύλης 3.34 μετρά και το `import type` ως ακμή· αν το μητρώο εισήγαγε τον τύπο
 *   από το σώμα, θα έσερνε το `org-structure` στο slice της Ρύθμισης Λογιστικού.
 */

export interface SelfContactSectionProps {
  /** Καλείται όταν η σύνδεση/αποσύνδεση άλλαξε το λογότυπο του χώρου (ανανέωση ταυτότητας κελύφους). */
  readonly onBrandLogoChanged: () => void;
}
