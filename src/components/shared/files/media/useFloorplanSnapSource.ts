/**
 * @fileoverview **Από πού έλκονται τα εργαλεία μέτρου του gallery** — ΜΙΑ πηγή οντοτήτων για τη μηχανή έλξεων, όποιο κι αν είναι
 *   το αρχείο: οι οντότητες της σκηνής DXF, ή τα διανύσματα της ανοιχτής σελίδας PDF (ADR-340 · ADR-941).
 * @related ./measure-snap-bridge (`useMeasureSnapFinder`, ο καταναλωτής) · ./floorplan-pdf-page-source (`readSnapGeometry`) ·
 *   lib/drawing-layers/* (η ορατότητα επιπέδων)
 * @module components/shared/files/media/useFloorplanSnapSource
 *
 * 🔑 Η γέφυρα δεν ξέρει τι αρχείο είναι: ξέρει μόνο «οντότητες». Έτσι DXF και PDF παίρνουν τις ΙΔΙΕΣ έλξεις, με τα ίδια σύμβολα
 *   και την ίδια ανοχή — όπως το «Snap to Content» του Bluebeam / τα «Snap to Paths/Endpoints/Midpoints/Intersections» του Acrobat.
 * 🔑 Η ανάγνωση PDF γίνεται **μία φορά ανά σελίδα** (ο κάτοχος την κρατά) και ποτέ πριν ζωγραφιστεί η βάση: δεν ανταγωνίζεται το
 *   πρώτο καρέ (ADR-340 2026-11-30, πάγωμα κάτοψης).
 * 🔑 **Ό,τι δεν φαίνεται, δεν έλκεται** — και στους δύο τύπους, με τον ΙΔΙΟ κριτή που κρίνει τον καμβά: PDF ⇒ το
 *   `isContentVisible` της σελίδας (pdf.js, και OCMD) · DXF ⇒ `layerId` σε layer που δεν ζωγραφίζεται. Ο κέρσορας δεν «κολλά»
 *   ποτέ σε γραμμή που ο χρήστης έκρυψε, ούτε η βαθμονόμηση προτείνει αριθμό από κρυφό επίπεδο. Το φίλτρο τρέχει πάνω στην
 *   ΗΔΗ διαβασμένη γεωμετρία — καμία νέα ανάγνωση ανά διακόπτη.
 */

'use client';

import { useEffect, useMemo, useState } from 'react';

import { hiddenLayersSignature, type HiddenLayerKeys } from '@/lib/drawing-layers/drawing-layer-model';
import { dxfDocumentHiddenKeys, dxfLayerKeyOf, type DxfLayeredEntity } from '@/lib/drawing-layers/dxf-scene-layers';
import type { SceneLayer } from '@/subapps/dxf-viewer/types/entities';
import type { PdfVectorText } from '@/subapps/dxf-viewer/pdf-background/services/pdf-vector-content';

import type { FloorplanPdfPage } from './floorplan-pdf-page-source';
import { visiblePdfSnapContent, type PdfSnapGeometry } from './floorplan-pdf-snap-geometry';

/** Οι οντότητες μιας σκηνής DXF με τα layers της (το `layersById` της ΙΔΙΑΣ σκηνής που ζωγραφίζεται). */
export interface FloorplanDxfSnapScene {
  readonly entities: readonly DxfLayeredEntity[];
  readonly layersById: Readonly<Record<string, SceneLayer>>;
}

export interface FloorplanSnapSourceParams {
  readonly dxf: FloorplanDxfSnapScene | null;
  readonly pdfPage: FloorplanPdfPage | null;
  /** Η ορατότητα με την οποία ζωγραφίζει τώρα η σελίδα PDF (`pdfVisibilityRevision`). */
  readonly pdfVisibilityRevision: string;
  /** Τα κρυφά layers του DXF — `null` = όπως τα δηλώνει το σχέδιο. (PDF: η ορατότητα ζει στη σελίδα.) */
  readonly dxfHiddenLayers: HiddenLayerKeys | null;
}

export interface FloorplanSnapSource {
  /** Οι ΟΡΑΤΕΣ οντότητες για τη μηχανή έλξεων — `null` = χωρίς έλξεις (εικόνα · σάρωση χωρίς αναγνώριση · αποτυχία ανάγνωσης). */
  readonly entities: readonly unknown[] | null;
  /** Η γεωμετρία της σελίδας PDF όπως διαβάστηκε, ΟΛΗ (μετρητές · τονισμός επιπέδου) — `null` για μη-PDF ή όσο διαβάζεται. */
  readonly pdf: PdfSnapGeometry | null;
  /** Τα ΟΡΑΤΑ κείμενα της σελίδας PDF — οι υποψήφιες τυπωμένες διαστάσεις της βαθμονόμησης. */
  readonly pdfTexts: readonly PdfVectorText[];
}

const NO_TEXTS: readonly PdfVectorText[] = [];

/** Η γεωμετρία έλξεων της `page`, όταν διαβαστεί· `null` όσο διαβάζεται ή όταν δεν υπάρχει σελίδα. */
function usePdfSnapGeometry(page: FloorplanPdfPage | null): PdfSnapGeometry | null {
  const [held, setHeld] = useState<{ page: FloorplanPdfPage; geometry: PdfSnapGeometry | null } | null>(null);
  useEffect(() => {
    if (!page) return;
    let live = true;
    void page.readSnapGeometry().then((geometry) => { if (live) setHeld({ page, geometry }); });
    return () => { live = false; };
  }, [page]);
  // Ποτέ η γεωμετρία της ΠΡΟΗΓΟΥΜΕΝΗΣ σελίδας πάνω στη νέα (αλλαγή αρχείου πριν τελειώσει η ανάγνωση).
  return held !== null && held.page === page ? held.geometry : null;
}

/** Οι οντότητες DXF σε layers που ζωγραφίζονται. Τίποτα κρυφό ⇒ ο ΙΔΙΟΣ πίνακας (η μηχανή δεν ξαναχτίζεται). */
function visibleDxfEntities(dxf: FloorplanDxfSnapScene, hidden: HiddenLayerKeys | null): readonly unknown[] {
  const effective = hidden ?? dxfDocumentHiddenKeys(dxf.layersById);
  if (effective.size === 0) return dxf.entities;
  const visible = dxf.entities.filter((entity) => {
    const key = dxfLayerKeyOf(entity, dxf.layersById);
    return key === null || !effective.has(key);
  });
  return visible.length === dxf.entities.length ? dxf.entities : visible;
}

export function useFloorplanSnapSource(params: FloorplanSnapSourceParams): FloorplanSnapSource {
  const { dxf, pdfPage, pdfVisibilityRevision, dxfHiddenLayers } = params;
  const pdf = usePdfSnapGeometry(pdfPage);
  const dxfSignature = dxfHiddenLayers === null ? null : hiddenLayersSignature(dxfHiddenLayers);
  const dxfEntities = useMemo(
    () => (dxf?.entities.length ? visibleDxfEntities(dxf, dxfHiddenLayers) : null),
    // Η υπογραφή αντί για την ταυτότητα του `Set`: ίδιο περιεχόμενο ⇒ ίδιες οντότητες.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dxf, dxfSignature],
  );
  const pdfVisible = useMemo(
    () => (pdf?.medium === 'vector' && pdfPage ? visiblePdfSnapContent(pdf, pdfPage.isContentVisible) : null),
    // Το `pdfVisibilityRevision` είναι η αλλαγή που κρίνει το `isContentVisible` (το config της σελίδας).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pdf, pdfPage, pdfVisibilityRevision],
  );
  return useMemo(() => {
    if (dxfEntities) return { entities: dxfEntities, pdf: null, pdfTexts: NO_TEXTS };
    return { entities: pdfVisible?.entities ?? null, pdf, pdfTexts: pdfVisible?.texts ?? NO_TEXTS };
  }, [dxfEntities, pdf, pdfVisible]);
}
