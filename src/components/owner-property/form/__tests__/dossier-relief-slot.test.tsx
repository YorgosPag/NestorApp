/**
 * @fileoverview 🏔️ ADR-866 §2.15 Φ3 — «Δημιούργησε ανάγλυφο από αυτό» στη γραμμή του φακέλου.
 *
 *   Ρ1  κουμπί ΜΟΝΟ όταν: τοπογραφικό · μετρημένα υψόμετρα > 0 · υπάρχει θέση «Ανάγλυφο» (παραλήπτης)
 *   Ρ2  «δεν ξέρουμε ακόμη» (παλιά μέθοδος / χωρίς manifest) ⇒ ΚΑΝΕΝΑ κουμπί — ποτέ ψεύτικη υπόσχεση
 *   Ρ3  το πάτημα στέλνει ΑΥΤΟ το αρχείο από τον ΦΡΟΥΡΟΥΜΕΝΟ proxy (ποτέ `downloadUrl`) · `type="button"` (καμία υποβολή)
 *
 * | Μετάλλαξη | Κοκκινίζει |
 * |---|---|
 * | κουμπί χωρίς έλεγχο υψομέτρων | Ρ1 «0 υψόμετρα» · Ρ2 |
 * | κουμπί χωρίς παραλήπτη | Ρ1 «χωρίς θέση» |
 * | bytes από `downloadUrl` | Ρ3 |
 */

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import React from 'react';

import {
  resetTerrainSourceChannel,
  useTerrainSourceReceiver,
  useTerrainSourceRequest,
} from '@/components/terrain/survey-import/terrain-source-request';
import type { ListingDrawingKind } from '@/lib/listings/listing-drawing-kind';
import { PUBLISH_RASTER_METHOD, type PublishRaster } from '@/services/floorplans/publish-raster';
import type { FileRecord } from '@/types/file-record';

import { useDossierReliefSlot } from '../use-dossier-relief-slot';

jest.mock('@/i18n/hooks/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const BUTTON = 'property-market:offer.media.dossier.reliefFromDrawing';
const PATH = 'people/u/entities/property_dossier/pdos_1/domains/admin/categories/documents/files/file_a.dxf';

function fileWith(publishRaster: PublishRaster | undefined): FileRecord {
  return {
    id: 'file_a', displayName: 'topo.dxf', ext: 'dxf', storagePath: PATH,
    downloadUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/token-url', publishRaster,
  } as unknown as FileRecord;
}

const ready = (over: Partial<Extract<PublishRaster, { status: 'ready' }>> = {}): PublishRaster => ({
  status: 'ready', width: 10, height: 10, renderedAt: '2026-12-01T00:00:00.000Z', method: PUBLISH_RASTER_METHOD.dxf, ...over,
});

function Row({ file, kind }: { readonly file: FileRecord; readonly kind: ListingDrawingKind }) {
  const slot = useDossierReliefSlot('pdos_1');
  return <>{slot(file, kind)}</>;
}

beforeEach(() => resetTerrainSourceChannel());

describe('useDossierReliefSlot', () => {
  it('Ρ1 — τοπογραφικό με υψόμετρα και θέση «Ανάγλυφο» ⇒ κουμπί', () => {
    renderHook(() => useTerrainSourceReceiver('pdos_1'));
    render(<Row file={fileWith(ready({ surveySpotHeights: 12 }))} kind="plot-plan" />);
    expect(screen.getByRole('button', { name: BUTTON })).toHaveAttribute('type', 'button');
  });

  it.each([
    ['0 υψόμετρα', ready({ surveySpotHeights: 0 }), 'plot-plan', true],
    ['κάτοψη', ready({ surveySpotHeights: 12 }), 'floor-plan', true],
    ['χωρίς θέση', ready({ surveySpotHeights: 12 }), 'plot-plan', false],
  ] as const)('Ρ1 — %s ⇒ κανένα κουμπί', (_label, raster, kind, receiver) => {
    if (receiver) renderHook(() => useTerrainSourceReceiver('pdos_1'));
    render(<Row file={fileWith(raster)} kind={kind} />);
    expect(screen.queryByRole('button', { name: BUTTON })).toBeNull();
  });

  it.each([
    ['χωρίς manifest', undefined],
    ['παλιότερη μέθοδος', ready({ method: PUBLISH_RASTER_METHOD.dxf - 1, surveySpotHeights: 12 })],
  ])('Ρ2 — %s («δεν ξέρουμε») ⇒ κανένα κουμπί', (_label, raster) => {
    renderHook(() => useTerrainSourceReceiver('pdos_1'));
    render(<Row file={fileWith(raster)} kind="plot-plan" />);
    expect(screen.queryByRole('button', { name: BUTTON })).toBeNull();
  });

  it('Ρ3 — το πάτημα στέλνει ΑΥΤΟ το αρχείο από τον φρουρούμενο proxy, όχι από το `downloadUrl`', () => {
    renderHook(() => useTerrainSourceReceiver('pdos_1'));
    const request = renderHook(() => useTerrainSourceRequest('pdos_1'));
    render(<Row file={fileWith(ready({ surveySpotHeights: 12 }))} kind="plot-plan" />);
    act(() => fireEvent.click(screen.getByRole('button', { name: BUTTON })));
    expect(request.result.current).toEqual(expect.objectContaining({ fileId: 'file_a', fileName: 'topo.dxf' }));
    expect(request.result.current?.url).toContain('/api/storage/file/');
    expect(request.result.current?.url).not.toContain('firebasestorage');
  });
});
