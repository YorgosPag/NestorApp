/**
 * @fileoverview 📏 **Η κλίμακα της μέτρησης στον επεξεργαστή θέσεων λήψης** (ADR-897 §3.11).
 *
 * DXF ⇒ αληθινά μέτρα από το παράθυρο πηγής του PNG (canonical mm, ADR-462) — χωρίς βαθμονόμηση. PDF / εικόνα ⇒ άγνωστη
 * κλίμακα ⇒ `null` (η μέτρηση δείχνει pixel). Ποτέ επινοημένα μέτρα.
 */

import { unitsPerMeterOfFrame, type SourceFrame } from '../capture-spot-frame';

// 20 m × 10 m σε canonical mm, αποδοσμένο σε PNG 2000 px ⇒ 10 mm/px ⇒ 100 px/m.
const DXF: SourceFrame = { space: 'dxf-world', minX: -5000, minY: 0, maxX: 15000, maxY: 10000 };
const PDF: SourceFrame = { space: 'pdf-page', minX: 0, minY: 0, maxX: 1, maxY: 1 };

describe('unitsPerMeterOfFrame', () => {
  it('Σ1 — DXF: pixel ανά μέτρο από το πλάτος του παραθύρου', () => {
    expect(unitsPerMeterOfFrame(DXF, 2000)).toBeCloseTo(100);
  });

  it('Σ2 — ανεξάρτητο από το πόσα pixel σερβιρίστηκαν (ίδιο παράθυρο, μισό PNG ⇒ μισά px/m)', () => {
    expect(unitsPerMeterOfFrame(DXF, 1000)).toBeCloseTo(50);
  });

  it('Σ3 — PDF (κλάσματα σελίδας) ⇒ άγνωστη κλίμακα', () => {
    expect(unitsPerMeterOfFrame(PDF, 2000)).toBeNull();
  });

  it('Σ4 — χωρίς παράθυρο (φωτογραφία/εικόνα) ή άκυρο πλάτος ⇒ άγνωστη κλίμακα', () => {
    expect(unitsPerMeterOfFrame(null, 2000)).toBeNull();
    expect(unitsPerMeterOfFrame(DXF, 0)).toBeNull();
    expect(unitsPerMeterOfFrame(DXF, Number.NaN)).toBeNull();
  });
});
