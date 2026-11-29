'use client';

/**
 * @fileoverview **ΜΕΓΕΘΥΝΣΗ ΜΙΑΣ ΓΡΑΜΜΗΣ ΥΛΙΚΟΥ** — πάνω στον ΕΝΑΝ renderer προεπισκόπησης.
 * @related ADR-866 §2.12 · ADR-899 §4.1 · shared/files/preview/FilePreviewRenderer
 * @module components/listings/media-thumbnail/ListingMediaLightbox
 *
 * 🔑 **Κανένας δεύτερος θεατής.** Ο `FilePreviewRenderer` είναι ο ίδιος με τη διαχείριση αρχείων και τη σελίδα
 * κοινοποίησης. Η φωτογραφία ανοίγει σε **βαθμίδα στο μέγεθος του κουτιού** (`preview`) και ανεβαίνει βαθμίδα μόνο
 * όταν το ζητήσει το zoom. Το PDF ανοίγει σε όλες τις σελίδες. Το DXF διαβάζεται από τη σκηνή του (`record`).
 *
 * ⚠️ **Χωρίς `fileId` στον renderer**: το `/api/download?fileId=` χωρίς `?custody=` κρίνει **εταιρεία**, ενώ ο
 *    φάκελος είναι του ανθρώπου. Το subject δεν έχει `downloadUrl` (`guardedMediaSubject`), άρα το `url` είναι
 *    **σχετική** διαδρομή του proxy `/api/storage/file`: ζητείται same-origin, και την κρίνει το `isOwnStorageCustody`.
 *
 * ⚡ Το `FilePreviewRenderer` είναι βαρύ (pdfjs, σκηνή DXF) και χρειάζεται μόνο όταν γίνει κλικ. Γι' αυτό
 *    ο διάλογος αποδίδεται **μόνο όταν είναι ανοιχτός**, και ο θεατής φορτώνει **πίσω από όριο `next/dynamic`**.
 *    Το όριο κόβει και την κλειστότητα του i18n slice: με στατική εισαγωγή, το namespace `files` του θεατή
 *    ταξίδευε σε κάθε φόρμα που δείχνει μικρογραφία (+3.409 bytes σε `/offers/new` · `/listings/mandates/new` ·
 *    `/offers/[offerId]`, CHECK 3.34 Κ2). ⚠️ **Καμία** εισαγωγή από το module του θεατή εδώ, ούτε `import type`:
 *    ο γεννήτορας ακολουθεί και τις εισαγωγές τύπων (ADR-777 §8.36), άρα θα ξανάνοιγε την κλειστότητα.
 */

import React from 'react';
import dynamic from 'next/dynamic';

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { fileDisplayUrlOf } from '@/lib/files/file-display-url';
import type { FileRecord } from '@/types/file-record';

import type { ListingMediaSubject } from './listing-media-subject';

const NS = 'property-market';
const K = `${NS}:offer.media.thumbnail`;

/** Ο ΕΝΑΣ θεατής, φορτωμένος όταν ανοίξει ο διάλογος. Οι τύποι των props συνάγονται από το `import()`. */
const FilePreviewRenderer = dynamic(
  () => import('@/components/shared/files/preview/FilePreviewRenderer').then(m => m.FilePreviewRenderer),
  { ssr: false },
);

interface ListingMediaLightboxProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly subject: ListingMediaSubject;
  readonly displayName: string;
  /** Η εγγραφή, όταν υπάρχει (φάκελος): τη χρειάζεται το DXF για τη σκηνή του. Το παλιό `media[]` δεν έχει. */
  readonly record: FileRecord | null;
}

export function ListingMediaLightbox({
  open,
  onOpenChange,
  subject,
  displayName,
  record,
}: ListingMediaLightboxProps): React.ReactElement | null {
  const { t } = useTranslation([NS]);
  if (!open) return null;

  const resolved = fileDisplayUrlOf(subject);
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent size="fullscreen" className="flex flex-col">
        <DialogHeader>
          <DialogTitle className="truncate">{displayName}</DialogTitle>
          <DialogDescription>{t(`${K}.lightboxDescription`)}</DialogDescription>
        </DialogHeader>
        <figure className="m-0 flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-border">
          <FilePreviewRenderer
            url={resolved.kind === 'url' ? resolved.url : undefined}
            preview={resolved.kind === 'url' ? resolved.preview : null}
            record={record}
            contentType={subject.contentType ?? undefined}
            fileName={record?.originalFilename ?? subject.storagePath ?? displayName}
            displayName={displayName}
          />
        </figure>
      </DialogContent>
    </Dialog>
  );
}
