/**
 * @fileoverview **Η δημόσια, αμετάβλητη διεύθυνση του λογοτύπου εταιρείας** — ο ΕΝΑΣ συναρμολογητής (ADR-951 §4.11).
 * @module lib/company/brand-logo-public-url
 * @related app/api/public/brand-logo/[fileId] (ο σερβιτόρος) · server/company/brand-logo-public-read.server (ο αναγνώστης)
 *
 * 🔑 **Αδιαφανές, αμετάβλητο asset link** (πρότυπο Stripe `files.stripe.com/links/<id>`): κλειδί το `fileId` μιας
 *    έκδοσης του `companies/{id}/brand_logo_versions/{fileId}` — ένα URL δείχνει **ένα** σύνολο bytes για πάντα, άρα
 *    `immutable`. Ποτέ το id του χώρου στο URL (το Odoo το βάζει, `/web/image/res.company/{id}/logo` — εδώ όχι).
 * 🔑 Same-origin **διαδρομή**, όχι απόλυτο URL: η βιτρίνα web τη χρησιμοποιεί αυτούσια· το email την κάνει απόλυτη με
 *    τον ΕΝΑ κανόνα origin των εικόνων email (`emailAssetUrl`, `lib/http/public-origin`).
 *
 * ⛔ **ΚΑΘΑΡΟ MODULE** — μηδέν I/O.
 */

import { API_ROUTES } from '@/config/domain-constants';

/** Η δημόσια διαδρομή της έκδοσης `fileId` του λογοτύπου. */
export function brandLogoPublicPath(fileId: string): string {
  return API_ROUTES.PUBLIC_BRAND_LOGO(fileId);
}
