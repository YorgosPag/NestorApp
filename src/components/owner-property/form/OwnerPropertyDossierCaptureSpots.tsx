'use client';

/**
 * 📍🧭 **Τα σημεία λήψης και ο βορράς των κατόψεων στον φάκελο του ιδιώτη** — δήλωση στη φόρμα, δίπλα στο
 * `publishedFileIds` (ADR-897 Φ3 · Φ5.2).
 *
 * 🔑 Ίδιο συμβόλαιο με το σημείο εστίασης (`use-dossier-focal-point-slot`): η δήλωση **δεν** γράφεται αμέσως· μπαίνει στη
 * φόρμα και ταξιδεύει με την **ίδια** αποθήκευση (`updateOwnerProperty` → `republishOwnerProperty`). Μία πράξη
 * «αποθήκευση» για όλες τις ανθρώπινες αποφάσεις της αγγελίας.
 *
 * 🔑 **Μόνο ό,τι φεύγει**: ο φιλοξενούμενος δίνει τα `published` του **ίδιου** επιλογέα με τον γραφέα της βιτρίνας
 * (`publishedDossierFiles`), άρα ο επεξεργαστής δεν προσφέρει ποτέ κάτοψη που ο κόσμος δεν θα δει.
 * ⚠️ Τα bytes στο **προσωπικό** διαμέρισμα: ο φάκελος ανήκει σε άνθρωπο, όχι σε εταιρεία.
 */

import React, { useCallback, useMemo } from 'react';
import { useFormContext } from 'react-hook-form';

import { CaptureSpotWorkspaceProvider } from '@/components/listings/capture-spots/CaptureSpotWorkspaceProvider';
import { captureSpotMaterialOf } from '@/components/listings/capture-spots/capture-spot-material';
import { captureSurveyWire, readCaptureSurvey, type CaptureSurvey } from '@/lib/listings/capture-survey';
import type { OwnerPropertyFormValues } from '@/lib/owner-property/owner-property-form-values';
import type { PublishedDossierFile } from '@/services/property-dossier/dossier-media-publication';
import { publishRasterFrameOf } from '@/services/floorplans/publish-raster';
import type { FileRecord } from '@/types/file-record';

export function OwnerPropertyDossierCaptureSpots({
  published,
  children,
}: {
  readonly published: readonly PublishedDossierFile<FileRecord>[];
  /**
   * 📍 ADR-897 §3.9 · §3.10 — οι δύο ενότητες του φακέλου: οι γραμμές διαβάζουν την ίδια κατάσταση
   * (`CaptureSpotStatusChip` · `CaptureSpotFloorplanBadge`), και το κουμπί (`CaptureSpotControl`) το τοποθετεί ο
   * φιλοξενούμενος στην κεφαλή της ενότητας των σχεδίων — ο πάροχος δεν αποδίδει τίποτα δικό του.
   */
  readonly children: React.ReactNode;
}): React.ReactElement {
  const form = useFormContext<OwnerPropertyFormValues>();
  const storedSpots = form.watch('publishedFileCaptureSpots');
  const storedNorth = form.watch('publishedFileFloorplanNorth');
  const declared = useMemo(() => readCaptureSurvey(storedSpots, storedNorth), [storedSpots, storedNorth]);
  // 🖼️ ADR-897 §Φ3.1 — η κάτοψη στον επεξεργαστή είναι η **ίδια** εικόνα που παραλαμβάνει το ράφι (`imagePath`, με την
  //    ίδια θέση Storage): για DXF/PDF το PNG δημοσίευσης. Τα σημεία μένουν εκεί που τα βάζει ο άνθρωπος και δημόσια.
  const material = useMemo(
    () => captureSpotMaterialOf(published.map(({ file, material: kindOf, imagePath }) => ({
      file,
      kind: kindOf.kind,
      // 📍 ADR-897 §3.7 — και το παράθυρο της πηγής του PNG, ώστε τα σημεία να επιβιώνουν μια νέα απόδοση.
      image: { storagePath: imagePath, storagePlacement: file.storagePlacement, frame: publishRasterFrameOf(file) },
    })), 'personal'),
    [published],
  );

  const save = useCallback(
    (next: CaptureSurvey) => {
      // 🧭 ADR-897 Φ5.2 — σημεία **και** βορράς μαζί, στην ίδια πράξη: η αποθήκευση της φόρμας τα παίρνει μαζί ή καθόλου.
      const wire = captureSurveyWire(next);
      form.setValue('publishedFileCaptureSpots', wire.spots, { shouldDirty: true });
      form.setValue('publishedFileFloorplanNorth', wire.north, { shouldDirty: true });
    },
    [form],
  );

  return (
    <CaptureSpotWorkspaceProvider photos={material.photos} floorplans={material.floorplans} declared={declared}
      onSave={save} custody="personal">
      {children}
    </CaptureSpotWorkspaceProvider>
  );
}
