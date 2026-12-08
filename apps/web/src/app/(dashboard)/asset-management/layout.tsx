'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Server,
  Box,
  Database,
  Network,
  Zap,
  Activity,
  Key,
  Smartphone,
  Users,
  Shield,
  UsersRound,
  GitBranch,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

const ASSET_TYPES = [
  { label: 'Compute Instances',      slug: 'virtual_machines',     icon: Server },
  { label: 'Container Platforms',    slug: 'containers',            icon: Box },
  { label: 'Storage & Databases',    slug: 'object_storage',        icon: Database },
  { label: 'Virtual Networks (VPCs)', slug: 'virtual_networks',    icon: Network },
  { label: 'Serverless Functions',   slug: 'serverless_functions',  icon: Zap },
  { label: 'Monitoring & Logging',   slug: 'monitoring_logging',    icon: Activity },
  { label: 'Key Management',         slug: 'key_management',        icon: Key },
  { label: 'Mobile Devices',         slug: 'mobile_devices',        icon: Smartphone },
  { label: 'Identity Users',         slug: 'users',                 icon: Users },
  { label: 'Identity Roles',         slug: 'roles',                 icon: Shield },
  { label: 'Identity Groups',        slug: 'groups',                icon: UsersRound },
  { label: 'Code Repositories',      slug: 'version_control',       icon: GitBranch },
] as const;

export default function AssetManagementLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="flex h-full min-h-0">
      {/* ── Left Sidebar ─────────────────────────────────────────── */}
      <aside
        className={cn(
          'flex-shrink-0 border-r border-slate-200 dark:border-slate-700 bg-background flex flex-col transition-all duration-200',
          collapsed ? 'w-12' : 'w-56',
        )}
      >
        {/* Header */}
        <div
          className={cn(
            'flex items-center border-b border-slate-200 dark:border-slate-700 h-10 flex-shrink-0',
            collapsed ? 'justify-center px-2' : 'justify-between px-3',
          )}
        >
          {!collapsed && (
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">
              Asset Types
            </span>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 flex-shrink-0 text-muted-foreground hover:text-foreground"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </Button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-1.5 min-h-0">
          {/* Overview */}
          {(() => {
            const href = '/asset-management';
            const active = pathname === href;
            return (
              <Link
                href={href}
                title={collapsed ? 'Overview' : undefined}
                className={cn(
                  'flex items-center gap-2.5 px-3 py-2 text-sm transition-colors',
                  collapsed ? 'justify-center' : '',
                  active
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/20 dark:text-indigo-300 font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800',
                )}
              >
                <LayoutDashboard className="w-4 h-4 flex-shrink-0" />
                {!collapsed && <span className="truncate">Overview</span>}
              </Link>
            );
          })()}

          <div className={cn('my-1 border-t border-slate-100 dark:border-slate-800', collapsed ? 'mx-2' : 'mx-3')} />

          {ASSET_TYPES.map(({ label, slug, icon: Icon }) => {
            const href = `/asset-management/${slug}`;
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={slug}
                href={href}
                title={collapsed ? label : undefined}
                className={cn(
                  'flex items-center gap-2.5 px-3 py-2 text-sm transition-colors',
                  collapsed ? 'justify-center' : '',
                  active
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/20 dark:text-indigo-300 font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800',
                )}
              >
                <Icon className="w-4 h-4 flex-shrink-0" />
                {!collapsed && <span className="truncate">{label}</span>}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* ── Main Content ─────────────────────────────────────────── */}
      <main className="flex-1 min-w-0 overflow-auto">
        {children}
      </main>
    </div>
  );
}
