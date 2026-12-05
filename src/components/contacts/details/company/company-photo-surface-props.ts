/**
 * @fileoverview Τα **props** των τεμπέλικων επιφανειών της φωτογραφίας εταιρείας (ADR-957 §3.25 Β3 · ADR-744 §27) — μόνο τύποι.
 * @related ./company-photo-surfaces (το μητρώο) · ./CompanyPhotoFocalPointField (το σώμα)
 * @module components/contacts/details/company/company-photo-surface-props
 *
 * ⚠️ **Γιατί χωριστό αρχείο**: ο γράφος της πύλης 3.34 μετρά και το `import type` ως ακμή· αν το μητρώο εισήγαγε τον τύπο
 *   από το σώμα, θα έσερνε τον επιλογέα εστίασης (`property-market`) και τα σχήματα του Reel (`video-studio`) στο slice
 *   κάθε σελίδας που ανοίγει φόρμα επαφής.
 */

import type { PhotoFocalPoint } from '@/lib/listings/photo-focal-point';

export interface CompanyPhotoFocalPointFieldProps {
  /** Το `FileRecord` της φωτογραφίας — χωρίς αυτό δεν υπάρχει φρουρούμενος δρόμος bytes, άρα ούτε χειριστήριο. */
  readonly fileId: string;
  /** Το όνομα της φωτογραφίας για τον άνθρωπο (λεζάντα ή είδος) — ίδιο με το `alt` της γκαλερί. */
  readonly name: string;
  /** Το δηλωμένο σημείο· `null` = κέντρο (`declared-only`). */
  readonly value: PhotoFocalPoint | null;
  readonly onChange: (focalPoint: PhotoFocalPoint | null) => void;
}
