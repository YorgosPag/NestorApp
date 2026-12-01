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
 *
 * 🎠 **Καρουζέλ** (Google Drive · Google Photos · Zillow): με `navigation`, ο θεατής περνά στα διπλανά αρχεία της
 *    **ίδιας** ομάδας με κουμπιά και ← / → — η **ΜΙΑ** πλοήγηση των lightbox (`shared/media/lightbox-navigation`).
 *    ⚠️ **Χωρίς σάρωση, επίτηδες**: ο θεατής έχει δικό του zoom/pan με το δάχτυλο (`touch-none`)· σάρωση από πάνω θα
 *    άλλαζε αρχείο όταν ο άνθρωπος μετακινεί μια μεγεθυμένη εικόνα. Τα κουμπιά καλύπτουν την αφή (WCAG 2.5.7).
 *    Τα κουμπιά και ο μετρητής φορτώνουν κι αυτά πίσω από `next/dynamic`, για τον ίδιο λόγο (CHECK 3.34): τα κείμενά
 *    τους είναι στο namespace `listing-detail`. Ο θεατής ξαναστήνεται **ανά αρχείο** (`key`), ώστε zoom και περιστροφή
 *    να ξεκινούν από την αρχή· τα κουμπιά **όχι** (εστίαση + live region, ADR-899 §9).
 *    Χωρίς `navigation` ⇒ ένα αρχείο, όπως πριν.
 */

import React from 'react';
import dynamic from 'next/dynamic';

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { isImageFile } from '@/components/shared/files/utils/file-icons';
import { fileDisplayUrlOf } from '@/lib/files/file-display-url';
import type { ProxyImagePreview } from '@/lib/storage/storage-object-url';
import { useLightboxStepper } from '@/components/shared/media/lightbox-navigation';
import type { FileRecord } from '@/types/file-record';

import type { ListingMediaSubject } from './listing-media-subject';

const NS = 'property-market';

const noop = (): void => {};
const K = `${NS}:offer.media.thumbnail`;

/** Ο ΕΝΑΣ θεατής, φορτωμένος όταν ανοίξει ο διάλογος. Οι τύποι των props συνάγονται από το `import()`. */
const FilePreviewRenderer = dynamic(
  () => import('@/components/shared/files/preview/FilePreviewRenderer').then(m => m.FilePreviewRenderer),
  { ssr: false },
);

/** «Προηγ./επόμ.» + «3 / 7» — πίσω από όριο, ώστε το `listing-detail` να μη μπει στο slice της φόρμας. */
const LightboxStepControls = dynamic(
  () => import('@/components/shared/media/LightboxStepControls').then(m => m.LightboxStepControls),
  { ssr: false },
);

/** Η θέση του αρχείου μέσα στην ομάδα του (κατόψεις ή φωτογραφίες), με τη σειρά της λίστας. */
export interface ListingMediaLightboxNavigation {
  readonly index: number;
  readonly total: number;
  readonly onNavigate: (index: number) => void;
  /** Ο προηγούμενος και ο επόμενος — οι εικόνες τους προφορτώνονται (ADR-866 §2.14). */
  readonly neighbors?: readonly ListingMediaSubject[];
}

/** Οι γείτονες που είναι **εικόνες** με κλίμακα παραγώγων — μόνο αυτούς δείχνει ο θεατής εικόνας. */
function neighborPreviewsOf(neighbors: readonly ListingMediaSubject[] | undefined): readonly ProxyImagePreview[] {
  if (neighbors === undefined) return [];
  return neighbors.flatMap((neighbor) => {
    if (!isImageFile(neighbor.ext ?? undefined, neighbor.contentType ?? undefined)) return [];
    const resolved = fileDisplayUrlOf(neighbor);
    return resolved.kind === 'url' && resolved.preview !== null ? [resolved.preview] : [];
  });
}

interface ListingMediaLightboxProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly subject: ListingMediaSubject;
  readonly displayName: string;
  /** Η εγγραφή, όταν υπάρχει (φάκελος): τη χρειάζεται το DXF για τη σκηνή του. Το παλιό `media[]` δεν έχει. */
  readonly record: FileRecord | null;
  /** Απούσα ⇒ ένα αρχείο, χωρίς πλοήγηση. */
  readonly navigation?: ListingMediaLightboxNavigation;
  /** Πού πάει η εστίαση στο κλείσιμο (η συλλογή: στη μικρογραφία του τελευταίου αρχείου). Απούσα ⇒ η κεντρική. */
  readonly onCloseAutoFocus?: (event: Event) => void;
}

export function ListingMediaLightbox({
  open,
  onOpenChange,
  subject,
  displayName,
  record,
  navigation,
  onCloseAutoFocus,
}: ListingMediaLightboxProps): React.ReactElement | null {
  const { t } = useTranslation([NS]);
  const stepper = useLightboxStepper(navigation?.index ?? null, navigation?.total ?? 0, navigation?.onNavigate ?? noop);
  if (!open) return null;

  const resolved = fileDisplayUrlOf(subject);
  const stepping = navigation !== undefined && navigation.total > 1;
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent size="fullscreen" className="flex flex-col"
        onKeyDown={stepping ? stepper.onKeyDown : undefined} onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle className="truncate">{displayName}</DialogTitle>
          <DialogDescription>{t(`${K}.lightboxDescription`)}</DialogDescription>
        </DialogHeader>
        <figure className="relative m-0 flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-border">
          <FilePreviewRenderer
            key={navigation?.index}
            url={resolved.kind === 'url' ? resolved.url : undefined}
            preview={resolved.kind === 'url' ? resolved.preview : null}
            preloadPreviews={stepping ? neighborPreviewsOf(navigation.neighbors) : undefined}
            record={record}
            contentType={subject.contentType ?? undefined}
            fileName={record?.originalFilename ?? subject.storagePath ?? displayName}
            displayName={displayName}
          />
          {stepping && <LightboxStepControls index={navigation.index} total={navigation.total} onStep={stepper.step} />}
        </figure>
      </DialogContent>
    </Dialog>
  );
}
