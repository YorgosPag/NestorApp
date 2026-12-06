'use client';

/**
 * ADR-957 §3.28 (Φ2β) — the colour of a text layer: ONE undo step per pick.
 *
 * 🔑 React's `onChange` on `<input type="color">` is the DOM `input` event: it fires on EVERY move inside the picker,
 *   so committing there would record dozens of steps for one choice. The commit listens to the DOM `change` event
 *   (the picker closed / the value was confirmed); `onChange` only keeps the field's own draft.
 * 🔑 A stored colour that is not `#rrggbb` (`toHexColour` ⇒ `null`) shows the picker at black but writes NOTHING
 *   until the person picks.
 *
 * @module components/video-composer/frame-edit/LayerColourField
 */

import { useEffect, useRef, useState } from 'react';

import { Input } from '@/components/ui/input';
import { toHexColour } from '@/lib/media/video-composer';

export interface LayerColourFieldProps {
  readonly id: string;
  readonly colour: string;
  readonly onCommit: (colour: string) => void;
}

const FALLBACK = '#000000';

export function LayerColourField({ id, colour, onCommit }: LayerColourFieldProps) {
  const ref = useRef<HTMLInputElement>(null);
  const stored = toHexColour(colour);
  const [draft, setDraft] = useState(stored ?? FALLBACK);

  useEffect(() => setDraft(stored ?? FALLBACK), [stored]);

  useEffect(() => {
    const input = ref.current;
    if (!input) return;
    const onChange = () => {
      if (input.value.toLowerCase() !== stored) onCommit(input.value.toLowerCase());
    };
    input.addEventListener('change', onChange);
    return () => input.removeEventListener('change', onChange);
  }, [stored, onCommit]);

  return (
    <Input
      ref={ref}
      id={id}
      type="color"
      value={draft}
      className="h-9 w-14 p-1"
      onChange={(event) => setDraft(event.target.value)}
    />
  );
}
