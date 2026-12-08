'use client';

import { useEffect } from 'react';
import { useUIStore } from '@/stores/ui-store';
import { useIsMobile } from '@/hooks/use-media-query';
import { Sidebar } from './sidebar';
import { TopBar } from './top-bar';
import { MobileBottomNav } from './mobile-bottom-nav';
import { CommandPalette } from '@/components/layout/command-palette';
import { cn } from '@/lib/utils';

// ── Component ─────────────────────────────────────────────────

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const { sidebarCollapsed, sidebarMobileOpen, setSidebarMobileOpen } = useUIStore();
  const isMobile = useIsMobile();

  // Close mobile sidebar on route change
  useEffect(() => {
    setSidebarMobileOpen(false);
  }, [setSidebarMobileOpen]);

  // Close mobile sidebar when resizing to desktop
  useEffect(() => {
    if (!isMobile) {
      setSidebarMobileOpen(false);
    }
  }, [isMobile, setSidebarMobileOpen]);

  return (
    <div className="flex h-screen overflow-hidden" style={{ backgroundColor: 'var(--theme-bg)' }}>
      {/* Command Palette (global) */}
      <CommandPalette />
      {/* Mobile overlay */}
      {sidebarMobileOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setSidebarMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar — hidden on mobile, visible on desktop, slide-over drawer when open */}
      {/* Desktop: always visible */}
      <div
        className={cn(
          'fixed inset-y-0 left-0 z-50',
          'hidden lg:block'
        )}
      >
        <Sidebar />
      </div>
      {/* Mobile drawer: only rendered when open */}
      {sidebarMobileOpen && (
        <div className="fixed inset-y-0 left-0 z-50 lg:hidden animate-slide-in-left">
          <Sidebar />
        </div>
      )}

      {/* Main content area */}
      <div
        className={cn(
          'flex flex-col flex-1 min-w-0 overflow-hidden',
          'transition-all duration-200',
          'ml-0',
          sidebarCollapsed ? 'lg:ml-16' : 'lg:ml-[260px]'
        )}
      >
        {/* Top bar */}
        <TopBar />

        {/* Page content — extra bottom padding on mobile for bottom nav */}
        <main className="flex-1 overflow-y-auto" style={{ backgroundColor: 'var(--theme-bg)' }}>
          <div className="px-3 py-4 sm:px-5 sm:py-5 lg:px-6 lg:py-5 pb-20 lg:pb-5 min-h-full animate-fade-in">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <MobileBottomNav />
    </div>
  );
}
