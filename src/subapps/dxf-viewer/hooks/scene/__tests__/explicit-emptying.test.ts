/**
 * ADR-714 §2.8 — «ρητό άδειασμα»: καθαρή απόφαση της μετάβασης previous → next.
 *
 * Καρφώνει και τις δύο κατευθύνσεις: το άδειασμα του χρήστη ΑΝΑΓΝΩΡΙΖΕΤΑΙ, ενώ τα
 * αποτυπώματα των περιστατικών 2026-06-08 (load) και 2026-07-26 / Ρίζα 5 (σκηνή που δεν
 * είχε ποτέ DXF στη μνήμη) ΔΕΝ αναγνωρίζονται ως άδειασμα.
 */

import { isExplicitDxfEmptying, nextExplicitEmptying } from '../explicit-emptying';
import type { SceneModel } from '../../../types/scene';
import { TOPO_MINOR_LAYER_NAME, TOPO_SURFACE_LAYER_NAME } from '../../../systems/topography/contour-config';

type SceneEntity = SceneModel['entities'][number];
const entity = (id: string, type: string): SceneEntity =>
  ({ id, type, layerId: 'lyr_1', visible: true }) as unknown as SceneEntity;
const scene = (...entities: SceneEntity[]): SceneModel =>
  ({ entities, layersById: {}, units: 'mm' }) as unknown as SceneModel;

const withLines = scene(entity('l1', 'line'), entity('p1', 'polyline'));
const empty = scene();
const columnOnly = scene(entity('c1', 'column'));

describe('isExplicitDxfEmptying', () => {
  it('Delete / Ctrl+Z της τελευταίας γεωμετρίας ⇒ ρητό άδειασμα', () => {
    expect(isExplicitDxfEmptying(withLines, empty, 'local-edit')).toBe(true);
  });

  it('γεωμετρία ⇒ μόνο BIM με ενέργεια χρήστη ⇒ ρητό άδειασμα', () => {
    expect(isExplicitDxfEmptying(scene(entity('l1', 'line'), entity('c1', 'column')), columnOnly, 'local-edit')).toBe(true);
  });

  it.each(['load', 'remote-echo', 'system-reconcile'] as const)(
    '%s που αδειάζει ⇒ ΟΧΙ άδειασμα χρήστη (περιστατικό 2026-06-08)',
    (origin) => {
      expect(isExplicitDxfEmptying(withLines, empty, origin)).toBe(false);
    },
  );

  it('Ρίζα 5: σκηνή που δεν είχε DXF στη μνήμη ⇒ ΟΧΙ άδειασμα (ο isDxfWipe μένει ενεργός)', () => {
    expect(isExplicitDxfEmptying(columnOnly, scene(entity('c1', 'column'), entity('c2', 'column')), 'local-edit')).toBe(false);
    expect(isExplicitDxfEmptying(columnOnly, empty, 'local-edit')).toBe(false);
  });

  it('χωρίς προηγούμενη σκηνή ⇒ ΟΧΙ άδειασμα', () => {
    expect(isExplicitDxfEmptying(null, empty, 'local-edit')).toBe(false);
  });

  it('μερική διαγραφή (μένει γεωμετρία) ⇒ ΟΧΙ άδειασμα', () => {
    expect(isExplicitDxfEmptying(withLines, scene(entity('l1', 'line')), 'local-edit')).toBe(false);
  });
});

describe('nextExplicitEmptying — η πρόθεση επιβιώνει μέχρι να ξαναεμφανιστεί γεωμετρία ή φόρτωση', () => {
  it('άδειασμα και μετά κολόνα μέσα στο debounce ⇒ η πρόθεση μένει', () => {
    const latched = nextExplicitEmptying(false, withLines, empty, 'local-edit');
    expect(latched).toBe(true);
    expect(nextExplicitEmptying(latched, empty, columnOnly, 'local-edit')).toBe(true);
  });

  it('η γεωμετρία ξαναεμφανίζεται ⇒ η πρόθεση σβήνει', () => {
    expect(nextExplicitEmptying(true, empty, withLines, 'local-edit')).toBe(false);
  });

  it('νέα φόρτωση ⇒ η πρόθεση σβήνει, ακόμη κι αν η φορτωμένη σκηνή είναι άδεια', () => {
    expect(nextExplicitEmptying(true, empty, empty, 'load')).toBe(false);
  });

  it('remote-echo χωρίς γεωμετρία ΔΕΝ γεννά πρόθεση, αλλά δεν σβήνει την υπάρχουσα', () => {
    expect(nextExplicitEmptying(false, withLines, empty, 'remote-echo')).toBe(false);
    expect(nextExplicitEmptying(true, empty, columnOnly, 'remote-echo')).toBe(true);
  });
});

describe('ADR-650 §M10g — οι ισοϋψείς ΔΕΝ είναι σχέδιο', () => {
  const TOPO_LAYERS = {
    lyr_minor: { id: 'lyr_minor', name: TOPO_MINOR_LAYER_NAME, color: '#B5651D', visible: true, locked: false },
    lyr_surface: { id: 'lyr_surface', name: TOPO_SURFACE_LAYER_NAME, color: '#556B2F', visible: true, locked: false },
    lyr_1: { id: 'lyr_1', name: 'WALLS', color: '#000000', visible: true, locked: false },
  };
  const onLayer = (id: string, type: string, layerId: string): SceneEntity =>
    ({ id, type, layerId, visible: true }) as unknown as SceneEntity;
  const topoScene = (...entities: SceneEntity[]): SceneModel =>
    ({ entities, layersById: TOPO_LAYERS, units: 'mm' }) as unknown as SceneModel;
  const contour = onLayer('c-minor', 'lwpolyline', 'lyr_minor');
  const surface = onLayer('topo-surface-existing', 'topo-surface', 'lyr_surface');

  it('διαγραφή όλης της κάτοψης ενώ οι ισοϋψείς μένουν στην οθόνη ⇒ ρητό άδειασμα', () => {
    const before = topoScene(onLayer('l1', 'line', 'lyr_1'), contour, surface);
    const after = topoScene(contour, surface);
    expect(isExplicitDxfEmptying(before, after, 'local-edit')).toBe(true);
  });

  it('σκηνή που είχε ΜΟΝΟ ισοϋψείς δεν είχε σχέδιο ⇒ ΟΧΙ άδειασμα (ο isDxfWipe μένει ενεργός)', () => {
    expect(isExplicitDxfEmptying(topoScene(contour, surface), topoScene(surface), 'local-edit')).toBe(false);
  });

  it('η πρόθεση επιβιώνει όσο μένουν μόνο ισοϋψείς, και σβήνει όταν ξαναμπεί σχέδιο', () => {
    const before = topoScene(onLayer('l1', 'line', 'lyr_1'), contour);
    const latched = nextExplicitEmptying(false, before, topoScene(contour), 'local-edit');
    expect(latched).toBe(true);
    expect(nextExplicitEmptying(latched, topoScene(contour), topoScene(contour, surface), 'system-reconcile')).toBe(true);
    expect(nextExplicitEmptying(latched, topoScene(contour), before, 'local-edit')).toBe(false);
  });
});
