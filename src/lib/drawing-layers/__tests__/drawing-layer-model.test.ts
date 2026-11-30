/**
 * ADR-955 — το ΕΝΑ μοντέλο επιπέδων (PDF + DXF) και ο κοινός πυρήνας «κατάστασης επιπέδων» με τον editor (ADR-358 §5.9).
 */

import {
  NO_HIDDEN_LAYERS, filterLayerTree, hiddenLayersSignature, hideAllLayers, isolateLayerNode, layerNodeState, leafKeysOf,
  sameHiddenLayers, showAllLayers, toggleLayerNode, type DrawingLayerNode,
} from '../drawing-layer-model';
import { hiddenLayerRefs, matchLayerEntry, resolveHiddenLayerRefs } from '../layer-visibility-state';

const leaf = (key: string, name = key): DrawingLayerNode => ({ key, name, children: [], contentCount: null });
const group = (key: string, name: string, children: DrawingLayerNode[]): DrawingLayerNode => ({
  key, name, children, contentCount: null,
});

// Σχήμα τοπογραφικού: μια ομάδα του /Order με δύο φύλλα + ένα φύλλο στη ρίζα.
const BUILDING = group('group:/0', 'ΚΤΙΡΙΟ', [leaf('1R', 'ΑΠΟΤ_ΚΤΙΡΙΟ'), leaf('2R', 'ΠΕΡΙΦΡΑΞΗ')]);
const TREE = [BUILDING, leaf('3R', 'Pinakas-Syntetagmenon')];

describe('drawing-layer-model', () => {
  it('μόνο τα φύλλα είναι διακόπτες· ο κόμβος-ομάδα είναι on / off / mixed', () => {
    expect(leafKeysOf(TREE)).toEqual(['1R', '2R', '3R']);
    expect(layerNodeState(BUILDING, new Set())).toBe('on');
    expect(layerNodeState(BUILDING, new Set(['1R']))).toBe('mixed');
    expect(layerNodeState(BUILDING, new Set(['1R', '2R']))).toBe('off');
  });

  it('το μάτι ομάδας παρασύρει τα παιδιά: αναμμένη ⇒ σβήνουν όλα· μικτή ⇒ ανάβουν όλα (Bluebeam)', () => {
    expect([...toggleLayerNode(BUILDING, new Set())].sort()).toEqual(['1R', '2R']);
    expect([...toggleLayerNode(BUILDING, new Set(['1R', '3R']))]).toEqual(['3R']);
    expect([...toggleLayerNode(TREE[1], new Set())]).toEqual(['3R']);
  });

  it('isolate = ορατά ΜΟΝΟ τα φύλλα του κόμβου· όλα / κανένα', () => {
    expect([...isolateLayerNode(TREE, TREE[1])].sort()).toEqual(['1R', '2R']);
    expect([...isolateLayerNode(TREE, BUILDING)]).toEqual(['3R']);
    expect(showAllLayers().size).toBe(0);
    expect([...hideAllLayers(TREE)]).toEqual(['1R', '2R', '3R']);
  });

  it('αναζήτηση: χωρίς τόνους/πεζά· ομάδα μένει με όποιο παιδί ταιριάζει, ή ολόκληρη όταν ταιριάζει η ίδια', () => {
    expect(filterLayerTree(TREE, 'κτιριο')).toEqual([BUILDING]); // η ομάδα ταιριάζει ⇒ με όλα τα παιδιά
    expect(filterLayerTree(TREE, 'περιφ')).toEqual([{ ...BUILDING, children: [BUILDING.children[1]] }]);
    expect(filterLayerTree(TREE, 'syntet')).toEqual([TREE[1]]);
    expect(filterLayerTree(TREE, '   ')).toBe(TREE);
    expect(filterLayerTree(TREE, 'zzz')).toEqual([]);
  });

  it('υπογραφή/ισότητα ανεξάρτητες από τη σειρά εισαγωγής', () => {
    expect(hiddenLayersSignature(new Set(['b', 'a']))).toBe(hiddenLayersSignature(new Set(['a', 'b'])));
    expect(sameHiddenLayers(new Set(['a', 'b']), new Set(['b', 'a']))).toBe(true);
    expect(sameHiddenLayers(new Set(['a']), NO_HIDDEN_LAYERS)).toBe(false);
  });
});

describe('layer-visibility-state — ο κοινός πυρήνας με τον editor', () => {
  it('ταύτιση: id πρώτα, όνομα μετά (χωρίς πεζά/κεφαλαία)· αλλιώς null', () => {
    const layers = new Map([['a', { id: 'a', name: 'Walls' }], ['b', { id: 'b', name: 'Doors' }]]);
    const byId = (id: string) => layers.get(id);
    expect(matchLayerEntry({ layerId: 'b', layerName: 'Walls' }, byId, layers.values())?.id).toBe('b');
    expect(matchLayerEntry({ layerId: 'zz', layerName: 'WALLS' }, byId, layers.values())?.id).toBe('a');
    expect(matchLayerEntry({ layerId: 'zz', layerName: 'Roof' }, byId, layers.values())).toBeNull();
  });

  it('τα κρυφά ως id+όνομα, με τη σειρά του δέντρου — και πίσω, ακόμη κι αν άλλαξαν τα ids (νέα έκδοση αρχείου)', () => {
    const refs = hiddenLayerRefs(TREE, new Set(['3R', '1R']));
    expect(refs).toEqual([
      { layerId: '1R', layerName: 'ΑΠΟΤ_ΚΤΙΡΙΟ' }, { layerId: '3R', layerName: 'Pinakas-Syntetagmenon' },
    ]);
    const replaced = [group('group:/0', 'ΚΤΙΡΙΟ', [leaf('41R', 'ΑΠΟΤ_ΚΤΙΡΙΟ')]), leaf('43R', 'pinakas-syntetagmenon')];
    expect([...resolveHiddenLayerRefs(replaced, refs).hidden].sort()).toEqual(['41R', '43R']);
  });

  it('ό,τι δεν υπάρχει πια ΔΗΛΩΝΕΤΑΙ (unmatched), δεν μαντεύεται', () => {
    const resolved = resolveHiddenLayerRefs(TREE, [
      { layerId: '2R', layerName: 'ΠΕΡΙΦΡΑΞΗ' }, { layerId: '99R', layerName: 'ΠΑΛΙΟ' },
    ]);
    expect([...resolved.hidden]).toEqual(['2R']);
    expect(resolved.unmatched).toEqual(['ΠΑΛΙΟ']);
  });
});
