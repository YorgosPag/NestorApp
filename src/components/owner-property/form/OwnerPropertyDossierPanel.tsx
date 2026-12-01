'use client';

/**
 * @fileoverview **ΤΑ ΑΡΧΕΙΑ ΤΟΥ ΦΑΚΕΛΟΥ ΜΕΣΑ ΣΤΗ ΦΟΡΜΑ** — ανέβασμα, ζωντανή λίστα, δήλωση δημοσίευσης (ADR-866 Φ1.3β).
 * @related ADR-866 §2.7.4 · §2.11 · hooks/owner-property/useOwnerPropertyDossierFiles
 * @module components/owner-property/form/OwnerPropertyDossierPanel
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 ΔΥΟ ΚΟΥΜΠΙΑ, ΟΧΙ ΕΝΑ ΜΕ ΕΠΙΛΟΓΕΑ ΤΥΠΟΥ ΕΓΓΡΑΦΟΥ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Η σελίδα του φακέλου ρωτά *«τι έγγραφο είναι;»* γιατί εκεί ο άνθρωπος **οργανώνει** το σπίτι του. Η φόρμα της
 * αγγελίας ρωτά *«τι θα δει ο αγοραστής;»* — και η **Α14** το έκρινε: *«δεν θα επιβάλουμε στον χρήστη να γίνει
 * ειδικός του κλάδου»*. Άρα δύο κουμπιά **είναι** η απάντηση στο «τι είναι αυτό», και η ίδια που θα δώσει μετά η
 * καρτέλα του φακέλου (ίδιες εμβέλειες, `upload-scope.ts`). Zillow/Idealista: «Add photos» · «Add floor plan».
 *
 * 🔑 **Και έτσι κλείνει το Ξ8** (§2.10.9.3, «καρτέλα με έναν τύπο δεν τον προεπιλέγει ⇒ περιττό κλικ») **χωρίς να
 * αναπαραχθεί**: εδώ δεν υπάρχει κλικ να προεπιλεγεί.
 *
 * ⚠️ **Καμία διαγραφή αρχείου από αυτή την οθόνη** — δες το σκεπτικό στο {@link OwnerPropertyDossierItem}.
 */

import React from 'react';
import { useFormContext } from 'react-hook-form';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { propertyDossierMediaTab, propertyDossierFileTabOf } from '@/lib/property-dossier/property-dossier-media';
import { declaredFileIds } from '@/lib/listings/declared-file-ids';
import { readDeclaredFocalPoints } from '@/lib/listings/photo-focal-point';
import type { ListingDrawingKind } from '@/lib/listings/listing-drawing-kind';
import { dossierDrawingKindOf } from '@/lib/property-dossier/dossier-drawing-kind';
import { withDeclaredFirst } from '@/lib/ordering/declared-order';
import { stickyOrder } from '@/lib/ordering/sticky-order';
import type { OwnerPropertyFormValues } from '@/lib/owner-property/owner-property-form-values';
import {
  PUBLISHABLE_TABS,
  dossierMediaMaterial,
  publishedDossierFiles,
  type PublishableDossierTab,
} from '@/services/property-dossier/dossier-media-publication';
import { PUBLISHED_MEDIA_LIMIT } from '@/services/upload/utils/storage-path-public-shelf';
import {
  publishRasterExcludedOf,
  publishRasterProgressOf,
  publishRasterSourcePagesOf,
} from '@/services/floorplans/publish-raster';
import {
  useOwnerPropertyDossierFiles,
  type FormDossier,
} from '@/hooks/owner-property/useOwnerPropertyDossierFiles';
import { usePublishRasterRequests } from '@/hooks/owner-property/usePublishRasterRequests';

import { OwnerPropertyDossierItem } from './OwnerPropertyDossierItem';
import { useDossierFocalPointSlot } from './use-dossier-focal-point-slot';
import { useDossierCaptionSlot } from './use-dossier-caption-slot';
import { useDossierReliefSlot } from './use-dossier-relief-slot';
import { OwnerPropertyDossierCaptureSpots } from './OwnerPropertyDossierCaptureSpots';
import { OwnerPropertyDossierSections } from './OwnerPropertyDossierSections';
import { ListingMediaGallery } from '@/components/listings/media-thumbnail/ListingMediaGallery';
import { CaptureSpotStatusChip } from '@/components/listings/capture-spots/CaptureSpotStatusChip';
import { CaptureSpotFloorplanBadge } from '@/components/listings/capture-spots/CaptureSpotFloorplanBadge';
import type { FileRecord } from '@/types/file-record';

const NS = 'property-market';
const K = `${NS}:offer.media`;

/** Η ετικέτα του κουμπιού ανά σχέδιο — ολόκληρα κλειδιά, ώστε να τα βλέπει ο στατικός έλεγχος (CHECK 3.8). */
const DRAWING_BUTTON_KEY: Readonly<Record<ListingDrawingKind, string>> = {
  'floor-plan': `${K}.dossier.addFloorplan`,
  'plot-plan': `${K}.dossier.addTopographic`,
};

/**
 * **Ένα κουμπί ανεβάσματος** — γραμμένο **μία** φορά για τις δύο καρτέλες.
 *
 * ⚠️ Δύο αντίγραφα αυτού του μπλοκ (ετικέτα + κρυφό `input` + καθαρισμός τιμής) είναι ακριβώς ο sibling clone που
 * μετρά το CHECK 3.28 — και θα απέκλιναν την ημέρα που το ένα μάθαινε `disabled` και το άλλο όχι.
 */
function DossierUploadButton({
  label,
  accept,
  disabled,
  onFiles,
}: {
  readonly label: string;
  readonly accept: string | undefined;
  readonly disabled: boolean;
  readonly onFiles: (chosen: readonly File[]) => void;
}): React.ReactElement {
  const inputId = React.useId();

  return (
    // ⚠️ Δικό του περιτύλιγμα (`contents`: καμία διάταξη): το `peer` φωτίζει ΚΑΘΕ επόμενο αδελφό — χωρίς αυτό, η
    //    εστίαση στο πρώτο κουμπί θα έβαζε δακτύλιο και στο δεύτερο.
    <span className="contents">
      {/* 🎯 ADR-842 §7.7.7 — το κρυφό πεδίο ΠΡΙΝ από την ετικέτα (`peer`): η εστίαση πέφτει στο πεδίο, ο δακτύλιος φαίνεται στο κουμπί. */}
      <input
        id={inputId}
        type="file"
        multiple
        accept={accept}
        disabled={disabled}
        onChange={(event) => {
          const chosen = Array.from(event.target.files ?? []);
          // ⚠️ Το πεδίο αδειάζει **αμέσως**, ώστε το ίδιο αρχείο να ξαναεπιλέγεται μετά από αποτυχία: ένα
          //    `<input type="file">` δεν πυροδοτεί `change` για ίδια τιμή.
          event.target.value = '';
          onFiles(chosen);
        }}
        className="peer sr-only"
      />
      <label
        htmlFor={inputId}
        className="inline-block cursor-pointer rounded-md border border-border bg-card px-4 py-2 text-sm font-medium text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background"
      >
        {label}
      </label>
    </span>
  );
}

export function OwnerPropertyDossierPanel({
  dossier,
  drawings,
}: {
  readonly dossier: FormDossier;
  /** Ένα κουμπί ανά σχέδιο που ανεβάζει αυτή η κλάση (`uploadableDrawingsOf`, ADR-920 §14.13 Φ3). */
  readonly drawings: readonly ListingDrawingKind[];
}): React.ReactElement {
  const { t } = useTranslation([NS]);
  const form = useFormContext<OwnerPropertyFormValues>();
  const { files, upload, uploadFiles } = useOwnerPropertyDossierFiles(dossier);
  // 🖼️ ADR-922 — κάθε DXF χωρίς εικόνα δημοσίευσης τη ζητά μόνο του· η έκβαση γυρίζει από τη ζωντανή λίστα.
  usePublishRasterRequests(files);

  const declared = declaredFileIds(form.watch('publishedFileIds'));
  // 🎯 Η μικρογραφία κόβεται με τη **δηλωμένη** εστίαση — ζωντανά, μόλις την εφαρμόσει ο άνθρωπος (ADR-866 §2.12).
  const focalPoints = readDeclaredFocalPoints(form.watch('publishedFileFocalPoints'));

  /**
   * 🔑 **Ο ΙΔΙΟΣ επιλογέας με τον γραφέα της βιτρίνας** — άρα ο μετρητής, η σειρά και το «1η στην αγγελία» **δεν
   * μπορούν** να διαφωνήσουν με τον κόσμο. Ό,τι δηλώθηκε αλλά δεν φεύγει (ξένο, μη έτοιμο, μη αποκωδικοποιήσιμο)
   * πέφτει έξω **εδώ**, όπως θα πέσει και εκεί.
   */
  const published = publishedDossierFiles(dossier, files, declared);
  const publishedIds = new Set(published.map((entry) => entry.file.id));
  // 🔑 **Δηλωμένα πρώτα, με τη ΣΕΙΡΑ ΤΗΣ ΔΗΛΩΣΗΣ** — η λίστα στην οθόνη **είναι** η γκαλερί που θα δει ο κόσμος.
  const rows = [...published.map((entry) => entry.file), ...files.filter((file) => !publishedIds.has(file.id))];
  const canPublish = published.length < PUBLISHED_MEDIA_LIMIT;

  /**
   * ⚠️ Διαβάζεται **η τρέχουσα** τιμή (`getValues`) και όχι το `declared` του κλεισίματος — δύο γρήγορα κλικ σε
   * διαφορετικές γραμμές θα έγραφαν το ένα πάνω στο άλλο (N.7.2 #2, το ίδιο ιδίωμα με το `media[]`).
   */
  function declare(next: readonly string[]): void {
    form.setValue('publishedFileIds', [...next], { shouldDirty: true });
  }

  function handleTogglePublished(fileId: string, next: boolean): void {
    const current = declaredFileIds(form.getValues('publishedFileIds'));
    declare(next ? [...current, fileId] : current.filter((id) => id !== fileId));
  }

  const focalPointSlot = useDossierFocalPointSlot();
  const captionSlot = useDossierCaptionSlot();
  const reliefSlot = useDossierReliefSlot(dossier.id);

  function handleMakeFirst(fileId: string): void {
    declare(withDeclaredFirst(declaredFileIds(form.getValues('publishedFileIds')), fileId));
  }

  /**
   * **Ποιες μορφές δέχεται** αυτή η καρτέλα — από τη **ρύθμιση του κελύφους**, ποτέ χειρόγραφη λίστα MIME.
   * Έτσι η φόρμα δέχεται ό,τι και η σελίδα του φακέλου (π.χ. DXF/PDF στην κάτοψη), και μια μελλοντική προσθήκη
   * μορφής γίνεται σε **ένα** σημείο.
   */
  function acceptOf(tab: PublishableDossierTab): string | undefined {
    return propertyDossierMediaTab(tab, dossier.type).acceptedTypes;
  }

  const uploading = upload.state === 'uploading';

  /** Μία γραμμή του φακέλου — η καρτέλα ρωτιέται ΜΙΑ φορά (τη χρειάζονται σήμανση, εστίαση και θέση λήψης). */
  function rowOf(file: FileRecord, tab: PublishableDossierTab | null): React.ReactElement {
    const deliverable = dossierMediaMaterial(dossier, file) !== null;
    const isPublished = publishedIds.has(file.id);
    const drawingKind = dossierDrawingKindOf(dossier.type, file);
    return (
      <OwnerPropertyDossierItem
        key={file.id}
        fileId={file.id}
        name={file.displayName}
        file={file}
        focalPoint={focalPoints.get(file.id) ?? null}
        tab={tab}
        drawingKind={drawingKind}
        deliverable={deliverable}
        rasterProgress={deliverable || tab !== 'floorplan' ? null : publishRasterProgressOf(file)}
        rasterExcluded={tab === 'floorplan' ? publishRasterExcludedOf(file) : 0}
        rasterPages={tab === 'floorplan' ? publishRasterSourcePagesOf(file) : 1}
        published={isPublished}
        isLead={published[0]?.file.id === file.id}
        canPublish={canPublish}
        onTogglePublished={handleTogglePublished}
        onMakeFirst={handleMakeFirst}
        focalPointSlot={focalPointSlot(file, tab)}
        captionSlot={captionSlot(file, tab)}
        captureSpotSlot={captureSpotSlotOf(file, tab, isPublished)}
        reliefSlot={tab === 'floorplan' ? reliefSlot(file, drawingKind) : null}
      />
    );
  }

  // 📍 ADR-897 §3.10 — σχέδια σε δική τους ενότητα, ΠΡΩΤΑ· μέσα σε κάθε ενότητα κρατιέται η σειρά της δήλωσης.
  const tabbed = rows.map((file) => ({ file, tab: propertyDossierFileTabOf(dossier, file, PUBLISHABLE_TABS) }));
  // 📍 §3.10 — το τικ/ξετικ ενός σχεδίου ΔΕΝ το μετακινεί· μόνο το «Να μπει πρώτη» αλλάζει σειρά (`stickyOrder`).
  const drawingEntries = tabbed.filter(({ tab }) => tab === 'floorplan');
  const drawingOrder = useStickyOrder(drawingEntries.map(({ file }) => file.id), publishedIds);
  const drawingById = new Map(drawingEntries.map((entry) => [entry.file.id, entry] as const));
  const drawingRows = drawingOrder.flatMap((id) => {
    const entry = drawingById.get(id);
    return entry === undefined ? [] : [rowOf(entry.file, entry.tab)];
  });
  const photoRows = tabbed.filter(({ tab }) => tab !== 'floorplan').map(({ file, tab }) => rowOf(file, tab));

  return (
    <>
      {upload.state === 'uploading' && (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {t(`${K}.dossier.uploading`, { fileName: upload.fileName })}
        </p>
      )}
      {upload.state === 'failed' && (
        <p aria-live="polite" className="text-sm text-foreground">
          {t(`${K}.failed`, { fileName: upload.fileName })}
        </p>
      )}

      {/* 📍 ADR-897 — ένας χώρος εργασίας για ΚΑΙ τις δύο ενότητες, μόνο από ό,τι φεύγει (`published`). */}
      {/* 🎠 ADR-866 §2.14 — ΕΝΑΣ θεατής για όλες τις μικρογραφίες· η πλοήγηση μένει μέσα σε κάθε ενότητα. */}
      <ListingMediaGallery>
        <OwnerPropertyDossierCaptureSpots published={published}>
          <OwnerPropertyDossierSections
            // ADR-920 §14.13 Φ3 — το κουμπί ΕΙΝΑΙ η δήλωση «τι σχέδιο»: σε βίλα δύο, σε γη μόνο το τοπογραφικό.
            drawingActions={drawings.map((drawing) => (
              <DossierUploadButton key={drawing} label={t(DRAWING_BUTTON_KEY[drawing])} accept={acceptOf('floorplan')}
                disabled={uploading} onFiles={(chosen) => void uploadFiles(chosen, 'floorplan', drawing)} />
            ))}
            drawingRows={drawingRows}
            photoAction={
              <DossierUploadButton label={t(`${K}.dossier.addPhotos`)} accept={acceptOf('photos')} disabled={uploading}
                onFiles={(chosen) => void uploadFiles(chosen, 'photos')} />
            }
            photoRows={photoRows}
          />
        </OwnerPropertyDossierCaptureSpots>
      </ListingMediaGallery>
      {rows.length > 0 && (
        <p aria-live="polite" className="text-xs text-muted-foreground">
          {/* 🔴 `published`, ΠΟΤΕ `count` — δεσμευμένο όνομα του i18next (δες το σκεπτικό στο `OwnerPropertyMediaField`). */}
          {t(`${K}.publishedCount`, { published: published.length, max: PUBLISHED_MEDIA_LIMIT })}
        </p>
      )}
    </>
  );
}

/** Η σειρά οθόνης που θυμάται την προηγούμενη απόδοση — η κρίση είναι καθαρή (`stickyOrder`), εδώ μόνο η μνήμη. */
function useStickyOrder(target: readonly string[], anchored: ReadonlySet<string>): readonly string[] {
  const previous = React.useRef<readonly string[] | null>(null);
  const order = stickyOrder(previous.current, target, anchored);
  React.useEffect(() => {
    previous.current = order;
  });
  return order;
}

/**
 * 📍 Η θέση λήψης ανά είδος γραμμής: φωτογραφία ⇒ ετικέτα κατάστασης (§3.9) · σχέδιο ⇒ «τι κάνει το τικ» (§3.10).
 * Εκτός παρόχου ή για φωτογραφία που δεν φεύγει, και τα δύο δεν αποδίδουν τίποτα.
 */
function captureSpotSlotOf(file: FileRecord, tab: PublishableDossierTab | null, published: boolean): React.ReactNode {
  if (tab === 'photos') return <CaptureSpotStatusChip photoId={file.id} name={file.displayName} />;
  if (tab === 'floorplan') return <CaptureSpotFloorplanBadge floorplanFileId={file.id} published={published} />;
  return null;
}
