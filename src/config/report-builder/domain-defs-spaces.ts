/**
 * @module config/report-builder/domain-defs-spaces
 * @enterprise ADR-268 Phase 4a — A5 Parking + A6 Storage Domain Definitions
 *
 * Field schemas for parking spots and storage units.
 * Enums match actual Firestore data (SSoT = code).
 */

import { COLLECTIONS } from '@/config/firestore-collections';
import type { DomainDefinition } from './report-builder-types';
import { COMMERCIAL_STATUSES } from '@/constants/commercial-statuses';
import { OPERATIONAL_STATUSES } from '@/constants/operational-statuses';
import { PARKING_LOCATION_ZONES } from '@/types/parking';

/**
 * ADR-777 §8.60.20 — η λειτουργική κατάσταση χώρου έχει το ΙΔΙΟ λεξιλόγιο με τα ακίνητα, άρα και
 * τις ΙΔΙΕΣ ετικέτες τιμών (όχι τρίτο αντίγραφο ανά χώρο).
 */
const OPERATIONAL_STATUS_LABEL_PREFIX = 'domains.properties.enums.operationalStatus';

// ============================================================================
// Enum Constants (SSoT — match Firestore data)
// ============================================================================

const PARKING_TYPES = [
  'standard', 'handicapped', 'motorcycle', 'electric', 'visitor',
] as const;

// Η ζώνη parking: η ρίζα `PARKING_LOCATION_ZONES` του `@/types/parking` — εδώ ζούσε ομώνυμο τοπικό αντίγραφο.

const STORAGE_TYPES = [
  'large', 'small', 'basement', 'ground', 'special',
  'storage', 'parking', 'garage', 'warehouse',
] as const;

// 🧹 ADR-777 §8.60.20 — εδώ ζούσαν τα `PARKING_STATUSES` / `STORAGE_STATUSES` του παλιού ανάμεικτου
//    `status`. Η κατάσταση χώρου είναι πλέον δύο πεδία: `commercialStatus` + `operationalStatus`.

// ============================================================================
// A5 — Parking Spots
// ============================================================================

export const PARKING_DEFINITION: DomainDefinition = {
  id: 'parking',
  collection: COLLECTIONS.PARKING_SPACES,
  group: 'realestate',
  labelKey: 'domains.parking.label',
  descriptionKey: 'domains.parking.description',
  entityLink: { type: 'parking' },
  defaultSortField: 'number',
  defaultSortDirection: 'asc',
  fields: [
    {
      key: 'number',
      labelKey: 'domains.parking.fields.number',
      type: 'text',
      filterable: true,
      sortable: true,
      defaultVisible: true,
    },
    {
      key: 'code',
      labelKey: 'domains.parking.fields.code',
      type: 'text',
      filterable: true,
      sortable: true,
      defaultVisible: true,
    },
    {
      key: 'buildingId',
      labelKey: 'domains.parking.fields.building',
      type: 'text',
      filterable: true,
      sortable: false,
      defaultVisible: true,
      refDomain: 'buildings',
      refDisplayField: 'name',
    },
    {
      key: 'locationZone',
      labelKey: 'domains.parking.fields.locationZone',
      type: 'enum',
      filterable: true,
      sortable: true,
      defaultVisible: true,
      enumValues: PARKING_LOCATION_ZONES,
      enumLabelPrefix: 'domains.parking.enums.locationZone',
    },
    {
      key: 'type',
      labelKey: 'domains.parking.fields.type',
      type: 'enum',
      filterable: true,
      sortable: true,
      defaultVisible: true,
      enumValues: PARKING_TYPES,
      enumLabelPrefix: 'domains.parking.enums.type',
    },
    {
      key: 'operationalStatus',
      labelKey: 'domains.parking.fields.operationalStatus',
      type: 'enum',
      filterable: true,
      sortable: true,
      defaultVisible: false,
      enumValues: OPERATIONAL_STATUSES,
      enumLabelPrefix: OPERATIONAL_STATUS_LABEL_PREFIX,
    },
    {
      key: 'floor',
      labelKey: 'domains.parking.fields.floor',
      // ADR-903 §6 — αριθμός (παράγωγο του `floorId`), όπως στα ακίνητα.
      type: 'number',
      format: 'number',
      filterable: true,
      sortable: true,
      defaultVisible: true,
    },
    {
      key: 'area',
      labelKey: 'domains.parking.fields.area',
      type: 'number',
      filterable: true,
      sortable: true,
      defaultVisible: true,
      format: 'number',
    },
    {
      key: 'price',
      labelKey: 'domains.parking.fields.price',
      type: 'currency',
      filterable: true,
      sortable: true,
      defaultVisible: true,
      format: 'currency',
    },
    {
      key: 'commercialStatus',
      labelKey: 'domains.parking.fields.commercialStatus',
      type: 'enum',
      filterable: true,
      sortable: true,
      defaultVisible: false,
      // ADR-777 §8.60.18 — το ΕΝΑ λεξιλόγιο (ήταν τρίτο χειρόγραφο αντίγραφο, 4 τιμές).
      enumValues: COMMERCIAL_STATUSES,
      enumLabelPrefix: 'domains.parking.enums.commercialStatus',
    },
  ],
};

// ============================================================================
// A6 — Storage Units
// ============================================================================

export const STORAGE_DEFINITION: DomainDefinition = {
  id: 'storage',
  collection: COLLECTIONS.STORAGE,
  group: 'realestate',
  labelKey: 'domains.storage.label',
  descriptionKey: 'domains.storage.description',
  entityLink: { type: 'storage' },
  defaultSortField: 'name',
  defaultSortDirection: 'asc',
  fields: [
    {
      key: 'name',
      labelKey: 'domains.storage.fields.name',
      type: 'text',
      filterable: true,
      sortable: true,
      defaultVisible: true,
    },
    {
      key: 'code',
      labelKey: 'domains.storage.fields.code',
      type: 'text',
      filterable: true,
      sortable: true,
      defaultVisible: true,
    },
    {
      key: 'buildingId',
      labelKey: 'domains.storage.fields.building',
      type: 'text',
      filterable: true,
      sortable: false,
      defaultVisible: true,
      refDomain: 'buildings',
      refDisplayField: 'name',
    },
    {
      key: 'type',
      labelKey: 'domains.storage.fields.type',
      type: 'enum',
      filterable: true,
      sortable: true,
      defaultVisible: true,
      enumValues: STORAGE_TYPES,
      enumLabelPrefix: 'domains.storage.enums.type',
    },
    {
      key: 'operationalStatus',
      labelKey: 'domains.storage.fields.operationalStatus',
      type: 'enum',
      filterable: true,
      sortable: true,
      defaultVisible: false,
      enumValues: OPERATIONAL_STATUSES,
      enumLabelPrefix: OPERATIONAL_STATUS_LABEL_PREFIX,
    },
    {
      key: 'floor',
      labelKey: 'domains.storage.fields.floor',
      // ADR-903 §6 — αριθμός (παράγωγο του `floorId`), όπως στα ακίνητα.
      type: 'number',
      format: 'number',
      filterable: true,
      sortable: true,
      defaultVisible: true,
    },
    {
      key: 'area',
      labelKey: 'domains.storage.fields.area',
      type: 'number',
      filterable: true,
      sortable: true,
      defaultVisible: true,
      format: 'number',
    },
    {
      key: 'price',
      labelKey: 'domains.storage.fields.price',
      type: 'currency',
      filterable: true,
      sortable: true,
      defaultVisible: true,
      format: 'currency',
    },
    {
      key: 'commercialStatus',
      labelKey: 'domains.storage.fields.commercialStatus',
      type: 'enum',
      filterable: true,
      sortable: true,
      defaultVisible: false,
      // ADR-777 §8.60.18 — το ΕΝΑ λεξιλόγιο (ήταν τρίτο χειρόγραφο αντίγραφο, 4 τιμές).
      enumValues: COMMERCIAL_STATUSES,
      enumLabelPrefix: 'domains.storage.enums.commercialStatus',
    },
    {
      key: 'hasElectricity',
      labelKey: 'domains.storage.fields.hasElectricity',
      type: 'boolean',
      filterable: true,
      sortable: false,
      defaultVisible: false,
    },
    {
      key: 'hasWater',
      labelKey: 'domains.storage.fields.hasWater',
      type: 'boolean',
      filterable: true,
      sortable: false,
      defaultVisible: false,
    },
    {
      key: 'hasClimateControl',
      labelKey: 'domains.storage.fields.hasClimateControl',
      type: 'boolean',
      filterable: true,
      sortable: false,
      defaultVisible: false,
    },
  ],
};
