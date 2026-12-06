/**
 * ADR-957 §3.27 · §3.19 — the ONE history of the video editor: a step (layer edits or audio) is recorded only when
 * something changed, undo/redo hand back the stored state of its kind, and a step is applied through the handler of
 * its kind — layers and sound on the SAME stack, so Ctrl+Z undoes the last thing done, whatever it was.
 */

import { emptyHistory, recordHistory, redoHistory, undoHistory } from '@/lib/history/edit-history';

import { applyAudioEdit, EMPTY_TIMELINE_AUDIO, type MusicLaneContext } from '../audio';
import {
  applyEditorStep,
  audioStep,
  layerEditsStep,
  type VideoEditorHistoryState,
  type VideoEditorStepHandlers,
} from '../editor-history';
import { applyLayerEdit, EMPTY_LAYER_EDITS, layerEditKey, type LayerEditsDocument } from '../layer-edits';
import type { TimelineAudio } from '../timeline-types';

const KEY = layerEditKey('s', 't');
const moved = applyLayerEdit(EMPTY_LAYER_EDITS, KEY, { box: { x: 0.1, y: 0.1, w: 0.5, h: 0.2 } });

const ctx: MusicLaneContext = { durationSec: 20, sourceDurationSec: () => 60, minClipSec: 0.5 };
const withMusic = applyAudioEdit(EMPTY_TIMELINE_AUDIO, { kind: 'add-music', id: 'music-1', assetId: 'long', atSec: 2 }, ctx);
const louder = applyAudioEdit(withMusic, { kind: 'music-volume', id: 'music-1', volumePercent: 50 }, ctx);

/** Handlers that write down what each kind was asked to apply. */
function recorder() {
  const applied: string[] = [];
  const docs: LayerEditsDocument[] = [];
  const audios: TimelineAudio[] = [];
  const handlers: VideoEditorStepHandlers = {
    'layer-edits': (state) => { applied.push('layer-edits'); docs.push(state.doc); },
    audio: (state) => { applied.push('audio'); audios.push(state.audio); },
  };
  return { applied, docs, audios, handlers };
}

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
    const { applied, docs, handlers } = recorder();
    applyEditorStep({ kind: 'layer-edits', doc: moved }, handlers);
    expect(applied).toEqual(['layer-edits']);
    expect(docs).toEqual([moved]);
  });
});

describe('editor history — audio (§3.19)', () => {
  it('the same recipe ⇒ no step; a no-op edit of the reducer (same object) ⇒ no step', () => {
    expect(audioStep(withMusic, withMusic)).toBeNull();
    const noop = applyAudioEdit(withMusic, { kind: 'music-volume', id: 'missing', volumePercent: 50 }, ctx);
    expect(noop).toBe(withMusic);
    expect(audioStep(withMusic, noop)).toBeNull();
  });

  it('undo gives back the recipe BEFORE, redo the recipe AFTER — tagged `audio`, the recipe untouched', () => {
    const step = audioStep(withMusic, louder);
    expect(step).not.toBeNull();
    const undone = undoHistory(recordHistory(emptyHistory<VideoEditorHistoryState>(), step!));
    expect(undone.apply).toEqual({ kind: 'audio', audio: withMusic });
    expect(undone.apply?.kind === 'audio' && undone.apply.audio).toBe(withMusic);
    expect(redoHistory(undone.history).apply).toEqual({ kind: 'audio', audio: louder });
  });

  it('an audio state is applied by the AUDIO handler only', () => {
    const { applied, audios, handlers } = recorder();
    applyEditorStep({ kind: 'audio', audio: louder }, handlers);
    expect(applied).toEqual(['audio']);
    expect(audios).toEqual([louder]);
  });

  it('layers and sound share ONE stack: undo walks back in the order things were done, each to its own handler', () => {
    let history = emptyHistory<VideoEditorHistoryState>();
    for (const step of [audioStep(EMPTY_TIMELINE_AUDIO, withMusic), layerEditsStep(EMPTY_LAYER_EDITS, moved), audioStep(withMusic, louder)]) {
      history = recordHistory(history, step!);
    }
    const { applied, docs, audios, handlers } = recorder();
    for (let i = 0; i < 3; i += 1) {
      const undone = undoHistory(history);
      applyEditorStep(undone.apply!, handlers);
      history = undone.history;
    }
    expect(applied).toEqual(['audio', 'layer-edits', 'audio']);
    expect(audios).toEqual([withMusic, EMPTY_TIMELINE_AUDIO]);
    expect(docs).toEqual([EMPTY_LAYER_EDITS]);
  });
});
