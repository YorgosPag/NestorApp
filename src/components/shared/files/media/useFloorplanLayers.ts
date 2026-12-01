/**
 * @fileoverview **Τα επίπεδα του σχεδίου που προβάλλεται στο gallery — ΕΝΑΣ κάτοχος, PDF (OCG) και DXF** (ADR-340 · ADR-941).
 *   Από εδώ παίρνουν την ίδια απάντηση στο «τι φαίνεται;» ο καμβάς, οι έλξεις, η βαθμονόμηση, ο τονισμός και ο πίνακας.
 * @related lib/drawing-layers/* (μοντέλο · προσαρμογείς · ταύτιση) · hooks/drawing-layers/useDrawingLayerViews (μνήμη ανά
 *   χρήστη+αρχείο) · ./useFloorplanSnapSource (έλξεις κατά ορατότητα) · ./floorplan-layer-highlight (τονισμός) ·
 *   ./useFloorplanLayerPick (επιλογή από τον καμβά) · ./FloorplanLayersPanel (η οθόνη)
 * @module components/shared/files/media/useFloorplanLayers
 *
 * 🔑 **Η αλήθεια είναι το `views.current`** (κρυφά επίπεδα ως id+όνομα, ή `null` = η κατάσταση του εγγράφου). Τα κλειδιά
 *   του πίνακα ΠΑΡΑΓΟΝΤΑΙ από αυτό με τον ΕΝΑ κανόνα ταύτισης (`resolveHiddenLayerRefs`) — καμία δεύτερη κατάσταση.
 * 🔑 **Ίδια με το έγγραφο ⇒ τίποτα δεν γράφεται** (`current: null`): ένα αρχείο που αντικαθίσταται με νέα προεπιλογή
 *   ακολουθεί τη νέα του προεπιλογή, αντί να «παγώσει» την παλιά.
 * 🔑 **Η ενεργή όψη δεν αποθηκεύεται, προκύπτει**: είναι η όψη που, ταυτισμένη στο τρέχον σχέδιο, δίνει ΑΚΡΙΒΩΣ τα ίδια κρυφά.
 */

'use client';

import { useCallback, useMemo, useState } from 'react';

import type { DxfSceneData } from '@/types/file-record';
import type { DrawingLayerViewsApi } from '@/hooks/drawing-layers/useDrawingLayerViews';
import type { DrawingLayerView } from '@/lib/drawing-layers/drawing-layer-views-model';
import { layerRefsSignature } from '@/lib/drawing-layers/drawing-layer-views-model';
import {
  NO_HIDDEN_LAYERS, leafKeysOf, sameHiddenLayers, type DrawingLayerNode, type HiddenLayerKeys,
} from '@/lib/drawing-layers/drawing-layer-model';
import { hiddenLayerRefs, resolveHiddenLayerRefs } from '@/lib/drawing-layers/layer-visibility-state';
import { dxfDocumentHiddenKeys, dxfLayerEntityCounts, dxfLayerTree } from '@/lib/drawing-layers/dxf-scene-layers';
import { withContentCounts } from '@/lib/drawing-layers/pdf-optional-content-layers';

import { getFloorplanDxfScene, getFloorplanSceneModel } from './floorplan-scene-render';
import type { FloorplanPdfPage } from './floorplan-pdf-page-source';
import { pdfLayerOutline, type PdfSnapGeometry } from './floorplan-pdf-snap-geometry';
import type { FloorplanLayerHighlight } from './floorplan-layer-highlight';
import type { SceneBounds } from './overlay-renderer';
import { useFloorplanSnapSource, type FloorplanDxfSnapScene, type FloorplanSnapSource } from './useFloorplanSnapSource';
import { useFloorplanLayerPick, type FloorplanLayerPick } from './useFloorplanLayerPick';

export type FloorplanLayerSourceKind = 'pdf' | 'dxf';

export interface FloorplanLayersParams {
  readonly kind: FloorplanLayerSourceKind | null;
  readonly views: DrawingLayerViewsApi;
  readonly loadedScene: DxfSceneData | null;
  readonly pdfPage: FloorplanPdfPage | null;
  readonly pdfVisibilityRevision: string;
  /** Ο κόσμος του σχεδίου όπως τον ζωγραφίζει ο καμβάς — για το «ποιο επίπεδο;» με κλικ. */
  readonly sceneBounds: SceneBounds | null;
}

/** Ό,τι χρειάζεται ο πίνακας «Επίπεδα» — `null` όταν το σχέδιο δεν έχει κανένα επίπεδο (τότε δεν εμφανίζεται κουμπί). */
export interface FloorplanLayersPanelModel {
  readonly kind: FloorplanLayerSourceKind;
  readonly tree: readonly DrawingLayerNode[];
  readonly hidden: HiddenLayerKeys;
  readonly leafCount: number;
  /** Τα κρυφά ταυτίζονται με του ίδιου του εγγράφου ⇒ η «Επαναφορά» δεν έχει τι να κάνει. */
  readonly atDocumentState: boolean;
  /** Ονόματα επιπέδων της αποθηκευμένης επιλογής που δεν υπάρχουν πια στο αρχείο — δηλώνονται, δεν μαντεύονται. */
  readonly unmatched: readonly string[];
  /** Συνδεδεμένος ⇒ οι επιλογές τον ακολουθούν σε κάθε συσκευή· αλλιώς μόνο για αυτή τη συνεδρία. */
  readonly persistent: boolean;
  readonly views: readonly DrawingLayerView[];
  readonly activeViewId: string | null;
  readonly setHidden: (next: HiddenLayerKeys) => void;
  readonly resetToDocument: () => void;
  readonly applyView: (id: string) => void;
  readonly saveView: (name: string) => string | null;
  readonly renameView: (id: string, name: string) => void;
  readonly deleteView: (id: string) => void;
  readonly hoveredKey: string | null;
  readonly setHoveredKey: (key: string | null) => void;
  readonly pick: FloorplanLayerPick;
}

export interface FloorplanLayersResult {
  /** Οι ΟΡΑΤΕΣ οντότητες για τις έλξεις + τα ΟΡΑΤΑ κείμενα PDF για τη βαθμονόμηση. */
  readonly snap: FloorplanSnapSource;
  /** Τα κρυφά layers του DXF για τον καμβά — `null` = όπως τα δηλώνει το σχέδιο. (PDF: τα εφαρμόζει η σελίδα.) */
  readonly dxfHidden: HiddenLayerKeys | null;
  readonly highlight: FloorplanLayerHighlight | null;
  readonly panel: FloorplanLayersPanelModel | null;
}

interface LayerSource {
  readonly tree: readonly DrawingLayerNode[];
  readonly documentHidden: HiddenLayerKeys;
}

const NO_LAYERS: LayerSource = { tree: [], documentHidden: NO_HIDDEN_LAYERS };

/** Το δέντρο DXF από τη ΜΕΤΑΤΡΕΠΜΕΝΗ σκηνή — ό,τι μετράει είναι ό,τι ζωγραφίζεται (blocks ήδη αναπτυγμένα). */
function dxfLayerSource(data: DxfSceneData): LayerSource {
  const scene = getFloorplanDxfScene(data);
  const layersById = scene.layersById ?? {};
  return {
    tree: dxfLayerTree(layersById, dxfLayerEntityCounts(scene.entities, layersById)),
    documentHidden: dxfDocumentHiddenKeys(layersById),
  };
}

/** Το δέντρο PDF (`/Order`) με τον αριθμό σημαδιών ανά επίπεδο, όταν διαβαστεί η σελίδα. */
function pdfLayerSource(page: FloorplanPdfPage, geometry: PdfSnapGeometry | null): LayerSource {
  if (!page.layers) return NO_LAYERS;
  const tree = geometry ? withContentCounts(page.layers.tree, geometry.layerMarks) : page.layers.tree;
  return { tree, documentHidden: page.layers.documentHidden };
}

/** Τα κρυφά κλειδιά που ισχύουν τώρα + ό,τι της αποθηκευμένης επιλογής δεν βρέθηκε. */
function useResolvedHidden(source: LayerSource, current: DrawingLayerViewsApi['current']) {
  const signature = layerRefsSignature(current);
  return useMemo(
    () => (current === null
      ? { hidden: source.documentHidden, unmatched: [] as readonly string[] }
      : resolveHiddenLayerRefs(source.tree, current)),
    // Η υπογραφή αντί για την ταυτότητα του πίνακα: ίδια επίπεδα ⇒ ίδιο σύνολο (σταθερή ταυτότητα για καμβά/έλξεις).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source, signature],
  );
}

/** Τα φύλλα κάτω από το κλειδί του δέντρου (ομάδα ⇒ όλα της), ή κενό όταν το κλειδί δεν υπάρχει. */
function leavesUnder(tree: readonly DrawingLayerNode[], key: string): ReadonlySet<string> {
  const find = (nodes: readonly DrawingLayerNode[]): DrawingLayerNode | null => {
    for (const node of nodes) {
      if (node.key === key) return node;
      const inner = find(node.children);
      if (inner) return inner;
    }
    return null;
  };
  const node = find(tree);
  return new Set(node ? leafKeysOf([node]) : []);
}

function useLayerHighlight(
  kind: FloorplanLayerSourceKind | null, tree: readonly DrawingLayerNode[], hoveredKey: string | null,
  pdf: PdfSnapGeometry | null,
): FloorplanLayerHighlight | null {
  return useMemo(() => {
    if (hoveredKey === null || kind === null) return null;
    const keys = leavesUnder(tree, hoveredKey);
    if (keys.size === 0) return null;
    if (kind === 'dxf') return { kind: 'scene', keys };
    return pdf?.medium === 'vector' ? { kind: 'outline', paths: pdfLayerOutline(pdf, keys) } : null;
  }, [kind, tree, hoveredKey, pdf]);
}

/** Οι πράξεις του πίνακα πάνω στη μνήμη (`views`) — ίδια με το έγγραφο ⇒ `null`, ποτέ αντίγραφό του. */
function usePanelActions(views: DrawingLayerViewsApi, source: LayerSource, hidden: HiddenLayerKeys) {
  const { setCurrent, saveView, renameView, deleteView } = views;
  const setHidden = useCallback((next: HiddenLayerKeys) => {
    setCurrent(sameHiddenLayers(next, source.documentHidden) ? null : hiddenLayerRefs(source.tree, next));
  }, [setCurrent, source]);
  const resetToDocument = useCallback(() => setCurrent(null), [setCurrent]);
  const applyView = useCallback((id: string) => {
    const view = views.views.find((candidate) => candidate.id === id);
    if (!view) return;
    const resolved = resolveHiddenLayerRefs(source.tree, view.hidden).hidden;
    setCurrent(sameHiddenLayers(resolved, source.documentHidden) ? null : view.hidden);
  }, [views.views, setCurrent, source]);
  const save = useCallback(
    (name: string) => saveView(name, hiddenLayerRefs(source.tree, hidden)), [saveView, source.tree, hidden],
  );
  return useMemo(
    () => ({ setHidden, resetToDocument, applyView, saveView: save, renameView, deleteView }),
    [setHidden, resetToDocument, applyView, save, renameView, deleteView],
  );
}

function activeViewOf(
  views: readonly DrawingLayerView[], tree: readonly DrawingLayerNode[], hidden: HiddenLayerKeys,
): string | null {
  return views.find((view) => sameHiddenLayers(resolveHiddenLayerRefs(tree, view.hidden).hidden, hidden))?.id ?? null;
}

export function useFloorplanLayers(params: FloorplanLayersParams): FloorplanLayersResult {
  const { kind, views, loadedScene, pdfPage, pdfVisibilityRevision, sceneBounds } = params;
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const dxfScene = useMemo<FloorplanDxfSnapScene | null>(
    () => (kind === 'dxf' && loadedScene?.entities?.length
      // ADR-955 — οι ΔΕΜΕΝΕΣ οντότητες (κάθε μία με `layerId` υπαρκτού layer), όχι οι ωμές: αυτές που ρωτά και ο καμβάς.
      ? { entities: getFloorplanSceneModel(loadedScene).entities, layersById: getFloorplanDxfScene(loadedScene).layersById ?? {} }
      : null),
    [kind, loadedScene],
  );
  const dxfSource = useMemo(() => (dxfScene && loadedScene ? dxfLayerSource(loadedScene) : null), [dxfScene, loadedScene]);
  // Πρώτα οι έλξεις DXF χρειάζονται τα κρυφά, που χρειάζονται το δέντρο — το δέντρο DXF δεν εξαρτάται από τις έλξεις.
  const dxfResolved = useResolvedHidden(dxfSource ?? NO_LAYERS, views.current);
  const dxfHidden = kind === 'dxf' && views.current !== null ? dxfResolved.hidden : null;
  const snap = useFloorplanSnapSource({
    dxf: dxfScene, pdfPage: kind === 'pdf' ? pdfPage : null, pdfVisibilityRevision, dxfHiddenLayers: dxfHidden,
  });
  const pdfSource = useMemo(
    () => (kind === 'pdf' && pdfPage ? pdfLayerSource(pdfPage, snap.pdf) : null), [kind, pdfPage, snap.pdf],
  );
  const source = (kind === 'dxf' ? dxfSource : pdfSource) ?? NO_LAYERS;
  const pdfResolved = useResolvedHidden(pdfSource ?? NO_LAYERS, views.current);
  const { hidden, unmatched } = kind === 'dxf' ? dxfResolved : pdfResolved;
  const actions = usePanelActions(views, source, hidden);
  const pick = useFloorplanLayerPick({ kind, snap, dxfScene, sceneBounds, onPicked: setHoveredKey });
  const highlight = useLayerHighlight(kind, source.tree, hoveredKey, snap.pdf);

  const panel = useMemo<FloorplanLayersPanelModel | null>(() => (kind === null || source.tree.length === 0 ? null : {
    kind, tree: source.tree, hidden, leafCount: leafKeysOf(source.tree).length,
    atDocumentState: sameHiddenLayers(hidden, source.documentHidden), unmatched,
    persistent: views.persistent, views: views.views, activeViewId: activeViewOf(views.views, source.tree, hidden),
    ...actions, hoveredKey, setHoveredKey, pick,
  }), [kind, source, hidden, unmatched, views.persistent, views.views, actions, hoveredKey, pick]);

  return { snap, dxfHidden, highlight, panel };
}
