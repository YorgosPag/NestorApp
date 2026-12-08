/**
 * @jest-environment jsdom
 */

/**
 * ADR-588 Φ4α — η ζώνη θέσης στον `ParkingGeneralTab`, σε create ΚΑΙ edit, με «Καμία» ⇒ `null`.
 * Τα βαριά hooks (κτίριο, όροφος, αποθήκευση, εμπορικά, πρόταση ονόματος) είναι mock· το `SpaceCoreFields` και το
 * `LabeledSelect` είναι τα αληθινά. Το mock του `useSpaceGeneralSave` κρατά τα `onCreate`/`onUpdate`, ώστε το test
 * να «πατά αποθήκευση» όπως ο γονέας.
 * - Σ1: create ⇒ ο combobox της ζώνης ονομάζεται από την ετικέτα και δείχνει «Καμία».
 * - Σ2: create ⇒ η επιλογή φτάνει στην πρόταση κωδικού (`EntityCodeField.locationZone`).
 * - Σ3: create ⇒ η επιλογή φτάνει στο POST.
 * - Σ4: edit ⇒ δείχνει την αποθηκευμένη ζώνη· αλλαγή ⇒ PATCH `{ locationZone }`.
 * - Σ5: προβολή ⇒ ανενεργό.
 * - Σ6: edit ⇒ «Καμία» ⇒ PATCH `{ locationZone: null }` (ποτέ `''`, ποτέ ο φύλακας `none`).
 */

import * as React from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { installPointerEvents } from '@/test-utils/pointer-event';
import type { ParkingSpot } from '@/types/parking';

import { ParkingGeneralTab } from '../ParkingGeneralTab';

const mockCreate = jest.fn();
const mockSave = jest.fn();
const mockCodeProps = jest.fn();
const mockSaveConfig: { current: { onCreate: () => Promise<boolean>; onUpdate: () => Promise<boolean> } | null } = { current: null };

jest.mock('@/i18n/hooks/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => `t(${key})` }) }));
jest.mock('@/lib/telemetry', () => ({ createModuleLogger: () => ({ info: jest.fn() }) }));
jest.mock('@/hooks/useUnsavedEdits', () => ({ useUnsavedEdits: () => false }));
jest.mock('@/services/realtime/RealtimeService', () => ({ RealtimeService: { dispatch: jest.fn() } }));
jest.mock('@/services/parking-mutation-gateway', () => ({
  createParkingWithPolicy: (input: unknown) => mockCreate(input),
  updateParkingWithPolicy: jest.fn(),
}));
jest.mock('@/hooks/notifications/useParkingNotifications', () => ({ useParkingNotifications: () => ({ created: jest.fn() }) }));
jest.mock('@/components/shared/space-info/useSpaceBuildingLink', () => ({
  useSpaceBuildingLink: () => ({ linkedId: 'b1', getPayload: () => ({}) }),
}));
jest.mock('@/components/shared/space-info/useSpaceLocation', () => ({ useSpaceLocation: () => ({ section: null, hostFloor: null }) }));
jest.mock('@/components/shared/EntityCodeField', () => ({
  EntityCodeField: (props: { locationZone?: string }) => { mockCodeProps(props.locationZone); return null; },
}));
jest.mock('@/hooks/useVersionedSave', () => ({ useVersionedSave: () => ({ save: (payload: unknown) => mockSave(payload) }) }));
jest.mock('@/hooks/useSpaceGeneralSave', () => ({
  useSpaceGeneralSave: (config: { onCreate: () => Promise<boolean>; onUpdate: () => Promise<boolean> }) => {
    mockSaveConfig.current = config;
  },
}));
jest.mock('@/components/shared/commercial', () => ({
  SpaceCommercialCard: () => null,
  useSpaceCommercial: () => ({ patchAgainst: () => ({}) }),
}));
jest.mock('@/hooks/useSpaceNameSuggestion', () => ({
  useSpaceNameSuggestion: () => ({ handleNameChange: jest.fn(), handleTypeChange: jest.fn(), handleAreaChange: jest.fn() }),
}));
jest.mock('@/components/shared/space-info/DescriptionNotesCard', () => ({ DescriptionNotesCard: () => null }));

beforeAll(installPointerEvents);
beforeEach(() => {
  jest.clearAllMocks();
  mockSaveConfig.current = null;
  mockCreate.mockResolvedValue({ parkingSpotId: 'p-new' });
  mockSave.mockResolvedValue(undefined);
});

const ZONE = { name: 't(locationZone.label)' };
const spot = (extra: Partial<ParkingSpot> = {}): ParkingSpot => ({ id: 'p1', number: 'P-9', type: 'standard', ...extra });

async function choose(user: ReturnType<typeof userEvent.setup>, option: string) {
  await user.click(screen.getByRole('combobox', ZONE));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('ParkingGeneralTab — ζώνη θέσης', () => {
  it('Σ1: create ⇒ combobox με όνομα από την ετικέτα, δείχνει «Καμία»', () => {
    render(<ParkingGeneralTab parking={spot()} createMode isEditing />);
    expect(screen.getByRole('combobox', ZONE)).toHaveTextContent('t(parking:locationZone.none)');
  });

  it('Σ2: create ⇒ η επιλογή φτάνει στην πρόταση κωδικού', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<ParkingGeneralTab parking={spot()} createMode isEditing />);
    expect(mockCodeProps).toHaveBeenLastCalledWith(undefined);
    await choose(user, 't(parking:locationZone.underground)');
    expect(mockCodeProps).toHaveBeenLastCalledWith('underground');
  });

  it('Σ3: create ⇒ η επιλογή φτάνει στο POST', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<ParkingGeneralTab parking={spot()} createMode isEditing />);
    await choose(user, 't(parking:locationZone.underground)');
    await act(async () => { await mockSaveConfig.current?.onCreate(); });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate.mock.calls[0][0].payload.locationZone).toBe('underground');
  });

  it('Σ4: edit ⇒ δείχνει την αποθηκευμένη· αλλαγή ⇒ PATCH { locationZone }', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<ParkingGeneralTab parking={spot({ locationZone: 'pilotis' })} isEditing />);
    expect(screen.getByRole('combobox', ZONE)).toHaveTextContent('t(parking:locationZone.pilotis)');
    await choose(user, 't(parking:locationZone.rooftop)');
    await act(async () => { await mockSaveConfig.current?.onUpdate(); });
    expect(mockSave).toHaveBeenCalledWith({ locationZone: 'rooftop' });
  });

  it('Σ5: προβολή ⇒ ανενεργό', () => {
    render(<ParkingGeneralTab parking={spot({ locationZone: 'pilotis' })} isEditing={false} />);
    expect(screen.getByRole('combobox', ZONE)).toBeDisabled();
  });

  it('Σ6: edit ⇒ «Καμία» ⇒ PATCH { locationZone: null }', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<ParkingGeneralTab parking={spot({ locationZone: 'pilotis' })} isEditing />);
    await choose(user, 't(parking:locationZone.none)');
    await act(async () => { await mockSaveConfig.current?.onUpdate(); });
    expect(mockSave).toHaveBeenCalledWith({ locationZone: null });
  });
});
