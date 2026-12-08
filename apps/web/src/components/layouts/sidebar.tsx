'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  CheckSquare,
  ShieldCheck,
  AlertTriangle,
  ClipboardList,
  FileSearch,
  FileText,
  Bug,
  XCircle,
  Building2,
  BarChart3,
  Settings,
  Users,
  Layers,
  ChevronLeft,
  ChevronRight,
  Shield,
  LogOut,
  ChevronsUpDown,
  Plug,
  Zap,
  Bell,
  ScrollText,
  UserCog,
  Workflow,
  FileStack,
  FlaskConical,
  PieChart,
  HardDrive,
  type LucideIcon,
} from 'lucide-react';
import { cn, initials, getAvatarColor } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { useAuth } from '@/hooks/use-auth';
import { AUDITOR_NAV_SECTIONS, EXECUTIVE_VIEWER_NAV_SECTIONS } from './auditor-sidebar-config';
import { ROLE_DISPLAY, normalizeRole } from '@/lib/permissions';
import { useSidebarBadges } from '@/hooks/api/use-live-data';

// ── Types ─────────────────────────────────────────────────────

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: number;
  exact?: boolean;
  /** Renders a "Soon" pill and prevents navigation. */
  comingSoon?: boolean;
  /**
   * Role whitelist. If set, only users whose JWT role is in this
   * list see the item. Keep in sync with the edge route-acl rules in
   * `src/lib/route-acl.ts` — clicking an item the user isn't allowed
   * to see would redirect to /403, which is a worse UX than hiding
   * the item in the first place.
   */
  allow?: readonly string[];
}

interface NavSection {
  label?: string;
  items: NavItem[];
  /**
   * Section-level role whitelist. When set, the entire section (and
   * its header label) is hidden from users outside the list. Applied
   * BEFORE per-item filtering. Empty-item sections after filtering
   * are hidden automatically regardless.
   */
  allow?: readonly string[];
}

// Role buckets used by the Administration group. UPPERCASE codes
// because that's what the JWT carries — same values used by
// `ROUTE_ACL_RULES` in `src/lib/route-acl.ts`. The `filterNavByRole`
// comparison is case-insensitive (toUpperCase'd on both sides) so
// any lingering lowercase role string from older client state still
// matches and doesn't accidentally hide the menu.
const TENANT_ADMIN_ROLES = ['SUPER_ADMIN', 'GRC_ADMIN', 'COMPLIANCE_MANAGER'] as const;
const SUPER_ADMIN_ROLES = ['SUPER_ADMIN'] as const;

// ── New Information Architecture ─────────────────────────────

function getDefaultNavSections(badges: ReturnType<typeof useSidebarBadges>['data']): NavSection[] {
  const b = badges ?? { openFindings: 0, pendingEvidence: 0, expiringExceptions: 0, activeAudits: 0 };
  return [
    // ── Home ──
    {
      items: [
        { label: 'Dashboard', href: '/', icon: LayoutDashboard, exact: true },
        { label: 'My Work', href: '/my-work', icon: CheckSquare },
      ],
    },
    // ── Governance ──
    {
      label: 'Governance',
      items: [
        { label: 'Controls', href: '/controls', icon: ShieldCheck },
        { label: 'Risks', href: '/risks', icon: AlertTriangle },
        { label: 'Assets', href: '/asset-management', icon: HardDrive },
        { label: 'Compliance', href: '/compliance', icon: ClipboardList },
        { label: 'Frameworks', href: '/frameworks', icon: Layers },
        { label: 'Policies', href: '/policies', icon: ScrollText },
        { label: 'Exceptions', href: '/exceptions', icon: XCircle, badge: b.expiringExceptions },
      ],
    },
    // ── Assurance ──
    {
      label: 'Assurance',
      items: [
        { label: 'Audits', href: '/audits', icon: FileSearch, badge: b.activeAudits },
        { label: 'Control Testing', href: '/control-testing', icon: FlaskConical },
        { label: 'Evidence', href: '/evidence', icon: FileText, badge: b.pendingEvidence },
        { label: 'Findings', href: '/findings', icon: Bug, badge: b.openFindings },
      ],
    },
    // ── Third-Party ──
    {
      label: 'Third-Party',
      items: [
        { label: 'Vendors', href: '/vendors', icon: Building2 },
      ],
    },
    // ── Insights ──
    {
      label: 'Insights',
      items: [
        { label: 'Reports', href: '/reports', icon: BarChart3 },
        { label: 'Analytics', href: '/analytics', icon: PieChart },
      ],
    },
    // ── Administration ──
    //
    // Visible only to tenant admins + compliance managers + super
    // admins. Individual items can restrict further: `Tenants`
    // (cross-tenant management) stays super-admin-only, everything
    // else is tenant-scoped. Role buckets match
    // `ROUTE_ACL_RULES` in `src/lib/route-acl.ts` — if you change one
    // without the other, denied clicks will redirect to /403 and the
    // user will (rightly) think the menu is broken.
    {
      label: 'Administration',
      allow: TENANT_ADMIN_ROLES,
      items: [
        { label: 'Settings', href: '/settings', icon: Settings, allow: TENANT_ADMIN_ROLES },
        { label: 'Notification Preferences', href: '/settings/notifications', icon: Bell, allow: TENANT_ADMIN_ROLES },
        { label: 'Users', href: '/admin/users', icon: Users, allow: TENANT_ADMIN_ROLES },
        { label: 'Roles & Permissions', href: '/admin/roles', icon: UserCog, allow: TENANT_ADMIN_ROLES },
        { label: 'Integrations', href: '/settings/integrations', icon: Plug, allow: TENANT_ADMIN_ROLES },
        { label: 'Tenants', href: '/admin/tenants', icon: Layers, allow: SUPER_ADMIN_ROLES },
        { label: 'Workflows', href: '/admin/workflows', icon: Workflow, allow: TENANT_ADMIN_ROLES },
        { label: 'Templates', href: '/admin/templates', icon: FileStack, allow: TENANT_ADMIN_ROLES },
      ],
    },
  ];
}

/**
 * Filter nav sections by the signed-in user's role. Sections with a
 * top-level `allow` that excludes the role are dropped entirely;
 * surviving sections have each item filtered against its own `allow`;
 * any section that ends up empty is dropped. Items without an `allow`
 * field are assumed public (all signed-in roles see them), which
 * matches the default-allow behaviour of the edge ACL.
 */
function filterNavByRole(
  sections: NavSection[],
  role: string | undefined,
): NavSection[] {
  // Case-insensitive comparison so the SUPER_ADMIN/GRC_ADMIN canonical
  // codes match no matter whether the upstream (JWT, store, legacy
  // mock data) emitted them upper or lower case. Without this, a
  // logged-in GRC_ADMIN whose store still has a lowercase role string
  // from a previous deploy would see an empty Administration group.
  const normalizedRole = role?.toUpperCase();
  const isAllowed = (list?: readonly string[]): boolean => {
    if (!list) return true;
    if (!normalizedRole) return false;
    return list.some((entry) => entry.toUpperCase() === normalizedRole);
  };

  return sections
    .filter((section) => isAllowed(section.allow))
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => isAllowed(item.allow)),
    }))
    .filter((section) => section.items.length > 0);
}

// ── NavItem Component ─────────────────────────────────────────

interface NavItemProps {
  item: NavItem;
  collapsed: boolean;
  pathname: string;
  onNavigate?: () => void;
}

function NavItemComponent({ item, collapsed, pathname, onNavigate }: NavItemProps) {
  const isActive = item.exact
    ? pathname === item.href
    : pathname === item.href || pathname.startsWith(`${item.href}/`);

  const Icon = item.icon;

  const inner = (
    <>
      <Icon
        className={cn(
          'nav-icon flex-shrink-0 transition-colors',
          item.comingSoon
            ? 'text-slate-600'
            : isActive ? 'text-indigo-400' : 'text-slate-500 group-hover:text-slate-300'
        )}
      />
      {!collapsed && (
        <span className={cn('truncate', item.comingSoon && 'text-slate-500')}>{item.label}</span>
      )}
      {!collapsed && item.comingSoon && (
        <span className="ml-auto flex-shrink-0 text-[9px] font-semibold uppercase tracking-wide bg-slate-700/60 text-slate-400 rounded px-1.5 py-0.5">
          Soon
        </span>
      )}
    </>
  );

  if (item.comingSoon) {
    return (
      <div
        title={collapsed ? item.label : undefined}
        className={cn(
          'sidebar-nav-item group opacity-60 cursor-not-allowed',
          collapsed && 'justify-center px-0 mx-2'
        )}
      >
        {inner}
      </div>
    );
  }

  return (
    <Link
      href={item.href}
      title={collapsed ? item.label : undefined}
      onClick={onNavigate}
      className={cn(
        'sidebar-nav-item group',
        isActive && 'active',
        collapsed && 'justify-center px-0 mx-2'
      )}
    >
      {inner}
    </Link>
  );
}

// ── Role-based Nav Section Resolver ──────────────────────────

function getNavSections(role: string | undefined, badges: ReturnType<typeof useSidebarBadges>['data']): NavSection[] {
  // Switch on the normalized role (handles both the legacy lowercase
  // aliases and the real backend's canonical UPPERCASE codes, e.g.
  // `AUDITOR` / `EXECUTIVE_VIEWER`) so restricted roles actually get
  // their curated nav instead of silently falling through to the
  // full default menu. `filterNavByRole` below still receives the
  // RAW role — it does its own case-insensitive match against the
  // uppercase `TENANT_ADMIN_ROLES` codes and must not be fed the
  // normalized value or admins lose the Administration section.
  switch (normalizeRole(role)) {
    case 'auditor':
      return AUDITOR_NAV_SECTIONS;
    case 'viewer':
      return EXECUTIVE_VIEWER_NAV_SECTIONS;
    default:
      // Default flow (admins, compliance managers, control owners)
      // share a superset navigation; `filterNavByRole` drops items
      // their JWT role isn't allowed to visit so we never render a
      // link that would redirect to /403.
      return filterNavByRole(getDefaultNavSections(badges), role);
  }
}

// ── Sidebar Component ─────────────────────────────────────────

export function Sidebar() {
  const pathname = usePathname();
  const { sidebarCollapsed, toggleSidebar, sidebarMobileOpen, setSidebarMobileOpen } = useUIStore();
  const { user, tenant, logout } = useAuth();

  const { data: badges } = useSidebarBadges();
  const navSections = getNavSections(user?.role, badges);
  const normalizedRole = normalizeRole(user?.role);
  const roleDisplay = user?.role ? ROLE_DISPLAY[normalizedRole] : undefined;

  // On mobile drawer, always show expanded sidebar
  const collapsed = sidebarMobileOpen ? false : sidebarCollapsed;

  const handleMobileNavigate = () => {
    setSidebarMobileOpen(false);
  };

  return (
    <aside
      className={cn(
        'sidebar sidebar-scroll overflow-y-auto overflow-x-hidden transition-all duration-200 ease-in-out',
        collapsed ? 'w-16' : 'w-[220px]'
      )}
    >
      {/* Logo / Brand */}
      <div className={cn(
        'flex items-center gap-2.5 px-4 h-14 border-b border-[#1a2540] flex-shrink-0',
        collapsed && 'justify-center px-0'
      )}>
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-indigo-600 flex items-center justify-center flex-shrink-0 shadow-lg shadow-indigo-500/20">
          <Shield className="w-[18px] h-[18px] text-white" />
        </div>
        {!collapsed && (
          <>
            <div className="min-w-0 flex-1">
              <p className="text-white font-bold text-[13px] leading-none tracking-tight">Secureline</p>
              <p className="text-indigo-400/80 text-[10px] font-medium mt-0.5 tracking-wider uppercase">GRC Platform</p>
            </div>
            <button
              onClick={toggleSidebar}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1a2540] transition-colors flex items-center justify-center"
              title="Collapse sidebar"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Expand toggle (collapsed state) */}
      {collapsed && (
        <div className="flex justify-center py-2 border-b border-[#1a2540]">
          <button
            onClick={toggleSidebar}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#1a2540] transition-colors flex items-center justify-center"
            title="Expand sidebar"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tenant Switcher */}
      {!collapsed && tenant && (
        <div className="px-3 mt-3">
          <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#111a2e] border border-[#1e2d4a] cursor-pointer hover:bg-[#151d30] transition-colors">
            <div className="w-5 h-5 rounded bg-indigo-600/80 flex items-center justify-center flex-shrink-0">
              <span className="text-white text-[10px] font-bold">
                {tenant.name.charAt(0)}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-slate-300 text-[11px] font-medium truncate">{tenant.name}</p>
            </div>
            <ChevronsUpDown className="w-3 h-3 text-slate-600 flex-shrink-0" />
          </div>
        </div>
      )}

      {/* Role indicator (for restricted roles) */}
      {!collapsed && roleDisplay && (normalizedRole === 'auditor' || normalizedRole === 'viewer') && (
        <div className="px-3 mt-2">
          <div className={cn('flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-[10px] font-medium uppercase tracking-wider', roleDisplay.bgColor, roleDisplay.color)}>
            <span>{roleDisplay.label} View</span>
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 py-2 px-1 mt-1">
        {navSections.map((section, sectionIdx) => (
          <div key={sectionIdx} className="mb-0.5">
            {section.label && !collapsed && (
              <div className="px-3 py-1.5 mt-3 mb-0.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#475671]">
                  {section.label}
                </p>
              </div>
            )}
            {collapsed && section.label && (
              <div className="mx-3 my-2 border-t border-[#1a2540]" />
            )}
            {section.items.map((item) => (
              <NavItemComponent
                key={item.href}
                item={item}
                collapsed={collapsed}
                pathname={pathname}
                onNavigate={handleMobileNavigate}
              />
            ))}
          </div>
        ))}
      </nav>

      {/* Environment indicator */}
      {!collapsed && (
        <div className="mx-3 mb-2">
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-cyan-500/5 border border-cyan-500/10">
            <Zap className="w-3 h-3 text-cyan-400" />
            <span className="text-[10px] font-medium text-cyan-400/80 uppercase tracking-wider">Live Environment</span>
          </div>
        </div>
      )}

      {/* Bottom — User profile */}
      <div className="flex-shrink-0 border-t border-[#1a2540] p-2.5">
        {user && (
          <div className={cn(
            'flex items-center gap-2 rounded-lg p-2 hover:bg-[#151d30] transition-colors cursor-pointer',
            collapsed && 'justify-center'
          )}>
            <div className={cn(
              'w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-white text-[10px] font-semibold ring-2 ring-[#1a2540]',
              getAvatarColor(user.fullName ?? user.email)
            )}>
              {initials(user.fullName ?? user.email)}
            </div>
            {!collapsed && (
              <>
                <div className="min-w-0 flex-1">
                  <p className="text-slate-200 text-[11px] font-medium truncate">{user.fullName}</p>
                  <p className="text-slate-500 text-[10px] truncate">{user.email}</p>
                </div>
                <button
                  onClick={logout}
                  title="Sign out"
                  className="p-1 rounded text-slate-600 hover:text-slate-300 hover:bg-[#1a2540] transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        )}

      </div>
    </aside>
  );
}
