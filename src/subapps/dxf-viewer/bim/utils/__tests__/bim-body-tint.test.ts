/**
 * ADR-922 §3.15 B0 — the RAW body tint (view) vs the canvas device (`resolveBimBodyFill`).
 * The split must not move a single canvas pixel: the canvas answer is exactly the device applied to the raw tint.
 */
import type { BimCategory, ObjectStyle } from '../../../config/bim-object-styles';
import { adaptFillTintForCanvas } from '../../../config/adaptive-entity-color';
import { BIM_ARMED_BODY_FILL, resolveBimBodyTint } from '../bim-body-tint';
import { BIM_ARMED_BODY_FILL as REEXPORTED_ARMED, resolveBimBodyFill } from '../bim-body-fill';
import { hexToRgba } from '../bim-vg-fill-tint';

const FALLBACK = 'rgba(120, 130, 140, 0.18)';
const DARK_BG = '#000000';
const LIGHT_BG = '#ffffff';

const styles = (style: Partial<ObjectStyle>): Partial<Record<BimCategory, ObjectStyle>> => ({
  wall: { projectionPen: 1, cutPen: 3, ...style },
});

describe('resolveBimBodyTint — the raw view tint', () => {
  it('no V/G colour ⇒ the renderer palette fallback, untouched', () => {
    expect(resolveBimBodyTint('wall', 'cut', undefined, FALLBACK)).toBe(FALLBACK);
  });

  it('V/G cut colour on a cut member ⇒ that colour as the translucent tint', () => {
    expect(resolveBimBodyTint('wall', 'cut', styles({ cutColor: '#ff0000' }), FALLBACK)).toBe(hexToRgba('#ff0000', 0.2));
  });

  it('armed transform ⇒ the armed orange, over V/G and palette', () => {
    expect(resolveBimBodyTint('wall', 'cut', styles({ cutColor: '#ff0000' }), FALLBACK, true)).toBe(BIM_ARMED_BODY_FILL);
  });
});

describe('resolveBimBodyFill — the canvas device on top of the raw tint (no drift)', () => {
  it.each([DARK_BG, LIGHT_BG])('equals adaptFillTintForCanvas(raw tint) on bg %s', (bg) => {
    for (const objectStyles of [undefined, styles({ cutColor: '#2b2f36' }), styles({ projectionColor: '#1a73e8' })]) {
      for (const cut of ['cut', 'projection', 'beyond'] as const) {
        const raw = resolveBimBodyTint('wall', cut, objectStyles, FALLBACK);
        expect(resolveBimBodyFill('wall', cut, objectStyles, FALLBACK, bg)).toBe(adaptFillTintForCanvas(raw, bg));
      }
    }
  });

  it('armed orange is NOT background-adapted', () => {
    expect(resolveBimBodyFill('wall', 'cut', undefined, FALLBACK, DARK_BG, true)).toBe(BIM_ARMED_BODY_FILL);
  });

  it('re-exports the same armed constant (renderers importing it from bim-body-fill are unchanged)', () => {
    expect(REEXPORTED_ARMED).toBe(BIM_ARMED_BODY_FILL);
  });
});
