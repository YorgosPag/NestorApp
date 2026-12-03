/**
 * =============================================================================
 * 🏢 ENTERPRISE FILE DISPLAY NAME — UTILITIES
 * =============================================================================
 *
 * Pure helpers for display name generation: date formatting (filename-safe),
 * string sanitization, search normalization, and the purpose→label map.
 *
 * @module upload/utils/file-display-name-utils
 * @enterprise ADR-031 - Canonical File Storage System
 * @enterprise ADR-314 Phase C.5.7 — SRP split from file-display-name.ts
 *
 * SSoT NOTE: `formatDateForFilename` is semantically distinct from the SSoT
 * `formatDateForDisplay` in `@/lib/intl-domain` which takes an ISO string
 * and returns `dd/mm/yyyy` (slashes) for UI forms. This helper takes a
 * `Date` and returns `dd-mm-yyyy` (dashes) — filesystem-safe for export
 * filenames.
 */

import { STUDY_ENTRIES } from '@/config/upload-entry-points/entries-studies';
import {
  DOCUMENTS_MEDIA_CONFIG,
  PHOTOS_MEDIA_CONFIG,
  VIDEOS_MEDIA_CONFIG,
} from '@/lib/files/media-tabs/media-tab-configs';

// ============================================================================
// 🏢 ENTERPRISE: PURPOSE → ENTRY POINT LABEL MAP (ADR-191)
// ============================================================================
// Built once at module init. Maps study purposes to their i18n labels.
// Used as fallback when customTitle is not provided.

export const purposeToLabelMap = new Map<string, { el: string; en: string }>(
  STUDY_ENTRIES.map((e) => [e.purpose, e.label])
);

// ============================================================================
// 🏢 ENTERPRISE: ROUTING PURPOSES — «σε ποια καρτέλα», όχι «τι είναι» (ADR-366 §B.4, 2026-12-03)
// ============================================================================

/**
 * Τα κλειδιά σκοπού των γενικών καρτελών πολυμέσων — **από το SSoT των καρτελών**, όχι χειρόγραφη λίστα.
 * Ο σκοπός μιας τέτοιας καρτέλας είναι σκέτο κλειδί (`photo` — καρτέλα έργου) ή `${prefix}-${purposeKey}`
 * (`parking-photo` · `storage-video` · `dossier-document`, βλ. `mediaTabPurpose`).
 */
const ROUTING_PURPOSE_KEYS: ReadonlySet<string> = new Set([
  PHOTOS_MEDIA_CONFIG.purposeKey,
  VIDEOS_MEDIA_CONFIG.purposeKey,
  DOCUMENTS_MEDIA_CONFIG.purposeKey,
]);

/**
 * **Ο σκοπός λέει μόνο σε ποια καρτέλα ανήκει το αρχείο** — η κατηγορία («Φωτογραφίες») το λέει ήδη, άρα δεν
 * προσθέτει λέξη στο όνομα. Ήταν «Φωτογραφίες purposes.photo» σε κάθε φωτογραφία έργου χωρίς τίτλο: κανένας από
 * αυτούς τους σκοπούς δεν έχει (ούτε πρέπει να έχει) ετικέτα, γιατί «Φωτογραφίες Φωτογραφία» δεν λέει τίποτα.
 * Ένας **περιγραφικός** σκοπός (`exterior` · `floorplan`) δεν είναι ποτέ routing — το φυλάει test.
 */
export function isRoutingPurpose(purpose: string): boolean {
  return ROUTING_PURPOSE_KEYS.has(purpose.slice(purpose.lastIndexOf('-') + 1));
}

/**
 * Format date for export filename (dashes, filesystem-safe)
 *
 * Renamed from `formatDateForDisplay` (ADR-314 Phase C.5.7) to avoid SSoT
 * collision with `@/lib/intl-domain`::formatDateForDisplay which returns
 * slash-separated dates for UI forms.
 *
 * @example formatDateForFilename(new Date('2026-04-18')) // "18-04-2026"
 */
export function formatDateForFilename(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
}

/**
 * Sanitize string for filename (remove special chars, keep Greek/Latin/digits)
 */
export function sanitizeForFilename(str: string): string {
  return str
    .replace(/[^a-zA-Z0-9Α-Ωα-ωάέήίόύώΐΰ\s\-_]/g, '') // Keep Greek, Latin, numbers
    .replace(/\s+/g, '_') // Replace spaces with underscores
    .replace(/_{2,}/g, '_') // Remove multiple underscores
    .replace(/^_|_$/g, '') // Remove leading/trailing underscores
    .trim();
}

/**
 * Normalize filename string for sorting/search (lowercase, NFD accents, alphanumeric only — distinct from greek-text SSoT which uses normalizeGreekText wrapper)
 */
export function normalizeFileNameForSearch(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove accents
    .replace(/[^a-z0-9\s]/g, '') // Keep only alphanumeric
    .replace(/\s+/g, ' ')
    .trim();
}
