'use client';

import { Sun, Moon, Monitor } from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { cn } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';

// ── Theme Toggle ─────────────────────────────────────────────
// A dropdown button that lets users switch between Light, Dark,
// and System theme modes. Updates the Zustand UI store which is
// read by the ThemeProvider to apply the 'dark' class.

const THEME_OPTIONS = [
  { value: 'light' as const, label: 'Light', icon: Sun },
  { value: 'dark' as const, label: 'Dark', icon: Moon },
  { value: 'system' as const, label: 'System', icon: Monitor },
];

export function ThemeToggle() {
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);

  const currentOption = THEME_OPTIONS.find((o) => o.value === theme) ?? THEME_OPTIONS[0];
  const CurrentIcon = currentOption.icon;

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          className="relative p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          aria-label="Toggle theme"
          title={`Theme: ${currentOption.label}`}
        >
          <CurrentIcon className="w-[18px] h-[18px]" />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={cn(
            'w-36 rounded-xl border p-1 shadow-xl z-50 animate-fade-in',
            'bg-[var(--theme-popover-bg)] border-[var(--theme-popover-border)] text-[var(--theme-popover-text)]'
          )}
          align="end"
          sideOffset={8}
        >
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const isActive = theme === option.value;
            return (
              <DropdownMenu.Item
                key={option.value}
                className={cn(
                  'flex items-center gap-2.5 px-3 py-1.5 text-[13px] rounded-md mx-0 cursor-pointer outline-none transition-colors',
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-400 font-medium'
                    : 'hover:bg-[var(--theme-hover-bg)]'
                )}
                onSelect={() => setTheme(option.value)}
              >
                <Icon className={cn(
                  'w-3.5 h-3.5',
                  isActive ? 'text-indigo-500 dark:text-indigo-400' : 'text-[var(--theme-text-muted)]'
                )} />
                {option.label}
                {isActive && (
                  <span className="ml-auto w-1.5 h-1.5 rounded-full bg-indigo-500" />
                )}
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
