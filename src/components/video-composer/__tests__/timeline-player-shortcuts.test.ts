/**
 * ADR-957 · preview player — the keyboard map. Guards: the NLE keys mean what editors expect, and keys with
 * Ctrl / Meta / Alt are never taken from the browser (WCAG 2.1.4).
 */

import { timelinePlayerCommand, type ShortcutKey } from '../timeline-player-shortcuts';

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
