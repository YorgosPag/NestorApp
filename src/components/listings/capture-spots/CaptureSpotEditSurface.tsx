'use client';

/**
 * @fileoverview **Η ΚΑΤΟΨΗ ΤΟΥ ΕΠΕΞΕΡΓΑΣΤΗ** — εικόνα, σημεία, και οι λαβές της επιλεγμένης φωτογραφίας (ADR-897 Φ3).
 * @related use-capture-spot-gestures.ts (οι κινήσεις) · CaptureSpotLayer.tsx (`CaptureSpotMarkers` — η ΙΔΙΑ απόδοση με τον θεατή)
 * @module components/listings/capture-spots/CaptureSpotEditSurface
 *
 * 🏆 **Τρεις λαβές, μοντέλο Revit**: η τελεία σύρεται (θέση) · ο **στόχος** μπροστά της σύρεται (κατεύθυνση) · οι δύο
 *   **άκρες** του κώνου σύρονται (πεδίο). Η CubiCasa έχει μόνο θέση + στροφή — εδώ ο άνθρωπος βλέπει και διορθώνει **τι
 *   χωρά** στη φωτογραφία.
 * 🎨 Μηδέν inline style (N.3): `<img>` για τις φυσικές διαστάσεις + SVG από πάνω με `viewBox` = η εικόνα (ιδίωμα `FocalPointSurface`).
 * 🛰️ ADR-897 §3.14 — λήψη **από ψηλά** ⇒ οι λαβές του **αποτυπώματος** (`CaptureSpotFootprintHandles`) αντί για του κώνου.
 * 🔍 **Ζουμ / μετακίνηση / μέτρηση** (ADR-897 §3.11): το `<figure>` είναι το **περιεχόμενο** του `useZoomPan` (CSS transform,
 *   imperative) μέσα σε σταθερό πλαίσιο. Η εικόνα παίρνει **ρητές** διαστάσεις «χωρά» (χαρακτηριστικά `width`/`height`, όχι
 *   style), ώστε το κουτί να μένει ΑΚΡΙΒΩΣ η εικόνα (§6). Ο `getScreenCTM` περιέχει ήδη τον μετασχηματισμό ⇒ οι κινήσεις
 *   **δεν άλλαξαν**. Η μέτρηση ζωγραφίζει από τον ΙΔΙΟ πίνακα (`viewport.projection`) και ζει **έξω** από το περιεχόμενο,
 *   όπως και το βέλος βορρά: υπόμνημα οθόνης, δεν μεγεθύνεται.
 */

import { type PointerEvent, useRef } from 'react';

import { pointAlongHeading, reachInsideBox } from '@/lib/geometry/view-cone';
import type { SourceFrame } from '@/lib/listings/capture-spot-frame';
import type { GroundCaptureSpot, PhotoCaptureSpot } from '@/lib/listings/photo-capture-spot';
import type { ImageSize, PlacementSeed } from '@/lib/listings/photo-capture-spot-edit';
import { cn } from '@/lib/utils';
import { SPACE_HANDLE_CLASS } from '@/components/spatial-tour/viewer/tour-plan-overlay-palette';
import { IMAGE_OVERLAY_FRAME_CLASS } from '@/components/listings/image-overlay-frame';

import { MeasureToolOverlay } from '@/components/shared/files/media/MeasureToolOverlay';
import { ScaleCalibrationPanel } from '@/components/shared/files/media/calibration/ScaleCalibrationPanel';
import type { ScaleCalibrationTool } from '@/components/shared/files/media/calibration/use-scale-calibration-tool';

import { CaptureSpotFootprintBody, CaptureSpotFootprintHandles } from './CaptureSpotFootprintHandles';
import { CaptureSpotMarkers, type CaptureSpotMarker } from './CaptureSpotLayer';
import { FloorplanNorthArrow } from './FloorplanNorthArrow';
import { captureSpotMetrics, type CaptureSpotMetrics } from './capture-spot-metrics';
import { useCaptureSpotGestures, type DragKind } from './use-capture-spot-gestures';
import type { CaptureSpotViewport } from './use-capture-spot-viewport';

/** Ο στόχος κάθεται λίγο **πέρα** από την άκρη του κώνου, ώστε να μην πέφτει πάνω στις λαβές του πεδίου. */
const TARGET_REACH = 1.25;

export interface CaptureSpotEditLabels {
  readonly surface: string;
  readonly target: string;
  readonly fovEdge: string;
  /** 🛰️ §3.14 — οι λαβές του αποτυπώματος (γωνία = μέγεθος, πάνω λαβή = περιστροφή). */
  readonly footprintScale: string;
  readonly footprintSide: string;
  readonly footprintRotate: string;
  /** 🧭 Το γράμμα του βορρά και το όνομα του βέλους (με τη γωνία) — ήδη μεταφρασμένα. */
  readonly northGlyph: string;
  readonly northArrow: string;
}

export interface CaptureSpotEditSurfaceProps {
  readonly src: string;
  readonly alt: string;
  readonly size: ImageSize | null;
  readonly onSize: (size: ImageSize) => void;
  readonly onError: () => void;
  readonly floorplanId: string;
  /** 📍 ADR-897 §3.7 — το παράθυρο της πηγής αυτής της εικόνας· κάθε νέα θέση σφραγίζεται με αυτό. */
  readonly floorplanFrame: SourceFrame | null;
  readonly markers: readonly CaptureSpotMarker[];
  readonly selectedPhotoId: string | null;
  readonly selected: PhotoCaptureSpot | null;
  readonly onSelect: (photoId: string) => void;
  readonly onChange: (next: PhotoCaptureSpot | null) => void;
  readonly labels: CaptureSpotEditLabels;
  /** Με τι γεννιέται μια **νέα** τοποθέτηση (είδος + πεδίο/μέγεθος από EXIF/XMP) — δες `PlacementSeed`. */
  readonly seed?: PlacementSeed;
  /** 🧭 Ο βορράς της κάτοψης στο πρόχειρο (ADR-897 Φ5.2) — `null` ⇒ δεν δηλώθηκε, κανένα βέλος. */
  readonly northRad: number | null;
  readonly onNorth: (northRad: number) => void;
  /** 🔍 ADR-897 §3.11 — ζουμ, μετακίνηση, εργαλείο μέτρησης (`useCaptureSpotViewport`). */
  readonly viewport: CaptureSpotViewport;
  /** Pixel εικόνας ανά μέτρο (`resolveMeasurementScale`) — `null` ⇒ η μέτρηση είναι σε pixel. */
  readonly unitsPerMeter: number | null;
  readonly measureScopeKey: string;
  /**
   * 📏 ADR-340 §3.13 — «Ορισμός κλίμακας» πάνω στο σχέδιο: τα δύο κλικ πάνε στη βαθμονόμηση, όχι στις μετρήσεις.
   * Απόν ⇒ καμία βαθμονόμηση (η επιφάνεια μένει χρήσιμη και μόνη της).
   */
  readonly calibration?: ScaleCalibrationTool | null;
}

interface HandlesProps {
  readonly spot: GroundCaptureSpot;
  readonly image: ImageSize;
  readonly metrics: CaptureSpotMetrics;
  readonly labels: CaptureSpotEditLabels;
  readonly onHandle: (kind: DragKind) => (event: PointerEvent<SVGElement>) => void;
}

/**
 * ⚠️ Οι λαβές είναι **μόνο για δείκτη** — η ισοδύναμη πράξη πληκτρολογίου ζει στην επιφάνεια (`[` `]` `-` `+`) και στους
 * ρυθμιστές του επιθεωρητή. Το `<title>` δίνει την εξήγηση στο hover (στοιχείο SVG, όχι χαρακτηριστικό HTML — CHECK 3.23).
 */
function SpotHandles({ spot, image, metrics, labels, onHandle }: HandlesProps) {
  const origin = { x: spot.x * image.width, y: spot.y * image.height };
  // ⚠️ Η λαβή κοντεύει, ποτέ δεν βγαίνει από την εικόνα: εκεί το SVG την κόβει ⇒ απρόσιτη στο ποντίκι (ADR-897 §6).
  const along = (headingRad: number, radius: number) =>
    pointAlongHeading(origin, headingRad, Math.min(radius, reachInsideBox(origin, headingRad, image, metrics.handle)));
  const target = along(spot.headingRad, metrics.cone * TARGET_REACH);
  const edges = [-1, 1].map((side) => along(spot.headingRad + (side * spot.fovRad) / 2, metrics.cone));
  return (
    <g aria-hidden>
      <line x1={origin.x} y1={origin.y} x2={target.x} y2={target.y} strokeWidth={metrics.stroke}
        strokeDasharray={`${metrics.stroke * 3} ${metrics.stroke * 2}`} className="stroke-chart-1" aria-hidden />
      {edges.map((edge, index) => (
        <circle key={index} cx={edge.x} cy={edge.y} r={metrics.handle * 0.8} strokeWidth={metrics.stroke}
          className={cn(SPACE_HANDLE_CLASS, 'cursor-ew-resize')} onPointerDown={onHandle('fov')}>
          <title>{labels.fovEdge}</title>
        </circle>
      ))}
      <circle cx={target.x} cy={target.y} r={metrics.handle} strokeWidth={metrics.stroke}
        className={cn(SPACE_HANDLE_CLASS, 'cursor-grab')} onPointerDown={onHandle('aim')}>
        <title>{labels.target}</title>
      </circle>
    </g>
  );
}

/** Οι λαβές της **επιλεγμένης** λήψης — του αποτυπώματος ή του κώνου, ανάλογα με το είδος. */
function SelectedHandles({ spot, ...rest }: Omit<HandlesProps, 'spot'> & { readonly spot: PhotoCaptureSpot }) {
  // Η τελεία της επιλεγμένης σέρνεται πάντα (και στο αποτύπωμα, του οποίου το σώμα κάθεται ΚΑΤΩ από τα σημεία).
  const grip = (
    <circle cx={spot.x * rest.image.width} cy={spot.y * rest.image.height} r={rest.metrics.current * 1.6}
      className="cursor-move fill-transparent" onPointerDown={rest.onHandle('position')} aria-hidden />
  );
  if (spot.kind === 'overhead') {
    return (
      <>
        {grip}
        <CaptureSpotFootprintHandles spot={spot} image={rest.image} metrics={rest.metrics} onHandle={rest.onHandle}
          labels={{ scale: rest.labels.footprintScale, side: rest.labels.footprintSide, rotate: rest.labels.footprintRotate }} />
      </>
    );
  }
  return (
    <>
      {grip}
      <SpotHandles spot={spot} {...rest} />
    </>
  );
}

/** Ο κέρσορας της επιφάνειας: το χέρι (Space) κερδίζει, μετά το εργαλείο τοποθέτησης. */
function surfaceClass(viewport: CaptureSpotViewport, hasSelection: boolean, calibrating: boolean): string {
  const tool = calibrating || viewport.measureMode !== null || viewport.zp.panArmed || viewport.zp.isPanning;
  return cn('absolute inset-0 h-full w-full outline-none focus-visible:ring-2 focus-visible:ring-ring',
    tool ? 'pointer-events-none' : hasSelection && 'cursor-crosshair');
}

export function CaptureSpotEditSurface(props: CaptureSpotEditSurfaceProps) {
  const { src, alt, size, onSize, onError, markers, selectedPhotoId, selected, labels, viewport } = props;
  const calibration = props.calibration ?? null;
  const calibrating = calibration?.active === true;
  const { zp, svgRef, fitted } = viewport;
  const image = size ?? { width: 1, height: 1 };
  const gestures = useCaptureSpotGestures({
    svgRef, image, floorplanId: props.floorplanId, floorplanFrame: props.floorplanFrame, hasSelection: selectedPhotoId !== null,
    selected, seed: props.seed, onChange: props.onChange,
  });
  // 🔍 Λαβές σταθερού μεγέθους ΟΘΟΝΗΣ (Figma): η κλίμακα του περιεχομένου διαιρεί.
  const metrics = captureSpotMetrics(image, zp.scale);
  const onThisPlan = selected !== null && selected.floorplanFileId === props.floorplanId;

  // ⚠️ Το περιεχόμενο πρέπει να κάθεται ΣΤΟ ΚΕΝΤΡΟ του πλαισίου στο pan 0: εκεί υπολογίζει το `useZoomPan` το ζουμ γύρω
  //   από τον δείκτη (`pointerFromCenter`). Το πλαίσιο φορά `self-start` (κανένα τέντωμα, §6), άρα το κέντρο ΔΕΝ έρχεται από
  //   `items-center`: κάθετα το δίνει το `justify-center` μιας στήλης, οριζόντια το `mx-auto` του ίδιου του πλαισίου.
  return (
    <section ref={zp.containerRef} {...zp.handlers}
      className={cn('relative flex min-h-0 flex-1 flex-col justify-center overflow-hidden rounded-md border border-border bg-white',
        zp.touchClass, zp.cursorClass)}>
      <figure ref={zp.contentRef} className={cn(IMAGE_OVERLAY_FRAME_CLASS, 'shrink-0 select-none', fitted === null && 'invisible')}>
        <img src={src} alt={alt} draggable={false} onError={onError} width={fitted?.width} height={fitted?.height}
          onLoad={(event) => onSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
          className="block max-w-none" />
        {size !== null && (
          <svg ref={svgRef} viewBox={`0 0 ${size.width} ${size.height}`} role="application" tabIndex={0}
            aria-label={labels.surface} className={surfaceClass(viewport, selectedPhotoId !== null, calibrating)}
            onPointerDown={gestures.onSurfacePointerDown} onPointerMove={gestures.onPointerMove}
            onPointerUp={gestures.onPointerUp} onPointerCancel={gestures.onPointerCancel} onKeyDown={gestures.onKeyDown}>
            {/* 🛰️ §3.14 — το σώμα του επιλεγμένου αποτυπώματος ΚΑΤΩ από τα σημεία: ποτέ δεν τα σκεπάζει. */}
            {onThisPlan && selected.kind === 'overhead' && (
              <CaptureSpotFootprintBody spot={selected} image={size} onHandle={gestures.onHandlePointerDown} />
            )}
            <CaptureSpotMarkers image={size} markers={markers} currentKey={onThisPlan ? selectedPhotoId : null}
              onActivate={props.onSelect} metrics={metrics} otherCones />
            {onThisPlan && <SelectedHandles spot={selected} image={size} metrics={metrics} labels={labels}
              onHandle={gestures.onHandlePointerDown} />}
          </svg>
        )}
      </figure>
      {/* ⚠️ Mount ΜΟΝΟ με ενεργό εργαλείο (όπως ο θεατής του γραφείου): η επικάλυψη μετρά τον γονέα της στο mount —
          αποδοσμένη πάντα με `mode = null` δεν είχε ακόμη καμβά και έμενε 300×150 (μετρημένο ζωντανά 2026-11-30). */}
      {size !== null && (viewport.measureMode !== null || calibrating) && (
        <MeasureToolOverlay mode={viewport.measureMode ?? 'distance'} sceneBounds={null} rasterSize={size} zoom={zp.zoom}
          panOffset={zp.panOffset} projection={viewport.projection} unitsPerMeter={props.unitsPerMeter}
          scopeKey={props.measureScopeKey} className={cn(zp.panArmed && 'pointer-events-none')}
          onCapture={calibrating ? calibration?.capture : undefined} />
      )}
      {size !== null && calibration !== null && calibrating && (
        <ScaleCalibrationPanel tool={calibration} className="absolute left-2 top-2" />
      )}
      {size !== null && props.northRad !== null && (
        <FloorplanNorthArrow northRad={props.northRad} glyph={labels.northGlyph} label={labels.northArrow}
          onRotate={props.onNorth} className="absolute right-2 top-2" />
      )}
    </section>
  );
}
