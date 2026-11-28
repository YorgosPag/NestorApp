'use client';

/**
 * `/admin/landing-heroes` — οι εικόνες ήρωα των `/` · `/pro` · `/stay` (ADR-881).
 * Εργαλείο του παρόχου, πάνω από όλους τους χώρους (`workspace-scope.ts` → `admin`).
 */

import { AdminRoutes } from '@/components/admin/admin-routes';

export default function LandingHeroesPage() {
  const LandingHeroes = AdminRoutes.AdminLandingHeroes;
  return <LandingHeroes />;
}
