/**
 * 🏢 SSoT — η **περιγραφή** ενός layer όπως τη γράφει το AutoCAD (στήλη «Description» του Layer Properties Manager,
 * ορατή και στο DWG TrueView). ADR-955 Δ16.
 *
 * Το DXF δεν έχει group code για περιγραφή layer· το AutoCAD τη γράφει ως XDATA της εγγραφής LAYER:
 *   1001 AcAecLayerStandard
 *   1000 ""              ← θέση 0 (κενό)
 *   1000 "<περιγραφή>"    ← θέση 1
 * Ίδια ανάγνωση με το ezdxf (`Layer.description`: `xdata[1]`, MIT). Κενή τιμή ⇒ `undefined` (μετρημένο: το
 * τοπογραφικό του έργου γράφει το XDATA σε 13 layers, όλα με κενή περιγραφή — «κενό» ≠ «περιγραφή»).
 *
 * Ο ΕΝΑΣ αναγνώστης και για τους δύο parsers (`parseLayerColors` της εισαγωγής · `parseLayerTable`), πάνω στα
 * ζεύγη της ΙΔΙΑΣ διάσχισης (`dxfLayerTableEntries`).
 */

import type { DxfLayerPair } from './dxf-layer-table-walk';

/** Το AppID του AutoCAD που κουβαλά την περιγραφή layer. */
export const AUTOCAD_LAYER_DESCRIPTION_APP = 'AcAecLayerStandard';

/** Η περιγραφή του layer από τα ζεύγη της εγγραφής του — `undefined` όταν λείπει ή είναι κενή. */
export function autocadLayerDescriptionOf(pairs: ReadonlyArray<DxfLayerPair>): string | undefined {
  let inApp = false;
  let stringIndex = 0;
  for (const { code, value } of pairs) {
    if (code === '1001') {
      inApp = value === AUTOCAD_LAYER_DESCRIPTION_APP;
      stringIndex = 0;
      continue;
    }
    if (!inApp || code !== '1000') continue;
    if (stringIndex === 1) {
      const description = value.trim();
      return description.length > 0 ? description : undefined;
    }
    stringIndex += 1;
  }
  return undefined;
}
