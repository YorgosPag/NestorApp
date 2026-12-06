/**
 * ADR-957 §3.19 · §3.27 — the editor's audio in the ONE history. The anchor of the gesture doctrine (the same as
 * `NumericField.onCommit`, ADR-706): a continuous gesture — a clip dragged on the lane, a slider — is previewed LIVE on
 * every move and becomes ONE undo step on release. Without it, one drag would be dozens of Ctrl+Z.
 */
import { act, renderHook } from '@testing-library/react';

import { MUSIC_ASSETS } from '@/config/music-assets';
import { EMPTY_TIMELINE_AUDIO } from '@/lib/media/video-composer';
import { chapter, scene, timeline } from '@/lib/media/video-composer/__tests__/timeline-fixtures';

import { useAudioEdits } from '../use-audio-edits';
import { useEditorHistory } from '../use-editor-history';

const SOURCE = timeline([chapter('c', [scene('s', 20)])]);
const PLAYHEAD = { current: () => 2 };
const ASSET = MUSIC_ASSETS[0]?.id ?? '';

function useAudio() {
  const history = useEditorHistory();
  const audio = useAudioEdits(SOURCE, PLAYHEAD, history);
  return { history, audio };
}

/** The editor with ONE clip added (one step already in the history). */
function withClip() {
  const hook = renderHook(() => useAudio());
  act(() => { hook.result.current.audio.onAddMusic(ASSET); });
  const id = hook.result.current.audio.audio.musicClips?.[0]?.id ?? '';
  return { ...hook, id };
}

const steps = (current: ReturnType<typeof useAudio>) => current.history.history.past.length;

describe('useAudioEdits — one gesture = one undo step', () => {
  it('a registered track exists to build the editor with', () => {
    expect(ASSET).not.toBe('');
  });

  it('a discrete edit (add a track) is ONE step; undo takes it back', () => {
    const { result } = withClip();
    expect(steps(result.current)).toBe(1);
    act(() => result.current.history.undo());
    expect(result.current.audio.audio).toBe(EMPTY_TIMELINE_AUDIO);
  });

  it('a lane drag — many live moves, one release — is ONE step, undone to where the drag began', () => {
    const { result, id } = withClip();
    const before = result.current.audio.audio;
    act(() => {
      // `addMusicClip` fills the gap up to the END of the lane ⇒ the only room to move is to the LEFT.
      for (const startSec of [1.5, 1, 0.5, 0]) {
        result.current.audio.onPreview({ kind: 'place-music', id, edit: { startSec, endSec: startSec + 4, edge: 'move' } });
      }
    });
    const moved = result.current.audio.audio;
    expect(moved).not.toBe(before);
    expect(steps(result.current)).toBe(1);

    act(() => result.current.audio.onCommit());
    expect(steps(result.current)).toBe(2);

    act(() => result.current.history.undo());
    expect(result.current.audio.audio).toBe(before);
    act(() => result.current.history.redo());
    expect(result.current.audio.audio).toBe(moved);
  });

  it('a slider gesture (level) is ONE step, the preview live all along', () => {
    const { result, id } = withClip();
    act(() => {
      for (const volumePercent of [40, 45, 50, 55]) result.current.audio.onPreview({ kind: 'music-volume', id, volumePercent });
    });
    act(() => result.current.audio.onCommit());
    expect(steps(result.current)).toBe(2);
  });

  it('a gesture that changed nothing records nothing', () => {
    const { result } = withClip();
    act(() => result.current.audio.onCommit());
    expect(steps(result.current)).toBe(1);
  });

  it('undo in the middle of a gesture closes it: the release then records nothing', () => {
    const { result, id } = withClip();
    act(() => result.current.audio.onPreview({ kind: 'music-volume', id, volumePercent: 40 }));
    act(() => result.current.history.undo());
    act(() => result.current.audio.onCommit());
    expect(steps(result.current)).toBe(0);
    expect(result.current.audio.audio).toBe(EMPTY_TIMELINE_AUDIO);
  });
});
