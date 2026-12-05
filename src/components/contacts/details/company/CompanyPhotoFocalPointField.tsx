'use client';

/**
 * @fileoverview **Πού κόβει το Reel αυτή τη φωτογραφία;** — το σημείο εστίασης μιας φωτογραφίας εταιρείας (ADR-957 §3.25 Β3 · ADR-880).
 * @module components/contacts/details/company/CompanyPhotoFocalPointField
 *
 * 🔑 Το ΕΝΑ χειριστήριο των αγγελιών, με πολιτική `auto-fallback` (ADR-957 §3.25 Β4 · ADR-880 §4.8): `null` =
 *    **αυτόματο** — το σημείο που βρήκε ο κάδος στο ανέβασμα (`FileRecord.imageFocalPoint`), με τον ίδιο κινητήρα που
 *    δίνει την πρόταση του διαλόγου. Ο άνθρωπος υπερισχύει μόλις δηλώσει. Τα σχήματα του Reel ως προεπισκόπηση.
 * 🔑 Φορτώνεται **τεμπέλικα** (`CompanyPhotoSurfaces.CompanyPhotoFocalPointField`, ADR-744 §27): ο επιλογέας φέρνει
 *    το `property-market` και τα σχήματα το `video-studio` — χρειάζονται μόνο όταν ανοίξει ο διάλογος της φωτογραφίας.
 */

import { PhotoFocalPointControl } from '@/components/listings/focal-point/PhotoFocalPointControl';
import { useReelFocalFrames } from '@/components/video-studio/use-reel-focal-frames';

import type { CompanyPhotoFocalPointFieldProps } from './company-photo-surface-props';

export function CompanyPhotoFocalPointField({ fileId, name, value, onChange }: CompanyPhotoFocalPointFieldProps) {
  const frames = useReelFocalFrames();
  return (
    <PhotoFocalPointControl
      name={name}
      photo={{ kind: 'file', fileId, custody: 'company' }}
      declared={value}
      onApply={onChange}
      policy="auto-fallback"
      surface="video"
      frames={frames}
    />
  );
}
