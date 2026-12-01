'use client';

/**
 * @fileoverview **Το lightbox της συλλογής** — φωτογραφία, προηγ./επόμ., και το πάνελ «πού τραβήχτηκε» (ADR-897 Φ4).
 * @related PhotoFloorplanPanel.tsx · lib/media/photo-floorplan-spots · καλούντες: listing-detail/media/ListingPhotoLightbox
 *   (δημόσια αγγελία) · properties/detail/PropertyHeaderGallery (ιδιωτικό ακίνητο)
 * @module components/shared/media/PhotoLightbox
 *
 * 🔑 **Στενός τύπος εικόνας** (ADR-899 §4): διαβάζει μόνο ό,τι πράγματι δείχνει (`src`, `srcSet`, `alt`, διαστάσεις αν
 *   υπάρχουν).
 * 📐 **`sizes` = ό,τι ΖΩΓΡΑΦΙΖΕΤΑΙ, όχι το κουτί** (ADR-899 §3.7, Π1): με **μετρημένες** διαστάσεις και μετρημένο κουτί, το
 *   πλάτος είναι το `object-contain` (`containedWidth`) — μια κάθετη λήψη σε οριζόντιο κουτί περιορίζεται από το ύψος, άρα
 *   ο browser παίρνει τη βαθμίδα που χρειάζεται και όχι μία παραπάνω. Χωρίς διαστάσεις ή πριν τη μέτρηση ⇒ το
 *   {@link VIEWPORT_SIZES} (ποτέ επινοημένη αναλογία).
 *
 * 🔑 **Εξήχθη από το `ListingPhotosPageContent`** τη μέρα που απέκτησε πλοήγηση και πάνελ — ένα αρχείο, μία ευθύνη (N.7.1).
 * ⌨️ ← / →, σάρωση και κουμπιά: η **ΜΙΑ** πλοήγηση των lightbox (`lightbox-navigation` + `LightboxStepControls`), κοινή με
 *   τον θεατή της φόρμας (`ListingMediaLightbox`). Τα κουμπιά υπάρχουν **πάντα** — η σάρωση είναι συντόμευση (2.5.7).
 * 📐 Πλάτος ≥ lg: φωτογραφία ‖ πάνελ 22rem (Zillow). Στενή οθόνη: το πάνελ **κάτω** από τη φωτογραφία, κυλιόμενο.
 * ⚠️ Χωρίς κανένα σημείο λήψης ⇒ **κανένα** πάνελ, η φωτογραφία πιάνει όλο το πλάτος — ίδια με πριν.
 */

import { type RefObject, useRef } from 'react';

import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { steppedUpperBound, useElementSize } from '@/hooks/media/useElementSize';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { containedWidth } from '@/lib/images/image-dimensions';
import type { FloorplanSpotsEntry } from '@/lib/media/photo-floorplan-spots';
import { cn } from '@/lib/utils';

import { type LightboxStep, useLightboxStepper, useLightboxSwipe } from './lightbox-navigation';
import { LightboxStepControls } from './LightboxStepControls';
import { PhotoFloorplanPanel } from './PhotoFloorplanPanel';

/** Το `sizes` όταν δεν ξέρουμε τι ζωγραφίζεται — το κουτί της φωτογραφίας ως ποσοστό της οθόνης. */
export const VIEWPORT_SIZES = '(min-width: 1024px) 70vw, 95vw';

/** Σκαλοπάτι μέτρησης του κουτιού (css px): νέο `sizes` μόνο σε ουσιαστική αλλαγή, όχι σε κάθε pixel αλλαγής μεγέθους. */
const STAGE_SIZE_STEP_PX = 16;

/**
 * **Το `sizes` μιας φωτογραφίας στο κουτί της** — καθαρή συνάρτηση. Το κουτί έρχεται στρογγυλεμένο σε σκαλοπάτι ⇒
 * μετριέται ως το **άνω φράγμα** του (+½ σκαλοπατιού): υπερεκτίμηση λίγων pixel, ποτέ θόλωμα από στρογγύλευση προς τα κάτω.
 */
export function lightboxSizesOf(stage: { readonly width: number; readonly height: number }, photo: LightboxPhoto): string {
  if (!photo.width || !photo.height || stage.width === 0 || stage.height === 0) return VIEWPORT_SIZES;
  const painted = containedWidth(steppedUpperBound(stage, STAGE_SIZE_STEP_PX), { width: photo.width, height: photo.height });
  return `${Math.ceil(painted)}px`;
}

/** Το μετρημένο κουτί της φωτογραφίας ⇒ `sizes`. */
function useLightboxSizes(stageRef: RefObject<HTMLElement | null>, photo: LightboxPhoto): string {
  return lightboxSizesOf(useElementSize(stageRef, STAGE_SIZE_STEP_PX), photo);
}

/** Ό,τι χρειάζεται το lightbox για **μία** φωτογραφία — τίποτα περισσότερο. */
export interface LightboxPhoto {
  /** Σταθερό κλειδί (URL ή ταυτότητα αρχείου). */
  readonly key: string;
  readonly src: string;
  readonly srcSet?: string;
  /** Ήδη μεταφρασμένο/συντεθειμένο από τον καλούντα. */
  readonly alt: string;
  /** 🏷️ Η λεζάντα, **ήδη συντεθειμένη** από τον καλούντα (`usePhotoCaptionText`)· απούσα ⇒ καμία γραμμή. */
  readonly caption?: string;
  /** Εγγενείς διαστάσεις, αν είναι γνωστές (κράτηση χώρου)· αλλιώς `undefined`. */
  readonly width?: number;
  readonly height?: number;
}

export interface PhotoLightboxProps {
  readonly photos: readonly LightboxPhoto[];
  readonly floorplans: readonly FloorplanSpotsEntry[];
  readonly openIndex: number | null;
  readonly onNavigate: (index: number | null) => void;
}

interface StageProps {
  readonly photo: LightboxPhoto;
  readonly index: number;
  readonly total: number;
  readonly onStep: (step: LightboxStep) => void;
}

/**
 * ♿ **Η σκηνή ΔΕΝ ξαναστήνεται ανά φωτογραφία — μόνο η εικόνα** (ADR-899 §9). Με `key` στη σκηνή, κάθε βήμα
 * ξανάστηνε και τα κουμπιά (η εστίαση έπεφτε σε `DIV` — μετρημένο: Enter ×3 κόλλησε στο 2/4) και το
 * `<output aria-live>` (μια live region που γεννιέται με το κείμενό της συνήθως δεν ανακοινώνεται).
 * Τα κουμπιά στο άκρο: `aria-disabled`, ώστε να ΜΕΝΟΥΝ εστιάσιμα (WAI-ARIA APG).
 */
function PhotoStage({ photo, index, total, onStep }: StageProps) {
  const swipe = useLightboxSwipe(onStep);
  const stageRef = useRef<HTMLElement>(null);
  const sizes = useLightboxSizes(stageRef, photo);
  return (
    <section ref={stageRef} className="relative flex min-h-0 flex-1 items-center justify-center p-2 touch-pan-y" {...swipe}>
      {/* eslint-disable-next-line @next/next/no-img-element -- ράφι ή proxy παραγώγων, εκτός optimizer (ADR-841 Α12 · ADR-899) */}
      <img key={photo.key} src={photo.src} srcSet={photo.srcSet} sizes={sizes}
        width={photo.width} height={photo.height} alt={photo.alt}
        className="max-h-full max-w-full select-none object-contain" draggable={false} />
      <LightboxStepControls index={index} total={total} onStep={onStep} />
      {photo.caption !== undefined && (
        <p className="absolute bottom-10 left-1/2 max-w-[90%] -translate-x-1/2 rounded bg-background/80 px-2 py-0.5 text-center text-sm">
          {photo.caption}
        </p>
      )}
    </section>
  );
}

export function PhotoLightbox({ photos, floorplans, openIndex, onNavigate }: PhotoLightboxProps) {
  const { t } = useTranslation(['listing-detail']);
  const photo = openIndex !== null ? photos[openIndex] : undefined;
  const total = photos.length;
  const { step, onKeyDown } = useLightboxStepper(openIndex, total, onNavigate);
  const withPanel = floorplans.length > 0;

  return (
    <Dialog open={photo !== undefined} onOpenChange={(open) => { if (!open) onNavigate(null); }}>
      <DialogContent size="fullscreen" onKeyDown={onKeyDown}
        className={cn('flex flex-col overflow-hidden bg-background/95 p-0', withPanel && 'lg:grid lg:grid-cols-[minmax(0,1fr)_22rem]')}>
        <DialogTitle className="sr-only">
          {t('listing-detail:media.photosPage.imageTitle', { index: (openIndex ?? 0) + 1, total })}
        </DialogTitle>
        {/* ♿ Η περιγραφή λέει ό,τι δεν φαίνεται: τα βέλη αλλάζουν φωτογραφία (ADR-897 §6 — η Radix ζητούσε περιγραφή). */}
        <DialogDescription className="sr-only">{t('listing-detail:media.photosPage.keyboardHint')}</DialogDescription>
        {photo !== undefined && openIndex !== null && (
          <>
            <PhotoStage photo={photo} index={openIndex} total={total} onStep={step} />
            {withPanel && (
              <PhotoFloorplanPanel floorplans={floorplans} total={total} currentIndex={openIndex} onGo={onNavigate} />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
