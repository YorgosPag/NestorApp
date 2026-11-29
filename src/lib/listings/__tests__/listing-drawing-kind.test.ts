/**
 * ADR-920 §14.13 Φ3 — **το λεξιλόγιο των σχεδίων** της δημόσιας αγγελίας (`listing-drawing-kind`).
 *
 *   Λ1  ωμή αποθηκευμένη τιμή ⇒ έγκυρη ή `null` (σκουπίδι/απουσία = «δεν ρωτήθηκε», ποτέ «κάτοψη»)
 *   Λ2  ο ΕΝΑΣ επιλογέας: ανά είδος, μόνο παρουσιάσιμα, `null` ⇒ στις κατόψεις όπως πάντα, με τη σειρά του εγγράφου
 *   Λ3  τι ανεβάζει ο άνθρωπος ανά κλάση: γη ⇒ τοπογραφικό · βίλα/μονοκατοικία ⇒ και τα δύο · διαμέρισμα/άγνωστο ⇒ κάτοψη
 */

import type { ListingDrawingKind } from '../listing-drawing-kind';
import {
  presentedDrawingsOf,
  readStoredDrawingKind,
  uploadableDrawingsOf,
} from '../listing-drawing-kind';
import type { ListingFloorplan } from '@/types/public-listing';

const drawingPlan = (name: string, drawing: ListingDrawingKind | null, provenance = 'declared'): ListingFloorplan => ({
  provenance,
  at: '2026-11-29T00:00:00.000Z',
  ...(provenance === 'inferred' ? { confirmedAt: null } : {}),
  value: { url: `https://shelf/${name}.webp`, width: 10, height: 10, altKey: 'k', sources: [], drawing },
} as ListingFloorplan);

describe('Λ1 readStoredDrawingKind', () => {
  it.each([['floor-plan', 'floor-plan'], ['plot-plan', 'plot-plan']] as const)('%s ⇒ %s', (raw, kind) => {
    expect(readStoredDrawingKind(raw)).toBe(kind);
  });

  it.each([undefined, null, '', 'Κάτοψη', 'floorplan', 3, {}])('%p ⇒ null', (raw) => {
    expect(readStoredDrawingKind(raw)).toBeNull();
  });
});

describe('Λ2 presentedDrawingsOf', () => {
  const floorplans = [
    drawingPlan('topo', 'plot-plan'),
    drawingPlan('ground', 'floor-plan'),
    drawingPlan('old', null),
    drawingPlan('guess', 'floor-plan', 'inferred'),
  ];
  const urls = (kind: ListingDrawingKind): string[] => presentedDrawingsOf({ floorplans }, kind).map((f) => f.value.url);

  it('κατόψεις: η δηλωμένη + η παλιά (`null`), όχι το τοπογραφικό, όχι η μη εγκεκριμένη μαντεψιά', () => {
    expect(urls('floor-plan')).toEqual(['https://shelf/ground.webp', 'https://shelf/old.webp']);
  });

  it('τοπογραφικά: μόνο όσα ΛΕΝΕ ότι είναι τοπογραφικά', () => {
    expect(urls('plot-plan')).toEqual(['https://shelf/topo.webp']);
  });
});

describe('Λ3 uploadableDrawingsOf', () => {
  it.each([
    ['plot', ['plot-plan']],
    ['Οικόπεδο', ['plot-plan']],
    ['villa', ['floor-plan', 'plot-plan']],
    ['Μονοκατοικία', ['floor-plan', 'plot-plan']],
    ['apartment', ['floor-plan']],
    [undefined, ['floor-plan']],
  ] as const)('%p ⇒ %p', (type, drawings) => {
    expect(uploadableDrawingsOf(type)).toEqual(drawings);
  });
});
