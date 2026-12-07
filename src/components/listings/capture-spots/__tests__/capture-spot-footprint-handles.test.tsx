/**
 * @fileoverview 🧭 **Γ2 — οι 8 λαβές του αποτυπώματος στην οθόνη** — `CaptureSpotFootprintHandles` (ADR-897 §3.14 ·
 * CompassHandle SSoT Φ4 · ADR-957 §3.30).
 * @related ../CaptureSpotFootprintHandles.tsx · lib/geometry/compass-handle.ts
 *
 * Χρυσό: ο literal πίνακας των 8 προσήμων γράφεται ΕΔΩ. Κάθε λαβή κάθεται στο κέντρο ± πρόσημο·μισή διάσταση (στον
 * τοπικό χώρο, μετά την περιστροφή), και η ετικέτα της λέει «γωνία» (πλάτος + ύψος) ή «πλευρά» (μία διάσταση).
 */

import React from 'react';
import { render } from '@testing-library/react';

import type { FootprintGeometry } from '@/lib/listings/photo-capture-footprint';

import { CaptureSpotFootprintHandles } from '../CaptureSpotFootprintHandles';
import { captureSpotMetrics } from '../capture-spot-metrics';

const IMAGE = { width: 1200, height: 800 };
const LABELS = { scale: 'SCALE', side: 'SIDE', rotate: 'ROTATE' } as const;
const noop = () => undefined;

/** x δεξιά, y κάτω· `0` = η λαβή δεν πιάνει αυτόν τον άξονα. */
const GOLDEN_SIGN = {
  n: { x: 0, y: -1 }, ne: { x: 1, y: -1 }, e: { x: 1, y: 0 }, se: { x: 1, y: 1 },
  s: { x: 0, y: 1 }, sw: { x: -1, y: 1 }, w: { x: -1, y: 0 }, nw: { x: -1, y: -1 },
} as const;

// Κέντρο (600, 400)· πλάτος 0,25·1200 = 300, ύψος 300·0,5 = 150.
const SPOT: FootprintGeometry = { x: 0.5, y: 0.5, headingRad: 0, extent: 0.25, aspect: 0.5 };

function renderHandles(spot: FootprintGeometry) {
  const { container } = render(
    <svg>
      <CaptureSpotFootprintHandles spot={spot} image={IMAGE} metrics={captureSpotMetrics(IMAGE)} labels={LABELS}
        onHandle={() => noop} />
    </svg>,
  );
  return new Map([...container.querySelectorAll('rect[data-footprint-handle]')].map((rect) => {
    const x = Number(rect.getAttribute('x'));
    const y = Number(rect.getAttribute('y'));
    const size = Number(rect.getAttribute('width'));
    return [rect.getAttribute('data-footprint-handle'), {
      cx: x + size / 2, cy: y + size / 2, title: rect.querySelector('title')?.textContent,
    }] as const;
  }));
}

describe('🧭 Γ2 — CaptureSpotFootprintHandles: 8 λαβές, η καθεμία στη ΔΙΚΗ της θέση', () => {
  it('ακριβώς οι 8 λαβές της πυξίδας', () => {
    expect([...renderHandles(SPOT).keys()].sort()).toEqual(Object.keys(GOLDEN_SIGN).sort());
  });

  it.each(Object.entries(GOLDEN_SIGN))('%s — αγύριστο: κέντρο ± πρόσημο·μισή διάσταση · ετικέτα γωνίας/πλευράς', (handle, sign) => {
    const at = renderHandles(SPOT).get(handle);
    expect(at?.cx).toBeCloseTo(600 + sign.x * 150, 6);
    expect(at?.cy).toBeCloseTo(400 + sign.y * 75, 6);
    expect(at?.title).toBe(sign.x !== 0 && sign.y !== 0 ? LABELS.scale : LABELS.side);
  });

  it.each(Object.entries(GOLDEN_SIGN))('%s — στραμμένο 90° δεξιόστροφα: η λαβή γυρίζει μαζί με το σχήμα', (handle, sign) => {
    // Τοπικό (x, y) ⇒ οθόνη (−y, x) για 90° δεξιόστροφα (y κάτω).
    const at = renderHandles({ ...SPOT, headingRad: Math.PI / 2 }).get(handle);
    expect(at?.cx).toBeCloseTo(600 - sign.y * 75, 6);
    expect(at?.cy).toBeCloseTo(400 + sign.x * 150, 6);
  });
});
