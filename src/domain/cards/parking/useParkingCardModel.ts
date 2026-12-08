'use client';

/**
 * 🅿️ PARKING CARD VIEW-MODEL HOOK (ADR-585)
 *
 * Shared derived model for ParkingGridCard + ParkingListCard. Stats ΚΑΙ ετικέτα τύπου είναι ίδια στις δύο όψεις:
 * η ετικέτα τύπου από το ΕΝΑ `parkingTypeDisplayKey` (`lib/parking/parking-label-keys`, ADR-696 Φ4δ). Ως τότε οι δύο
 * όψεις ρωτούσαν ΔΙΑΦΟΡΕΤΙΚΑ λεξιλόγια (grid: το υποσύνολο-διπλότυπο `general.types.*` · list: `types.*`), και η θέση
 * χωρίς τύπο έδειχνε εφευρημένο «Κανονική»· πλέον «Άγνωστος», όπως ο κάδος των στατιστικών.
 * Τα σήματα κατάστασης έρχονται από το ΕΝΑ SSoT των μονάδων (ADR-777 §8.60.20).
 *
 * @see ADR-585 Domain card view-model hook SSoT
 */

import { useMemo } from 'react';

import type { StatItem } from '@/design-system';
import { buildCardSubtitle } from '@/domain/cards/shared/card-subtitle';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { useFloorLabel } from '@/hooks/useFloorLabel';
import { hostedFloorRef } from '@/lib/floor/hosted-floor';
import { parkingTypeDisplayKey } from '@/lib/parking/parking-label-keys';
import { spaceStatusBadges, UNIT_STATUS_NAMESPACE } from '@/lib/units/unit-status-badges';

import { floorStat, areaStat, priceStat } from '../shared/spot-card-stats';
import type { CardViewModel } from '../shared/card-model.types';
import type { ParkingSpotAdapter } from './parking-types';

/**
 * Build the shared Parking card view-model (ίδιο για grid και list).
 */
export function useParkingCardModel(parking: ParkingSpotAdapter): CardViewModel {
  const { t } = useTranslation(['parking', UNIT_STATUS_NAMESPACE]);
  const floorLabel = useFloorLabel();

  /** Build stats array (identical across views): level → area → price */
  const stats = useMemo<StatItem[]>(() => {
    return [
      // ADR-903 §6 — αριθμός ΚΑΙ είδος από το ένα σύνορο ανάγνωσης (πυλωτή ≠ ισόγειο).
      floorStat(floorLabel(hostedFloorRef(parking)), t('card.stats.level')),
      areaStat(parking.area, t('card.stats.area')),
      priceStat(parking, t('card.stats.price'), t),
    ].filter((s): s is StatItem => s !== null);
  }, [parking, t, floorLabel]);

  /** Διάθεση (από το `commercialStatus`) + λειτουργική εξαίρεση — ποτέ το παλιό ανάμεικτο πεδίο. */
  const badges = useMemo(() => spaceStatusBadges(parking, t), [parking, t]);

  /** Ετικέτα τύπου για τον υπότιτλο· κενό ή άγνωστο ⇒ «Άγνωστος», ποτέ ωμή τιμή ή εφευρημένη προεπιλογή. */
  const typeLabel = useMemo(() => t(parkingTypeDisplayKey(parking.type)), [parking.type, t]);

  // ADR-233: number = human title (e.g. "Θέση 1"), code = system identifier in subtitle
  const title = parking.number || parking.code || parking.id;

  return {
    entityType: 'parking',
    title,
    subtitle: buildCardSubtitle(typeLabel, parking.code),
    badges,
    stats,
    ariaLabel: t('card.ariaLabel', { name: title }),
  };
}
