'use client';

/**
 * @fileoverview **Ο ΧΩΡΟΣ ΕΡΓΑΣΙΑΣ ΤΩΝ ΣΗΜΕΙΩΝ ΛΗΨΗΣ** — κατόψεις, φωτογραφίες, βορράς, επιθεωρητής, μία αποθήκευση (ADR-897 Φ3 · Φ5.2).
 * @related CaptureSpotControl.tsx (ο φιλοξενούμενος) · use-capture-spot-draft.ts (το πρόχειρο) · CaptureSpotEditSurface.tsx ·
 *   FloorplanNorthPanel.tsx (ο βορράς)
 * @module components/listings/capture-spots/CaptureSpotWorkspaceDialog
 *
 * 🔑 **Αγνωστικός ως προς την αποθήκευση**: δέχεται `declared` και επιστρέφει **ολόκληρη** τη νέα αποτύπωση
 *   (`CaptureSurvey` — σημεία **και** βορράς) στο `onSave`. Το γραφείο γράφει **ένα** PATCH (αισιόδοξα), ο ιδιοκτήτης
 *   στη φόρμα — η οθόνη δεν ξέρει και δεν χρειάζεται να ξέρει.
 * ⚠️ Το περιεχόμενο **γεννιέται σε κάθε άνοιγμα** (Radix): το πρόχειρο δεν επιβιώνει μιας ακύρωσης.
 */

import { type MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { normalizeAngleDeg, radToDeg } from '@/lib/geometry/angle';
import type { CaptureSurvey } from '@/lib/listings/capture-survey';
import type { FloorplanFrameOf } from '@/lib/listings/capture-spot-frame';
import { headingFromCompass } from '@/lib/listings/floorplan-north';
import type { PhotoCaptureSpot } from '@/lib/listings/photo-capture-spot';
import type { CustodyKind } from '@/lib/workspace/custody-scope';
import { groupCaptureSpots, type ImageSize } from '@/lib/listings/photo-capture-spot-edit';
import { cn } from '@/lib/utils';
import type { CaptureFactsSuggestion } from '@/services/filesystem/capture-facts.client';
import { useScaleCalibrationTool } from '@/components/shared/files/media/calibration/use-scale-calibration-tool';

import { usePhotoSource } from '../focal-point/use-photo-source';
import { floorplanFrameOfList } from './capture-spot-material';
import type { CaptureSpotFloorplan, CaptureSpotPhoto } from './capture-spot-types';
import { CaptureSpotEditSurface } from './CaptureSpotEditSurface';
import { CaptureSpotInspector, type CompassHint } from './CaptureSpotInspector';
import { CaptureSpotPhotoList } from './CaptureSpotPhotoList';
import { CaptureSpotPhotoPreview } from './CaptureSpotPhotoPreview';
import { CaptureSpotStageToolbar } from './CaptureSpotStageToolbar';
import type { CaptureSpotMarker } from './CaptureSpotLayer';
import { FloorplanNorthPanel } from './FloorplanNorthPanel';
import { useCaptureFacts } from './use-capture-facts';
import { useCaptureSpotDraft, type CaptureSpotDraft } from './use-capture-spot-draft';
import { useCaptureSpotViewport } from './use-capture-spot-viewport';
import { useNorthEstimate } from './use-north-estimate';

const K = 'property-market:photoCaptureSpots';

export interface CaptureSpotWorkspaceDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly photos: readonly CaptureSpotPhoto[];
  readonly floorplans: readonly CaptureSpotFloorplan[];
  readonly declared: CaptureSurvey;
  readonly onSave: (next: CaptureSurvey) => void;
  /** Σε ποιο διαμέρισμα ζουν οι φωτογραφίες — για τα στοιχεία λήψης (EXIF) από τον φρουρούμενο δρόμο. */
  readonly custody: CustodyKind;
  /** 📍 ADR-897 §3.9 — ανοίχτηκε από την ετικέτα μιας γραμμής ⇒ εκείνη η φωτογραφία είναι ήδη επιλεγμένη. */
  readonly initialPhotoId?: string | null;
}

type WorkspaceProps = Omit<CaptureSpotWorkspaceDialogProps, 'open'>;

/** 🔍 ADR-897 §3.11 — η εστίαση (κρυμμένη πλαϊνή στήλη) και το Esc του διαλόγου, που ρωτά πρώτα το ενεργό εργαλείο. */
interface StageChrome {
  readonly focused: boolean;
  readonly onToggleFocus: () => void;
  /** Η κάτοψη δηλώνει εδώ «κατανάλωσα το Esc;» — ο διάλογος δεν κλείνει πάνω σε ενεργή μέτρηση (Figma). */
  readonly escapeRef: MutableRefObject<(() => boolean) | null>;
  /**
   * 📍 ADR-897 §3.9 + §3.11 — ανοίχτηκε από την ετικέτα μιας γραμμής ⇒ η κάτοψη **ζουμάρει στη θέση** της (Figma: ο
   * σύνδεσμος σχολίου φέρνει το σχόλιο στο κέντρο). Μόνο όσο είναι επιλεγμένη **εκείνη** η φωτογραφία.
   */
  readonly revealPhotoId: string | null;
}

interface FloorplanStageProps {
  readonly floorplan: CaptureSpotFloorplan;
  readonly draft: CaptureSpotDraft;
  readonly markers: readonly CaptureSpotMarker[];
  /** 📷 Το πεδίο του φακού της επιλεγμένης (EXIF) — μόνο για **νέα** τοποθέτηση. */
  readonly initialFovRad?: number;
  readonly chrome: StageChrome;
}

/** Η ενεργή κάτοψη — φορτώνει τα δικά της bytes· νέα κάτοψη ⇒ νέο στιγμιότυπο (κλειδί), καθαρό μέγεθος. */
function FloorplanStage(props: FloorplanStageProps) {
  const { t } = useTranslation(['property-market']);
  const source = usePhotoSource(true, props.floorplan.source);
  const [failed, setFailed] = useState(false);
  if (source.kind !== 'ready' || failed) {
    const loading = source.kind === 'loading' && !failed;
    return (
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {loading ? t(`${K}.imageLoading`) : t(`${K}.imageLoadFailed`)}
      </p>
    );
  }
  return <FloorplanCanvas {...props} src={source.src} onError={() => setFailed(true)} />;
}

/** Η ενεργή κάτοψη δηλώνει τον χειριστή Esc της — και τον παίρνει πίσω όταν φύγει (ποτέ μπαγιάτικος χειριστής). */
function useEscapeOwner(ref: StageChrome['escapeRef'], consume: () => boolean): void {
  useEffect(() => {
    ref.current = consume;
    return () => { if (ref.current === consume) ref.current = null; };
  }, [ref, consume]);
}

/** Ζουμ στη θέση με το πρώτο ζωγράφισμα, αν το άνοιγμα το ζήτησε (`StageChrome.revealPhotoId`) — μία φορά ανά κάτοψη. */
function useInitialReveal(wanted: boolean, reveal: () => void): void {
  const done = useRef(false);
  useEffect(() => {
    if (!wanted || done.current) return;
    done.current = true;
    reveal();
  }, [wanted, reveal]);
}

interface FloorplanCanvasProps extends FloorplanStageProps {
  readonly src: string;
  readonly onError: () => void;
}

/**
 * Η κάτοψη **με** τα εργαλεία της (ADR-897 §3.11). Χωριστό από το `FloorplanStage` επίτηδες: το viewport μετρά το
 * πλαίσιο από ref, άρα πρέπει να ζει στο ΙΔΙΟ render με την επιφάνεια — ποτέ πίσω από το «φορτώνει…».
 */
function FloorplanCanvas({ floorplan, draft, markers, initialFovRad, chrome, src, onError }: FloorplanCanvasProps) {
  const { t } = useTranslation(['property-market']);
  const [size, setSize] = useState<ImageSize | null>(null);
  const selectedName = markers.find((marker) => marker.key === draft.selectedPhotoId)?.label ?? '';
  const northDegrees = Math.round(normalizeAngleDeg(radToDeg(draft.activeNorthRad ?? 0))) % 360;
  // 📍 ADR-897 §3.7 — θέση που δεν υπάρχει στη νέα εικόνα δεν ζωγραφίζεται: το επόμενο κλικ την ξανατοποθετεί.
  const selected = draft.selectedPhotoId !== null && draft.displaced.has(draft.selectedPhotoId) ? null : draft.selectedSpot;
  const onThisPlan = selected !== null && selected.floorplanFileId === floorplan.id ? selected : null;
  const viewport = useCaptureSpotViewport({
    floorplanId: floorplan.id, image: size, selected: onThisPlan, onToggleFocus: chrome.onToggleFocus,
  });
  // 📏 ADR-340 §3.13 — η ΙΔΙΑ κλίμακα με τον θεατή του γραφείου: DXF από το σχέδιο, PDF/εικόνα από τη δήλωση του αρχείου.
  const calibration = useScaleCalibrationTool({ subject: floorplan.scale ?? null, frame: floorplan.frame, image: size });
  const { active: calibrating, stop: stopCalibration } = calibration;
  const { consumeEscape: consumeViewportEscape } = viewport;
  // Esc: πρώτα κλείνει η βαθμονόμηση, μετά το εργαλείο μέτρησης, και μόνο τότε ο διάλογος (Figma).
  const consumeEscape = useCallback(() => {
    if (!calibrating) return consumeViewportEscape();
    stopCalibration();
    return true;
  }, [calibrating, stopCalibration, consumeViewportEscape]);
  useEscapeOwner(chrome.escapeRef, consumeEscape);
  useInitialReveal(
    onThisPlan !== null && viewport.fitted !== null && draft.selectedPhotoId === chrome.revealPhotoId, viewport.zoomToSelection,
  );
  const unitsPerMeter = calibration.resolved.unitsPerMeter;
  const measureScopeKey = `capture-spots:${floorplan.id}`;
  return (
    <>
      <CaptureSpotStageToolbar viewport={viewport} measureScopeKey={measureScopeKey} calibration={calibration}
        canZoomToSelection={onThisPlan !== null} focused={chrome.focused} onToggleFocus={chrome.onToggleFocus} />
      <CaptureSpotEditSurface
        src={src} alt={floorplan.name} size={size} onSize={setSize} onError={onError}
        floorplanId={floorplan.id} floorplanFrame={floorplan.frame}
        markers={markers} selectedPhotoId={draft.selectedPhotoId} selected={selected}
        onSelect={draft.select} onChange={draft.setSelected} initialFovRad={initialFovRad}
        northRad={draft.activeNorthRad} onNorth={draft.setActiveNorth}
        viewport={viewport} unitsPerMeter={unitsPerMeter} measureScopeKey={measureScopeKey} calibration={calibration}
        labels={{
          surface: t(`${K}.surfaceAria`),
          target: t(`${K}.targetHandleAria`, { name: selectedName }),
          fovEdge: t(`${K}.fovHandleAria`, { name: selectedName }),
          northGlyph: t(`${K}.north.glyph`),
          northArrow: t(`${K}.north.arrowAria`, { degrees: northDegrees }),
        }}
      />
    </>
  );
}

/** 📍 ADR-897 §3.7 — το τρέχον παράθυρο κάθε κάτοψης (ο ΕΝΑΣ ορισμός: `floorplanFrameOfList`). */
function useFloorplanFrameOf(floorplans: readonly CaptureSpotFloorplan[]): FloorplanFrameOf {
  return useMemo(() => floorplanFrameOfList(floorplans), [floorplans]);
}

function useMarkersOf(draft: CaptureSpotDraft, photos: readonly CaptureSpotPhoto[]): readonly CaptureSpotMarker[] {
  return useMemo(() => photos.flatMap((photo) => {
    const spot = draft.spots.get(photo.id);
    return spot !== undefined && spot.floorplanFileId === draft.activeFloorplanId && !draft.displaced.has(photo.id)
      ? [{ key: photo.id, label: photo.name, spot }]
      : [];
  }), [draft.spots, draft.activeFloorplanId, draft.displaced, photos]);
}

/**
 * 🧭 **Τι λέει η πυξίδα για την επιλεγμένη φωτογραφία** (Φ5.2) — πρόταση **μόνο** όταν ξέρουμε και την πυξίδα **και** τον
 * βορρά της κάτοψης όπου στέκεται η φωτογραφία (όχι της ενεργής καρτέλας: ο βορράς είναι ανά κάτοψη).
 */
function compassHintOf(facts: CaptureFactsSuggestion | null, spot: PhotoCaptureSpot | null, survey: CaptureSurvey): CompassHint {
  const compassRad = facts?.compassRad ?? null;
  if (compassRad === null || spot === null) return { kind: 'none' };
  const north = survey.north.get(spot.floorplanFileId);
  return north === undefined ? { kind: 'needsNorth' } : { kind: 'suggest', headingRad: headingFromCompass(north, compassRad) };
}

interface SidebarProps {
  readonly photos: readonly CaptureSpotPhoto[];
  readonly floorplanIds: readonly string[];
  readonly draft: CaptureSpotDraft;
  readonly facts: CaptureFactsSuggestion | null;
  readonly custody: CustodyKind;
}

function WorkspaceSidebar({ photos, floorplanIds, draft, facts, custody }: SidebarProps) {
  const { t } = useTranslation(['property-market']);
  const estimate = useNorthEstimate(draft.activeFloorplanId, draft.spots, custody);
  const groups = groupCaptureSpots(
    photos.map((photo) => photo.id), draft.spots, floorplanIds, draft.activeFloorplanId, draft.displaced,
  );
  const placed = photos.length - groups.unplaced.length - groups.orphaned.length;
  const selected = photos.find((photo) => photo.id === draft.selectedPhotoId) ?? null;
  return (
    <aside className="flex min-h-0 flex-col gap-4 overflow-auto">
      {draft.activeFloorplanId !== null && (
        <FloorplanNorthPanel northRad={draft.activeNorthRad} onNorth={draft.setActiveNorth}
          estimate={estimate.state} onEstimate={estimate.run} />
      )}
      <p className="m-0 text-sm font-medium" aria-live="polite">{t(`${K}.coverage`, { placed, total: photos.length })}</p>
      {selected === null
        ? <p className="m-0 text-sm text-muted-foreground">{t(`${K}.selectHint`)}</p>
        : (
          <>
            {/* 🖼️ ADR-897 §3.8 — η λήψη μεγάλη, πριν την τοποθέτηση: αναγνώριση, όχι μαντεψιά από κομμένο όνομα. */}
            <CaptureSpotPhotoPreview photo={selected} />
            <CaptureSpotInspector name={selected.name} spot={draft.selectedSpot} onChange={draft.setSelected}
              compass={compassHintOf(facts, draft.selectedSpot, draft.survey)} />
          </>
        )}
      <CaptureSpotPhotoList photos={photos} groups={groups} selectedPhotoId={draft.selectedPhotoId} onSelect={draft.select} />
    </aside>
  );
}

type WorkspaceBodyProps = WorkspaceProps & { readonly escapeRef: StageChrome['escapeRef'] };

function Workspace({ photos, floorplans, declared, onSave, onOpenChange, custody, initialPhotoId = null, escapeRef }: WorkspaceBodyProps) {
  const { t } = useTranslation(['property-market', 'common']);
  const floorplanIds = useMemo(() => floorplans.map((floorplan) => floorplan.id), [floorplans]);
  const draft = useCaptureSpotDraft(declared, floorplanIds, useFloorplanFrameOf(floorplans), initialPhotoId);
  const markers = useMarkersOf(draft, photos);
  // 📷 ADR-897 Φ5 — πεδίο φακού (νέα τοποθέτηση) + πυξίδα (πρόταση κατεύθυνσης, Φ5.2) της επιλεγμένης· μία κλήση ανά αρχείο.
  const facts = useCaptureFacts(draft.selectedPhotoId, custody, draft.selectedPhotoId !== null);
  const active = floorplans.find((floorplan) => floorplan.id === draft.activeFloorplanId) ?? null;
  // 🔍 ADR-897 §3.11 — «πλήρης οθόνη» = εστίαση (Figma «Hide UI»): η πλαϊνή στήλη κρύβεται, η κάτοψη πιάνει τα πάντα.
  const [focused, setFocused] = useState(false);
  const onToggleFocus = useCallback(() => setFocused((value) => !value), []);
  const chrome: StageChrome = { focused, onToggleFocus, escapeRef, revealPhotoId: initialPhotoId };

  return (
    <>
      <section className={cn('grid min-h-0 flex-1 gap-4 overflow-hidden', !focused && 'lg:grid-cols-[minmax(0,1fr)_20rem]')}>
        <section className="flex min-h-0 flex-col gap-3 overflow-hidden">
          {floorplans.length > 1 && (
            <Tabs value={draft.activeFloorplanId ?? undefined} onValueChange={draft.activate}>
              <TabsList aria-label={t(`${K}.floorplansAria`)}>
                {floorplans.map((floorplan, index) => (
                  <TabsTrigger key={floorplan.id} value={floorplan.id}>
                    {floorplan.name || t(`${K}.floorplanTab`, { index: index + 1 })}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
          {active !== null && (
            <FloorplanStage key={active.id} floorplan={active} draft={draft} markers={markers} chrome={chrome}
              initialFovRad={draft.selectedSpot === null ? facts?.fovRad ?? undefined : undefined} />
          )}
        </section>
        {!focused && (
          <WorkspaceSidebar photos={photos} floorplanIds={floorplanIds} draft={draft} facts={facts} custody={custody} />
        )}
      </section>
      <DialogFooter className="gap-2">
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>{t('common:buttons.cancel')}</Button>
        <Button type="button" disabled={!draft.dirty} onClick={() => { onSave(draft.survey); onOpenChange(false); }}>
          {t(`${K}.save`)}
        </Button>
      </DialogFooter>
    </>
  );
}

export function CaptureSpotWorkspaceDialog({ open, ...workspace }: CaptureSpotWorkspaceDialogProps) {
  const { t } = useTranslation(['property-market']);
  // 🔍 ADR-897 §3.11 — Esc πάνω σε ενεργό εργαλείο μέτρησης βγάζει από το εργαλείο, δεν κλείνει τον διάλογο (Figma).
  const escapeRef = useRef<(() => boolean) | null>(null);
  return (
    <Dialog open={open} onOpenChange={workspace.onOpenChange}>
      <DialogContent size="fullscreen" className="flex flex-col"
        onEscapeKeyDown={(event) => { if (escapeRef.current?.()) event.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>{t(`${K}.title`)}</DialogTitle>
          <DialogDescription>{t(`${K}.description`)}</DialogDescription>
        </DialogHeader>
        <Workspace {...workspace} escapeRef={escapeRef} />
      </DialogContent>
    </Dialog>
  );
}
