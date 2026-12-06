/**
 * ADR-957 §3.27 — the frame-edit state: the pure reducer (document · selection · typing · restore) and the hook that
 * records ONE step per real change into the ONE editor history (`use-editor-history`). Selection and typing are never
 * in the history; undo/redo come back as `restore` and record nothing.
 */
import { act, renderHook } from '@testing-library/react';

import type { TimelineLayer, TimelineTextLayer, VideoTimeline } from '@/lib/media/video-composer';
import { chapter, scene, timeline } from '@/lib/media/video-composer/__tests__/timeline-fixtures';
import { applyLayerEdit, EMPTY_LAYER_EDITS, type LayerEdit, type LayerEditsDocument } from '@/lib/media/video-composer/layer-edits';

import {
  initialLayerEditsState,
  layerEditsReducer,
  useEditedTimeline,
  useLayerEdits,
  usePaintedTimeline,
  type LayerEditDraft,
  type LayerEditsState,
} from '../use-layer-edits';

// jsdom has no canvas: a deterministic width, so the auto height (K7) of a text layer is known.
jest.mock('@/lib/media/video-composer/canvas-text-measure', () => ({
  createCanvasTextMeasure: () => (text: string, fontPx: number) => text.length * fontPx * 0.5,
}));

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

describe('the draft of a gesture — painted, never recorded (ADR-957 §3.30)', () => {
  const RECT: TimelineLayer = { id: 'r', kind: 'rect', fill: '#000', box: BOX };
  const TL = timeline([chapter('c', [scene('s1', 2, [RECT])])]);
  const RECT_KEY = 's1/r';
  const turnOf = (shown: VideoTimeline) => shown.chapters[0].scenes[0].layers[0].rotation;
  const setup = () => renderHook(() => useLayerEdits()).result;

  it('preview sets the draft; the document and the history do NOT move', () => {
    const result = setup();
    act(() => result.current.preview({ key: RECT_KEY, patch: { rotation: 30 } }));
    expect(result.current.draft).toEqual({ key: RECT_KEY, patch: { rotation: 30 } });
    expect(result.current.state.doc).toBe(EMPTY_LAYER_EDITS);
    expect(result.current.history.past).toHaveLength(0);
    act(() => result.current.preview(null));
    expect(result.current.draft).toBeNull();
  });

  it('selecting a layer clears the draft: it never outlives its layer', () => {
    const result = setup();
    act(() => result.current.preview({ key: RECT_KEY, patch: { rotation: 30 } }));
    act(() => result.current.select('s1/other'));
    expect(result.current.draft).toBeNull();
  });

  it('usePaintedTimeline: no draft and nothing typed ⇒ the display timeline ITSELF', () => {
    const { result } = renderHook(() => usePaintedTimeline({ display: TL, source: TL, doc: EMPTY_LAYER_EDITS, typingKey: null, draft: null }));
    expect(result.current).toBe(TL);
  });

  it('usePaintedTimeline: the draft is painted on top, clamped as its commit will be (270 ⇒ −90)', () => {
    const { result } = renderHook(() => usePaintedTimeline({
      display: TL, source: TL, doc: EMPTY_LAYER_EDITS, typingKey: null, draft: { key: RECT_KEY, patch: { rotation: 270 } },
    }));
    expect(turnOf(result.current)).toBe(-90);
    expect(turnOf(TL)).toBeUndefined();
  });

  it('usePaintedTimeline: the draft paints exactly what its commit will paint', () => {
    const patch = { box: { x: 0.3, y: 0.2, w: 0.25, h: 0.15 }, rotation: 12 };
    const drafted = renderHook(() => usePaintedTimeline({
      display: TL, source: TL, doc: EMPTY_LAYER_EDITS, typingKey: null, draft: { key: RECT_KEY, patch },
    })).result.current;
    const result = setup();
    act(() => result.current.edit(RECT_KEY, patch));
    const committed = renderHook(() => useEditedTimeline(TL, result.current.state.doc)).result.current;
    expect(drafted.chapters[0].scenes[0].layers[0]).toEqual(committed.chapters[0].scenes[0].layers[0]);
  });

  /**
   * Δ5-Β: the document keeps the RAW placement and `withLayerEdits` settles it (K7 · `clampPlacedBox`). A draft on a
   * layer that is ALREADY edited must start from the source like its commit, never from the settled layer of `display`.
   */
  function draftAgainstCommit(source: VideoTimeline, key: string, stored: LayerEdit, patch: LayerEdit) {
    const doc: LayerEditsDocument = applyLayerEdit(EMPTY_LAYER_EDITS, key, stored);
    const draft: LayerEditDraft = { key, patch };
    const painted = renderHook(() => {
      const display = useEditedTimeline(source, doc);
      return usePaintedTimeline({ display, source, doc, typingKey: null, draft });
    }).result.current;
    const committed = renderHook(() => useEditedTimeline(source, applyLayerEdit(doc, key, patch))).result.current;
    return { painted: painted.chapters[0].scenes[0].layers[0], committed: committed.chapters[0].scenes[0].layers[0] };
  }

  it('A — turned text with an auto height (K7 along its own axes): draft 60° over a stored 30° ≡ its commit', () => {
    const TEXT: TimelineTextLayer = {
      id: 't', kind: 'text', text: 'aaaa bbbb', fontSize: 0.02, fontWeight: 700, color: '#fff',
      align: 'start', verticalAlign: 'top', box: { x: 0.1, y: 0.2, w: 0.5, h: 0.3 },
    };
    const source = timeline([chapter('c', [scene('s1', 2, [TEXT])])]);
    // Text that changes ⇒ auto height (§3.26: a turn alone keeps the box), so K7 really runs in draft and commit.
    const { painted, committed } = draftAgainstCommit(source, 's1/t', { rotation: 30, text: 'aaaa\nbbbb' }, { rotation: 60 });
    expect(committed.rotation).toBe(60);
    expect(committed.box.h).not.toBe(TEXT.box.h);
    expect(painted).toEqual(committed);
  });

  it('B — a turned box out of the frame (clampPlacedBox pulls it back): draft 60° over a stored 30° ≡ its commit', () => {
    const OUT: TimelineLayer = { id: 'r', kind: 'rect', fill: '#000', box: { x: 1.2, y: 0.4, w: 0.4, h: 0.2 } };
    const source = timeline([chapter('c', [scene('s1', 2, [OUT])])]);
    const { painted, committed } = draftAgainstCommit(source, 's1/r', { rotation: 30 }, { rotation: 60 });
    expect(committed.rotation).toBe(60);
    expect(committed.box.x).toBeLessThan(OUT.box.x);
    expect(painted).toEqual(committed);
  });
});

describe('useLayerEdits with its source — a step only when the APPLIED layer changes (ADR-957 §3.30)', () => {
  const SOURCE_BOX = { x: 0.1, y: 0.1, w: 0.3, h: 0.3 };
  const RECT: TimelineLayer = { id: 'r', kind: 'rect', fill: '#000', box: SOURCE_BOX };
  const TL = timeline([chapter('c', [scene('s1', 2, [RECT])])]);
  const RECT_KEY = 's1/r';
  const withSource = () => renderHook(() => useLayerEdits(undefined, undefined, TL)).result;

  it('a turn the magnet brings back to 0 ⇒ no step', () => {
    const result = withSource();
    act(() => result.current.edit(RECT_KEY, { rotation: 0 }));
    expect(result.current.state.doc).toBe(EMPTY_LAYER_EDITS);
    expect(result.current.history.past).toHaveLength(0);
  });

  it('a box held at the edge, dragged further out ⇒ no second step', () => {
    const result = withSource();
    act(() => result.current.edit(RECT_KEY, { box: { ...SOURCE_BOX, x: 2 } }));
    act(() => result.current.edit(RECT_KEY, { box: { ...SOURCE_BOX, x: 3 } }));
    expect(result.current.history.past).toHaveLength(1);
  });

  it('a visible change ⇒ ONE step', () => {
    const result = withSource();
    act(() => result.current.edit(RECT_KEY, { box: { ...SOURCE_BOX, x: 0.2 } }));
    expect(result.current.history.past).toHaveLength(1);
  });

  it('without a source (denominator): the same turn back to 0 IS a step, as before', () => {
    const result = renderHook(() => useLayerEdits()).result;
    act(() => result.current.edit(RECT_KEY, { rotation: 0 }));
    expect(result.current.history.past).toHaveLength(1);
  });
});
