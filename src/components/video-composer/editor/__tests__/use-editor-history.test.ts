/**
 * ADR-957 §3.27 · §3.19 — the ONE owner of the editor's history: a step is recorded only when something changed,
 * undo/redo apply the stored state through the handler its kind registered, a kind without a handler never moves the
 * stack, and layers + sound live on the SAME stack (Ctrl+Z undoes the last thing done, whatever panel it came from).
 */
import { act, renderHook } from '@testing-library/react';

import { MUSIC_ASSETS } from '@/config/music-assets';
import { EMPTY_LAYER_EDITS, layerEditKey } from '@/lib/media/video-composer/layer-edits';
import { EMPTY_TIMELINE_AUDIO } from '@/lib/media/video-composer';
import { chapter, scene, timeline } from '@/lib/media/video-composer/__tests__/timeline-fixtures';

import { useAudioEdits } from '../use-audio-edits';
import { useEditorHistory } from '../use-editor-history';
import { useLayerEdits } from '../use-layer-edits';

const KEY = layerEditKey('s', 't');
const BOX = { x: 0.1, y: 0.1, w: 0.3, h: 0.1 };
const SOURCE = timeline([chapter('c', [scene('s', 20)])]);
const PLAYHEAD = { current: () => 2 };
const ASSET = MUSIC_ASSETS[0]?.id ?? '';

/** The editor's wiring in small: ONE history, the layer edits and the audio both recording into it. */
function useEditor() {
  const history = useEditorHistory();
  const layers = useLayerEdits(history);
  const audio = useAudioEdits(SOURCE, PLAYHEAD, history);
  return { history, layers, audio };
}

describe('useEditorHistory', () => {
  it('record(null) records nothing — a gesture that changed nothing is not an undo step', () => {
    const { result } = renderHook(() => useEditorHistory());
    act(() => result.current.record(null));
    expect(result.current.canUndo).toBe(false);
  });

  it('a stored state whose kind has no handler is not applied and the stack does NOT move', () => {
    const { result } = renderHook(() => useEditorHistory());
    act(() => result.current.record({ before: { kind: 'audio', audio: EMPTY_TIMELINE_AUDIO }, after: { kind: 'audio', audio: { ducking: 'off' } } }));
    act(() => result.current.undo());
    expect(result.current.history.past).toHaveLength(1);
    expect(result.current.canRedo).toBe(false);
  });

  it('undo / redo apply the stored state through the handler of its kind', () => {
    const { result } = renderHook(() => useEditor());
    act(() => result.current.layers.edit(KEY, { box: BOX }));
    const edited = result.current.layers.state.doc;
    act(() => result.current.history.undo());
    expect(result.current.layers.state.doc).toBe(EMPTY_LAYER_EDITS);
    act(() => result.current.history.redo());
    expect(result.current.layers.state.doc).toBe(edited);
    expect(result.current.history.history.past).toHaveLength(1);
  });

  it('layers and sound on the SAME stack: Ctrl+Z undoes the last thing done, whatever it was', () => {
    expect(ASSET).not.toBe('');
    const { result } = renderHook(() => useEditor());
    act(() => result.current.layers.edit(KEY, { box: BOX }));
    act(() => { result.current.audio.onAddMusic(ASSET); });
    expect(result.current.history.history.past).toHaveLength(2);

    act(() => result.current.history.undo());
    expect(result.current.audio.audio).toBe(EMPTY_TIMELINE_AUDIO);
    expect(result.current.layers.state.doc.edits[KEY]?.box).toEqual(BOX);

    act(() => result.current.history.undo());
    expect(result.current.layers.state.doc).toBe(EMPTY_LAYER_EDITS);
    expect(result.current.history.canUndo).toBe(false);
  });

  it('restoring records nothing: undo then redo leaves ONE step, not three', () => {
    const { result } = renderHook(() => useEditor());
    act(() => { result.current.audio.onAddMusic(ASSET); });
    act(() => result.current.history.undo());
    act(() => result.current.history.redo());
    expect(result.current.history.history.past).toHaveLength(1);
    expect(result.current.history.history.future).toHaveLength(0);
  });
});
