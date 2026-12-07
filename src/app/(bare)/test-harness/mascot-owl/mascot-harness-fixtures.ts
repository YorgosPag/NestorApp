/**
 * ADR-957 §3.32 · ADR-956 Δ42β — test fixture of the mascot harness: ONE recorder of fill colours for every harness
 * test (no per-test copy, CHECK 3.28).
 */
import type { MascotRig, MascotShape, TimelineCanvasContext } from '@/lib/media/video-composer';

/** Every shape of a rig (eyes excluded: the shared painter draws them in shared colours). */
function shapesOf(rig: MascotRig): readonly MascotShape[] {
  const h = rig.head;
  return [
    ...rig.base, ...rig.body.shapes, ...rig.limbLeft.shapes, ...rig.limbRight.shapes,
    ...h.under, ...h.upperMouth, ...h.lowerMouth.shapes, ...h.over,
  ];
}

/** The `fixed` fill colours of a rig — its own colours, which no palette repaints. */
export function fixedFillsOf(rig: MascotRig): ReadonlySet<string> {
  return new Set(shapesOf(rig).flatMap((s) => (typeof s.fill === 'object' ? [s.fill.fixed] : [])));
}

/** The fixed fill colours `rig` has and `other` has not: a fill of these proves THAT character was painted. */
export function ownFixedFills(rig: MascotRig, other: MascotRig): readonly string[] {
  const theirs = fixedFillsOf(other);
  return [...fixedFillsOf(rig)].filter((c) => !theirs.has(c));
}

/** Records only the fill colours: enough to tell that a mascot (not a rectangle, not nothing) was painted. */
export function fillColourRecorder(fills: string[]): TimelineCanvasContext {
  const state: Record<string, unknown> = { fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1 };
  return new Proxy(state, {
    get: (obj, key: string) => (key in obj ? obj[key] : () => undefined),
    set: (obj, key: string, value: unknown) => {
      obj[key] = value;
      if (key === 'fillStyle') fills.push(String(value));
      return true;
    },
  }) as unknown as TimelineCanvasContext;
}
