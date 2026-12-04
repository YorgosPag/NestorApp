/**
 * ADR-957 §3.18 — caption cues = the on-screen windows · SRT/VTT from the ONE cue list · the ONE preflight.
 */

import { VIDEO_CAPTION_RULES } from '@/config/media-constants';
import {
  captionCharCount,
  captionFileLines,
  formatCaptionTimestamp,
  readingDurationSec,
  serializeSrt,
  serializeVtt,
  timelineCaptionCues,
} from '../captions';
import { captionPreflightIssues, videoPreflight } from '../preflight';
import type { TimelineTextLayer } from '../timeline-types';
import { chapter, scene, timeline } from './timeline-fixtures';

function text(id: string, value: string, extra: Partial<TimelineTextLayer> = {}): TimelineTextLayer {
  return {
    id, kind: 'text', text: value, box: { x: 0.1, y: 0.4, w: 0.8, h: 0.2 }, fontSize: 0.03, fontWeight: 400,
    color: '#fff', align: 'center', verticalAlign: 'middle', ...extra,
  };
}

const caption = (id: string, value: string, startSec: number, endSec?: number) =>
  text(id, value, { role: 'caption', startSec, ...(endSec === undefined ? {} : { endSec }) });

describe('timelineCaptionCues', () => {
  it('takes ONLY caption layers, with their exact window shifted to video time, across scenes and chapters', () => {
    const tl = timeline([
      chapter('a', [scene('s1', 4, [text('name', 'ΑΚΜΗ'), caption('c1', 'Πρώτο', 1, 3)])]),
      chapter('b', [scene('s2', 5, [caption('c2', 'Δεύτερο', 0.5)])]),
    ]);
    expect(timelineCaptionCues(tl)).toEqual([
      { startSec: 1, endSec: 3, text: 'Πρώτο', sceneId: 's1', layerId: 'c1' },
      { startSec: 4.5, endSec: 9, text: 'Δεύτερο', sceneId: 's2', layerId: 'c2' },
    ]);
  });

  it('skips empty text and windows that never open', () => {
    const tl = timeline([chapter('a', [scene('s', 3, [caption('e', '   ', 0), caption('z', 'Τίποτα', 2, 2)])])]);
    expect(timelineCaptionCues(tl)).toEqual([]);
  });
});

describe('caption text rules', () => {
  it('counts NFC code points, spaces and punctuation included, a hard break as a space', () => {
    expect(captionCharCount('ά')).toBe(1);
    expect(captionCharCount('ά')).toBe(1);
    expect(captionCharCount('Γεια σου,\nκόσμε!')).toBe(16);
  });

  it('reading time stays inside the Netflix bounds', () => {
    expect(readingDurationSec('Ναι')).toBeCloseTo(VIDEO_CAPTION_RULES.minEventSec);
    expect(readingDurationSec('α'.repeat(500))).toBe(VIDEO_CAPTION_RULES.maxEventSec);
    expect(readingDurationSec('α'.repeat(34))).toBeCloseTo(2);
  });

  it('file lines are ≤ maxCharsPerLine and balanced, author breaks kept', () => {
    const lines = captionFileLines('Η εταιρεία μας χτίζει κατοικίες στην Αθήνα από το 1998 με αγάπη');
    expect(lines).toHaveLength(2);
    for (const line of lines) expect(captionCharCount(line)).toBeLessThanOrEqual(VIDEO_CAPTION_RULES.maxCharsPerLine);
    expect(Math.abs(lines[0].length - lines[1].length)).toBeLessThan(12);
    expect(captionFileLines('Α\nΒ')).toEqual(['Α', 'Β']);
  });
});

describe('SRT / VTT', () => {
  const cues = [
    { startSec: 0, endSec: 1.5, text: 'Α & <Β>', sceneId: 's', layerId: 'a' },
    { startSec: 3661.0004, endSec: 3662.9996, text: 'Γ', sceneId: 's', layerId: 'b' },
  ];

  it('formats timestamps per format, rounded to the millisecond', () => {
    expect(formatCaptionTimestamp(3661.0004, 'srt')).toBe('01:01:01,000');
    expect(formatCaptionTimestamp(3662.9996, 'vtt')).toBe('01:01:03.000');
    expect(formatCaptionTimestamp(-1, 'srt')).toBe('00:00:00,000');
  });

  it('SRT: numbered blocks, raw text', () => {
    expect(serializeSrt(cues)).toBe(
      '1\n00:00:00,000 --> 00:00:01,500\nΑ & <Β>\n\n2\n01:01:01,000 --> 01:01:03,000\nΓ\n',
    );
  });

  it('VTT: signature, dot milliseconds, escaped text', () => {
    expect(serializeVtt(cues)).toBe(
      'WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nΑ &amp; &lt;Β&gt;\n\n01:01:01.000 --> 01:01:03.000\nΓ\n',
    );
  });

  it('no cues ⇒ empty SRT, bare VTT', () => {
    expect(serializeSrt([])).toBe('');
    expect(serializeVtt([])).toBe('WEBVTT\n');
  });
});

describe('preflight', () => {
  it('reports a caption read too fast and one shown too briefly — never one that lingers', () => {
    const tl = timeline([chapter('a', [scene('s', 20, [
      caption('fast', 'α'.repeat(40), 0, 1),
      caption('brief', 'Ναι', 1, 1.5),
      caption('ok', 'α'.repeat(34), 2, 4),
      caption('long', 'Τέλος', 4),
    ])])]);
    const issues = captionPreflightIssues(tl);
    expect(issues.map((i) => [i.kind, 'cue' in i ? i.cue.layerId : ''])).toEqual([
      ['caption-too-fast', 'fast'],
      ['caption-too-brief', 'brief'],
    ]);
  });

  it('adds platform and safe-zone issues from the existing checks, in that order', () => {
    const tl = timeline([chapter('a', [scene('s', 1, [text('low', 'Κάτω', { box: { x: 0.1, y: 0.9, w: 0.8, h: 0.05 } })])])]);
    const kinds = videoPreflight({ timeline: tl, platforms: ['instagram-reels'] }).map((i) => i.kind);
    expect(kinds).toEqual(['platform', 'safe-zone']);
  });

  it('judges the codec only once it is known (ADR-957 §3.18): VP9 for Instagram ⇒ codec-not-accepted', () => {
    const tl = timeline([chapter('a', [scene('s', 5, [])])]);
    const codecIssues = (codec?: 'avc' | 'vp9') =>
      videoPreflight({ timeline: tl, platforms: ['instagram-reels'], codec })
        .filter((i) => i.kind === 'platform' && i.code === 'codec-not-accepted');
    expect(codecIssues('vp9')).toEqual([
      expect.objectContaining({ platform: 'instagram-reels', actual: 'vp9', limit: 'avc,hevc' }),
    ]);
    expect(codecIssues('avc')).toEqual([]);
    expect(codecIssues()).toEqual([]);
  });

  it('no platforms ⇒ captions only', () => {
    const tl = timeline([chapter('a', [scene('s', 1, [caption('fast', 'α'.repeat(40), 0, 1)])])]);
    expect(videoPreflight({ timeline: tl, platforms: [] }).map((i) => i.kind)).toEqual(['caption-too-fast']);
  });
});
