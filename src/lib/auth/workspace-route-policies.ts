/**
 * @fileoverview **Οι δηλώσεις πολιτικής των πράξεων του χώρου** — ADR-801 §2.12.
 * @module lib/auth/workspace-route-policies
 *
 * Μία δήλωση **ανά πράξη**, με δύο καταναλωτές: το σύνορο (`withAuth(h, X)`) και το affordance
 * (`affordanceOf(ctx, X)`) της απάντησης που λέει στον browser αν να δείξει την ενέργεια. Πρότυπο Odoo `groups`:
 * όποιος αλλάξει το ταβάνι μιας πράξης, αλλάζει **μαζί** και το κουμπί της — δεν υπάρχει δεύτερο σημείο να ξεχαστεί.
 *
 * ⚠️ **ΤΑΒΑΝΙ, ΟΧΙ ΙΚΑΝΟΤΗΤΑ** (ADR-801 §2.11): `ADMINISTRATIVE_ROLES` κρίνεται στο Step 4, **πριν** τις ικανότητες,
 *    άρα **δεν αγοράζεται** από extra `admin_access` στο claim.
 */

import { ADMINISTRATIVE_ROLES } from './roles';
import type { RoutePolicy } from './route-policy';

/**
 * **Διαχείριση της ταυτότητας του χώρου**: λογότυπο (ανέβασμα · διαγραφή · επαναφορά έκδοσης · προεπισκόπηση) και
 * δεσμός με την επαφή του χώρου. Το `canEdit` του `GET /api/companies/identity` διαφημίζει **αυτή** την πράξη.
 */
export const WORKSPACE_IDENTITY_WRITE = {
  requiredGlobalRoles: ADMINISTRATIVE_ROLES,
} as const satisfies RoutePolicy;

/** **Ρυθμίσεις επεξεργασίας με AI** του χώρου (ενεργοποίηση/απενεργοποίηση σκοπών). */
export const AI_PROCESSING_WRITE = {
  requiredGlobalRoles: ADMINISTRATIVE_ROLES,
} as const satisfies RoutePolicy;
