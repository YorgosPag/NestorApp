/**
 * ADR-957 Κ5 — the tolerant readers of a stored recipe (the tolerance of `readLayerEdits`): unknown fields ignored, a bad
 * value ⇒ its default, an unreadable entry dropped, never a throw — and a recipe from NEWER code is never taken as empty.
 */

import { EMPTY_TIMELINE_AUDIO, readTimelineAudio } from '../audio/audio-edit';
import { EMPTY_VIDEO_RECIPE, readVideoRecipe, VIDEO_RECIPE_SCHEMA_VERSION } from '../recipe';
import { readSceneTransitionOverrides, SCENE_TRANSITION_DURATION } from '../scene-transition-settings';

const GARBAGE: readonly unknown[] = [undefined, null, 0, 'x', true, [], [1, 2], () => 1];

describe('readTimelineAudio', () => {
  it('not an object ⇒ silence (no default track, ever)', () => {
    for (const value of GARBAGE) expect(readTimelineAudio(value)).toBe(EMPTY_TIMELINE_AUDIO);
  });

  it('keeps valid clips, drops unreadable ones, ignores unknown fields, sorts the lane by start', () => {
    const read = readTimelineAudio({
      musicClips: [
        { id: 'b', assetId: 't', startSec: 5, fadeInSec: 1, loop: false, extra: 'x' },
        { id: 'a', assetId: 't', startSec: 0, gainDb: -6 },
        { id: '', assetId: 't', startSec: 1 },
        { id: 'c', assetId: 't', startSec: -1 },
        'nope',
      ],
      voice: [{ id: 'v', assetId: 'n', startSec: 2 }],
      ducking: 'strong',
      future: { anything: true },
    });
    expect(read).toEqual({
      musicClips: [
        { id: 'a', assetId: 't', startSec: 0, gainDb: -6 },
        { id: 'b', assetId: 't', startSec: 5, fadeInSec: 1, loop: false },
      ],
      voice: [{ id: 'v', assetId: 'n', startSec: 2 }],
      ducking: 'strong',
    });
  });

  it('a bad optional value ⇒ absent (the engine default); a repeated id ⇒ the first wins', () => {
    const read = readTimelineAudio({
      musicClips: [
        { id: 'a', assetId: 't', startSec: 0, gainDb: 3, fadeInSec: 99, offsetSec: -2, durationSec: 0, loop: 'yes' },
        { id: 'a', assetId: 'other', startSec: 9 },
      ],
      ducking: 'loud',
    });
    expect(read).toEqual({ musicClips: [{ id: 'a', assetId: 't', startSec: 0 }] });
  });
});

describe('readSceneTransitionOverrides', () => {
  it('not an object ⇒ no overrides', () => {
    for (const value of GARBAGE) expect(readSceneTransitionOverrides(value)).toEqual({});
  });

  it('unknown kind ⇒ dropped; bad duration ⇒ default; bad easing ⇒ absent; unknown fields ignored', () => {
    expect(readSceneTransitionOverrides({
      s1: { kind: 'crossfade', durationSec: 0.8, easing: 'linear', extra: 1 },
      s2: { kind: 'wipe', durationSec: 99, easing: 'bounce' },
      s3: { kind: 'explode', durationSec: 0.5 },
      s4: 'cut',
    })).toEqual({
      s1: { kind: 'crossfade', durationSec: 0.8, easing: 'linear' },
      s2: { kind: 'wipe', durationSec: SCENE_TRANSITION_DURATION.defaultSec },
    });
  });
});

describe('readVideoRecipe', () => {
  it('nothing stored ⇒ an empty recipe', () => {
    expect(readVideoRecipe(undefined)).toEqual({ status: 'ok', recipe: EMPTY_VIDEO_RECIPE });
    expect(readVideoRecipe(null)).toEqual({ status: 'ok', recipe: EMPTY_VIDEO_RECIPE });
  });

  it('written by NEWER code ⇒ `newer` (never read as empty, so never saved over)', () => {
    expect(readVideoRecipe({ schemaVersion: VIDEO_RECIPE_SCHEMA_VERSION + 1, layerEdits: {} }))
      .toEqual({ status: 'newer', schemaVersion: VIDEO_RECIPE_SCHEMA_VERSION + 1 });
  });

  it('not a recipe ⇒ `unreadable`', () => {
    for (const value of [0, 'x', [], { schemaVersion: '1' }, { schemaVersion: 0 }, { schemaVersion: 1.5 }]) {
      expect(readVideoRecipe(value)).toEqual({ status: 'unreadable' });
    }
  });

  it('tolerant inside: bad parts ⇒ their defaults, a bad poster ⇒ absent, unknown fields ignored', () => {
    const read = readVideoRecipe({
      schemaVersion: 1, layerEdits: 'x', transitions: [], audio: 5, bases: { layers: { k: { scene: 1 } } },
      poster: { frame: -1 }, future: true,
    });
    expect(read).toEqual({ status: 'ok', recipe: { ...EMPTY_VIDEO_RECIPE, bases: { layers: {}, scenes: {} } } });
  });
});
