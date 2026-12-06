/**
 * ADR-956 Δ59 · ADR-957 Δ3 — το `ReelEditor` με πηγές συνεδρίας δίνει στον επεξεργαστή recipe ΧΩΡΙΣ αποθήκευση, ΣΤΑΘΕΡΟ
 * όσο οι πηγές δεν αλλάζουν (αλλιώς το rebase θα έτρεχε σε κάθε render). Χωρίς πηγές ⇒ ο επεξεργαστής όπως πριν.
 */

import { render } from '@testing-library/react';

import type { EditorRecipeOptions } from '@/components/video-composer/editor/use-editor-recipe';
import type { TimelineAssets, TimelineAssetSources, VideoTimeline } from '@/lib/media/video-composer';

import { ReelEditor } from '../ReelStudioOverlay';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'el' } }),
}));

const seen: (EditorRecipeOptions | undefined)[] = [];

jest.mock('@/components/video-composer/editor/VideoEditorWorkspace', () => ({
  VideoEditorWorkspace: ({ recipe }: { readonly recipe?: EditorRecipeOptions }) => {
    seen.push(recipe);
    return null;
  },
}));

const TIMELINE = {} as VideoTimeline;
const ASSETS: TimelineAssets = new Map();
const SOURCES: TimelineAssetSources = { 'photo-0': 'https://cdn.example/photo_0.jpg' };
const EXIT = { kind: 'close', onClose: () => undefined } as const;

function editor(sessionSources?: TimelineAssetSources) {
  return (
    <ReelEditor prefix="listingReel" timeline={TIMELINE} assets={ASSETS} fileBase="listing-reel-x" exit={EXIT}
      leadingTabs={[]} sessionSources={sessionSources} />
  );
}

describe('ReelEditor — recipe συνεδρίας (ADR-956 Δ59)', () => {
  beforeEach(() => { seen.length = 0; });

  it('με πηγές ⇒ recipe χωρίς αποθηκευμένο, με ΑΥΤΕΣ τις πηγές, σταθερό ανάμεσα στα renders', () => {
    const view = render(editor(SOURCES));
    view.rerender(editor(SOURCES));
    expect(seen).toHaveLength(2);
    expect(seen[0]).toMatchObject({ initial: null, sources: SOURCES });
    expect(seen[1]).toBe(seen[0]);
    expect(() => seen[0]?.onChange({} as never)).not.toThrow();
  });

  it('χωρίς πηγές ⇒ κανένα recipe (ο επεξεργαστής όπως πριν, π.χ. Reel εταιρείας)', () => {
    render(editor());
    expect(seen).toEqual([undefined]);
  });
});
