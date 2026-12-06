/**
 * `useFractionalPlacement` — κλάσματα → % μέσω CSSOM· πεδίο που λείπει καθαρίζεται· μη πεπερασμένο ⇒ 0.
 */
import { render } from '@testing-library/react';
import { useRef } from 'react';

import { fractionToPercent, useFractionalPlacement, type FractionalPlacement } from '../useFractionalPlacement';

function Placed({ placement }: { readonly placement: FractionalPlacement }) {
  const ref = useRef<HTMLSpanElement>(null);
  useFractionalPlacement(ref, placement);
  return <span ref={ref} data-testid="placed" />;
}

describe('useFractionalPlacement', () => {
  it('writes left/width/top/height as percentages of the parent box', () => {
    const { getByTestId } = render(<Placed placement={{ start: 0.25, width: 0.5, top: 0.1, height: 0.2 }} />);
    const { style } = getByTestId('placed');
    expect([style.left, style.width, style.top, style.height]).toEqual(['25%', '50%', '10%', '20%']);
  });

  it('only `start` ⇒ only `left` (a playhead, a boundary)', () => {
    const { getByTestId } = render(<Placed placement={{ start: 0.4 }} />);
    const { style } = getByTestId('placed');
    expect(style.left).toBe('40%');
    expect([style.width, style.top, style.height]).toEqual(['', '', '']);
  });

  it('a field that goes away is CLEARED — no stale width from the previous placement', () => {
    const { getByTestId, rerender } = render(<Placed placement={{ start: 0.1, width: 0.3 }} />);
    rerender(<Placed placement={{ start: 0.2 }} />);
    const { style } = getByTestId('placed');
    expect(style.left).toBe('20%');
    expect(style.width).toBe('');
  });

  it('GUARD (ADR-957 §3.30): without `rotateDeg` no transform is written — the placement of every consumer is unchanged', () => {
    const { getByTestId } = render(<Placed placement={{ start: 0.25, width: 0.5, top: 0.1, height: 0.2 }} />);
    const { style } = getByTestId('placed');
    expect(style.transform).toBe('');
    expect([style.left, style.width, style.top, style.height]).toEqual(['25%', '50%', '10%', '20%']);
  });

  it('`rotateDeg` turns about the centre; going away clears it; non-finite ⇒ 0', () => {
    const { getByTestId, rerender } = render(<Placed placement={{ start: 0.1, rotateDeg: 30 }} />);
    const { style } = getByTestId('placed');
    expect(style.transform).toBe('rotate(30deg)');
    rerender(<Placed placement={{ start: 0.1, rotateDeg: Number.NaN }} />);
    expect(style.transform).toBe('rotate(0deg)');
    rerender(<Placed placement={{ start: 0.1 }} />);
    expect(style.transform).toBe('');
  });

  it('a non-finite value becomes 0, never NaN%', () => {
    expect(fractionToPercent(Number.NaN)).toBe('0%');
    expect(fractionToPercent(Number.POSITIVE_INFINITY)).toBe('0%');
    expect(fractionToPercent(0.125)).toBe('12.5%');
  });
});
