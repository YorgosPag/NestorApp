/**
 * @fileoverview 🧭 **Γ — ο κέρσορας των λαβών του crop region είναι βέλος αλλαγής μεγέθους, όχι χέρι**
 * (ADR-366 §C.6.Q6 · ADR-957 §3.30 · CompassHandle SSoT Φ6).
 * @related ../CropRegionOverlay.tsx · lib/cursor/resize-cursor.ts · hooks/layout/useElementCursor.ts
 *
 * ΝΕΑ συμπεριφορά (η διόρθωση): ΚΟΚΚΙΝΟ πριν από τη Φ6 σκόπιμα (`cursor-pointer` = χέρι), πράσινο μετά.
 * Το ορθογώνιο δεν γυρίζει ⇒ ο κέρσορας είναι η εγγενής λέξη του `resizeCursorFor(h)`.
 * Θόρυβος jsdom από το `canvas.getContext` (δεν υπάρχει canvas): γνωστός, δεν κοκκινίζει.
 */

import React from 'react';
import { render } from '@testing-library/react';

import { resizeCursorFor } from '@/lib/cursor/resize-cursor';
import type { CompassHandle } from '@/lib/geometry/compass-handle';

import { CropRegionOverlay } from '../CropRegionOverlay';
import { useCropRegionStore } from '../CropRegionStore';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const ALL: readonly CompassHandle[] = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'];

afterEach(() => {
  useCropRegionStore.getState().reset();
});

describe('CropRegionOverlay — κέρσορας λαβών', () => {
  it('8 λαβές, η καθεμία με τον κέρσορα του resizeCursorFor και χωρίς cursor-pointer', () => {
    useCropRegionStore.setState({
      editState: 'editing',
      rectangle: { x: 0.2, y: 0.3, w: 0.4, h: 0.3 },
      showPreview: true,
    });
    const { container } = render(<CropRegionOverlay />);
    const handles = Array.from(container.querySelectorAll<HTMLElement>('[data-crop-handle]'));

    expect(handles.map((el) => el.dataset.cropHandle).sort()).toEqual([...ALL].sort());
    for (const el of handles) {
      const handle = el.dataset.cropHandle as CompassHandle;
      expect(el.style.cursor).toBe(resizeCursorFor(handle));
      expect(el.className).not.toContain('cursor-pointer');
    }
  });
});
