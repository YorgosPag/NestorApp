'use client';

/**
 * @fileoverview **Η ΟΘΟΝΗ ΤΗΣ ΣΕΙΡΑΣ** — τι βλέπει ο κόσμος, και με ποια σειρά (Α14.7).
 * @related ADR-841 §7 (Α14.7 · Α14.2 · Α2.1) · hooks/listings/useListingMediaOrder
 * @module components/listings/ListingMediaOrderPanel
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ **ΞΕΧΩΡΙΣΤΟ ΠΑΝΕΛ** ΚΑΙ ΟΧΙ ΚΟΥΜΠΙ ΜΕΣΑ ΣΤΟΝ ΔΙΑΧΕΙΡΙΣΤΗ ΑΡΧΕΙΩΝ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Ο `EntityFilesManager` είναι **γενικός**: τον φοράνε επαφές, έργα, κτίρια, όροφοι. Η
 * ερώτηση *«ποια φωτογραφία είναι πρώτη **στην αγγελία**;»* έχει νόημα **μόνο** για
 * ακίνητο με δημόσια αγγελία. Ένα κουμπί εκεί μέσα θα δίδασκε λεξιλόγιο αγγελίας σε
 * κεντρικό εξάρτημα που δεν το χρειάζεται — και θα το φόραγαν, αόρατα, άλλες πέντε
 * οθόνες.
 *
 * 🔑 **Είναι αδελφός, όχι τροποποίηση**: κάθεται **δίπλα** στον διαχειριστή και ρωτά τη
 * δική του ερώτηση. Ο διαχειριστής απαντά *«ποια αρχεία υπάρχουν και ποια είναι
 * δημόσια;»* (η **εξουσιοδότηση** της Α14.2)· αυτό εδώ απαντά *«με ποια σειρά φεύγουν;»*.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 Η ΠΡΑΞΗ ΕΙΝΑΙ **Η ΙΔΙΑ ΛΕΞΗ** ΜΕ ΤΟΥ ΙΔΙΩΤΗ — «να μπει πρώτη» (Α14.7.4)
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Το `OwnerPropertyMediaItem` δίνει στον ιδιώτη **ένα** κουμπί, ορατό μόνο για
 * δημοσιευμένο αρχείο που **δεν** είναι ήδη πρώτο, και σήμα «1η» στο πρώτο.
 * ⛔ **Κανένα drag-and-drop εδώ**: θα ήταν **δεύτερο ιδίωμα σειράς** στο ίδιο προϊόν για
 * την ίδια ερώτηση. Επαναλαμβανόμενες «να μπει πρώτη» χτίζουν **οποιαδήποτε** σειρά.
 */

import React from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { useEntityFiles } from '@/components/shared/files/hooks/useEntityFiles';
import { Button } from '@/components/ui/button';
import { ENTITY_TYPES, FILE_CATEGORIES } from '@/config/domain-constants';
import { declaredFileIds } from '@/lib/listings/declared-file-ids';
import { useListingMediaOrder } from '@/hooks/listings/useListingMediaOrder';
import { useListingFocalPoints, type ListingFocalPoints } from '@/hooks/listings/useListingFocalPoints';
import { PhotoFocalPointControl } from './focal-point/PhotoFocalPointControl';
import { useListingCaptions, type ListingCaptions } from '@/hooks/listings/useListingCaptions';
import { PhotoCaptionControl } from './photo-caption/PhotoCaptionControl';
import { useListingCaptureSurvey } from '@/hooks/listings/useListingCaptureSpots';
import { CaptureSpotControl } from './capture-spots/CaptureSpotControl';
import { CaptureSpotStatusChip } from './capture-spots/CaptureSpotStatusChip';
import { CaptureSpotWorkspaceProvider } from './capture-spots/CaptureSpotWorkspaceProvider';
import { captureSpotMaterialOf } from './capture-spots/capture-spot-material';
import { agencyMediaMaterial } from '@/services/listings/agency-media-publication';
import { companyReadCustodyOf } from '@/lib/files/file-custody';
import { distinctContentCount } from '@/lib/files/duplicate-content-groups';
import { cn } from '@/lib/utils';
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors';
import { useRetiredKind } from '@/lib/firestore/retired-record-context';
import { ListingMaterialPanel, ListingMaterialRow } from './ListingMaterialPanel';
import type { FileRecord } from '@/types/file-record';

const NS = 'property-market';
const K = `${NS}:listing.mediaOrder`;

export interface ListingMediaOrderPanelProps {
  readonly propertyId: string;
  readonly companyId: string;
  /**
   * Η **αποθηκευμένη** δήλωση σειράς, ωμή από το έγγραφο του ακινήτου.
   *
   * ⚠️ **`unknown` και όχι `string[]`**: το `Property` του viewer είναι ωμό spread
   * εγγράφου Firestore· η **μία** ανάγνωση είναι το `declaredFileIds`, μέσα στο hook.
   */
  readonly storedOrder: unknown;
  /**
   * Οι **δηλωμένες κατόψεις** — ωμές, από το ίδιο έγγραφο (ADR-841 §7 Α17.7).
   *
   * 🔑 **Η οθόνη της σειράς ΔΕΝ τις αποφασίζει, αλλά ΟΦΕΙΛΕΙ να τις ξέρει**: μετά την
   * Α17.7 μια δηλωμένη κάτοψη **φεύγει** και **μετρά στο ίδιο, συνολικό όριο**. Μια οθόνη
   * που τις αγνοούσε θα έδειχνε άλλη σειρά και άλλο πλήθος από τον κόσμο — ακριβώς το
   * κενό «οθόνη ⇄ ράφι» που αυτή η οικογένεια αρχείων υπάρχει για να κλείσει.
   */
  readonly storedFloorplans: unknown;
  /** 🎯 ADR-880 — ωμό πεδίο εγγράφου· η μία ανάγνωση είναι το `readDeclaredFocalPoints`. */
  readonly storedFocalPoints: unknown;
  /** 📍 ADR-897 — ωμό πεδίο εγγράφου· η μία ανάγνωση είναι το `readDeclaredCaptureSpots`. */
  readonly storedCaptureSpots: unknown;
  /** 🧭 ADR-897 Φ5.2 — ωμό πεδίο εγγράφου· η μία ανάγνωση είναι το `readDeclaredFloorplanNorth`. */
  readonly storedFloorplanNorth: unknown;
  /** 🏷️ Λεζάντες — ωμό πεδίο εγγράφου· η μία ανάγνωση είναι το `readDeclaredCaptions`. */
  readonly storedCaptions: unknown;
}

interface ListingMediaOrderRowProps {
  readonly file: FileRecord;
  /** Πρώτη στη σειρά ⇒ σήμα «1η» αντί για κουμπί. */
  readonly first: boolean;
  readonly saving: boolean;
  readonly onMakeFirst: (fileId: string) => Promise<void>;
  readonly focalPoints: ListingFocalPoints;
  readonly captions: ListingCaptions;
}

/** **Μία γραμμή της σειράς** — εστίαση (μόνο φωτογραφία) + «1η» ή «να μπει πρώτη». */
function ListingMediaOrderRow({ file, first, saving, onMakeFirst, focalPoints, captions }: ListingMediaOrderRowProps) {
  const { t } = useTranslation([NS]);
  // 🗄️ ADR-329 §3.9 — αποσυρμένο ακίνητο: η σειρά και η εστίαση φαίνονται όπως έμειναν, δεν αλλάζουν.
  const locked = useRetiredKind() !== null;
  return (
    <ListingMaterialRow
      file={file}
      displayName={file.displayName}
    >
      {/*
        🎯 ADR-880 — **μόνο φωτογραφία**: η κάτοψη αποδίδεται ολόκληρη, δεν κόβεται ποτέ. Bytes και πρόταση
        από το διαμέρισμα της **εταιρείας** (ίδιο με την ανάγνωση των αρχείων από πάνω) — **όχι** από το
        `downloadUrl`, που λείπει από παλιές εγγραφές ενώ η φωτογραφία είναι ήδη δημόσια.
      */}
      {file.category === FILE_CATEGORIES.PHOTOS && (
        <PhotoFocalPointControl
          name={file.displayName}
          photo={{ kind: 'file', fileId: file.id, custody: 'company' }}
          declared={focalPoints.pointOf(file.id)}
          onApply={(next) => void focalPoints.setPoint(file.id, next)}
          disabled={focalPoints.saving || locked}
        />
      )}
      {/* 🏷️ Λεζάντα — **μόνο φωτογραφία**, ίδιο διαμέρισμα (εταιρείας) με την εστίαση. */}
      {file.category === FILE_CATEGORIES.PHOTOS && (
        <PhotoCaptionControl
          name={file.displayName}
          photo={{ kind: 'file', fileId: file.id, custody: 'company' }}
          declared={captions.captionOf(file.id)}
          onApply={(next) => void captions.setCaption(file.id, next)}
          disabled={captions.saving || locked}
        />
      )}
      {/* 📍 ADR-897 §3.9 — η θέση λήψης: μόνο για φωτογραφία που φεύγει (αλλιώς η ετικέτα δεν αποδίδεται). */}
      {file.category === FILE_CATEGORIES.PHOTOS && <CaptureSpotStatusChip photoId={file.id} name={file.displayName} />}
      {/*
        🔑 **Το σήμα «1η» και το κουμπί είναι ΑΜΟΙΒΑΙΑ ΑΠΟΚΛΕΙΟΜΕΝΑ**, ίδιο με του
        ιδιώτη: *«κάνε πρώτο κάτι που είναι ήδη πρώτο»* δεν σημαίνει τίποτα.
      */}
      {first ? (
        <span className="rounded bg-secondary px-1.5 py-0.5 text-xs text-secondary-foreground">
          {t(`${K}.firstBadge`)}
        </span>
      ) : (
        <Button type="button" variant="outline" size="sm" disabled={saving || locked} onClick={() => void onMakeFirst(file.id)}>
          {t(`${K}.makeFirst`)}
        </Button>
      )}
    </ListingMaterialRow>
  );
}

/**
 * **Τι βλέπει ο κόσμος, με ποια σειρά — και η πράξη που το αλλάζει.**
 *
 * ⚠️ **Ζωντανή συνδρομή** (`realtime`): η **συμμετοχή** αλλάζει από τον διαχειριστή από
 * πάνω *(κάποιος σημαίνει μια φωτογραφία «δημόσια»)*. Με εφάπαξ ανάγνωση, η οθόνη θα
 * έλεγε *«καμία φωτογραφία»* ακριβώς αφού ο άνθρωπος πρόσθεσε μία — δηλαδή θα φαινόταν
 * χαλασμένη τη στιγμή που δούλεψε.
 *
 * ⚠️ **ΧΩΡΙΣ φίλτρο κατηγορίας**: μετά την Α17.7 στο ράφι φεύγουν **δύο** κάδοι, και ο
 * κανόνας τους κόβει στο **ίδιο** όριο. Ένα `category: 'photos'` εδώ θα έκρυβε τις
 * δηλωμένες κατόψεις από τη σειρά — δηλαδή θα ξανάνοιγε το κενό «οθόνη ⇄ ράφι» από την
 * πίσω πόρτα.
 */
export function ListingMediaOrderPanel({
  propertyId,
  companyId,
  storedOrder,
  storedFloorplans,
  storedFocalPoints,
  storedCaptureSpots,
  storedFloorplanNorth,
  storedCaptions,
}: ListingMediaOrderPanelProps) {
  const { t } = useTranslation([NS]);
  const locked = useRetiredKind() !== null;

  const { files } = useEntityFiles({
    entityType: ENTITY_TYPES.PROPERTY,
    entityId: propertyId,
    custody: companyReadCustodyOf(companyId),
    realtime: true,
  });

  const floorplans = React.useMemo(
    () => declaredFileIds(storedFloorplans),
    [storedFloorplans],
  );

  const { items, saving, failed, makeFirst } = useListingMediaOrder(
    propertyId,
    files,
    storedOrder,
    floorplans,
  );

  const focalPoints = useListingFocalPoints(propertyId, storedFocalPoints);
  const captions = useListingCaptions(propertyId, storedCaptions);
  // 🧭 ADR-897 Φ5.2 — σημεία λήψης **και** βορράς σε **ένα** PATCH (ποτέ δύο εγγραφές που αγωνίζονται για το κλείδωμα).
  const captureSpots = useListingCaptureSurvey(propertyId, storedCaptureSpots, storedFloorplanNorth);
  // 📍 ADR-897 — **μόνο ό,τι φεύγει** (`items`): σημείο σε φωτογραφία ή κάτοψη που δεν δημοσιεύεται δεν έχει νόημα.
  //    Το είδος το δίνει ο **ίδιος** κριτής με το ράφι (`agencyMediaMaterial`) — ποτέ δεύτερη κρίση «φωτογραφία ή κάτοψη;».
  const captureMaterial = React.useMemo(() => {
    const declaredFloorplans = new Set(floorplans);
    return captureSpotMaterialOf(items.flatMap((file) => {
      const material = agencyMediaMaterial(file, declaredFloorplans);
      return material === null ? [] : [{ file, kind: material.kind }];
    }), 'company');
  }, [items, floorplans]);
  // 🧬 ADR-841 Α14.7.6 — πόσα **διαφορετικά** περιεχόμενα φεύγουν (ίδια bytes = μία φωτογραφία δύο φορές στον κόσμο).
  const distinct = React.useMemo(() => distinctContentCount(items), [items]);
  const colors = useSemanticColors();

  return (
    <ListingMaterialPanel
      titleId="listing-media-order-title"
      title={t(`${K}.title`)}
      help={t(`${K}.help`)}
      empty={t(`${K}.empty`)}
      failure={failed || focalPoints.failed || captureSpots.failed || captions.failed ? t(`${K}.saveFailed`) : null}
      isEmpty={items.length === 0}
    >
      {/* 📍 ADR-897 §3.9 — ένας χώρος εργασίας για το κουμπί ΚΑΙ για την ετικέτα κάθε γραμμής. */}
      <CaptureSpotWorkspaceProvider
        photos={captureMaterial.photos}
        floorplans={captureMaterial.floorplans}
        declared={captureSpots.declared}
        onSave={(next) => void captureSpots.commit(next)}
        custody="company"
        disabled={captureSpots.saving || locked}
      >
        <CaptureSpotControl />
        {distinct < items.length && (
          <p role="status" className={cn('text-xs', colors.text.warning)}>
            {t(`${K}.distinct`, { published: items.length, distinct })}
          </p>
        )}
        <ol className="flex flex-col gap-2">
          {items.map((file, index) => (
            <ListingMediaOrderRow
              key={file.id}
              file={file}
              first={index === 0}
              saving={saving}
              onMakeFirst={makeFirst}
              focalPoints={focalPoints}
              captions={captions}
            />
          ))}
        </ol>
      </CaptureSpotWorkspaceProvider>
    </ListingMaterialPanel>
  );
}
