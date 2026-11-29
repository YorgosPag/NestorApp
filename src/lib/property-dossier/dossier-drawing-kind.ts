/**
 * @fileoverview **Τι σχέδιο είναι αυτό το αρχείο του φακέλου;** — ο ΕΝΑΣ κριτής (ADR-920 §14.13 Φ3).
 * @module lib/property-dossier/dossier-drawing-kind
 * @related lib/listings/listing-drawing-kind (το λεξιλόγιο) · lib/listings/topographic-drawing-file-record (η είσοδος +
 *   η ταυτότητα του σχεδίου του server) · lib/property-dossier/property-dossier-view (`floorplanTabKind`)
 *
 * 🔑 **Τρία τεκμήρια, κανένα μόνο του αρκετό** (μετρημένο στο audit):
 *   1. **φάκελος γης** — η καρτέλα **είναι** «Τοπογραφικό» από ορισμό (ο ίδιος κριτής που την ονομάζει)· και μέχρι το Φ3 το
 *      κουμπί της φόρμας ανέβαζε με σκοπό `dossier-floorplan` **και** στη γη, άρα ο σκοπός μόνος θα το έλεγε «κάτοψη»
 *   2. **η ταυτότητα του σχεδίου που γέννησε ο server** (`terrain/plot-drawing`) — πεδίο θεματοφυλακής, όχι του browser
 *   3. **ο σκοπός της εισόδου «Τοπογραφικό Διάγραμμα»** — διαβασμένος **από την είσοδο**, ποτέ ωμή συμβολοσειρά
 * Αλλιώς ⇒ κάτοψη: η καρτέλα σε κτίριο προσφέρει κατόψεις/τομές/Η-Μ σχέδια, όλα «Floor Plan» για τον αγοραστή.
 */

import type { ListingDrawingKind } from '@/lib/listings/listing-drawing-kind';
import {
  TOPOGRAPHIC_DRAWING_IDENTITY,
  topographicEntryPoint,
} from '@/lib/listings/topographic-drawing-file-record';
import type { FileRecord } from '@/types/file-record';
import type { PropertyDossier } from '@/types/property-dossier';

import { floorplanTabKind } from './property-dossier-view';

/** 🏆 **Τι σχέδιο είναι** — για αρχείο που η καρτέλα «Κάτοψη/Τοπογραφικό» του φακέλου ήδη διεκδίκησε. */
export function dossierDrawingKindOf(
  dossierType: PropertyDossier['type'],
  file: Pick<FileRecord, 'purpose' | 'publicationIdentity'>,
): ListingDrawingKind {
  if (floorplanTabKind(dossierType) === 'topographic') return 'plot-plan';
  if (file.publicationIdentity === TOPOGRAPHIC_DRAWING_IDENTITY) return 'plot-plan';
  return file.purpose === topographicEntryPoint().purpose ? 'plot-plan' : 'floor-plan';
}
