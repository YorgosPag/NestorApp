/**
 * @fileoverview **«Ποιο επίπεδο είναι αυτό;» — επιλογή επιπέδου με κλικ στο σχέδιο** (AutoCAD LAYISO pick · ADR-340).
 *   Ο άνθρωπος πατά «Επιλογή από το σχέδιο», κάνει κλικ σε μια γραμμή, και ο πίνακας πηγαίνει στο επίπεδό της.
 * @related ./measure-snap-bridge (`useNearestEntityPicker` — η ΙΔΙΑ μηχανή και το ΙΔΙΟ διάφραγμα pixel με τις έλξεις) ·
 *   ./floorplan-pdf-snap-geometry (`pdfSnapLayerKeyOf`) · lib/drawing-layers/dxf-scene-layers (`dxfLayerKeyOf`) ·
 *   lib/a11y/escape-layers (Esc ακυρώνει, ΕΝΑ πλαίσιο τη φορά)
 * @module components/shared/files/media/useFloorplanLayerPick
 *
 * 🔑 **Μία ερώτηση «τι είναι κάτω από τον δείκτη;»** στο gallery: η μηχανή έλξεων. Καμία δεύτερη γεωμετρία hit-test.
 * 🔑 **Επιλέγεις ό,τι βλέπεις**: η μηχανή τρέφεται με τις ΟΡΑΤΕΣ οντότητες (`snap.entities`) — ένα κρυφό επίπεδο δεν
 *   «απαντά» κάτω από μια ορατή γραμμή.
 * 🔑 **Μία λήψη ανά ενεργοποίηση** (όπως το pick του AutoCAD): μετά το κλικ η λειτουργία κλείνει, και η απάντηση —
 *   επίπεδο ή «τίποτα εδώ» — δηλώνεται (`result.seq` ξεχωρίζει δύο ίδιες απαντήσεις στη σειρά).
 */

'use client';

import { useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react';

import type { PanOffset } from '@/hooks/useZoomPan';

import { pushEscapeLayer } from '@/lib/a11y/escape-layers';
import { dxfLayerKeyOf } from '@/lib/drawing-layers/dxf-scene-layers';

import { useNearestEntityPicker } from './measure-snap-bridge';
import { pdfSnapLayerKeyOf } from './floorplan-pdf-snap-geometry';
import { computeFitTransform, screenToWorld, type SceneBounds } from './overlay-renderer';
import { canvasEventToScreen } from './useFloorplanOverlayHitTest';
import type { FloorplanDxfSnapScene, FloorplanSnapSource } from './useFloorplanSnapSource';

type Pt = { readonly x: number; readonly y: number };

export interface FloorplanLayerPickResult {
  /** Το επίπεδο της οντότητας κάτω από τον δείκτη — `null` = εκεί δεν υπάρχει ορατό περιεχόμενο επιπέδου. */
  readonly key: string | null;
  readonly seq: number;
}

export interface FloorplanLayerPick {
  readonly active: boolean;
  readonly start: () => void;
  readonly cancel: () => void;
  /** Κλικ στον καμβά του σχεδίου — με το ζουμ/μετατόπιση του ΙΔΙΟΥ καμβά (inline ή πλήρης οθόνη). */
  readonly pickAtCanvas: (event: MouseEvent<HTMLCanvasElement>, zoom: number, panOffset: PanOffset) => void;
  readonly result: FloorplanLayerPickResult | null;
}

export interface FloorplanLayerPickParams {
  readonly kind: 'pdf' | 'dxf' | null;
  readonly snap: FloorplanSnapSource;
  readonly dxfScene: FloorplanDxfSnapScene | null;
  /** Ο κόσμος του σχεδίου όπως τον ζωγραφίζει ο καμβάς (DXF: `currentBounds` · PDF/εικόνα: `rectBoundsToScene`). */
  readonly sceneBounds: SceneBounds | null;
  /** Η απάντηση και στον πίνακα (π.χ. τονισμός του επιπέδου που βρέθηκε). */
  readonly onPicked: (key: string | null) => void;
}

const ESCAPE_LAYER_ID = 'floorplan/layer-pick';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** id οντότητας → κλειδί επιπέδου, για τις οντότητες που ανήκουν σε επίπεδο. */
function entityLayerIndex(
  kind: 'pdf' | 'dxf', entities: readonly unknown[], dxfScene: FloorplanDxfSnapScene | null,
): ReadonlyMap<string, string> {
  const index = new Map<string, string>();
  for (const entity of entities) {
    if (!isRecord(entity) || typeof entity.id !== 'string') continue;
    const key = kind === 'pdf'
      ? pdfSnapLayerKeyOf(typeof entity.layerId === 'string' ? entity.layerId : undefined)
      : dxfScene ? dxfLayerKeyOf(entity, dxfScene.layersById) : null;
    if (key !== null) index.set(entity.id, key);
  }
  return index;
}

export function useFloorplanLayerPick(params: FloorplanLayerPickParams): FloorplanLayerPick {
  const { kind, snap, dxfScene, sceneBounds, onPicked } = params;
  const [active, setActive] = useState(false);
  const [result, setResult] = useState<FloorplanLayerPickResult | null>(null);
  const entities = snap.entities;
  const pickEntity = useNearestEntityPicker(entities, active);
  // Χτίζεται μόνο όταν ζητηθεί: κανείς δεν πληρώνει τον δείκτη χωρίς να πατήσει «Επιλογή από το σχέδιο».
  const index = useMemo(
    () => (active && kind && entities ? entityLayerIndex(kind, entities, dxfScene) : null),
    [active, kind, entities, dxfScene],
  );

  const start = useCallback(() => setActive(true), []);
  const cancel = useCallback(() => setActive(false), []);

  // Άλλο σχέδιο (ή χωρίς έλξεις) ⇒ η επιλογή κλείνει και η παλιά απάντηση δεν ισχύει.
  useEffect(() => { setActive(false); setResult(null); }, [kind, entities]);

  useEffect(() => (active ? pushEscapeLayer({ id: ESCAPE_LAYER_ID, onEscape: () => setActive(false) }) : undefined), [active]);

  const pickAt = useCallback((worldPt: Pt, screenScale: number) => {
    const entityId = pickEntity(worldPt, screenScale);
    const key = entityId !== null ? index?.get(entityId) ?? null : null;
    setActive(false);
    setResult((prev) => ({ key, seq: (prev?.seq ?? 0) + 1 }));
    onPicked(key);
  }, [pickEntity, index, onPicked]);

  // Ο ΙΔΙΟΣ μετασχηματισμός με τον καμβά (`computeFitTransform`) — και η πραγματική κλίμακα για το διάφραγμα pixel.
  const pickAtCanvas = useCallback((event: MouseEvent<HTMLCanvasElement>, zoom: number, panOffset: PanOffset) => {
    if (!sceneBounds) return;
    const canvas = event.currentTarget;
    const { screenX, screenY } = canvasEventToScreen(canvas, event);
    const fit = computeFitTransform(canvas.width, canvas.height, sceneBounds, zoom, panOffset);
    pickAt(screenToWorld(screenX, screenY, sceneBounds, fit), fit.scale);
  }, [sceneBounds, pickAt]);

  return useMemo(
    () => ({ active, start, cancel, pickAtCanvas, result }), [active, start, cancel, pickAtCanvas, result],
  );
}
