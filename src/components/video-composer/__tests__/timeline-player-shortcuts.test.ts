/**
 * ADR-957 · preview player — the keyboard map. Guards: the NLE keys mean what editors expect, and keys with
 * Ctrl / Meta / Alt are never taken from the browser (WCAG 2.1.4).
 */

import { adjacentCutFrame, timelinePlayerCommand, type ShortcutKey } from '../timeline-player-shortcuts';

function key(k: string, mods: Partial<Omit<ShortcutKey, 'key'>> = {}): ShortcutKey {
  return { key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...mods };
}

describe('timelinePlayerCommand', () => {
  it.each([
    [' ', { kind: 'toggle' }],
    ['k', { kind: 'stop' }],
    ['J', { kind: 'shuttle', direction: -1 }],
    ['l', { kind: 'shuttle', direction: 1 }],
    ['ArrowLeft', { kind: 'step', frames: -1 }],
    ['ArrowRight', { kind: 'step', frames: 1 }],
    ['Home', { kind: 'seek', to: 'start' }],
    ['End', { kind: 'seek', to: 'end' }],
  ])('%p ⇒ %p', (k, expected) => {
    expect(timelinePlayerCommand(key(k), 30)).toEqual(expected);
  });

  it('Shift + arrows jump one second of frames', () => {
    expect(timelinePlayerCommand(key('ArrowRight', { shiftKey: true }), 30)).toEqual({ kind: 'step', frames: 30 });
    expect(timelinePlayerCommand(key('ArrowLeft', { shiftKey: true }), 25)).toEqual({ kind: 'step', frames: -25 });
  });

  it.each(['ctrlKey', 'metaKey', 'altKey'] as const)('leaves %s combinations to the browser', (mod) => {
    expect(timelinePlayerCommand(key('ArrowRight', { [mod]: true }), 30)).toBeNull();
    expect(timelinePlayerCommand(key(' ', { [mod]: true }), 30)).toBeNull();
  });

  it('ignores keys that are not shortcuts', () => {
    expect(timelinePlayerCommand(key('a'), 30)).toBeNull();
    expect(timelinePlayerCommand(key('Enter'), 30)).toBeNull();
  });
});

describe('scene cuts (ADR-957 §3.17)', () => {
  it('↑ / ↓ go to the previous / next edit point', () => {
    expect(timelinePlayerCommand(key('ArrowUp'), 30)).toEqual({ kind: 'cut', direction: -1 });
    expect(timelinePlayerCommand(key('ArrowDown'), 30)).toEqual({ kind: 'cut', direction: 1 });
    expect(timelinePlayerCommand(key('ArrowDown', { ctrlKey: true }), 30)).toBeNull();
  });

  it('adjacentCutFrame: nearest cut strictly before / after, the start and the end count as edit points', () => {
    const cuts = [30, 60, 90];
    expect(adjacentCutFrame(cuts, 45, 1, 119)).toBe(60);
    expect(adjacentCutFrame(cuts, 60, 1, 119)).toBe(90);
    expect(adjacentCutFrame(cuts, 95, 1, 119)).toBe(119);
    expect(adjacentCutFrame(cuts, 45, -1, 119)).toBe(30);
    expect(adjacentCutFrame(cuts, 30, -1, 119)).toBe(0);
    expect(adjacentCutFrame([], 10, 1, 119)).toBe(119);
    expect(adjacentCutFrame([], 10, -1, 119)).toBe(0);
  });
});
