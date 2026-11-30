/**
 * @fileoverview **Από πού έλκονται τα εργαλεία μέτρου του gallery** — ΜΙΑ πηγή οντοτήτων για τη μηχανή έλξεων, όποιο κι αν είναι
 *   το αρχείο: οι οντότητες της σκηνής DXF, ή τα διανύσματα της ανοιχτής σελίδας PDF (ADR-340 · ADR-941).
 * @related ./measure-snap-bridge (`useMeasureSnapFinder`, ο καταναλωτής) · ./floorplan-pdf-page-source (`readSnapGeometry`)
 * @module components/shared/files/media/useFloorplanSnapSource
 *
 * 🔑 Η γέφυρα δεν ξέρει τι αρχείο είναι: ξέρει μόνο «οντότητες». Έτσι DXF και PDF παίρνουν τις ΙΔΙΕΣ έλξεις, με τα ίδια σύμβολα
 *   και την ίδια ανοχή — όπως το «Snap to Content» του Bluebeam / τα «Snap to Paths/Endpoints/Midpoints/Intersections» του Acrobat.
 * 🔑 Η ανάγνωση PDF γίνεται **μία φορά ανά σελίδα** (ο κάτοχος την κρατά) και ποτέ πριν ζωγραφιστεί η βάση: δεν ανταγωνίζεται το
 *   πρώτο καρέ (ADR-340 2026-11-30, πάγωμα κάτοψης).
 */

'use client';

import { useEffect, useState } from 'react';

import type { FloorplanPdfPage } from './floorplan-pdf-page-source';
import type { PdfSnapGeometry } from './floorplan-pdf-snap-geometry';

export interface FloorplanSnapSource {
  /** Οι οντότητες για τη μηχανή έλξεων — `null` = χωρίς έλξεις (εικόνα · σάρωση χωρίς αναγνώριση · αποτυχία ανάγνωσης). */
  readonly entities: readonly unknown[] | null;
  /** Η γεωμετρία της σελίδας PDF όπως διαβάστηκε (κείμενα · μέσο) — `null` για μη-PDF ή όσο διαβάζεται. */
  readonly pdf: PdfSnapGeometry | null;
}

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

export function useFloorplanSnapSource(
  dxfEntities: readonly unknown[] | null | undefined, pdfPage: FloorplanPdfPage | null,
): FloorplanSnapSource {
  const pdf = usePdfSnapGeometry(pdfPage);
  if (dxfEntities?.length) return { entities: dxfEntities, pdf: null };
  return { entities: pdf?.medium === 'vector' ? pdf.entities : null, pdf };
}
