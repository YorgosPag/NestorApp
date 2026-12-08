/**
 * ADR-696 Φ4δ — Κ6: η ετικέτα τύπου της κάρτας θέσης (grid ΚΑΙ list, ίδιο view-model) έρχεται από το ΕΝΑ
 * `parkingTypeDisplayKey`. Θέση χωρίς τύπο ⇒ «Άγνωστος» (ίδιο κλειδί με τον κάδο των στατιστικών), όχι εφευρημένο
 * «Κανονική»· τιμή εκτός λεξιλογίου ⇒ επίσης «Άγνωστος», ποτέ η ωμή τιμή δεδομένων.
 */

import { renderHook } from '@testing-library/react';

import { useParkingCardModel } from '../useParkingCardModel';
import type { ParkingSpotAdapter } from '../parking-types';

const mockT = (key: string) => `t(${key})`;
jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: mockT }),
}));

jest.mock('@/hooks/useFloorLabel', () => ({
  useFloorLabel: () => () => '',
}));

function subtitleOf(type: string | undefined): string | undefined {
  const parking: ParkingSpotAdapter = { id: 'park_1', number: 'Θ-1', type };
  return renderHook(() => useParkingCardModel(parking)).result.current.subtitle;
}

describe('useParkingCardModel — ετικέτα τύπου (Κ6)', () => {
  it('τύπος της ρίζας ⇒ το κλειδί του', () => {
    expect(subtitleOf('electric')).toBe('t(parking:types.electric)');
  });

  it('θέση χωρίς τύπο ⇒ «Άγνωστος», όχι εφευρημένο «Κανονική»', () => {
    expect(subtitleOf(undefined)).toBe('t(parking:types.unknown)');
    expect(subtitleOf('')).toBe('t(parking:types.unknown)');
  });

  it('τιμή εκτός λεξιλογίου ⇒ «Άγνωστος», ποτέ η ωμή τιμή', () => {
    expect(subtitleOf('underground')).toBe('t(parking:types.unknown)');
  });
});
