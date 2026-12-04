'use client';

/**
 * ADR-347: Admin Console Sidebar
 *
 * Google Admin Console-style navigation sidebar for all /admin/* pages.
 * Desktop: permanent fixed sidebar (w-64). Mobile: Sheet drawer via hamburger.
 * Role-gated: super_admin-only items hidden from other admin roles.
 */

import { useState } from 'react';
import { Link, usePathname } from '@/lib/workspace/navigation';
import type { WorkspaceHref } from '@/lib/workspace/route-worlds';
import {
  Users,
  Wrench,
  FileText,
  Archive,
  Settings,
  Search,
  Bot,
  MessageSquare,
  Menu,
  Shield,
  Activity,
  ImageIcon,
  ShieldCheck,
  Clapperboard,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';

// =============================================================================
// TYPES
// =============================================================================

interface NavItem {
  href: WorkspaceHref;
  labelKey: string;
  icon: LucideIcon;
  superAdminOnly?: boolean;
}

interface NavGroup {
  groupKey: string;
  items: NavItem[];
}

export interface AdminSidebarProps {
  isSuperAdmin: boolean;
}

interface SidebarContentProps {
  isSuperAdmin: boolean;
  pathname: string;
  t: (key: string) => string;
}

// =============================================================================
// NAV CONFIG — SSoT for admin navigation structure
// =============================================================================

const NAV_GROUPS: NavGroup[] = [
  {
    groupKey: 'userManagement',
    items: [
      { href: '/admin/role-management', labelKey: 'roleManagement', icon: Users },
      {
        href: '/admin/users/claims-repair',
        labelKey: 'claimsRepair',
        icon: Wrench,
        superAdminOnly: true,
      },
    ],
  },
  {
    groupKey: 'dataAudit',
    items: [
      { href: '/admin/audit-log', labelKey: 'auditLog', icon: FileText },
      { href: '/admin/backup', labelKey: 'backup', icon: Archive },
      {
        href: '/admin/bim-diagnostics',
        labelKey: 'bimDiagnostics',
        icon: Activity,
        superAdminOnly: true,
      },
    ],
  },
  {
    groupKey: 'system',
    items: [
      { href: '/admin/setup', labelKey: 'setup', icon: Settings },
      // ADR-927 §8 — «Ενημέρωση Βάσης» και «Μετεγκατάσταση Enterprise» ΑΦΑΙΡΕΘΗΚΑΝ: εργαλεία δεδομένων δεν ζουν
      // στο UI του προϊόντος (seed → emulator, μετεγκατάσταση → διακομιστής με dry-run).
      { href: '/admin/search-backfill', labelKey: 'searchBackfill', icon: Search },
      // ADR-957 — προεπισκόπηση του χρονολογίου βίντεο (εργαλείο παρόχου).
      { href: '/admin/video-preview', labelKey: 'videoPreview', icon: Clapperboard, superAdminOnly: true },
    ],
  },
  {
    // ADR-881 — ό,τι βλέπει ο ΑΝΩΝΥΜΟΣ επισκέπτης και το αποφασίζει ο πάροχος, όχι κάποιος χώρος.
    groupKey: 'publicSite',
    items: [
      { href: '/admin/landing-heroes', labelKey: 'landingHeroes', icon: ImageIcon, superAdminOnly: true },
      // ADR-900 §3.8 — ποιος αποδεδειγμένα κατέχει τι: της πλατφόρμας, ποτέ ενός χώρου.
      { href: '/admin/ownership-verifications', labelKey: 'ownershipVerifications', icon: ShieldCheck, superAdminOnly: true },
      { href: '/admin/supplier-verifications', labelKey: 'supplierVerifications', icon: ShieldCheck, superAdminOnly: true },
    ],
  },
  {
    groupKey: 'communications',
    items: [
      { href: '/admin/ai-inbox', labelKey: 'aiInbox', icon: Bot },
      { href: '/admin/operator-inbox', labelKey: 'operatorInbox', icon: MessageSquare },
    ],
  },
];

// =============================================================================
// SIDEBAR CONTENT — shared between desktop aside and mobile Sheet
// =============================================================================

function SidebarContent({ isSuperAdmin, pathname, t }: SidebarContentProps) {
  return (
    <div className="flex flex-col h-full bg-background">
      {/* Logo / title */}
      <header className="flex items-center gap-3 px-4 py-5 border-b border-border flex-shrink-0">
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary flex-shrink-0">
          <Shield aria-hidden="true" className="w-4 h-4 text-primary-foreground" />
        </div>
        <span className="text-sm font-semibold text-foreground tracking-tight">
          {t('sidebar.title')}
        </span>
      </header>

      {/* Navigation */}
      <nav
        aria-label={t('sidebar.title')}
        className="flex-1 overflow-y-auto py-3 px-2 space-y-4"
      >
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.superAdminOnly || isSuperAdmin
          );
          if (visibleItems.length === 0) return null;

          return (
            <section
              key={group.groupKey}
              aria-label={t(`sidebar.nav.${group.groupKey}`)}
            >
              <p className="px-3 mb-1 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider select-none">
                {t(`sidebar.nav.${group.groupKey}`)}
              </p>
              <ul className="space-y-0.5" role="list">
                {visibleItems.map((item) => {
                  const isActive =
                    pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                          'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                          // ADR-770 (CHECK 3.38): το `text-primary` στο σκοτεινό θέμα = το χρώμα της κάρτας ⇒ το
                          // ενεργό στοιχείο ήταν ΑΟΡΑΤΟ (μετρημένο 2026-09-24). Το ζεύγος του hover διαβάζεται και στα δύο.
                          isActive
                            ? 'bg-accent text-accent-foreground'
                            : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                        )}
                      >
                        <Icon
                          aria-hidden="true"
                          className={cn(
                            'w-4 h-4 flex-shrink-0',
                            isActive ? 'text-accent-foreground' : 'text-muted-foreground'
                          )}
                        />
                        <span>{t(`sidebar.nav.${item.labelKey}`)}</span>
                        {item.superAdminOnly && (
                          <span className="ml-auto text-[10px] font-semibold px-1.5 py-0.5 bg-[hsl(var(--bg-warning))]/40 text-[hsl(var(--text-warning))] rounded">
                            SA
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </nav>
    </div>
  );
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

export function AdminSidebar({ isSuperAdmin }: AdminSidebarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { t } = useTranslation('admin');
  const pathname = usePathname();

  const contentProps: SidebarContentProps = { isSuperAdmin, pathname, t };

  return (
    <>
      {/* Desktop: permanent sidebar */}
      <aside
        aria-label={t('sidebar.title')}
        className="hidden lg:flex flex-col w-64 border-r border-border flex-shrink-0 h-full"
      >
        <SidebarContent {...contentProps} />
      </aside>

      {/* Mobile: hamburger → Sheet drawer */}
      <div className="lg:hidden">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('sidebar.openMenu')}
              className="fixed top-3 left-3 z-40 h-9 w-9 bg-background shadow-md border border-border rounded-lg"
            >
              <Menu aria-hidden="true" className="w-5 h-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="p-0 w-64">
            <SheetTitle className="sr-only">{t('sidebar.title')}</SheetTitle>
            <SidebarContent {...contentProps} />
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
