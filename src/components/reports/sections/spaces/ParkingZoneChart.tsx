'use client';

/**
 * @module reports/sections/spaces/ParkingZoneChart
 * @enterprise ADR-265 — Parking spaces by zone
 * @enterprise ADR-710 §11.6
 */

import '@/lib/design-system';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ReportSection,
  ReportCategoryPies,
  buildCategoryPie,
  ReportEmptyState,
  type ReportCategorySlice,
} from '@/components/reports/core';
import { PARKING_LOCATION_ZONES } from '@/types/parking';

// Οι ζώνες = η ρίζα `PARKING_LOCATION_ZONES` (`@/types/parking`)· τα κλειδιά locale `spaces.parking.zones.*` την ακολουθούν.

interface ParkingZoneChartProps {
  data: ReportCategorySlice[];
  loading?: boolean;
}

export function ParkingZoneChart({ data, loading }: ParkingZoneChartProps) {
  const { t } = useTranslation('reports');

  const charts = useMemo(
    () => [
      buildCategoryPie(t, {
        data,
        labelKey: 'chart.category.zone',
        keys: PARKING_LOCATION_ZONES,
        keyPrefix: 'spaces.parking.zones',
      }),
    ],
    [data, t],
  );

  if (!loading && data.length === 0) {
    return (
      <ReportSection title={t('spaces.parking.zoneTitle')} id="parking-zone">
        <ReportEmptyState type="no-data" />
      </ReportSection>
    );
  }

  return (
    <ReportSection
      title={t('spaces.parking.zoneTitle')}
      description={t('spaces.parking.zoneDescription')}
      id="parking-zone"
    >
      <ReportCategoryPies charts={charts} />
    </ReportSection>
  );
}
