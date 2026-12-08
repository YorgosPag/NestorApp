'use client';
/* eslint-disable custom/no-hardcoded-strings */

/**
 * @fileoverview Parking Quick Filters for Sales — ADR-199
 * @description Δύο σειρές (διάθεση · τύπος θέσης) πάνω στο κοινό `SalesSpaceQuickFilters`
 *   (ADR-777 §8.60.20)· εδώ μένει μόνο το λεξιλόγιο τύπων της θέσης.
 */

import { COMMON_NAMESPACES } from '@/i18n/namespace-bundles';
import React from 'react';
import { Car, Accessibility, Bike, Zap, Users, type LucideIcon } from 'lucide-react';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { TypeFilterOption } from '@/components/shared/TypeQuickFilters';
import { parkingTypeLabelKey } from '@/lib/parking/parking-label-keys';
import { PARKING_TYPES, type ParkingSpotType } from '@/types/parking';
import { SalesSpaceQuickFilters, type SalesSpaceQuickFilterSelection } from './SalesSpaceQuickFilters';

/** ADR-696 Φ4δ-2 — το εικονίδιο ανά τύπο, ΔΕΜΕΝΟ στη ρίζα: νέος τύπος χωρίς εικονίδιο δεν μεταγλωττίζεται. */
const PARKING_TYPE_ICONS: Record<ParkingSpotType, LucideIcon> = {
  standard: Car,
  handicapped: Accessibility,
  motorcycle: Bike,
  electric: Zap,
  visitor: Users,
};

/** Οι επιλογές τύπου, παραγόμενες από τη ρίζα `PARKING_TYPES` (σειρά και σύνολο) και το ΕΝΑ κλειδί ετικέτας. */
const TYPE_OPTIONS: TypeFilterOption[] = PARKING_TYPES.map((type) => ({
  value: type,
  label: parkingTypeLabelKey(type),
  icon: PARKING_TYPE_ICONS[type],
  tooltip: parkingTypeLabelKey(type),
}));

export function ParkingQuickFilters(props: SalesSpaceQuickFilterSelection) {
  const { t } = useTranslation(COMMON_NAMESPACES);
  return (
    <SalesSpaceQuickFilters
      {...props}
      typeOptions={TYPE_OPTIONS}
      ariaLabels={{
        status: t('salesParking.quickFilters.statusAriaLabel'),
        type: t('salesParking.quickFilters.typeAriaLabel'),
      }}
    />
  );
}
