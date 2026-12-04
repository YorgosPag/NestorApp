/**
 * 🎬 ΣΤΟΥΝΤΙΟ — route group `(studio)`   (ADR-957 §3.20)
 *
 * **Επεξεργαστές πλήρους παραθύρου, ΕΚΤΟΣ κελύφους εφαρμογής.** Ένας επεξεργαστής βίντεο (Premiere · DaVinci ·
 * CapCut desktop) είναι χώρος εργασίας που κατέχει ΟΛΟ το παράθυρο και δεν κυλά (CHECK 3.119)· το sidebar και η
 * κεφαλίδα της εφαρμογής θα του έτρωγαν ύψος και πλάτος. Η πλοήγηση πίσω, η γλώσσα, το θέμα και ο λογαριασμός ζουν
 * στη δική του πάνω μπάρα (`VideoEditorTopBar` → `ShellUtilities`).
 *
 * 🔒 **Φρουρά**: η ΙΔΙΑ με την κονσόλα διαχείρισης — `AdminPageGate` (`ADMIN_SECTION_ACCESS`), όχι αντίγραφο.
 *
 * 🧩 **Providers — μετρημένοι, όχι αντιγραμμένοι** (grep 2026-12-04): το δέντρο του composer καταναλώνει μόνο τον
 * `I18nProvider` (ρίζα)· το `ShellUtilities` θέλει `AuthProvider` + stores ειδοποιήσεων (ρίζα)· το `ColumnToggleButton`
 * θέλει `Tooltip` ⇒ **μόνο** `TooltipProvider` εδώ. Κανένας από τους 11 providers του `(app)` (Workspace · Cache ·
 * WebSocket · …) δεν καλείται. Νέος καταναλωτής που χρειάζεται κάποιον ⇒ μπαίνει εδώ ΜΕ αιτιολογία, όχι «για σιγουριά».
 *
 * @module app/(studio)/layout
 */

import { TooltipProvider } from '@/components/ui/tooltip';
import { AdminPageGate } from '@/server/admin/admin-page-gate';

export default function StudioGroupLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <AdminPageGate operationId="ADMIN_SECTION_ACCESS">
      {() => <TooltipProvider delayDuration={300}>{children}</TooltipProvider>}
    </AdminPageGate>
  );
}

// Το όνομα του προϊόντος το προσθέτει το `title.template` της ρίζας (ADR-857 Φ8α).
export const metadata = {
  title: 'Studio',
};
