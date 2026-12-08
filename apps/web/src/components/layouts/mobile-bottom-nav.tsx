'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  CheckSquare,
  AlertTriangle,
  FileSearch,
  FileText,
  ClipboardList,
  BarChart3,
  Bug,
  MoreHorizontal,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { useAuth } from '@/hooks/use-auth';
import { normalizeRole } from '@/lib/permissions';

// ── Mobile Bottom Nav ────────────────────────────────────────
// Simplified tab bar for mobile — mirrors the role-specific
// sidebar configs (auditor-sidebar-config.ts) so a restricted
// role doesn't get the full operational nav back just because
// it's on a phone. "More" opens the full sidebar drawer.

interface MobileNavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  exact?: boolean;
  action?: () => void;
}

function getMobileNavItems(role: string | undefined, openMore: () => void): MobileNavItem[] {
  const more: MobileNavItem = { label: 'More', href: '#', icon: MoreHorizontal, action: openMore };

  switch (normalizeRole(role)) {
    case 'auditor':
      return [
        { label: 'Home', href: '/auditor/dashboard', icon: LayoutDashboard, exact: true },
        { label: 'Audits', href: '/audits', icon: FileSearch },
        { label: 'Evidence', href: '/auditor/evidence', icon: FileText },
        { label: 'Findings', href: '/findings', icon: Bug },
        more,
      ];
    case 'viewer':
      return [
        { label: 'Home', href: '/', icon: LayoutDashboard, exact: true },
        { label: 'Compliance', href: '/compliance', icon: ClipboardList },
        { label: 'Reports', href: '/reports', icon: BarChart3 },
        more,
      ];
    default:
      return [
        { label: 'Home', href: '/', icon: LayoutDashboard, exact: true },
        { label: 'Work', href: '/my-work', icon: CheckSquare },
        { label: 'Risks', href: '/risks', icon: AlertTriangle },
        { label: 'Audits', href: '/audits', icon: FileSearch },
        { label: 'Evidence', href: '/evidence', icon: FileText },
        more,
      ];
  }
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const { setSidebarMobileOpen } = useUIStore();
  const { user } = useAuth();

  const items = getMobileNavItems(user?.role, () => setSidebarMobileOpen(true));

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 lg:hidden border-t backdrop-blur-xl"
      style={{
        backgroundColor: 'var(--theme-bottomnav-bg, rgba(10, 15, 28, 0.95))',
        borderColor: 'var(--theme-bottomnav-border, #1a2540)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      <div className="flex items-center justify-around h-14">
        {items.map((item) => {
          const isActive = item.exact
            ? pathname === item.href
            : item.href !== '#' && (pathname === item.href || pathname.startsWith(`${item.href}/`));

          const Icon = item.icon;

          if (item.action) {
            return (
              <button
                key={item.label}
                onClick={item.action}
                className="flex flex-col items-center justify-center gap-0.5 flex-1 py-1 transition-colors"
              >
                <Icon className="w-5 h-5 text-slate-500" />
                <span className="text-[10px] font-medium text-slate-500">{item.label}</span>
              </button>
            );
          }

          return (
            <Link
              key={item.label}
              href={item.href}
              className="flex flex-col items-center justify-center gap-0.5 flex-1 py-1 transition-colors"
            >
              <Icon
                className={cn(
                  'w-5 h-5 transition-colors',
                  isActive ? 'text-indigo-400' : 'text-slate-500'
                )}
              />
              <span
                className={cn(
                  'text-[10px] font-medium transition-colors',
                  isActive ? 'text-indigo-400' : 'text-slate-500'
                )}
              >
                {item.label}
              </span>
              {isActive && (
                <div className="absolute top-0 w-8 h-0.5 rounded-full bg-indigo-400" />
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
