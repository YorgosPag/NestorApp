/**
 * @jest-environment jsdom
 *
 * ADR-957 §3.30 Π7 — the in-place text field turns WITH the layer it edits (Figma · Canva): a turned layer ⇒ the
 * textarea carries `transform: rotate(<the same angle>deg)`; an unturned one ⇒ no `transform` at all.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';

import { degToRad } from '@/lib/geometry/angle';
import type { TimelineTextLayer } from '@/lib/media/video-composer';
import { chapter, scene, timeline } from '@/lib/media/video-composer/__tests__/timeline-fixtures';

import { InlineTextEditor } from '../InlineTextEditor';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () =>
    jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation(),
}));

const TEXT: TimelineTextLayer = {
  id: 't', kind: 'text', text: 'Γεια', fontSize: 0.05, fontWeight: 400, color: '#fff',
  align: 'start', verticalAlign: 'top', box: { x: 0.1, y: 0.1, w: 0.4, h: 0.2 },
};
const TL = timeline([chapter('c', [scene('s', 2, [TEXT])])]);

function field(rotation: number): HTMLTextAreaElement {
  render(
    <InlineTextEditor layer={TEXT} box={TEXT.box} rotation={rotation} timeline={TL} frameHeightPx={400}
      layerName="t" onFinish={() => undefined} />,
  );
  return screen.getByRole('textbox') as HTMLTextAreaElement;
}

/** The degrees of a `rotate(<n>deg)` transform, or `null` when there is none. */
function turnDegOf(element: HTMLElement): number | null {
  const match = /^rotate\((-?[\d.e+-]+)deg\)$/.exec(element.style.transform);
  return match ? Number(match[1]) : null;
}

describe('InlineTextEditor — the field turns with the layer (ADR-957 §3.30)', () => {
  it('a turned layer ⇒ the textarea turns by the SAME angle, about its centre', () => {
    expect(turnDegOf(field(degToRad(30)))).toBeCloseTo(30, 9);
  });

  it('a turn the other way keeps its sign', () => {
    expect(turnDegOf(field(degToRad(-75)))).toBeCloseTo(-75, 9);
  });

  it('an unturned layer ⇒ no transform at all (the field as before §3.30)', () => {
    expect(field(0).style.transform).toBe('');
  });
});
