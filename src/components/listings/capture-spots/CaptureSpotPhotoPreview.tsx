'use client';

/**
 * @fileoverview **Η ΜΕΓΑΛΗ ΠΡΟΕΠΙΣΚΟΠΗΣΗ ΤΗΣ ΕΠΙΛΕΓΜΕΝΗΣ ΦΩΤΟΓΡΑΦΙΑΣ** — ο άνθρωπος αναγνωρίζει **ποια** λήψη τοποθετεί,
 *   πριν κάνει κλικ στην κάτοψη (ADR-897 §3.8).
 * @related CaptureSpotWorkspaceDialog.tsx (η στήλη δεξιά) · shared/files/file-thumbnail-sources (η κλίμακα παραγώγων) ·
 *   media-thumbnail/listing-media-subject (`guardedMediaSubject`)
 * @module components/listings/capture-spots/CaptureSpotPhotoPreview
 *
 * 🏆 **Πρακτική Kuula / Matterport / CloudPano**: η επιλογή στοιχείου πάνω στην κάτοψη ανοίγει δεξιά τον πίνακά του, και η
 *   λήψη φαίνεται εκεί — όχι πάνω στην κάτοψη, όπου θα έκρυβε το σημείο που πρέπει να πατηθεί.
 * 🔑 **`contain`, όχι `cover`**: για αναγνώριση χρειάζεται **ολόκληρο** το κάδρο της λήψης. Δεν κόβει τίποτα, άρα η
 *   εστίαση (ADR-880) δεν έχει ρόλο εδώ. Το πλήρες όνομα **αναδιπλώνεται**, δεν κόβεται όπως στη λίστα.
 * ⚡ **Παράγωγο του server στο μέγεθος του κουτιού** (ADR-899), με την **ίδια** μηχανή πηγών με κάθε μικρογραφία
 *   (`thumbnailCandidatesOf` + `useThumbnailCandidate`), και `sizes` από ό,τι **ζωγραφίζεται** σε `contain`. Ποτέ το πρωτότυπο.
 * ⚠️ Κανένας βαρύς θεατής εδώ (μάθημα CHECK 3.34): μόνο `<img>`.
 */

import { ImageIcon } from 'lucide-react';
import { useMemo } from 'react';

import { thumbnailCandidatesOf } from '@/components/shared/files/file-thumbnail-sources';
import { useThumbnailCandidate } from '@/components/shared/files/use-thumbnail-candidate';
import { cn } from '@/lib/utils';

import type { CaptureSpotPhoto } from './capture-spot-types';

/** Το κουτί σε css px — από αυτό βγαίνει το `sizes`. Στη στήλη δεξιά (20rem) γεμίζει όλο το πλάτος. */
export const CAPTURE_SPOT_PREVIEW_BOX = { width: 320, height: 240 } as const;

/**
 * ⚠️ Στατικό literal (το Tailwind διαβάζει το αρχείο): `max-w-80 h-60` = 320 × 240 (1 μονάδα = 4 px), ακριβώς το
 * {@link CAPTURE_SPOT_PREVIEW_BOX}. Το `max-w` κρατά το κουτί ως 320 και στο κινητό, άρα το `sizes` δεν υποεκτιμά ποτέ.
 */
const PREVIEW_BOX_CLASS = 'h-60 w-full max-w-80 rounded-md bg-muted';

export function CaptureSpotPhotoPreview({ photo }: { readonly photo: CaptureSpotPhoto }) {
  const candidates = useMemo(
    () => thumbnailCandidatesOf(photo.subject, { isImage: true }, CAPTURE_SPOT_PREVIEW_BOX, 'contain'),
    [photo.subject],
  );
  const { candidate, handleError } = useThumbnailCandidate(candidates);
  return (
    <figure className="m-0 flex flex-col gap-1.5">
      {candidate === null ? (
        <ImageIcon aria-hidden className={cn(PREVIEW_BOX_CLASS, 'p-20 text-muted-foreground')} />
      ) : (
        <img
          src={candidate.src}
          srcSet={candidate.srcSet}
          sizes={candidate.sizes}
          alt={photo.name}
          decoding="async"
          onError={handleError}
          className={cn(PREVIEW_BOX_CLASS, 'object-contain')}
        />
      )}
      <figcaption className="break-words text-sm font-medium">{photo.name}</figcaption>
    </figure>
  );
}
