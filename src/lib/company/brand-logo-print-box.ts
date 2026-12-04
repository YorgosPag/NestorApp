/**
 * @fileoverview **Η ΜΙΑ γεωμετρία του τυπωμένου λογοτύπου** — το κουτί της κεφαλίδας, η απόσταση ως το κείμενο και το
 *   aspect-fit (ADR-ACC-018 §17.3).
 * @module lib/company/brand-logo-print-box
 * @related subapps/accounting/services/pdf/pdf-logo (ζωγραφίζει στο PDF) ·
 *   components/settings/company/brand/BrandLogoPaper (η προεπισκόπηση των Ρυθμίσεων)
 *
 * 🔑 **Προεπισκόπηση = ό,τι τυπώνεται**: το PDF και το «χαρτί» των Ρυθμίσεων ρωτούν **εδώ** — όχι δύο αναλογίες
 *    γραμμένες χωριστά (ήταν `LOGO = {45,25}` + `aspect-[9/5]`). Το PDF ξεκινά τον εκδότη από το **πραγματικό** πλάτος
 *    που ζωγραφίστηκε, άρα και η προεπισκόπηση δείχνει αυτό το σχήμα, όχι το κουτί.
 * ⚠️ Καθαρό — κανένα jsPDF, κανένα React· εισάγεται από browser και server.
 */

/** Ορθογώνιο σε μονάδες του εγγράφου (mm στο PDF). */
export interface BrandLogoBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Οι εγγενείς διαστάσεις της εικόνας (px) — μόνο η αναλογία τους μετρά. */
export interface BrandLogoImageSize {
  readonly width: number;
  readonly height: number;
}

/** Το κουτί του λογοτύπου στην κεφαλίδα (mm): τετράγωνο ⇒ 25×25, οριζόντιο ⇒ ως 45 mm πλάτος. */
export const BRAND_LOGO_PRINT_BOX = { width: 45, height: 25 } as const;

/** Απόσταση λογοτύπου → κείμενο εκδότη (mm). */
export const BRAND_LOGO_PRINT_GAP = 4;

/**
 * **Aspect-fit**: το μεγαλύτερο κουτί με την αναλογία της εικόνας που χωράει στο `box`, κολλημένο πάνω-αριστερά (εκεί
 * ξεκινά και το κείμενο του εκδότη). Μη θετικές διαστάσεις ⇒ ολόκληρο το κουτί (ποτέ `NaN` στη σελίδα).
 */
export function fitBrandLogoToPrintBox(image: BrandLogoImageSize, box: BrandLogoBox): BrandLogoBox {
  if (!(image.width > 0 && image.height > 0)) return box;
  const scale = Math.min(box.width / image.width, box.height / image.height);
  return { x: box.x, y: box.y, width: image.width * scale, height: image.height * scale };
}
