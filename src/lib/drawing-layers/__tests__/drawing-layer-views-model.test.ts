/**
 * ADR-955 §6 — ο αμυντικός parser του εγγράφου `drawing_layer_views`: οι κανόνες δεν διατρέχουν χάρτη, άρα το σχήμα
 * κάθε όψης το φιλτράρει εδώ — ποτέ σφάλμα οθόνης, ποτέ πάνω από τα όρια.
 */

import {
  DRAWING_LAYER_VIEWS_LIMITS, EMPTY_DRAWING_LAYER_VIEWS, layerRefsSignature, normalizeViewName, parseDrawingLayerViews,
} from '../drawing-layer-views-model';

const ref = (layerId: string, layerName = layerId) => ({ layerId, layerName });

describe('drawing-layer-views-model', () => {
  it('ό,τι δεν είναι αντικείμενο ⇒ η κενή κατάσταση', () => {
    expect(parseDrawingLayerViews(null)).toBe(EMPTY_DRAWING_LAYER_VIEWS);
    expect(parseDrawingLayerViews('x')).toBe(EMPTY_DRAWING_LAYER_VIEWS);
  });

  it('`current` απόν ⇒ `null` (= η κατάσταση του εγγράφου, Δ8)· παρόν ⇒ μόνο οι έγκυρες αναφορές', () => {
    expect(parseDrawingLayerViews({}).current).toBeNull();
    const parsed = parseDrawingLayerViews({ current: { hidden: [ref('a'), { layerId: 1 }, 'x', ref('b', 'B')] } });
    expect(parsed.current).toEqual([ref('a'), ref('b', 'B')]);
  });

  it('όψεις: άκυρες πέφτουν, το όνομα κόβεται, οι χρόνοι γίνονται 0 αν δεν είναι αριθμοί, φυσική σειρά ονόματος', () => {
    const { views } = parseDrawingLayerViews({
      views: {
        dlv_10: { name: ' Όψη 10 ', hidden: [ref('a')], createdAt: 5, updatedAt: 'x' },
        dlv_2: { name: 'Όψη 2', hidden: [] },
        dlv_bad1: { name: '   ', hidden: [] },
        dlv_bad2: { name: 'Χωρίς hidden' },
        dlv_bad3: 'x',
      },
    });
    expect(views.map((v) => v.id)).toEqual(['dlv_2', 'dlv_10']);
    expect(views[1]).toEqual({ id: 'dlv_10', name: 'Όψη 10', hidden: [ref('a')], createdAt: 5, updatedAt: 0 });
  });

  it('όρια: όψεις και κρυφά δεν ξεπερνούν ποτέ τα ΙΔΙΑ όρια με τους κανόνες', () => {
    const many = Object.fromEntries(Array.from({ length: DRAWING_LAYER_VIEWS_LIMITS.maxViews + 5 }, (_, i) => (
      [`dlv_${i}`, { name: `v${i}`, hidden: [] }]
    )));
    const hidden = Array.from({ length: DRAWING_LAYER_VIEWS_LIMITS.maxHidden + 5 }, (_, i) => ref(`l${i}`));
    const parsed = parseDrawingLayerViews({ views: many, current: { hidden } });
    expect(parsed.views).toHaveLength(DRAWING_LAYER_VIEWS_LIMITS.maxViews);
    expect(parsed.current).toHaveLength(DRAWING_LAYER_VIEWS_LIMITS.maxHidden);
  });

  it('όνομα όψης: κόβεται στο όριο, κενό ⇒ `null`', () => {
    expect(normalizeViewName('  Α  ')).toBe('Α');
    expect(normalizeViewName('   ')).toBeNull();
    expect(normalizeViewName('x'.repeat(200))).toHaveLength(DRAWING_LAYER_VIEWS_LIMITS.maxNameLength);
  });

  it('υπογραφή: ανεξάρτητη από τη σειρά, διακρίνει id από όνομα, `null` μένει `null`', () => {
    expect(layerRefsSignature([ref('a'), ref('b')])).toBe(layerRefsSignature([ref('b'), ref('a')]));
    expect(layerRefsSignature([ref('a', 'X')])).not.toBe(layerRefsSignature([ref('a', 'Y')]));
    expect(layerRefsSignature([])).toBe('');
    expect(layerRefsSignature(null)).toBeNull();
  });
});
