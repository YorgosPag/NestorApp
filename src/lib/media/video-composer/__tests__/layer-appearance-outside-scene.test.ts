/**
 * ADR-957 §3.21 (Κ1) — μέτρηση: πώς φέρεται το `layerAppearanceAt` ΕΞΩ από [0, διάρκεια σκηνής].
 *
 * Με το μοντέλο handles (κεντραρισμένη μετάβαση) η εξερχόμενη σκηνή ζωγραφίζεται σε localSec > διάρκεια και η
 * εισερχόμενη σε localSec < 0. Αυτό το αρχείο καρφώνει τη ΣΗΜΕΡΙΝΗ συμπεριφορά, ώστε όποια απόφαση παρθεί για τη
 * ζώνη μετάβασης να είναι ρητή (και να κοκκινίσει εδώ αν αλλάξει χωρίς να το πει κανείς).
 */
import { layerAppearanceAt } from '../layer-animation';
import type { TimelineRectLayer } from '../timeline-types';

const AT_REST = { opacity: 1, dx: 0, dy: 0, scale: 1 };
const base: TimelineRectLayer = { id: 'r', kind: 'rect', fill: '#fff', box: { x: 0, y: 0, w: 1, h: 1 } };
const fade = { kind: 'fade' as const, durationSec: 1, easing: 'linear' as const };

describe('layerAppearanceAt outside the scene (ADR-957 §3.21 measurement)', () => {
  it('a layer lasting to the scene end WITHOUT exit is at rest at the end — and vanishes right after it', () => {
    expect(layerAppearanceAt(base, 4, 4)).toEqual(AT_REST);
    expect(layerAppearanceAt(base, 4.01, 4)).toBeNull();
  });

  it('a layer starting at 0 WITHOUT entry is at rest at 0 — and absent right before it', () => {
    expect(layerAppearanceAt(base, 0, 4)).toEqual(AT_REST);
    expect(layerAppearanceAt(base, -0.01, 4)).toBeNull();
  });

  it('a layer WITH exit at the scene end is already hidden at the end (opacity 0), absent after', () => {
    const layer = { ...base, exit: fade };
    expect(layerAppearanceAt(layer, 4, 4)?.opacity).toBe(0);
    expect(layerAppearanceAt(layer, 4.5, 4)).toBeNull();
  });

  it('a layer WITH entry at 0 is hidden at 0 (opacity 0), absent before', () => {
    const layer = { ...base, enter: fade };
    expect(layerAppearanceAt(layer, 0, 4)?.opacity).toBe(0);
    expect(layerAppearanceAt(layer, -0.5, 4)).toBeNull();
  });

  it('evaluating at the clamped time [0, duration] gives the «freeze» of the scene edge for every case', () => {
    const clampAt = (layer: TimelineRectLayer, t: number) => layerAppearanceAt(layer, Math.min(4, Math.max(0, t)), 4);
    expect(clampAt(base, 4.5)).toEqual(AT_REST);
    expect(clampAt(base, -0.5)).toEqual(AT_REST);
    expect(clampAt({ ...base, exit: fade }, 4.5)?.opacity).toBe(0);
    expect(clampAt({ ...base, enter: fade }, -0.5)?.opacity).toBe(0);
    expect(clampAt({ ...base, startSec: 1 }, -0.5)).toBeNull();
    expect(clampAt({ ...base, endSec: 3 }, 4.5)).toBeNull();
  });
});
