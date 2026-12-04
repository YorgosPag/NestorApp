/**
 * =============================================================================
 * ADMIN LAYOUT — Server-Side Auth Gate + Sidebar Shell
 * =============================================================================
 *
 * Protects ALL /admin/* pages with server-side authentication.
 * Non-admin users see an Unauthorized page without any client-side code loading.
 *
 * Provides Google Admin Console-style sidebar navigation (ADR-347).
 * The isSuperAdmin flag is derived server-side from AdminContext and passed to
 * the client sidebar to gate super_admin-only links without an extra round-trip.
 *
 * @see ADR-347 (Admin Console Sidebar)
 * @see ADR-294 (TODO #6: Admin Page Auth Inconsistency)
 * @see ADR-957 §3.20 (AdminPageGate — shared with the `(studio)` group)
 * @enterprise Google/Vercel standard — layout-level auth gate
 */

import { AdminPageGate } from '@/server/admin/admin-page-gate';
import { AdminSidebar } from '@/components/admin/layout/AdminSidebar';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Η φρουρά (έλεγχος + `AIInboxUnauthorized` σε αποτυχία) ζει ΜΙΑ φορά στο `AdminPageGate` (ADR-957 §3.20),
  // κοινή με την ομάδα `(studio)`· εδώ μένει μόνο το κέλυφος της κονσόλας.
  return (
    <AdminPageGate operationId="ADMIN_SECTION_ACCESS">
      {(adminContext) => (
        <div className="flex h-screen overflow-hidden bg-background">
          <AdminSidebar isSuperAdmin={adminContext.role === 'super_admin'} />
          <main className="flex-1 overflow-auto">
            {children}
          </main>
        </div>
      )}
    </AdminPageGate>
  );
}

// Το όνομα του προϊόντος το προσθέτει το `title.template` της ρίζας (ADR-857 Φ8α):
// εδώ δηλώνεται ΜΟΝΟ ο προσδιορισμός. Αποδίδεται «Admin | Nestor App».
export const metadata = {
  title: 'Admin',
};
