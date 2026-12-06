/**
 * ADR-957 §3.27 — the frame-edit reducer: ONE step per real change, undo/redo through the one editor history,
 * selection and typing never in the history.
 */
import { EMPTY_LAYER_EDITS } from '@/lib/media/video-composer/layer-edits';

import { initialLayerEditsState, layerEditsReducer, type LayerEditsState } from '../use-layer-edits';

const BOX = { x: 0.1, y: 0.1, w: 0.3, h: 0.1 };
const KEY = 's1/t1';

const run = (state: LayerEditsState, ...actions: Parameters<typeof layerEditsReducer>[1][]) =>
  actions.reduce(layerEditsReducer, state);

describe('layerEditsReducer', () => {
  it('an edit changes the document and records ONE step', () => {
    const next = run(initialLayerEditsState(), { type: 'edit', key: KEY, patch: { box: BOX } });
    expect(next.doc.edits[KEY]?.box).toEqual(BOX);
    expect(next.history.past).toHaveLength(1);
  });

  it('the same edit again records nothing (no empty undo step)', () => {
    const once = run(initialLayerEditsState(), { type: 'edit', key: KEY, patch: { box: BOX } });
    const twice = run(once, { type: 'edit', key: KEY, patch: { box: { ...BOX } } });
    expect(twice).toBe(once);
  });

  it('undo restores the document before; redo the one after', () => {
    const edited = run(initialLayerEditsState(), { type: 'edit', key: KEY, patch: { box: BOX } });
    const undone = run(edited, { type: 'undo' });
    expect(undone.doc).toBe(EMPTY_LAYER_EDITS);
    expect(run(undone, { type: 'redo' }).doc).toBe(edited.doc);
  });

  it('undo with nothing to undo ⇒ the same state', () => {
    const state = initialLayerEditsState();
    expect(run(state, { type: 'undo' })).toBe(state);
  });

  it('a new edit after undo drops the redo future', () => {
    const state = run(
      initialLayerEditsState(),
      { type: 'edit', key: KEY, patch: { box: BOX } },
      { type: 'undo' },
      { type: 'edit', key: KEY, patch: { text: 'Νέο' } },
    );
    expect(state.history.future).toHaveLength(0);
  });

  it('selection and typing are UI state: never recorded', () => {
    const state = run(initialLayerEditsState(), { type: 'select', key: KEY }, { type: 'type-start', key: KEY }, { type: 'type-end' });
    expect(state.history.past).toHaveLength(0);
    expect(state.selectedKey).toBe(KEY);
    expect(state.typingKey).toBeNull();
  });

  it('undo while typing ends the typing (the document moves under the textarea)', () => {
    const state = run(
      initialLayerEditsState(),
      { type: 'edit', key: KEY, patch: { box: BOX } },
      { type: 'type-start', key: KEY },
      { type: 'undo' },
    );
    expect(state.typingKey).toBeNull();
  });

  it('§3.28 — reset returns the layer to the source as ONE step', () => {
    const edited = run(initialLayerEditsState(), { type: 'edit', key: KEY, patch: { box: BOX, color: '#ff0000' } });
    const reset = run(edited, { type: 'reset', key: KEY });
    expect(KEY in reset.doc.edits).toBe(false);
    expect(reset.history.past).toHaveLength(2);
  });

  it('§3.28 — reset of a layer without an edit records nothing', () => {
    const state = run(initialLayerEditsState(), { type: 'edit', key: 's1/t2', patch: { box: BOX } });
    expect(run(state, { type: 'reset', key: KEY })).toBe(state);
  });

  it('§3.28 — undo after reset brings the edit back', () => {
    const edited = run(initialLayerEditsState(), { type: 'edit', key: KEY, patch: { box: BOX } });
    const undone = run(edited, { type: 'reset', key: KEY }, { type: 'undo' });
    expect(undone.doc).toBe(edited.doc);
  });

  it('selecting another layer ends typing', () => {
    const state = run(initialLayerEditsState(), { type: 'type-start', key: KEY }, { type: 'select', key: 's1/t2' });
    expect(state.typingKey).toBeNull();
  });
});
