/**
 * Thin bridge: endpoint + midpoint + intersection + nearest snap for the MeasureToolOverlay.
 *
 * Creates a DEDICATED ProSnapEngineV2 instance (NOT the global singleton)
 * with ENDPOINT + MIDPOINT + INTERSECTION + NEAREST enabled (AutoCAD OSNAP «Άκρο» · «Μέσο» · «Τομή» · «Πλησιέστερο»).
 * Fed by `useFloorplanSnapSource` — the DXF scene's entities OR the open PDF
 * page's vector paths (ADR-340 · ADR-941), so both get the SAME snaps. Works
 * standalone without the DXF viewer's CanvasSection / useGlobalSnapSceneSync
 * lifecycle.
 *
 * Bundle isolation: this file owns the dxf-viewer import boundary so
 * MeasureToolOverlay.tsx stays fully decoupled from the DXF subapp (the
 * overlay imports ONLY the `MeasureSnapPoint` TYPE from here — erased at
 * compile time, zero runtime coupling).
 *
 * @module components/shared/files/media/measure-snap-bridge
 */

'use client';

import { useRef, useEffect, useCallback } from 'react';
import { ProSnapEngineV2 } from '@/subapps/dxf-viewer/snapping/ProSnapEngineV2';
import { ExtendedSnapType } from '@/subapps/dxf-viewer/snapping/extended-types';
import type { Entity } from '@/subapps/dxf-viewer/snapping/extended-types';
import { createModuleLogger } from '@/lib/telemetry';

const logger = createModuleLogger('measure-snap-bridge');

type Pt = { x: number; y: number };

/**
 * Result of a measure-tool snap: the snapped world coordinate PLUS the snap
 * kind (`ProSnapResult.activeMode`, e.g. `'endpoint'` | `'midpoint'`) so the
 * overlay can draw the correct AutoCAD OSNAP glyph (□ endpoint / △ midpoint).
 */
export interface MeasureSnapPoint {
  point: Pt;
  type: string;
}

/**
 * Returns a stable snap-finder function `(worldPt, screenScale) => MeasureSnapPoint | null`.
 * Initializes (or tears down) a local engine whenever `entities` changes.
 * Returns null immediately when there is nothing to snap to (`entities` empty/null).
 *
 * `screenScale` MUST be the REAL world→screen scale (`FitTransform.scale` =
 * baseScale × zoom), NOT the bare zoom. The engine measures snap tolerance in screen
 * pixels via this factor; feeding only `zoom` ignores the fit's `baseScale`, so the
 * 10px aperture collapses to a near-zero world radius and NOTHING ever snaps.
 */
export function useMeasureSnapFinder(
  entities: readonly unknown[] | null | undefined,
): (worldPt: Pt, screenScale: number) => MeasureSnapPoint | null {
  const engineRef = useRef<ProSnapEngineV2 | null>(null);
  // Ένα warn ανά αρχικοποίηση: ο finder τρέχει σε κάθε κίνηση ποντικιού — χωρίς φράγμα, ένα σφάλμα = πλημμύρα logs.
  const failureLoggedRef = useRef(false);

  useEffect(() => {
    if (!entities?.length) {
      engineRef.current = null;
      return;
    }
    const engine = new ProSnapEngineV2({
      enabled: true,
      // Acrobat «Snap to Endpoints / Midpoints / Intersections / Paths» ≡ AutoCAD Άκρο · Μέσο · Τομή · Πλησιέστερο.
      // Ανοχή: η ΜΙΑ προεπιλογή της μηχανής (`DEFAULT_PRO_SNAP_SETTINGS.perModePxTolerance`, AutoCAD APERTURE) — δουλεύει
      // ΜΟΝΟ επειδή ο finder δίνει την ΠΡΑΓΜΑΤΙΚΗ κλίμακα κόσμος→οθόνη (baseScale × zoom), όχι σκέτο zoom.
      // ⚠️ ΟΧΙ PERPENDICULAR: η μηχανή του δίνει πόδι καθέτου από τον ΚΕΡΣΟΡΑ (όχι από το προηγούμενο σημείο) και σαρώνει
      // όλη τη σκηνή σε κάθε κίνηση (ADR-728 §Φ2.3) — σε PDF 5.530 διαδρομών.
      enabledTypes: new Set([
        ExtendedSnapType.ENDPOINT, ExtendedSnapType.MIDPOINT, ExtendedSnapType.INTERSECTION, ExtendedSnapType.NEAREST,
      ]),
    });
    const started = performance.now();
    engine.initialize(entities as Entity[]);
    logger.info('Snap engine initialized', { entities: entities.length, ms: Math.round(performance.now() - started) });
    engineRef.current = engine;
    failureLoggedRef.current = false;
    return () => { engineRef.current = null; };
  }, [entities]);

  // Stable ref: no deps — always reads latest engine + scale from args
  return useCallback((worldPt: Pt, screenScale: number): MeasureSnapPoint | null => {
    const engine = engineRef.current;
    if (!engine || !(screenScale > 0)) return null;
    try {
      // Real world→screen scale so the px aperture maps to true on-screen pixels.
      engine.setViewport({
        scale: screenScale,
        worldPerPixelAt: () => 1 / screenScale,
        worldToScreen: (p: Pt) => ({ x: p.x * screenScale, y: p.y * screenScale }),
      });
      const result = engine.findSnapPoint(worldPt);
      if (!result.found) return null;
      return { point: result.snappedPoint, type: result.activeMode ?? ExtendedSnapType.ENDPOINT };
    } catch (error) {
      // Η έλξη είναι βοήθημα: σφάλμα ⇒ «χωρίς έλξη», ποτέ σπασμένο εργαλείο. Αλλά ΟΧΙ σιωπηλά (2026-11-30: ένα σιωπηλό
      // `catch` έκανε αδιάγνωστη την απουσία σημαδιών — η υπόθεση «σφάλμα» δεν μπορούσε ούτε να επιβεβαιωθεί ούτε να αποκλειστεί).
      if (!failureLoggedRef.current) {
        failureLoggedRef.current = true;
        logger.warn('Snap finder failed — snapping disabled for this point', { error: String(error), worldPt });
      }
      return null;
    }
  }, []);
}
