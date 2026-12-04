/**
 * ADR-957 §3.18 · §3.20 — THE registry of the editor's tabs: one entry per tab, unique ids, a translated label key
 * that exists in BOTH languages, and the default tab is one of them.
 */

import el from '@/i18n/locales/el/files-media.json';
import en from '@/i18n/locales/en/files-media.json';

import { AUDIO_TAB_ID, DEFAULT_TAB_ID, ENGINE_TABS, PREFLIGHT_TAB_ID, SUBTITLES_TAB_ID } from '../useVideoEditorTabs';

function lookup(json: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>(
    (node, part) => (node !== null && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
    json,
  );
}

describe('ENGINE_TABS', () => {
  const ids = ENGINE_TABS.map((tab) => tab.id);

  it('has unique ids and contains the default tab', () => {
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(DEFAULT_TAB_ID);
  });

  it('offers subtitles and preflight (§3.18)', () => {
    expect(ids).toEqual(expect.arrayContaining([SUBTITLES_TAB_ID, PREFLIGHT_TAB_ID]));
  });

  it('offers audio between subtitles and preflight (§3.19)', () => {
    expect(ids.indexOf(AUDIO_TAB_ID)).toBe(ids.indexOf(SUBTITLES_TAB_ID) + 1);
    expect(ids.indexOf(PREFLIGHT_TAB_ID)).toBe(ids.indexOf(AUDIO_TAB_ID) + 1);
  });

  it.each(['el', 'en'] as const)('every label key exists in %s', (language) => {
    const json = language === 'el' ? el : en;
    for (const tab of ENGINE_TABS) expect(typeof lookup(json, tab.labelKey)).toBe('string');
  });
});
