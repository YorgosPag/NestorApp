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

import { ADMINISTRATIVE_ROLES, BYPASS_ROLES } from './roles';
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

/**
 * **Ανάγνωση του καταλόγου εταιρειών ΟΛΗΣ της πλατφόρμας** (ADR-801 §2.16). Δεν είναι πόρτα που αρνείται: το
 * `GET /api/companies` και το `GET /api/projects/bootstrap` τη ρωτούν (`decideBoundaryCeiling`) για να διαλέξουν
 * **ροή**. Όποιος περνά φορτώνει όλο τον κατάλογο, οι υπόλοιποι μόνο τη δική τους εταιρεία.
 * Μία δήλωση για τις δύο διαδρομές, ώστε να μη χρειάζεται δεύτερο σημείο αν αλλάξει ποιος βλέπει τον κατάλογο.
 *
 * ADR-801 §2.21: **μόνο ο ρόλος παράκαμψης**. Ο κατάλογος ανήκει στην πλατφόρμα, όχι σε χώρο· ο `company_admin` διοικεί
 * ΕΝΑΝ χώρο και βλέπει μόνο αυτόν (πριν: `ADMINISTRATIVE_ROLES`, κληρονομιά του inline κριτή).
 */
export const PLATFORM_COMPANY_DIRECTORY_READ = {
  requiredGlobalRoles: BYPASS_ROLES,
} as const satisfies RoutePolicy;

/**
 * **Καρφίτσωμα εταιρείας στον κατάλογο πλοήγησης** (`POST`/`DELETE /api/navigation/company`, ADR-801 §2.22).
 * Το ταβάνι λέει **ποιος** καρφιτσώνει· το **σε ποιον κατάλογο** (πλατφόρμα ή ο χώρος) δεν το λέει ο ρόλος αλλά ο κριτής
 * εμβέλειας, μέσα στον έναν γραφέα (`server/navigation/navigation-company-writer.ts`). Έτσι ο `company_admin` κρατά το «+»
 * για τον χώρο του, χωρίς να γράφει ποτέ στον κατάλογο της πλατφόρμας. Η ικανότητα είναι η ίδια με το bootstrap που
 * διαβάζει τον κατάλογο (ίδια με την inline δήλωση που αντικαθιστά).
 */
export const NAVIGATION_COMPANY_WRITE = {
  permissions: 'projects:projects:view',
  requiredGlobalRoles: ADMINISTRATIVE_ROLES,
} as const satisfies RoutePolicy;

/**
 * **Onboarding οργάνωσης του χώρου** (ADR-326 Phase 8 · ADR-801 §2.17): ολοκλήρωση ή παράλειψη, στο
 * `POST /api/onboarding/organization`. Το GET της ίδιας διαδρομής ρωτά την ίδια δήλωση (`affordanceOf`) για να δείξει
 * την κατάσταση, και άρα το banner, μόνο σε όποιον μπορεί να κάνει την πράξη.
 */
export const ORGANIZATION_ONBOARDING_WRITE = {
  requiredGlobalRoles: ADMINISTRATIVE_ROLES,
} as const satisfies RoutePolicy;
