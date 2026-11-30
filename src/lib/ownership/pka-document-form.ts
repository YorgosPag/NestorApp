/**
 * @module lib/ownership/pka-document-form
 * @description **Τι ΕΙΔΟΥΣ έγγραφο είναι το ΠΚΑ που ανέβηκε** (ADR-900 §3.8.4) — καθαρή συνάρτηση, ένας ταξινομητής για
 * server (κρίση) και client (προειδοποίηση πριν την υποβολή).
 *
 * | Μορφή | Πότε | Τι σημαίνει για τον άνθρωπο |
 * |---|---|---|
 * | `sealed` | η ηλεκτρονική σφραγίδα επαληθεύτηκε | το ηλεκτρονικό ΠΚΑ του Κτηματολογίου |
 * | `native-unsigned` | κείμενο που διαβάζεται, χωρίς έγκυρη σφραγίδα | ψηφιακό αρχείο που δεν φέρει (πια) τη σφραγίδα |
 * | `scanned` | **καμία** στρώση κειμένου σε καμία σελίδα | σάρωση/φωτογραφία χαρτιού — μόνο εικόνα |
 * | `unreadable` | υπάρχει κείμενο, αλλά είναι σύμβολα (`hasReadableText` = όχι) | δεν είναι σάρωση, απλώς δεν διαβάζεται |
 *
 * 🔑 Η σάρωση κρίνεται από την **απουσία** κειμένου, όχι από την αποτυχία ανάγνωσης: ένα PDF με γραμματοσειρά χωρίς
 * αντιστοίχιση **δεν** λέγεται «σαρωμένο» στον άνθρωπο (θα του έδινε λάθος οδηγία).
 *
 * **Layering**: καθαρή — καμία εισαγωγή Firestore/δικτύου/pdfjs.
 */

import { hasReadableText } from '@/lib/pdf/pdf-page-text';
import type { PkaDocumentForm } from '@/types/ownership-verification';

export interface PkaDocumentFormInput {
  /** Η σφραγίδα επαληθεύτηκε γνήσια και το έγγραφο αναλλοίωτο. */
  readonly sealValid: boolean;
  /** Το κείμενο ανά σελίδα, όπως το έδωσε ο ΕΝΑΣ φορτωτής pdfjs (`extractPdfText`). */
  readonly pageTexts: ReadonlyArray<string>;
}

/** Ίδια είσοδος ⇒ ίδια μορφή. */
export function classifyPkaDocument(input: PkaDocumentFormInput): PkaDocumentForm {
  if (input.sealValid) return 'sealed';
  if (hasReadableText(input.pageTexts)) return 'native-unsigned';
  return input.pageTexts.every((page) => page.trim() === '') ? 'scanned' : 'unreadable';
}
