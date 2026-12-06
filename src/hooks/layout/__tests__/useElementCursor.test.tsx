/**
 * ADR-957 §3.30 — `useElementCursor`: κέρσορας μέσω ref, όχι inline style (N.3).
 */

import { render } from '@testing-library/react';
import { useRef } from 'react';

import { useElementCursor } from '../useElementCursor';

function Probe({ cursor }: { readonly cursor: string | null }) {
  const ref = useRef<HTMLSpanElement>(null);
  useElementCursor(ref, cursor);
  return <span ref={ref} data-probe="" />;
}

const probe = () => document.querySelector<HTMLElement>('[data-probe]');

describe('useElementCursor', () => {
  it('βάζει την τιμή στο στοιχείο (και data-URL, που δεν μπορεί να είναι κλάση)', () => {
    render(<Probe cursor={'url("data:image/png;base64,ABC") 12 12, nesw-resize'} />);
    expect(probe()?.style.getPropertyValue('cursor')).toContain('nesw-resize');
  });

  it('αλλαγή τιμής ⇒ νέα τιμή · null ⇒ καθαρίζει', () => {
    const { rerender } = render(<Probe cursor="ns-resize" />);
    expect(probe()?.style.getPropertyValue('cursor')).toBe('ns-resize');
    rerender(<Probe cursor="ew-resize" />);
    expect(probe()?.style.getPropertyValue('cursor')).toBe('ew-resize');
    rerender(<Probe cursor={null} />);
    expect(probe()?.style.getPropertyValue('cursor')).toBe('');
  });
});
