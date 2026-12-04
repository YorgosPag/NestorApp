/**
 * @fileoverview **Η ΜΙΑ ενσωμάτωση λογοτύπου** στα PDF της λογιστικής (τιμολόγιο · βεβαίωση ΑΠΥ).
 * @description Το jsPDF αποκωδικοποιεί το PNG σε ωμά pixels και, **χωρίς** ρητή συμπίεση, τα γράφει ασυμπίεστα:
 *   ΜΕΤΡΗΜΕΝΟ 2026-11-11 στο τιμολόγιο Α-7 — λογότυπο 1024×1024 (PNG 47 KB) ⇒ 3 MB χρώμα + 1 MB διαφάνεια, δηλαδή
 *   4,0 από τα 4,4 MB του PDF (και 6,1 MB το email). Με Flate (`'FAST'`) η εικόνα συμπιέζεται όπως και στο PNG· το
 *   JPEG γράφεται αυτούσιο (DCT). Το alias κάνει τη δεύτερη χρήση στο ίδιο έγγραφο αναφορά στο ίδιο αντικείμενο.
 *
 *   🔑 **Λογότυπο του χώρου (ADR-ACC-018 §17.3)**: μορφή από το asset (PNG/JPEG) και **aspect-fit** μέσα στο κουτί —
 *   τα λογότυπα σπάνια είναι τετράγωνα, και ως τη Φ1β ζωγραφίζονταν 25×25 mm παραμορφωμένα. Με website ⇒ όλο το
 *   λογότυπο είναι σύνδεσμος (μοτίβο `drawPdfAppBrand`, ADR-947 §11)· χωρίς ⇒ καμία περιοχή συνδέσμου. Το aspect-fit
 *   ζει στο `lib/company/brand-logo-print-box` — το ίδιο ρωτά και η προεπισκόπηση των Ρυθμίσεων.
 */

import type jsPDF from 'jspdf';

import type { PdfBrandImage } from '@/lib/company/brand-logo-image';
import { fitBrandLogoToPrintBox, type BrandLogoBox } from '@/lib/company/brand-logo-print-box';

/** Κουτί στη σελίδα (μονάδες του εγγράφου) — ο τύπος του SSoT `brand-logo-print-box`, όχι δεύτερη δήλωση. */
export type PdfLogoBox = BrandLogoBox;

const LOGO_IMAGE_ALIAS = 'accounting-logo';

/** Βάζει το λογότυπο (base64 PNG) συμπιεσμένο. */
export function drawPdfLogo(pdf: jsPDF, logoBase64: string, box: PdfLogoBox): void {
  pdf.addImage(`data:image/png;base64,${logoBase64}`, 'PNG', box.x, box.y, box.width, box.height, LOGO_IMAGE_ALIAS, 'FAST');
}

/**
 * Το λογότυπο του χώρου μέσα στο `box`, στη δική του αναλογία· `href !== null` ⇒ σύνδεσμος πάνω στο λογότυπο.
 * Επιστρέφει το κουτί που **πράγματι** ζωγραφίστηκε — ο καλών μετρά από εκεί το επόμενο στοιχείο.
 */
export function drawPdfBrandLogo(pdf: jsPDF, image: PdfBrandImage, box: PdfLogoBox, href: string | null): PdfLogoBox {
  const drawn = fitBrandLogoToPrintBox(image, box);
  pdf.addImage(image.bytes, image.format, drawn.x, drawn.y, drawn.width, drawn.height, `brand-logo-${image.sha256}`, 'FAST');
  if (href !== null) pdf.link(drawn.x, drawn.y, drawn.width, drawn.height, { url: href });
  return drawn;
}
