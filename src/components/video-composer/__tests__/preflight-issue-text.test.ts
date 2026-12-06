/**
 * ADR-957 §3.18 · §3.19 — every preflight kind has a group, a sentence (its own key) and, only when it points at a
 * moment, a time to seek to. The translator is an echo, so the test sees the key and the parameters.
 */

import type { StaleRecipeEdit, VideoPreflightIssue, VideoTimeline } from '@/lib/media/video-composer';

import { PREFLIGHT_GROUPS, preflightIssueView } from '../preflight-issue-text';

const t = (key: string, params?: Record<string, string | number>) => `${key}${params ? ` ${JSON.stringify(params)}` : ''}`;
const emptyTimeline = { chapters: [] } as unknown as VideoTimeline;
const ctx = { t, language: 'en', timeline: emptyTimeline };
const cue = { startSec: 4.5, endSec: 5, text: 'Θέα στη θάλασσα\nδεύτερη', sceneId: 's', layerId: 'l' };

const ISSUES: readonly VideoPreflightIssue[] = [
  { kind: 'platform', platform: 'tiktok', code: 'too-long', actual: 200, limit: 180 },
  { kind: 'platform', platform: 'tiktok', code: 'codec-not-accepted', actual: 'av1', limit: 'avc,hevc' },
  { kind: 'safe-zone', platform: 'tiktok', chapterIndex: 0, sceneIndex: 0, sceneId: 's', layerId: 'l', fromSec: 2, toSec: 3 },
  { kind: 'caption-too-fast', cue, charsPerSec: 30, limit: 17 },
  { kind: 'caption-too-brief', cue, durationSec: 0.5, limit: 5 / 6 },
  { kind: 'audio-dropped', reason: 'aac-unavailable', platforms: [] },
  { kind: 'audio-dropped', reason: 'aac-unavailable', platforms: ['tiktok', 'youtube-shorts'] },
  { kind: 'audio-format', platform: 'tiktok', violations: ['codec', 'sample-rate'] },
  { kind: 'loudness-off-target', integratedLufs: -20, targetLufs: -14 },
  { kind: 'true-peak-over', truePeakDbtp: 0.4, ceilingDbtp: -1 },
];

describe('preflightIssueView', () => {
  const views = ISSUES.map((issue) => preflightIssueView(issue, ctx));

  it('puts every kind in a known group, in the order videoPreflight builds the list', () => {
    expect(views.map((v) => v.group)).toEqual([
      'platform', 'platform', 'safeZone', 'captions', 'captions', 'audio', 'audio', 'audio', 'audio', 'audio',
    ]);
    for (const v of views) expect(PREFLIGHT_GROUPS).toContain(v.group);
  });

  it('points at a moment ONLY for safe zones and captions', () => {
    expect(views.map((v) => v.atSec)).toEqual([null, null, 2, 4.5, 4.5, null, null, null, null, null]);
  });

  it('uses each kind its own sentence key', () => {
    expect(views.map((v) => v.text.split(' ')[0])).toEqual([
      'media.preflight.issues.platform.too-long',
      'media.preflight.issues.platform.codec-not-accepted',
      'media.preflight.issues.safeZone',
      'media.preflight.issues.captionTooFast',
      'media.preflight.issues.captionTooBrief',
      'media.preflight.issues.audioDropped',
      'media.preflight.issues.audioDroppedPlatforms',
      'media.preflight.issues.audioFormat',
      'media.preflight.issues.loudness',
      'media.preflight.issues.truePeak',
    ]);
  });

  it('formats a duration bound as a clock and keeps a codec list as text', () => {
    expect(views[0].text).toContain('"actual":"3:20"');
    expect(views[0].text).toContain('"limit":"3:00"');
    expect(views[1].text).toContain('"limit":"avc,hevc"');
  });

  it('quotes the FIRST line of a caption', () => {
    expect(views[3].text).toContain('"text":"Θέα στη θάλασσα"');
  });

  it('a mix quieter ON PURPOSE (limited by the true peak) says why, not just «off target» (§3.19)', () => {
    const limited = preflightIssueView(
      { kind: 'loudness-off-target', integratedLufs: -17.27, targetLufs: -14, limitedBy: 'true-peak' }, ctx,
    );
    expect(limited.text).toBe('media.preflight.issues.loudnessLimited {"lufs":"-17.3","target":"-14"}');
    expect(limited.group).toBe('audio');
  });

  it('text contrast: group «readability», between captions and audio, names the layer and seeks to its moment', () => {
    const withLayer = {
      chapters: [{ id: 'c', title: 'c', scenes: [{ id: 's', durationSec: 4, background: { kind: 'color', color: '#000' },
        layers: [{ id: 'l', kind: 'text', text: 'Θέα στη θάλασσα\nδεύτερη' }] }] }],
    } as unknown as VideoTimeline;
    const view = preflightIssueView(
      { kind: 'text-contrast', chapterIndex: 0, sceneIndex: 0, sceneId: 's', layerId: 'l', atSec: 2.5, ratio: 2.134, limit: 4.5 },
      { ...ctx, timeline: withLayer },
    );
    expect(view).toEqual({
      group: 'readability',
      atSec: 2.5,
      text: 'media.preflight.issues.textContrast {"layer":"Θέα στη θάλασσα","at":"0:02","ratio":"2.1","limit":"4.5"}',
    });
    // §3.31 — the stale recipe edits («recipe») come after the audio, last.
    expect(PREFLIGHT_GROUPS.slice(PREFLIGHT_GROUPS.indexOf('captions'))).toEqual(['captions', 'readability', 'audio', 'recipe']);
  });

  it('font unavailable (§3.26): «readability», the whole video, the typeface by its own name — never the CSS family', () => {
    expect(preflightIssueView({ kind: 'font-unavailable', fontId: 'roboto' }, ctx)).toEqual({
      group: 'readability',
      atSec: null,
      text: 'media.preflight.issues.fontUnavailable {"font":"Roboto"}',
    });
  });

  it('a stale recipe edit (§3.31): group «recipe», last, the whole video, says WHAT and WHY, and carries the entry for «Discard»', () => {
    const textEdit: StaleRecipeEdit = {
      kind: 'layer', key: 'photo-2/caption-0', reason: 'scene-missing', edit: { color: '#f00' },
      basis: { scene: 'img:https://cdn/a.jpg', layer: `txt:${'Σαλόνι με θέα στη θάλασσα και μεγάλα παράθυρα προς'} τον κήπο` },
    };
    const transition: StaleRecipeEdit = {
      kind: 'transition', sceneId: 'photo-2', reason: 'conflict', transition: { kind: 'crossfade', durationSec: 0.8 },
    };
    const [text, cut] = [textEdit, transition].map((stale) => preflightIssueView({ kind: 'recipe-stale', stale }, ctx));
    expect(PREFLIGHT_GROUPS.at(-1)).toBe('recipe');
    expect(text).toEqual({
      group: 'recipe',
      atSec: null,
      stale: textEdit,
      text: 'media.preflight.issues.recipeStale.sceneMissing {"target":"media.preflight.issues.recipeStale.targets.text {\\"text\\":\\"Σαλόνι με θέα στη θάλασσα και μεγάλα παρ…\\"}"}',
    });
    expect(cut.text).toBe('media.preflight.issues.recipeStale.conflict {"target":"media.preflight.issues.recipeStale.targets.transition"}');
  });
});
