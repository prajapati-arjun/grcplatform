'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

// ── Types ────────────────────────────────────────────────────

type Theme = 'light' | 'dark' | 'system';

interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface UIState {
  sidebarCollapsed: boolean;
  sidebarMobileOpen: boolean;
  theme: Theme;
  commandPaletteOpen: boolean;
  breadcrumbs: BreadcrumbItem[];
  activeModal: string | null;
  activeDrawer: string | null;
  notifications: Notification[];
  unreadNotificationCount: number;
}

interface UIActions {
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setSidebarMobileOpen: (open: boolean) => void;
  setTheme: (theme: Theme) => void;
  openCommandPalette: () => void;
  closeCommandPalette: () => void;
  toggleCommandPalette: () => void;
  setBreadcrumbs: (items: BreadcrumbItem[]) => void;
  openModal: (modalId: string) => void;
  closeModal: () => void;
  openDrawer: (drawerId: string) => void;
  closeDrawer: () => void;
  addNotification: (notification: Omit<Notification, 'id' | 'timestamp' | 'read'>) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
}

interface Notification {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message?: string;
  timestamp: string;
  read: boolean;
  href?: string;
}

type UIStore = UIState & UIActions;

// ── Store ────────────────────────────────────────────────────

export const useUIStore = create<UIStore>()(
  persist(
    (set, get) => ({
      // State
      sidebarCollapsed: false,
      sidebarMobileOpen: false,
      theme: 'light',
      commandPaletteOpen: false,
      breadcrumbs: [],
      activeModal: null,
      activeDrawer: null,
      notifications: [],
      unreadNotificationCount: 0,

      // Actions
      toggleSidebar: () =>
        set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

      setSidebarCollapsed: (collapsed: boolean) =>
        set({ sidebarCollapsed: collapsed }),

      setSidebarMobileOpen: (open: boolean) =>
        set({ sidebarMobileOpen: open }),

      setTheme: (theme: Theme) => set({ theme }),

      openCommandPalette: () => set({ commandPaletteOpen: true }),
      closeCommandPalette: () => set({ commandPaletteOpen: false }),
      toggleCommandPalette: () =>
        set((state) => ({ commandPaletteOpen: !state.commandPaletteOpen })),

      setBreadcrumbs: (items: BreadcrumbItem[]) =>
        set({ breadcrumbs: items }),

      openModal: (modalId: string) => set({ activeModal: modalId }),
      closeModal: () => set({ activeModal: null }),

      openDrawer: (drawerId: string) => set({ activeDrawer: drawerId }),
      closeDrawer: () => set({ activeDrawer: null }),

      addNotification: (notification) => {
        const newNotification: Notification = {
          ...notification,
          id: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          read: false,
        };
        set((state) => ({
          notifications: [newNotification, ...state.notifications].slice(0, 50),
          unreadNotificationCount: state.unreadNotificationCount + 1,
        }));
      },

      markNotificationRead: (id: string) => {
        const { notifications } = get();
        const notification = notifications.find((n) => n.id === id);
        if (notification && !notification.read) {
          set((state) => ({
            notifications: state.notifications.map((n) =>
              n.id === id ? { ...n, read: true } : n
            ),
            unreadNotificationCount: Math.max(0, state.unreadNotificationCount - 1),
          }));
        }
      },

      markAllNotificationsRead: () => {
        set((state) => ({
          notifications: state.notifications.map((n) => ({ ...n, read: true })),
          unreadNotificationCount: 0,
        }));
      },

      clearNotifications: () =>
        set({ notifications: [], unreadNotificationCount: 0 }),
    }),
    {
      name: 'grc-ui',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
        theme: state.theme,
      }),
    }
  )
);
