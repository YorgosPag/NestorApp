/**
 * @fileoverview 📍 **ΤΑ ΣΧΕΔΙΑ ΩΣ ΒΑΣΗ ΤΩΝ ΘΕΣΕΩΝ ΛΗΨΗΣ** — δύο ενότητες, ένδειξη ανά σχέδιο (ADR-897 §3.10).
 * @related ../CaptureSpotFloorplanBadge.tsx · ../CaptureSpotWorkspaceProvider.tsx (`spotsOn`) ·
 *   owner-property/form/OwnerPropertyDossierSections.tsx
 *
 * Β1 — δημοσιευμένο σχέδιο ⇒ «Βάση για θέσεις λήψης» με τον αριθμό των τοποθετημένων **σε αυτό**, όχι σε άλλο;
 * Β2 — ξετικαρισμένο σχέδιο με θέσεις ⇒ «N δεν φαίνονται» (οι θέσεις δεν σβήστηκαν· έγιναν `orphaned`);
 * Β3 — ξετικαρισμένο σχέδιο χωρίς θέσεις ⇒ καμία ένδειξη;
 * Β4 — οι ενότητες: πρώτα «Κατόψεις & τοπογραφικά» με το κουμπί «Θέσεις λήψης», μετά «Φωτογραφίες»;
 * Β5 — καμία ενότητα σχεδίων όταν η κλάση δεν ανεβάζει σχέδια και δεν υπάρχουν;
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';

import type { PhotoCaptureSpot } from '@/lib/listings/photo-capture-spot';
import type { CaptureSurvey } from '@/lib/listings/capture-survey';
import { OwnerPropertyDossierSections } from '@/components/owner-property/form/OwnerPropertyDossierSections';

import { CaptureSpotFloorplanBadge } from '../CaptureSpotFloorplanBadge';
import { CaptureSpotWorkspaceProvider } from '../CaptureSpotWorkspaceProvider';
import type { CaptureSpotFloorplan, CaptureSpotPhoto } from '../capture-spot-types';

/** Το κλειδί μαζί με τις τιμές του — ώστε ο αριθμός να κρίνεται, όχι μόνο το κλειδί. */
jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => (values ? `${key} ${JSON.stringify(values)}` : key),
    isNamespaceReady: true,
  }),
}));

const PHOTOS: CaptureSpotPhoto[] = [
  { id: 'kitchen', name: 'Κουζίνα', thumbnailUrl: null, subject: {} },
  { id: 'living', name: 'Σαλόνι', thumbnailUrl: null, subject: {} },
  { id: 'garden', name: 'Κήπος', thumbnailUrl: null, subject: {} },
];
const plan = (id: string): CaptureSpotFloorplan => ({
  id, name: id, source: { kind: 'file', fileId: id, custody: 'personal' }, frame: null,
});
const spot = (floorplanFileId: string): PhotoCaptureSpot => ({
  floorplanFileId, x: 0.5, y: 0.5, headingRad: 0, fovRad: 1,
});

/** Κουζίνα + Σαλόνι στο ισόγειο, Κήπος στο τοπογραφικό. */
const DECLARED: CaptureSurvey = {
  spots: new Map([['kitchen', spot('ground')], ['living', spot('ground')], ['garden', spot('site')]]),
  north: new Map(),
};

function renderBadge(published: readonly string[], floorplanFileId: string, isPublished: boolean) {
  return render(
    <CaptureSpotWorkspaceProvider photos={PHOTOS} floorplans={published.map(plan)} declared={DECLARED}
      onSave={jest.fn()} custody="personal">
      <CaptureSpotFloorplanBadge floorplanFileId={floorplanFileId} published={isPublished} />
    </CaptureSpotWorkspaceProvider>,
  );
}

describe('ADR-897 §3.10 — η ένδειξη του σχεδίου', () => {
  it('Β1 — δημοσιευμένο: μετρά μόνο τις τοποθετημένες σε ΑΥΤΟ το σχέδιο', () => {
    renderBadge(['ground', 'site'], 'ground', true);
    expect(screen.getByText(/floorplanBadge\.base \{"placed":2\}/)).toBeTruthy();
  });

  it('Β2 — ξετικαρισμένο με θέσεις: λέει πόσες δεν φαίνονται', () => {
    renderBadge(['ground'], 'site', false);
    expect(screen.getByText(/floorplanBadge\.awaiting \{"orphaned":1\}/)).toBeTruthy();
  });

  it('Β3 — ξετικαρισμένο χωρίς θέσεις: τίποτα', () => {
    const { container } = renderBadge(['ground'], 'empty-plan', false);
    expect(container.textContent).toBe('');
  });
});

describe('ADR-897 §3.10 — οι ενότητες του φακέλου', () => {
  const row = (id: string) => <li key={id}>{id}</li>;

  it('Β4 — πρώτα τα σχέδια με το κουμπί των θέσεων, μετά οι φωτογραφίες', () => {
    render(
      <CaptureSpotWorkspaceProvider photos={PHOTOS} floorplans={[plan('ground')]} declared={DECLARED}
        onSave={jest.fn()} custody="personal">
        <OwnerPropertyDossierSections drawingActions={[<button key="up" type="button">upload-plan</button>]}
          drawingRows={[row('plan-row')]} photoAction={<button type="button">upload-photo</button>}
          photoRows={[row('photo-row')]} />
      </CaptureSpotWorkspaceProvider>,
    );
    const sections = screen.getAllByRole('region');
    expect(sections).toHaveLength(2);
    expect(within(sections[0]).getByRole('heading').textContent).toContain('drawingsTitle');
    expect(within(sections[0]).getByText('plan-row')).toBeTruthy();
    expect(within(sections[0]).getByRole('button', { name: /photoCaptureSpots\.trigger/ })).toBeTruthy();
    expect(within(sections[1]).getByRole('heading').textContent).toContain('photosTitle');
    expect(within(sections[1]).getByText('photo-row')).toBeTruthy();
  });

  it('Β5 — καμία ενότητα σχεδίων χωρίς κουμπιά και χωρίς σχέδια', () => {
    render(
      <OwnerPropertyDossierSections drawingActions={[]} drawingRows={[]}
        photoAction={<button type="button">upload-photo</button>} photoRows={[]} />,
    );
    const sections = screen.getAllByRole('region');
    expect(sections).toHaveLength(1);
    expect(within(sections[0]).getByText(/photosEmpty/)).toBeTruthy();
  });
});
