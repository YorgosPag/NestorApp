/**
 * @fileoverview **Από τα αρχεία της αγγελίας στο υλικό του χώρου εργασίας** — φωτογραφίες και κατόψεις (ADR-897 Φ3).
 * @related CaptureSpotControl.tsx · ListingMediaOrderPanel.tsx (γραφείο) · OwnerPropertyDossierPanel.tsx (φάκελος)
 * @module components/listings/capture-spots/capture-spot-material
 *
 * 🔑 **Ο ΙΔΙΟΣ κριτής με το ράφι, ποτέ δεύτερος**: ο φιλοξενούμενος δίνει τα αρχεία που **φεύγουν** μαζί με το **είδος**
 *   που τους έδωσε ο κριτής της δημοσίευσης (`agencyMediaMaterial` στο γραφείο, `publishedDossierFiles` στον φάκελο).
 *   Έτσι ο επεξεργαστής δεν μπορεί να δείξει ως «κάτοψη» κάτι που ο κόσμος θα δει ως φωτογραφία — ή καθόλου.
 * ⚠️ Τα bytes της κάτοψης διαβάζονται από τον **φρουρούμενο** δρόμο, όχι από το `downloadUrl` — ίδιο μάθημα με την
 *   εστίαση (ADR-880: παλιές εγγραφές χωρίς `downloadUrl`).
 * 🔴 **Η κάτοψη στον επεξεργαστή = η ΙΔΙΑ εικόνα που παραλαμβάνει το ράφι** (ADR-897 §Φ3.1). Τα σημεία λήψης ζουν σε
 *   κανονικοποιημένες συντεταγμένες **της εικόνας**, και ο κόσμος τα βλέπει πάνω στο `imagePath` του ραφιού — για DXF/PDF
 *   το **PNG δημοσίευσης** (ADR-922 §3.13), κομμένο στο μελάνι. Όποιος φιλοξενούμενος ξέρει αυτή τη διαδρομή τη δίνει στο
 *   `image` ⇒ `guarded-path`. Χωρίς `image` ⇒ τα bytes του ίδιου του αρχείου (`file`): σωστό **μόνο** όταν το αρχείο είναι
 *   ήδη εικόνα — όπως στο γραφείο, όπου κάτοψη φεύγει μόνο ως `isDeliverableAgencyImage`. Μετρημένο 2026-11-29: με `file`,
 *   κάθε κάτοψη DXF/PDF του φακέλου έδινε ακατέργαστα bytes σε `<img>` ⇒ «Η κάτοψη δεν φορτώθηκε».
 */

import { measurementScaleSubjectOf } from '@/lib/files/measurement-scale';
import type { ListingMaterialKind } from '@/lib/listings/listing-material';
import type { FloorplanFrameOf, SourceFrame } from '@/lib/listings/capture-spot-frame';
import type { CustodyKind } from '@/lib/workspace/custody-scope';

import type { FocalPointPhoto } from '../focal-point/use-photo-source';
import { guardedMediaSubject, type ListingMediaSubject } from '../media-thumbnail/listing-media-subject';
import type { CaptureSpotFloorplan, CaptureSpotPhoto } from './capture-spot-types';

/**
 * Ό,τι χρειάζεται από ένα αρχείο — δομικό, ώστε να το ικανοποιεί κάθε `FileRecord`. Τα πεδία του
 * `ListingMediaSubject` (διαδρομή · θέση · τύπος · διαστάσεις) τροφοδοτούν τη μεγάλη προεπισκόπηση (ADR-897 §3.8).
 */
export interface CaptureSpotFile extends ListingMediaSubject {
  readonly id: string;
  readonly displayName: string;
  /** 📏 ADR-340 §3.13 — η κλίμακα μέτρησης του αρχείου, όπως ήρθε με την εγγραφή (κρίνεται από τον πυρήνα). */
  readonly measurementScale?: unknown;
  /** 📐 ADR-340 §3.13 — το manifest της εικόνας δημοσίευσης: κουβαλά μέγεθος σελίδας + ενσωματωμένη κλίμακα (PDF). */
  readonly publishRaster?: unknown;
}

/** Η ιδιωτική διαδρομή της εικόνας που παραλαμβάνει το ράφι, με τη θέση της στο Storage (ADR-895). */
export interface CaptureSpotImage {
  readonly storagePath: string;
  readonly storagePlacement?: unknown;
  /** 📍 ADR-897 §3.7 — ποιο ορθογώνιο της πηγής δείχνει αυτή η εικόνα (PNG δημοσίευσης)· `null` για εικόνα. */
  readonly frame: SourceFrame | null;
}

/** Ένα αρχείο που **φεύγει**, με το είδος που του έδωσε ο κριτής της δημοσίευσης. */
export interface CaptureSpotSourceEntry {
  readonly file: CaptureSpotFile;
  readonly kind: ListingMaterialKind;
  /** Τα bytes που **δημοσιεύονται** — όταν δεν είναι τα bytes του ίδιου του αρχείου (DXF/PDF ⇒ PNG δημοσίευσης). */
  readonly image?: CaptureSpotImage;
}

export interface CaptureSpotMaterial {
  readonly photos: readonly CaptureSpotPhoto[];
  readonly floorplans: readonly CaptureSpotFloorplan[];
}

/** Από πού διαβάζεται η κάτοψη: η εικόνα του ραφιού όταν δόθηκε, αλλιώς τα bytes του αρχείου. */
function floorplanSourceOf(
  file: CaptureSpotFile,
  image: CaptureSpotImage | undefined,
  custody: CustodyKind,
): FocalPointPhoto {
  return image === undefined
    ? { kind: 'file', fileId: file.id, custody }
    : { kind: 'guarded-path', storagePath: image.storagePath, storagePlacement: image.storagePlacement };
}

/**
 * 📍 ADR-897 §3.7 — το τρέχον παράθυρο κάθε κάτοψης: εκεί επαναπροβάλλονται τα σημεία που δηλώθηκαν σε παλιότερη απόδοση.
 * Ένας ορισμός για τον επεξεργαστή **και** για τις ετικέτες των γραμμών (§3.9), ώστε το «η κάτοψη άλλαξε» να είναι ίδιο.
 */
export function floorplanFrameOfList(floorplans: readonly CaptureSpotFloorplan[]): FloorplanFrameOf {
  const frames = new Map(floorplans.map((floorplan) => [floorplan.id, floorplan.frame] as const));
  return (floorplanFileId: string) => frames.get(floorplanFileId) ?? null;
}

/** Φωτογραφίες ⇒ ταινία · κατόψεις ⇒ καρτέλες · μοντέλα ⇒ τίποτα (δεν τοποθετούνται σε κάτοψη). */
export function captureSpotMaterialOf(
  entries: readonly CaptureSpotSourceEntry[],
  custody: CustodyKind,
): CaptureSpotMaterial {
  const photos: CaptureSpotPhoto[] = [];
  const floorplans: CaptureSpotFloorplan[] = [];
  for (const { file, kind, image } of entries) {
    if (kind === 'photo') {
      photos.push({
        id: file.id,
        name: file.displayName,
        thumbnailUrl: file.thumbnailUrl ?? null,
        // 🖼️ ADR-897 §3.8 — μόνο ο φρουρούμενος proxy, ποτέ η μόνιμη άδεια του `downloadUrl` (ADR-866 §2.12).
        subject: guardedMediaSubject(file),
      });
    } else if (kind === 'floorplan') {
      floorplans.push({
        id: file.id,
        name: file.displayName,
        source: floorplanSourceOf(file, image, custody),
        frame: image?.frame ?? null,
        scale: measurementScaleSubjectOf(file, custody),
      });
    }
  }
  return { photos, floorplans };
}
