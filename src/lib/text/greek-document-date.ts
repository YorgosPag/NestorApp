/**
 * @module lib/text/greek-document-date
 * @description **Ημερομηνίες όπως τις τυπώνουν τα ελληνικά έγγραφα** (ΗΗ/ΜΜ/ΕΕΕΕ) — ΕΝΑ σημείο για τους αναγνώστες
 * πιστοποιητικών (ΠΕΑ `lib/energy-certificate/pea-text.ts` · ΠΚΑ `lib/ownership/pka-text.ts`, ADR-900 §3.8.4).
 *
 * - {@link STRICT_DMY_DATE}: ακριβώς `ΗΗ/ΜΜ/ΕΕΕΕ` — για έντυπα με **γνωστή** διάταξη (ΠΕΑ).
 * - {@link LENIENT_DMY_DATE}: `Η/Μ/ΕΕΕΕ` με `/`, `.` ή `-` — για σαρώσεις/OCR και έντυπα που δεν έχουν βαθμονομηθεί.
 *
 * Και τα δύο έχουν **τρεις** ομάδες (μέρα · μήνας · έτος)· η {@link calendarDayOfMatch} τις κάνει `YYYY-MM-DD` μέσω του
 * ΕΝΟΣ κριτή ύπαρξης ημέρας (`normalizeCalendarDay`, ADR-919) — ανύπαρκτη μέρα ⇒ `null`, ποτέ μαντεψιά.
 *
 * **Layering**: καθαρή.
 */

import { normalizeCalendarDay } from '@/lib/date-local';

/** `ΗΗ/ΜΜ/ΕΕΕΕ` — ομάδες: μέρα, μήνας, έτος. */
export const STRICT_DMY_DATE = String.raw`(\d{2})\/(\d{2})\/(\d{4})`;

/** `Η/Μ/ΕΕΕΕ` με `/` · `.` · `-` (και κενά γύρω τους, όπως τα δίνει το OCR) — ομάδες: μέρα, μήνας, έτος. */
export const LENIENT_DMY_DATE = String.raw`(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4})`;

/**
 * Η μέρα ενός ταιριάσματος του οποίου οι ομάδες `dayGroup`, `dayGroup+1`, `dayGroup+2` είναι μέρα · μήνας · έτος.
 * `null` όταν δεν υπάρχει ταίριασμα ή η μέρα δεν υπάρχει.
 */
export function calendarDayOfMatch(match: RegExpExecArray | null, dayGroup = 1): string | null {
  if (match === null) return null;
  const day = match[dayGroup];
  const month = match[dayGroup + 1];
  const year = match[dayGroup + 2];
  if (day === undefined || month === undefined || year === undefined) return null;
  return normalizeCalendarDay(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`);
}
