/**
 * ADR-588 Φ4β — το «ανοιχτό;» του φύλλου «νέα θέση» (`ParkingQuickCreateSheet`) ζει στον `useParkingTabState`.
 * Ήταν μέσα στο νεκρό `useParkingCreateForm`, που σβήστηκε· το ζωντανό `ParkingTabContent` το διαβάζει
 * για να ανοίξει / κλείσει το φύλλο. Αν το κλειδί σταματήσει να ταξιδεύει, το κουμπί «Νέα θέση» δεν κάνει τίποτα.
 */

import { act, renderHook } from '@testing-library/react';

import { useParkingTabState } from '../useParkingTabState';

const mockT = (key: string) => key;
jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: mockT }),
}));

jest.mock('@/hooks/useMutationFailureFeedback', () => ({
  useMutationFailureFeedback: () => jest.fn(),
}));

jest.mock('@/hooks/useFloorLabel', () => ({
  useFloorLabel: () => () => '',
}));

jest.mock('@/hooks/useDeletionGuard', () => ({
  useDeletionGuard: () => ({ checkBeforeDelete: jest.fn(), BlockedDialog: () => null }),
}));

jest.mock('@/components/shared/commercial/useCommercialDraft', () => ({
  useCommercialDraft: () => ({ reset: jest.fn(), patchAgainst: () => ({}) }),
}));

const mockEmptyList = { items: [], status: 'ready', known: true, refetch: jest.fn(async () => undefined) };
jest.mock('@/components/building-management/shared/useBuildingSpaceList', () => ({
  useBuildingSpaceList: () => mockEmptyList,
}));

jest.mock('@/lib/api/enterprise-api-client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
}));

jest.mock('@/services/parking-mutation-gateway', () => ({
  deleteParkingWithPolicy: jest.fn(),
  updateParkingWithPolicy: jest.fn(),
}));

jest.mock('@/services/realtime/RealtimeService', () => ({
  RealtimeService: { dispatch: jest.fn() },
}));

describe('useParkingTabState — φύλλο «νέα θέση»', () => {
  it('ξεκινά κλειστό· setShowCreateForm(true) ⇒ ανοιχτό· setShowCreateForm(false) ⇒ ξανά κλειστό', () => {
    const { result } = renderHook(() => useParkingTabState({ buildingId: 'bld_A' }));
    expect(result.current.showCreateForm).toBe(false);

    act(() => result.current.setShowCreateForm(true));
    expect(result.current.showCreateForm).toBe(true);

    act(() => result.current.setShowCreateForm(false));
    expect(result.current.showCreateForm).toBe(false);
  });

  it('η νεκρή φόρμα δεν επιστρέφει: κανένα create*/creating/handleCreate/resetCreateForm στο αποτέλεσμα', () => {
    const { result } = renderHook(() => useParkingTabState({ buildingId: 'bld_A' }));
    const leaked = Object.keys(result.current).filter(
      (key) => /^(create[A-Z]|setCreate[A-Z]|creating$|handleCreate|resetCreateForm$)/.test(key),
    );
    expect(leaked).toEqual([]);
  });
});
