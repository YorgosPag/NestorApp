'use client';

/**
 * @fileoverview **Η ΟΨΗ ΤΟΥ ΕΠΕΞΕΡΓΑΣΤΗ** — ζουμ, μετακίνηση, εργαλείο μέτρησης, συντομεύσεις (ADR-897 §3.11).
 * @related CaptureSpotEditSurface.tsx (η επιφάνεια) · CaptureSpotStageToolbar.tsx (τα χειριστήρια) ·
 *   hooks/useZoomPan (το ΕΝΑ ζουμ της εφαρμογής) · shared/files/media/MeasureToolOverlay (η ΜΙΑ μέτρηση)
 * @module components/listings/capture-spots/use-capture-spot-viewport
 *
 * 🔑 **Ένας πίνακας για όλα**: σημεία, λαβές ΚΑΙ μέτρηση διαβάζουν τον `getScreenCTM` του ΙΔΙΟΥ SVG. Ο browser ζωγραφίζει,
 *   εμείς δεν ξαναϋπολογίζουμε καμία προσαρμογή — άρα ό,τι βλέπεις είναι ό,τι αποθηκεύεται, σε κάθε ζουμ.
 * 🖱️ **Χειρονομίες CAD** (Revit · ArchiCAD · AutoCAD, ίδιο ιδίωμα με τον θεατή του γραφείου): τροχός = ζουμ γύρω από τον
 *   δείκτη · μεσαίο πλήκτρο ή Space + σύρσιμο = μετακίνηση · αριστερό = το ενεργό εργαλείο.
 * ⌨️ **Figma**: `Shift+1` προσαρμογή · `Shift+2` ζουμ στην επιλεγμένη · `Ctrl/⌘ + / − / 0` · `Ctrl/⌘ + \` εστίαση.
 *   ⚠️ Τα σκέτα `-` `+` ανήκουν στο πεδίο φακού (`use-capture-spot-gestures`, WCAG 2.5.7) — γι' αυτό το ζουμ θέλει Ctrl/⌘.
 */

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import { useElementSize } from '@/hooks/media/useElementSize';
import { useZoomPan, type UseZoomPanReturn } from '@/hooks/useZoomPan';
import { isTextEntryTarget } from '@/lib/a11y/keyboard-scope';
import { containedWidth } from '@/lib/images/image-dimensions';
import { fitTransformFromScreenMatrix, type FitTransform } from '@/lib/dxf-scene/scene-fit-transform';
import type { PhotoCaptureSpot } from '@/lib/listings/photo-capture-spot';
import type { ImageSize } from '@/lib/listings/photo-capture-spot-edit';
import { ZOOM_CONFIG } from '@/components/shared/files/media/floorplan-gallery-config';
import type { MeasureMode } from '@/components/shared/files/media/MeasureToolbar';

/** Το ζουμ του «ζουμ στην επιλεγμένη» — αρκετό για να φαίνονται τοίχοι και πόρτες γύρω από τη θέση. */
const SELECTION_ZOOM = 4;

export interface CaptureSpotViewportInput {
  readonly floorplanId: string;
  readonly image: ImageSize | null;
  /** Η επιλεγμένη θέση **πάνω σε αυτή την κάτοψη** — `null` ⇒ το «ζουμ στην επιλεγμένη» δεν κάνει τίποτα. */
  readonly selected: PhotoCaptureSpot | null;
  readonly onToggleFocus: () => void;
}

export interface CaptureSpotViewport {
  readonly zp: UseZoomPanReturn;
  readonly svgRef: RefObject<SVGSVGElement | null>;
  /**
   * Το μέγεθος της εικόνας στο 100% («χωρά στο πλαίσιο»), σε css px — **ρητές** διαστάσεις, ώστε το `<figure>` να είναι
   * ΑΚΡΙΒΩΣ η εικόνα (`IMAGE_OVERLAY_FRAME_CLASS`, ADR-897 §6) και με ζουμ. `null` ⇒ δεν μετρήθηκε ακόμη.
   */
  readonly fitted: ImageSize | null;
  readonly measureMode: MeasureMode | null;
  readonly setMeasureMode: (mode: MeasureMode | null) => void;
  /** Ο πίνακας της επικάλυψης μέτρησης — νέα ταυτότητα όταν αλλάζει όψη ή μέγεθος (⇒ επανασχεδίαση). */
  readonly projection: (canvas: HTMLCanvasElement) => FitTransform | null;
  readonly zoomToSelection: () => void;
  /** Το Esc του διαλόγου: πρώτα βγαίνει από το εργαλείο (Figma) — `true` ⇒ «το κατανάλωσα, μην κλείσεις». */
  readonly consumeEscape: () => boolean;
}

/** Η θέση του σημείου σε pixel οθόνης — από τον ΙΔΙΟ πίνακα που διαβάζουν οι κινήσεις. */
function screenPointOf(svg: SVGSVGElement | null, spot: PhotoCaptureSpot, image: ImageSize): DOMPoint | null {
  const matrix = svg?.getScreenCTM() ?? null;
  return matrix === null ? null : new DOMPoint(spot.x * image.width, spot.y * image.height).matrixTransform(matrix);
}

function useZoomToSelection(zp: UseZoomPanReturn, svgRef: RefObject<SVGSVGElement | null>, input: CaptureSpotViewportInput) {
  const { selected, image } = input;
  return useCallback(() => {
    if (selected === null || image === null) return;
    const at = screenPointOf(svgRef.current, selected, image);
    if (at !== null) zp.centerOn(at.x, at.y, Math.max(zp.zoom, SELECTION_ZOOM));
  }, [zp, svgRef, selected, image]);
}

/** «Χωρά στο πλαίσιο», χωρίς μεγέθυνση πέρα από τα pixel της (ο ΕΝΑΣ τύπος `containedWidth`) — ακέραια css px. */
function fittedSizeOf(box: ImageSize, image: ImageSize | null): ImageSize | null {
  if (image === null) return null;
  const width = Math.floor(containedWidth(box, image));
  return width > 0 ? { width, height: Math.floor((width * image.height) / image.width) } : null;
}

type ShortcutActions = Readonly<Record<'fit' | 'selection' | 'zoomIn' | 'zoomOut' | 'focus', () => void>>;

/** Ποια πράξη ζητά αυτό το πλήκτρο — `null` ⇒ δεν είναι δικό μας. Με `code`: ανεξάρτητο από τη διάταξη (ελληνικά/αγγλικά). */
function shortcutOf(event: KeyboardEvent): keyof ShortcutActions | null {
  const command = event.ctrlKey || event.metaKey;
  if (event.shiftKey && !command && !event.altKey) {
    if (event.code === 'Digit1') return 'fit';
    if (event.code === 'Digit2') return 'selection';
    return null;
  }
  if (!command || event.altKey) return null;
  switch (event.code) {
    case 'Equal': case 'NumpadAdd': return 'zoomIn';
    case 'Minus': case 'NumpadSubtract': return 'zoomOut';
    case 'Digit0': case 'Numpad0': return 'fit';
    case 'Backslash': return 'focus';
    default: return null;
  }
}

function useViewportShortcuts(actions: ShortcutActions): void {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTextEntryTarget(event.target)) return;
      const action = shortcutOf(event);
      if (action === null) return;
      event.preventDefault(); // και το ζουμ του browser (Ctrl +/−), όπως στη Figma
      latest.current[action]();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

export function useCaptureSpotViewport(input: CaptureSpotViewportInput): CaptureSpotViewport {
  const zp = useZoomPan({ ...ZOOM_CONFIG, contentKey: input.floorplanId, panGesture: 'auxiliary', animate: false });
  const svgRef = useRef<SVGSVGElement>(null);
  const [measureMode, setMeasureMode] = useState<MeasureMode | null>(null);
  // ⚠️ Το κουτί μετριέται από ref ⇒ ο καλών πρέπει να αποδίδει την επιφάνεια ΣΤΟ ΙΔΙΟ render με το hook (κανένα πρόωρο
  //   `return`): αλλιώς ο παρατηρητής στήνεται πάνω σε `null` και δεν μετρά ποτέ. Content-box: η εικόνα χωρά ΜΕΣΑ στο πλαίσιο.
  const box = useElementSize(zp.containerBox, 1, 'content-box');
  const zoomToSelection = useZoomToSelection(zp, svgRef, input);
  const fitted = fittedSizeOf(box, input.image);

  useViewportShortcuts({
    fit: zp.resetAll, selection: zoomToSelection, zoomIn: zp.zoomIn, zoomOut: zp.zoomOut, focus: input.onToggleFocus,
  });

  // Η ταυτότητα αλλάζει με όψη · κουτί · εικόνα ⇒ η επικάλυψη ξαναζωγραφίζει με τον νέο πίνακα (κανένα δικό της ρολόι).
  // Ο πίνακας διαβάζεται τη στιγμή της κλήσης (getter, ποτέ στιγμιότυπο)· η «αναθεώρηση» μόνο ανακοινώνει ότι άλλαξε.
  const revision = `${zp.zoom}|${zp.panOffset.x}|${zp.panOffset.y}|${box.width}x${box.height}|${input.image?.width ?? 0}`;
  const projection = useCallback((canvas: HTMLCanvasElement): FitTransform | null => {
    const matrix = svgRef.current?.getScreenCTM() ?? null;
    return matrix === null ? null : fitTransformFromScreenMatrix(matrix, canvas.getBoundingClientRect(), canvas);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- η αναθεώρηση ΕΙΝΑΙ το σήμα επανασχεδίασης (βλ. πάνω)
  }, [revision]);

  const consumeEscape = useCallback(() => {
    if (measureMode === null) return false;
    setMeasureMode(null);
    return true;
  }, [measureMode]);

  return { zp, svgRef, fitted, measureMode, setMeasureMode, projection, zoomToSelection, consumeEscape };
}
