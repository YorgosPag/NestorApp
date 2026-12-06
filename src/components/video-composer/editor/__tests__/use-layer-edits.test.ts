/**
 * ADR-957 §3.27 — the frame-edit state: the pure reducer (document · selection · typing · restore) and the hook that
 * records ONE step per real change into the ONE editor history (`use-editor-history`). Selection and typing are never
 * in the history; undo/redo come back as `restore` and record nothing.
 */
import { act, renderHook } from '@testing-library/react';

import { EMPTY_LAYER_EDITS } from '@/lib/media/video-composer/layer-edits';

import { initialLayerEditsState, layerEditsReducer, useLayerEdits, type LayerEditsState } from '../use-layer-edits';

const BOX = { x: 0.1, y: 0.1, w: 0.3, h: 0.1 };
const KEY = 's1/t1';

const run = (state: LayerEditsState, ...actions: Parameters<typeof layerEditsReducer>[1][]) =>
  actions.reduce(layerEditsReducer, state);

describe('layerEditsReducer', () => {
  it('the same edit again changes nothing (⇒ no empty undo step)', () => {
    const once = run(initialLayerEditsState(), { type: 'edit', key: KEY, patch: { box: BOX } });
    expect(once.doc.edits[KEY]?.box).toEqual(BOX);
    expect(run(once, { type: 'edit', key: KEY, patch: { box: { ...BOX } } })).toBe(once);
  });

  it('restore ends the typing (the document moves under the textarea)', () => {
    const state = run(initialLayerEditsState(), { type: 'type-start', key: KEY }, { type: 'restore', doc: EMPTY_LAYER_EDITS });
    expect(state.typingKey).toBeNull();
  });

  it('§3.28 — reset of a layer without an edit changes nothing', () => {
    const state = run(initialLayerEditsState(), { type: 'edit', key: 's1/t2', patch: { box: BOX } });
    expect(run(state, { type: 'reset', key: KEY })).toBe(state);
  });

  it('selecting another layer ends typing', () => {
    const state = run(initialLayerEditsState(), { type: 'type-start', key: KEY }, { type: 'select', key: 's1/t2' });
    expect(state.typingKey).toBeNull();
  });
});

describe('useLayerEdits — steps in the ONE editor history', () => {
  const setup = () => renderHook(() => useLayerEdits()).result;

  it('an edit changes the document and records ONE step', () => {
    const result = setup();
    act(() => result.current.edit(KEY, { box: BOX }));
    expect(result.current.state.doc.edits[KEY]?.box).toEqual(BOX);
    expect(result.current.history.past).toHaveLength(1);
  });

  it('the same edit again records nothing', () => {
    const result = setup();
    act(() => result.current.edit(KEY, { box: BOX }));
    act(() => result.current.edit(KEY, { box: { ...BOX } }));
    expect(result.current.history.past).toHaveLength(1);
  });

  it('undo restores the document before; redo the one after', () => {
    const result = setup();
    act(() => result.current.edit(KEY, { box: BOX }));
    const edited = result.current.state.doc;
    act(() => result.current.undo());
    expect(result.current.state.doc).toBe(EMPTY_LAYER_EDITS);
    act(() => result.current.redo());
    expect(result.current.state.doc).toBe(edited);
  });

  it('a new edit after undo drops the redo future', () => {
    const result = setup();
    act(() => result.current.edit(KEY, { box: BOX }));
    act(() => result.current.undo());
    act(() => result.current.edit(KEY, { text: 'Νέο' }));
    expect(result.current.history.future).toHaveLength(0);
  });

  it('selection and typing are UI state: never recorded', () => {
    const result = setup();
    act(() => result.current.select(KEY));
    act(() => result.current.startTyping(KEY));
    act(() => result.current.endTyping());
    expect(result.current.history.past).toHaveLength(0);
    expect(result.current.state.selectedKey).toBe(KEY);
    expect(result.current.state.typingKey).toBeNull();
  });

  it('undo while typing ends the typing', () => {
    const result = setup();
    act(() => result.current.edit(KEY, { box: BOX }));
    act(() => result.current.startTyping(KEY));
    act(() => result.current.undo());
    expect(result.current.state.typingKey).toBeNull();
  });

  it('§3.28 — reset returns the layer to the source as ONE step; undo brings the edit back', () => {
    const result = setup();
    act(() => result.current.edit(KEY, { box: BOX, color: '#ff0000' }));
    const edited = result.current.state.doc;
    act(() => result.current.reset(KEY));
    expect(KEY in result.current.state.doc.edits).toBe(false);
    expect(result.current.history.past).toHaveLength(2);
    act(() => result.current.undo());
    expect(result.current.state.doc).toBe(edited);
  });
});
