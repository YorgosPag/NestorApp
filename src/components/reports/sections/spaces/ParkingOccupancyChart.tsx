'use client';

/**
 * @module reports/sections/spaces/ParkingOccupancyChart
 * @enterprise ADR-265 — Parking spaces by availability, operational status and type
 * @enterprise ADR-777 §8.60.20 — λεπτό περιτύλιγμα του κοινού `SpaceStatusChart`
 */

import { PARKING_TYPES } from '@/types/parking';

import { SpaceStatusChart, type SpaceStatusChartData } from './SpaceStatusChart';

/**
 * ADR-696 Φ4δ-2 — οι τύποι έρχονται από τη ΡΙΖΑ `PARKING_TYPES`· εδώ ζούσε τοπικό αντίγραφο με το ίδιο όνομα,
 * που σκίαζε τη ρίζα.
 */
export function ParkingOccupancyChart(props: SpaceStatusChartData) {
  return <SpaceStatusChart kind="parking" sectionId="parking-occupancy" typeKeys={PARKING_TYPES} {...props} />;
}
