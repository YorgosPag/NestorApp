/**
 * ADR-957 §3.27 — the ONE history of the video editor: a layer-edits step is recorded only when something changed,
 * undo/redo hand back the stored state of its kind, and a step is applied through the handler of its kind.
 */

import { emptyHistory, recordHistory, redoHistory, undoHistory } from '@/lib/history/edit-history';

import { applyEditorStep, layerEditsStep, type VideoEditorHistoryState } from '../editor-history';
import { applyLayerEdit, EMPTY_LAYER_EDITS, layerEditKey, type LayerEditsDocument } from '../layer-edits';

const KEY = layerEditKey('s', 't');
const moved = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box: { x: 0.1, y: 0.1, w: 0.5, h: 0.2 } });

describe('editor history', () => {
  it('the same document ⇒ no step (a click that moved nothing is not an undo step)', () => {
    expect(layerEditsStep(moved, moved)).toBeNull();
  });

  it('undo gives back the state BEFORE, redo the state AFTER — both tagged with their kind', () => {
    const step = layerEditsStep(EMPTY_LAYER_EDITS, moved);
    expect(step).not.toBeNull();
    const history = recordHistory(emptyHistory<VideoEditorHistoryState>(), step!);
    const undone = undoHistory(history);
    expect(undone.apply).toEqual({ kind: 'layer-edits', doc: EMPTY_LAYER_EDITS });
    expect(redoHistory(undone.history).apply).toEqual({ kind: 'layer-edits', doc: moved });
  });

  it('a stored state is applied by the handler of ITS kind', () => {
    const applied: LayerEditsDocument[] = [];
    applyEditorStep({ kind: 'layer-edits', doc: moved }, { 'layer-edits': (state) => applied.push(state.doc) });
    expect(applied).toEqual([moved]);
  });
});
