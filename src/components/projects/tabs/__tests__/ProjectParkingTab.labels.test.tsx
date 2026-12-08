/**
 * @fileoverview ADR-588 Φ4γ · ADR-696 — **Κ2**: η λίστα θέσεων του έργου δείχνει ΕΤΙΚΕΤΑ τύπου και ζώνης, όχι ωμό κλειδί.
 *
 * Το σφάλμα: οι χάρτες `PARKING_TYPE_LABELS` / `PARKING_LOCATION_ZONE_LABELS` του `types/parking.ts` έδιναν
 * `parking.types.electric` (τελεία, χωρίς ns) και η καρτέλα τα τύπωνε **χωρίς** `t()` ⇒ ο άνθρωπος έβλεπε το κλειδί.
 *
 * 🔑 Εκτελείται το πραγματικό `ProjectParkingTab`. Αντικαταστάτες υπάρχουν μόνο στα άκρα: δεδομένα, καρτέλες Radix,
 * κάτοψη, σήματα κατάστασης. Το `t` λύνει **μόνο** κλειδιά `parking:<ομάδα>.<φύλλο>` από το πραγματικό
 * `el/parking.json`· ό,τι άλλο επιστρέφεται ωμό, ώστε κλειδί χωρίς ns ή τιμή χωρίς `t()` να φαίνεται στην οθόνη.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import React from 'react';
import { render, screen } from '@testing-library/react';

import { useFirestoreParkingSpots } from '@/hooks/useFirestoreParkingSpots';
import type { Project } from '@/types/project';

import { ProjectParkingTab } from '../ProjectParkingTab';

type ParkingLocaleGroups = Record<'types' | 'locationZone', Record<string, string>>;

const elParking = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'src', 'i18n', 'locales', 'el', 'parking.json'), 'utf8'),
) as ParkingLocaleGroups;

function mockT(key: string): string {
  const match = /^parking:(types|locationZone)\.(.+)$/.exec(key);
  if (!match) return key;
  return elParking[match[1] as 'types' | 'locationZone'][match[2]] ?? key;
}

// --- Mocks (μόνο τα άκρα) ---

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: mockT }),
}));

jest.mock('@/hooks/useFirestoreParkingSpots', () => ({
  useFirestoreParkingSpots: jest.fn(),
}));

/** Οι καρτέλες Radix δείχνουν μόνο την ενεργή· εδώ αποδίδονται όλες, γιατί η ερώτηση είναι το περιεχόμενο της λίστας. */
jest.mock('@/components/ui/tabs', () => ({
  Tabs: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  TabsList: ({ children }: { children: React.ReactNode }) => <nav>{children}</nav>,
  TabsTrigger: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
  TabsContent: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
}));

jest.mock('../ProjectFloorplanTab', () => ({ ProjectFloorplanTab: () => null }));

jest.mock('@/components/shared/unit-status/SpaceStatusBadges', () => ({ SpaceStatusBadges: () => null }));

type Spot = ReturnType<typeof useFirestoreParkingSpots>['parkingSpots'][number];

const mockedSpots = useFirestoreParkingSpots as jest.MockedFunction<typeof useFirestoreParkingSpots>;

function renderWith(spots: Spot[]) {
  mockedSpots.mockReturnValue({
    parkingSpots: spots,
    loading: false,
    error: null,
  } as unknown as ReturnType<typeof useFirestoreParkingSpots>);
  render(<ProjectParkingTab data={{ id: 'p-1' } as Project} />);
}

// --- Tests ---

describe('ProjectParkingTab — ετικέτες τύπου και ζώνης θέσης (Κ2)', () => {
  it('Κ2: τύπος και ζώνη ⇒ η μεταφρασμένη ετικέτα, ποτέ το κλειδί', () => {
    renderWith([{ id: 'ps-1', number: 'P-01', type: 'electric', locationZone: 'pilotis' } as Spot]);

    expect(screen.getByText(elParking.types.electric)).toBeTruthy();
    expect(screen.getByText(elParking.locationZone.pilotis)).toBeTruthy();
    expect(screen.queryByText(/parking[.:]types\./)).toBeNull();
    expect(screen.queryByText(/parking[.:]locationZone\./)).toBeNull();
  });

  it('Κ2: χωρίς τύπο και ζώνη ⇒ «—», όχι κλειδί', () => {
    renderWith([{ id: 'ps-2', number: 'P-02' } as Spot]);

    // Στήλες: κωδικός · ΤΥΠΟΣ · κατάσταση · όροφος · ΖΩΝΗ · εμβαδόν · τιμή. Η κενή τιμή ΔΗΛΩΝΕΤΑΙ στο ΔΙΚΟ της κελί
    // (ένα μέτρημα «—» στη σελίδα θα το ικανοποιούσαν ο όροφος και το εμβαδόν, και δεν θα κοκκίνιζε ποτέ).
    const cells = screen.getAllByRole('cell');
    expect(cells[1].textContent).toBe('—');
    expect(cells[4].textContent).toBe('—');
    expect(screen.queryByText(/parking[.:]types\./)).toBeNull();
    expect(screen.queryByText(/parking[.:]locationZone\./)).toBeNull();
  });
});
