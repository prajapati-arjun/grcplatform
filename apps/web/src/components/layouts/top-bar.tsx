'use client';

import { useState } from 'react';
import { Bell, Search, ChevronDown, LogOut, User, Settings, Menu } from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { cn, initials, getAvatarColor, formatRelativeTime } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import { useAuth } from '@/hooks/use-auth';
import { Breadcrumbs } from './breadcrumbs';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { ROLE_DISPLAY, normalizeRole } from '@/lib/permissions';

// ── Component ─────────────────────────────────────────────────

export function TopBar() {
  const [notifOpen, setNotifOpen] = useState(false);

  const {
    openCommandPalette,
    notifications,
    unreadNotificationCount,
    markAllNotificationsRead,
    markNotificationRead,
    setSidebarMobileOpen,
    sidebarMobileOpen,
  } = useUIStore();

  const { user, tenant, logout } = useAuth();
  const roleDisplay = user?.role ? ROLE_DISPLAY[normalizeRole(user.role)] : undefined;

  return (
    <header
      className="h-14 backdrop-blur-md flex items-center gap-3 px-4 lg:px-5 flex-shrink-0 sticky top-0 z-30"
      style={{
        backgroundColor: 'var(--theme-topbar-bg)',
        borderBottom: '1px solid var(--theme-topbar-border)',
      }}
    >
      {/* Mobile menu button */}
      <button
        onClick={() => setSidebarMobileOpen(!sidebarMobileOpen)}
        className="lg:hidden p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-text)] hover:bg-[var(--theme-hover-bg)] transition-colors"
      >
        <Menu className="w-5 h-5" />
      </button>

      {/* Breadcrumbs */}
      <div className="flex-1 min-w-0 hidden sm:block">
        <Breadcrumbs />
      </div>

      {/* Right side controls */}
      <div className="flex items-center gap-1.5 ml-auto">
        {/* Search trigger */}
        <button
          onClick={openCommandPalette}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-sm transition-all"
          style={{
            borderColor: 'var(--theme-input-border)',
            color: 'var(--theme-text-muted)',
          }}
        >
          <Search className="w-3.5 h-3.5" />
          <span className="hidden md:block text-xs">Search...</span>
          <kbd
            className="hidden md:flex items-center gap-0.5 text-[10px] rounded px-1 py-0.5 font-mono"
            style={{
              color: 'var(--theme-text-muted)',
              backgroundColor: 'var(--theme-kbd-bg)',
              border: '1px solid var(--theme-kbd-border)',
            }}
          >
            <span>⌘</span>K
          </kbd>
        </button>

        {/* Theme toggle */}
        <ThemeToggle />

        {/* Notifications */}
        <DropdownMenu.Root open={notifOpen} onOpenChange={setNotifOpen}>
          <DropdownMenu.Trigger asChild>
            <button
              className="relative p-1.5 rounded-lg text-[var(--theme-text-muted)] hover:text-[var(--theme-text)] hover:bg-[var(--theme-hover-bg)] transition-colors"
              aria-label="Notifications"
            >
              <Bell className="w-[18px] h-[18px]" />
              {unreadNotificationCount > 0 && (
                <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-red-500 ring-2" style={{ '--tw-ring-color': 'var(--theme-topbar-bg)' } as React.CSSProperties} />
              )}
            </button>
          </DropdownMenu.Trigger>

          <DropdownMenu.Portal>
            <DropdownMenu.Content
              className="w-80 max-h-96 overflow-y-auto rounded-xl border shadow-xl z-50 animate-fade-in"
              style={{
                backgroundColor: 'var(--theme-popover-bg)',
                borderColor: 'var(--theme-popover-border)',
                color: 'var(--theme-popover-text)',
              }}
              align="end"
              sideOffset={8}
            >
              <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid var(--theme-divider)' }}>
                <span className="font-semibold text-[13px]" style={{ color: 'var(--theme-text-heading)' }}>Notifications</span>
                {unreadNotificationCount > 0 && (
                  <button
                    onClick={markAllNotificationsRead}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 font-medium"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              {notifications.length === 0 ? (
                <div className="py-10 text-center">
                  <Bell className="w-8 h-8 mx-auto mb-2" style={{ color: 'var(--theme-text-muted)' }} />
                  <p className="text-[13px]" style={{ color: 'var(--theme-text-muted)' }}>No notifications</p>
                </div>
              ) : (
                notifications.slice(0, 10).map((notif) => (
                  <DropdownMenu.Item
                    key={notif.id}
                    className={cn(
                      'flex items-start gap-3 px-4 py-2.5 cursor-pointer outline-none',
                      !notif.read && 'bg-indigo-50/40 dark:bg-indigo-500/10'
                    )}
                    style={{ borderBottom: '1px solid var(--theme-divider)' }}
                    onClick={() => markNotificationRead(notif.id)}
                  >
                    <div className={cn(
                      'w-2 h-2 rounded-full mt-1.5 flex-shrink-0',
                      notif.type === 'error' ? 'bg-red-500' :
                      notif.type === 'warning' ? 'bg-amber-400' :
                      notif.type === 'success' ? 'bg-emerald-500' :
                      'bg-indigo-500',
                      notif.read && 'bg-slate-300 dark:bg-slate-600'
                    )} />
                    <div className="min-w-0 flex-1">
                      <p className={cn(
                        'text-[13px]',
                        notif.read
                          ? 'font-normal'
                          : 'font-medium'
                      )} style={{ color: notif.read ? 'var(--theme-text-muted)' : 'var(--theme-text)' }}>
                        {notif.title}
                      </p>
                      {notif.message && (
                        <p className="text-[11px] mt-0.5 line-clamp-2" style={{ color: 'var(--theme-text-muted)' }}>{notif.message}</p>
                      )}
                      <p className="text-[10px] mt-0.5" style={{ color: 'var(--theme-text-muted)' }}>
                        {formatRelativeTime(notif.timestamp)}
                      </p>
                    </div>
                  </DropdownMenu.Item>
                ))
              )}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>

        {/* Divider */}
        <div className="w-px h-5 mx-0.5" style={{ backgroundColor: 'var(--theme-divider)' }} />

        {/* User menu */}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button className="flex items-center gap-2 rounded-lg hover:bg-[var(--theme-hover-bg)] p-1 transition-colors">
              <div className={cn(
                'w-7 h-7 rounded-full flex items-center justify-center text-white text-[10px] font-semibold flex-shrink-0',
                getAvatarColor(user?.fullName ?? user?.email ?? 'U')
              )}>
                {user ? initials(user.fullName ?? user.email) : 'U'}
              </div>
              <div className="hidden sm:block text-left min-w-0 max-w-[150px]">
                <div className="flex items-center gap-1.5">
                  <p className="text-[11px] font-medium leading-none truncate" style={{ color: 'var(--theme-text)' }}>
                    {user?.fullName ?? 'User'}
                  </p>
                  {user?.role && roleDisplay && (
                    <span
                      className={cn(
                        'inline-flex items-center rounded border px-1 py-0 text-[9px] font-semibold leading-[14px] flex-shrink-0',
                        roleDisplay.bgColor,
                        roleDisplay.color
                      )}
                    >
                      {roleDisplay.label}
                    </span>
                  )}
                </div>
                <p className="text-[10px] truncate mt-0.5" style={{ color: 'var(--theme-text-muted)' }}>
                  {roleDisplay?.label ?? user?.role?.replace(/_/g, ' ')}
                </p>
              </div>
              <ChevronDown className="w-3 h-3 hidden sm:block flex-shrink-0" style={{ color: 'var(--theme-text-muted)' }} />
            </button>
          </DropdownMenu.Trigger>

          <DropdownMenu.Portal>
            <DropdownMenu.Content
              className="w-52 rounded-xl border shadow-xl z-50 py-1 animate-fade-in"
              style={{
                backgroundColor: 'var(--theme-popover-bg)',
                borderColor: 'var(--theme-popover-border)',
                color: 'var(--theme-popover-text)',
              }}
              align="end"
              sideOffset={8}
            >
              {/* User info */}
              <div className="px-3 py-2 mb-1" style={{ borderBottom: '1px solid var(--theme-divider)' }}>
                <p className="text-[12px] font-semibold" style={{ color: 'var(--theme-text-heading)' }}>{user?.fullName}</p>
                <p className="text-[11px] truncate" style={{ color: 'var(--theme-text-muted)' }}>{user?.email}</p>
                {tenant && (
                  <p className="text-[11px] text-indigo-600 dark:text-indigo-400 mt-0.5 font-medium">{tenant.name}</p>
                )}
              </div>

              <DropdownMenu.Item className="flex items-center gap-2.5 px-3 py-1.5 text-[13px] hover:bg-[var(--theme-hover-bg)] cursor-pointer outline-none rounded-md mx-1" style={{ color: 'var(--theme-text)' }}>
                <User className="w-3.5 h-3.5" style={{ color: 'var(--theme-text-muted)' }} />
                Profile
              </DropdownMenu.Item>

              <DropdownMenu.Item className="flex items-center gap-2.5 px-3 py-1.5 text-[13px] hover:bg-[var(--theme-hover-bg)] cursor-pointer outline-none rounded-md mx-1" style={{ color: 'var(--theme-text)' }}>
                <Settings className="w-3.5 h-3.5" style={{ color: 'var(--theme-text-muted)' }} />
                Preferences
              </DropdownMenu.Item>

              <DropdownMenu.Separator className="my-1 h-px" style={{ backgroundColor: 'var(--theme-divider)' }} />

              <DropdownMenu.Item
                className="flex items-center gap-2.5 px-3 py-1.5 text-[13px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer outline-none rounded-md mx-1"
                onClick={logout}
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </header>
  );
}
