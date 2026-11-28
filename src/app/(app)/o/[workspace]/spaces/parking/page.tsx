'use client';

import { Suspense } from 'react';
import { StaticPageLoading } from '@/core/states';
import { SpaceRoutes } from '@/components/spaces/space-routes';

// ADR-280 §11.8 Β4.3 — από το μητρώο, όχι στατικά: το chunk φέρνει τα κείμενά του (η κλειστότητα ονομάζει DXF/BIM).
const SpacesParking = SpaceRoutes.SpacesParking;

export default function ParkingPage() {
  return (
    <Suspense fallback={<StaticPageLoading />}>
      <SpacesParking />
    </Suspense>
  );
}
