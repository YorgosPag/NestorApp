/**
 * @fileoverview **Ο κριτής εισόδου του `PUT /api/accounting/setup`** — υποχρεωτικά πεδία του **ρόλου** (ADR-ACC-000 §2 · ADR-964).
 * @module subapps/accounting/services/setup/company-setup-input
 *
 * 🔑 Καθαρό module (χωρίς `server-only`): ο **ίδιος** κριτής τρέχει στο route **και** στην άγκυρα συμβολαίου του σπορέα
 *    golden (ADR-875 §10, `scripts/__tests__/i18n-ssr-golden.test.ts`), ώστε σώμα που θα έπαιρνε 400 να κοκκινίζει ΤΟΠΙΚΑ.
 *
 * 🔑 ADR-964: επωνυμία, ΑΦΜ, ΔΟΥ, ΓΕΜΗ, διεύθυνση, επικοινωνία και ΚΑΔ **δεν** κρίνονται εδώ — ζουν στην επαφή της
 *    εταιρείας και τα κρίνει η φόρμα της επαφής. Σώμα που τα στέλνει ⇒ 400 με όνομα ({@link identityFieldsIn}).
 *
 * @compliance CLAUDE.md Enterprise Standards — zero `any`, SSoT, pure
 */

import { COMPANY_IDENTITY_FIELDS, type CompanyIdentityField } from '@/lib/company/company-identity';
import type { CompanySetupInput } from '../../types';

/** Ελέγχει αν η αίτηση σύνταξης έχει τα απαραίτητα πεδία του ρόλου — μήνυμα 400 ή `null`. */
export function validateSetupInput(data: Partial<CompanySetupInput>): string | null {
  if (!data.profession?.trim()) return 'profession is required';
  return null;
}

/**
 * Τα πεδία ταυτότητας που έστειλε το σώμα με **τιμή** (όχι `undefined`). Παλιός πελάτης που στέλνει ολόκληρη
 * τη φόρμα ⇒ η διαδρομή απαντά `IDENTITY_LIVES_ON_CONTACT` αντί να τα αγνοήσει σιωπηλά.
 */
export function identityFieldsIn(body: Readonly<Record<string, unknown>>): CompanyIdentityField[] {
  return COMPANY_IDENTITY_FIELDS.filter((field) => body[field] !== undefined);
}
