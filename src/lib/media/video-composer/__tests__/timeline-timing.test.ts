import {
  chapterDescriptionLines,
  formatChapterTimestamp,
  frameTimeSec,
  locateTimelineTime,
  timelineChapterMarkers,
  timelineDurationSec,
  timelineFrameCount,
  timelineGeometry,
} from '../timeline-timing';
import { chapter, scene, timeline } from './timeline-fixtures';

const twoChapters = timeline([
  chapter('a', [scene('a1', 2), scene('a2', 3)]),
  chapter('b', [scene('b1', 5)]),
]);

describe('timeline timing (ADR-957 Φ2 · Μ4)', () => {
  it('geometry comes from the profile', () => {
    expect(timelineGeometry(twoChapters)).toEqual({ width: 1080, height: 1920, fps: 30 });
    expect(timelineGeometry(timeline([], 'long'))).toEqual({ width: 1920, height: 1080, fps: 30 });
  });

  it('duration and frame count sum every scene of every chapter', () => {
    expect(timelineDurationSec(twoChapters)).toBe(10);
    expect(timelineFrameCount(twoChapters)).toBe(300);
    expect(timelineFrameCount(timeline([]))).toBe(1);
  });

  it('locates scene boundaries: a scene owns [start, end)', () => {
    expect(locateTimelineTime(twoChapters, 0)).toMatchObject({ chapterIndex: 0, sceneIndex: 0, localSec: 0 });
    expect(locateTimelineTime(twoChapters, 2)).toMatchObject({ chapterIndex: 0, sceneIndex: 1, sceneStartSec: 2, localSec: 0 });
    expect(locateTimelineTime(twoChapters, 5.5)).toMatchObject({ chapterIndex: 1, sceneIndex: 0, localSec: 0.5 });
  });

  it('clamps before the start and past the end; empty timeline ⇒ null', () => {
    expect(locateTimelineTime(twoChapters, -1)).toMatchObject({ chapterIndex: 0, sceneIndex: 0, localSec: 0 });
    expect(locateTimelineTime(twoChapters, 99)).toMatchObject({ chapterIndex: 1, sceneIndex: 0, localSec: 5 });
    expect(locateTimelineTime(timeline([]), 0)).toBeNull();
  });

  it('the last frame lands inside the last scene (deterministic in the frame index)', () => {
    const last = timelineFrameCount(twoChapters) - 1;
    const position = locateTimelineTime(twoChapters, frameTimeSec(twoChapters, last));
    expect(position?.scene.id).toBe('b1');
    expect(position?.localSec).toBeLessThan(5);
  });

  it('chapter markers and YouTube description lines', () => {
    expect(timelineChapterMarkers(twoChapters)).toEqual([
      { title: 'Chapter a', startSec: 0 },
      { title: 'Chapter b', startSec: 5 },
    ]);
    expect(chapterDescriptionLines(twoChapters)).toEqual(['0:00 Chapter a', '0:05 Chapter b']);
  });

  it('formats timestamps as m:ss and h:mm:ss', () => {
    expect(formatChapterTimestamp(0)).toBe('0:00');
    expect(formatChapterTimestamp(65.9)).toBe('1:05');
    expect(formatChapterTimestamp(3725)).toBe('1:02:05');
    expect(formatChapterTimestamp(-3)).toBe('0:00');
  });
});
