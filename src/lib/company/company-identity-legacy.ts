/**
 * @module lib/company/company-identity-legacy
 * @enterprise ADR-964 §5 — το ΠΑΛΙΟ αντίγραφο ταυτότητας της Ρύθμισης Επιχείρησης, μόνο για ανάγνωση
 *
 * Τα έγγραφα `accounting_settings/{companyId}` που γράφτηκαν πριν από το ADR-964 κουβαλούν ακόμη επωνυμία,
 * ΑΦΜ, ΔΟΥ, ΓΕΜΗ, διεύθυνση, επικοινωνία και ΚΑΔ. **Κανείς δεν τα γράφει πια** και **κανείς δεν τα σβήνει**
 * (καμία αυτόματη διαγραφή): διαβάζονται μόνο
 * - ως **προσωρινή** ταυτότητα όσο ο χώρος δεν έχει συνδέσει επαφή εταιρείας (`identitySource: 'legacy'`)·
 * - από τον **έλεγχο μετάβασης**, που δείχνει στον άνθρωπο ό,τι διαφέρει από την επαφή.
 *
 * Καθαρή συνάρτηση, ανεκτική σε ωμά/ελλιπή έγγραφα: ό,τι δεν είναι string ⇒ κενό, ΚΑΔ χωρίς κωδικό ⇒ απών.
 */

import type { KadEntry } from '@/subapps/accounting/types/company';
import { kadEntryOf, type CompanyIdentity } from './company-identity';
import type { KadActivity } from '@/types/ContactFormTypes';

type StoredRecord = Readonly<Record<string, unknown>>;

function text(record: StoredRecord, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value.trim() : '';
}

function optionalText(record: StoredRecord, key: string): string | null {
  const value = text(record, key);
  return value === '' ? null : value;
}

function storedKad(value: unknown, type: KadEntry['type']): KadEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.code !== 'string' || raw.code.trim() === '') return null;
  return kadEntryOf({ ...(raw as unknown as KadActivity), code: raw.code.trim(), type });
}

function storedKads(value: unknown): KadEntry[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => storedKad(entry, 'secondary')).filter((entry): entry is KadEntry => entry !== null);
}

/** Το παλιό αντίγραφο ταυτότητας ενός αποθηκευμένου προφίλ (ή κενή ταυτότητα για `null`). */
export function legacyIdentityOf(stored: StoredRecord | null): CompanyIdentity {
  const record = stored ?? {};
  return {
    businessName: text(record, 'businessName'),
    vatNumber: text(record, 'vatNumber'),
    taxOffice: text(record, 'taxOffice'),
    gemiNumber: optionalText(record, 'gemiNumber'),
    address: text(record, 'address'),
    city: text(record, 'city'),
    postalCode: text(record, 'postalCode'),
    phone: optionalText(record, 'phone'),
    mobile: optionalText(record, 'mobile'),
    email: optionalText(record, 'email'),
    website: optionalText(record, 'website'),
    mainKad: storedKad(record.mainKad, 'primary'),
    secondaryKads: storedKads(record.secondaryKads),
  };
}
