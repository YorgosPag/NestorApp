/**
 * @fileoverview **Οι λέξεις του ονόματος αρχείου στον SERVER** — ο ρητός μεταφραστής που περνά στο
 * `buildFileDisplayName` (ADR-031 §displayName · ADR-887).
 * @module upload/utils/file-display-labels.server
 *
 * 🔑 **Γιατί υπάρχει**: κάθε `displayName` γεννιέται στον server (dual-write DXF, `buildPendingFileRecordData`,
 * σάρωση προσφοράς). Εκεί δεν υπάρχει i18next, και ο παλιός σιωπηλός δρόμος γύριζε το **κλειδί** —
 * «floorplans floor-floorplan - SP» (58 αρχεία μετρημένα 2026-11-29). Ο μεταφραστής δένεται σε **ρητά**
 * bundles του `files.json`, όπως το `floor-label-bundle.ts`: ίδια κλειδιά με την UI, μόνο ο μεταφραστής αλλάζει.
 *
 * ⛔ Server-only επίτηδες: τα `files.json` (~88 KB ανά γλώσσα) δεν πρέπει να μπουν ποτέ στο bundle του browser.
 */

import 'server-only';

import elFiles from '@/i18n/locales/el/files.json';
import enFiles from '@/i18n/locales/en/files.json';
import { createBundleTranslate } from '@/i18n/bundle-translate';
import type { FileLabels } from './file-display-name-types';

/** Ο ΕΝΑΣ μεταφραστής ονομάτων αρχείων του server, ανά γλώσσα αποθήκευσης. */
export const SERVER_FILE_LABELS: FileLabels = {
  el: createBundleTranslate({ files: elFiles }, 'files', 'el'),
  en: createBundleTranslate({ files: enFiles }, 'files', 'en'),
};
