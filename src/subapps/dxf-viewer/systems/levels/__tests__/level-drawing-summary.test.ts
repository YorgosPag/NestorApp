/**
 * ADR-462 §6 — «πόσο σχέδιο έχει αυτό το επίπεδο;» από ΜΙΑ απόφαση (`resolveLevelDrawingSummary`).
 *
 * Καρφώνει το πρότυπο Google Drive / Figma: ζωντανό πλήθος για ό,τι είναι ανοιχτό, μεταδεδομένα του
 * server για ό,τι δεν είναι, skeleton όσο δεν ξέρουμε — και ΠΟΤΕ «κενό» για επίπεδο με αρχείο πριν
 * το πει ο server (το περιστατικό: κάθε αφόρτωτο επίπεδο έλεγε «Κενό επίπεδο» ενώ είχε σχέδιο).
 */

import {
  resolveLevelDrawingSummary,
  type LevelDrawingSummaryInput,
  type LevelFileMetadata,
} from '../level-drawing-summary';
import { TOPO_MINOR_LAYER_NAME, TOPO_SURFACE_LAYER_NAME } from '../../topography/contour-config';
import type { SceneModel } from '../../../types/scene';

type SceneEntity = SceneModel['entities'][number];

const LAYERS = {
  lyr_1: { id: 'lyr_1', name: 'WALLS', color: '#000000', visible: true, locked: false },
  lyr_minor: { id: 'lyr_minor', name: TOPO_MINOR_LAYER_NAME, color: '#B5651D', visible: true, locked: false },
  lyr_surface: { id: 'lyr_surface', name: TOPO_SURFACE_LAYER_NAME, color: '#556B2F', visible: true, locked: false },
};
const onLayer = (id: string, type: string, layerId = 'lyr_1'): SceneEntity =>
  ({ id, type, layerId, visible: true }) as unknown as SceneEntity;
const sceneOf = (...entities: SceneEntity[]): SceneModel =>
  ({ entities, layersById: LAYERS, units: 'mm' }) as unknown as SceneModel;

const drawing = sceneOf(onLayer('l1', 'line'), onLayer('l2', 'line'), onLayer('a1', 'arc'));
const onlyDerived = sceneOf(
  onLayer('c1', 'lwpolyline', 'lyr_minor'),
  onLayer('topo-surface-existing', 'topo-surface', 'lyr_surface'),
);
const READY = (entityCount: number | null): LevelFileMetadata => ({ status: 'ready', entityCount });

const input = (overrides: Partial<LevelDrawingSummaryInput> = {}): LevelDrawingSummaryInput => ({
  scene: null,
  sceneLoading: false,
  hasFile: true,
  file: READY(15),
  ...overrides,
});

describe('resolveLevelDrawingSummary — ζωντανό σχέδιο', () => {
  it('φορτωμένη σκηνή ⇒ το ΖΩΝΤΑΝΟ πλήθος, όχι του server', () => {
    expect(resolveLevelDrawingSummary(input({ scene: drawing, file: READY(57) })))
      .toEqual({ kind: 'count', count: 3, source: 'live' });
  });

  it('τα παράγωγα τοπογραφίας ΔΕΝ μετρούν ως στοιχεία σχεδίου (ADR-650 §M10g)', () => {
    const mixed = sceneOf(...drawing.entities, ...onlyDerived.entities);
    expect(resolveLevelDrawingSummary(input({ scene: mixed }))).toEqual({ kind: 'count', count: 3, source: 'live' });
  });

  it('ενεργό επίπεδο που ΦΟΡΤΩΝΕΙ ⇒ η μνήμη δεν είναι αλήθεια ακόμη: αποφασίζει ο server', () => {
    expect(resolveLevelDrawingSummary(input({ scene: drawing, sceneLoading: true, file: READY(57) })))
      .toEqual({ kind: 'count', count: 57, source: 'stored' });
  });

  it('ζωντανό 0 σε επίπεδο με αρχείο ΔΕΝ αποδεικνύει κενό — αποφασίζει ο server', () => {
    expect(resolveLevelDrawingSummary(input({ scene: sceneOf(), file: READY(15) })))
      .toEqual({ kind: 'count', count: 15, source: 'stored' });
    expect(resolveLevelDrawingSummary(input({ scene: onlyDerived, file: READY(15) })))
      .toEqual({ kind: 'count', count: 15, source: 'stored' });
  });
});

describe('resolveLevelDrawingSummary — μεταδεδομένα server (επίπεδο με αρχείο)', () => {
  it('pending ⇒ skeleton, ΠΟΤΕ «κενό» πριν απαντήσει ο server', () => {
    expect(resolveLevelDrawingSummary(input({ file: { status: 'pending' } }))).toEqual({ kind: 'loading' });
  });

  it('ready με πλήθος > 0 ⇒ αποθηκευμένο πλήθος', () => {
    expect(resolveLevelDrawingSummary(input({ file: READY(15) })))
      .toEqual({ kind: 'count', count: 15, source: 'stored' });
  });

  it('ready με 0 ⇒ κενό (ο server το είπε)', () => {
    expect(resolveLevelDrawingSummary(input({ file: READY(0) }))).toEqual({ kind: 'empty' });
  });

  it('ready χωρίς sceneStats ⇒ «συνδεδεμένο σχέδιο» — ξέρουμε ότι υπάρχει, όχι πόσο', () => {
    expect(resolveLevelDrawingSummary(input({ file: READY(null) }))).toEqual({ kind: 'linked' });
  });

  it('σφάλμα ανάγνωσης ⇒ «συνδεδεμένο», ΟΧΙ κενό (δεν ξέρουμε)', () => {
    expect(resolveLevelDrawingSummary(input({ file: { status: 'error' } }))).toEqual({ kind: 'linked' });
  });

  it.each(['missing', 'retired'] as const)('%s ⇒ κενό, ίδια κρίση με τον loader', (status) => {
    expect(resolveLevelDrawingSummary(input({ file: { status } }))).toEqual({ kind: 'empty' });
  });
});

describe('resolveLevelDrawingSummary — επίπεδο χωρίς αρχείο', () => {
  it('καμία σκηνή ⇒ κενό', () => {
    expect(resolveLevelDrawingSummary(input({ hasFile: false }))).toEqual({ kind: 'empty' });
  });

  it('το `file` αγνοείται όταν δεν υπάρχει αρχείο (ορφανά μεταδεδομένα δεν γεννούν αριθμό)', () => {
    expect(resolveLevelDrawingSummary(input({ hasFile: false, file: READY(99) }))).toEqual({ kind: 'empty' });
  });

  it('ενεργό που φορτώνει ⇒ skeleton', () => {
    expect(resolveLevelDrawingSummary(input({ hasFile: false, sceneLoading: true }))).toEqual({ kind: 'loading' });
  });

  it('νέο σχέδιο στη μνήμη (πριν την πρώτη εγγραφή) ⇒ ζωντανό πλήθος', () => {
    expect(resolveLevelDrawingSummary(input({ hasFile: false, scene: drawing })))
      .toEqual({ kind: 'count', count: 3, source: 'live' });
  });
});
