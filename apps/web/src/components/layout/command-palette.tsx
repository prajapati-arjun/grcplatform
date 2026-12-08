'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  ShieldAlert,
  ShieldCheck,
  Search as SearchIcon,
  FileWarning,
  FileCheck,
  ClipboardCheck,
  Scale,
  AlertTriangle,
  Building2,
  BarChart3,
  Settings,
  Briefcase,
  Plus,
  Upload,
  Play,
  Clock,
  type LucideIcon,
} from 'lucide-react';
import {
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
} from '@/components/ui/command';
import { useUIStore } from '@/stores/ui-store';

// ── Constants ───────────────────────────────────────────────────

const RECENT_PAGES_KEY = 'grc-recent-pages';
const MAX_RECENT_PAGES = 5;

interface CommandEntry {
  id: string;
  label: string;
  description?: string;
  icon: LucideIcon;
  href?: string;
  shortcut?: string;
  action?: () => void;
  keywords?: string[];
}

const NAVIGATION_ITEMS: CommandEntry[] = [
  {
    id: 'nav-dashboard',
    label: 'Dashboard',
    description: 'Overview and key metrics',
    icon: LayoutDashboard,
    href: '/',
    shortcut: 'G D',
    keywords: ['home', 'overview', 'metrics'],
  },
  {
    id: 'nav-risks',
    label: 'Risks',
    description: 'Risk register and assessments',
    icon: ShieldAlert,
    href: '/risks',
    shortcut: 'G R',
    keywords: ['risk', 'register', 'assessment', 'threat'],
  },
  {
    id: 'nav-controls',
    label: 'Controls',
    description: 'Control library and mappings',
    icon: ShieldCheck,
    href: '/controls',
    shortcut: 'G C',
    keywords: ['control', 'safeguard', 'mitigation'],
  },
  {
    id: 'nav-findings',
    label: 'Findings',
    description: 'Audit findings and remediation',
    icon: FileWarning,
    href: '/findings',
    shortcut: 'G F',
    keywords: ['finding', 'issue', 'gap', 'remediation'],
  },
  {
    id: 'nav-evidence',
    label: 'Evidence',
    description: 'Evidence collection and artifacts',
    icon: FileCheck,
    href: '/evidence',
    shortcut: 'G E',
    keywords: ['evidence', 'artifact', 'document', 'proof'],
  },
  {
    id: 'nav-audits',
    label: 'Audits',
    description: 'Audit management and tracking',
    icon: ClipboardCheck,
    href: '/audits',
    keywords: ['audit', 'examination', 'review'],
  },
  {
    id: 'nav-compliance',
    label: 'Compliance',
    description: 'Frameworks and compliance status',
    icon: Scale,
    href: '/compliance',
    keywords: ['compliance', 'framework', 'regulation', 'standard'],
  },
  {
    id: 'nav-exceptions',
    label: 'Exceptions',
    description: 'Policy exceptions and waivers',
    icon: AlertTriangle,
    href: '/exceptions',
    keywords: ['exception', 'waiver', 'exemption', 'deviation'],
  },
  {
    id: 'nav-vendors',
    label: 'Vendors',
    description: 'Third-party risk management',
    icon: Building2,
    href: '/vendors',
    keywords: ['vendor', 'third-party', 'supplier', 'tprm'],
  },
  {
    id: 'nav-reports',
    label: 'Reports',
    description: 'Analytics and reporting',
    icon: BarChart3,
    href: '/reports',
    keywords: ['report', 'analytics', 'chart', 'export'],
  },
  {
    id: 'nav-settings',
    label: 'Settings',
    description: 'Application configuration',
    icon: Settings,
    href: '/settings',
    keywords: ['settings', 'configuration', 'preferences', 'admin'],
  },
  {
    id: 'nav-my-work',
    label: 'My Work',
    description: 'Your assigned tasks and items',
    icon: Briefcase,
    href: '/my-work',
    keywords: ['my work', 'tasks', 'assigned', 'todo'],
  },
];

const QUICK_ACTION_ITEMS: CommandEntry[] = [
  {
    id: 'action-new-risk',
    label: 'New Risk',
    description: 'Create a new risk entry',
    icon: Plus,
    href: '/risks?new=1',
    keywords: ['create', 'add', 'risk'],
  },
  {
    id: 'action-new-control',
    label: 'New Control',
    description: 'Create a new control',
    icon: Plus,
    href: '/controls?new=1',
    keywords: ['create', 'add', 'control'],
  },
  {
    id: 'action-new-finding',
    label: 'View Findings',
    description: 'Open the findings register',
    icon: FileWarning,
    href: '/findings',
    keywords: ['create', 'add', 'finding', 'view', 'open'],
  },
  {
    id: 'action-upload-evidence',
    label: 'Upload Evidence',
    description: 'Upload evidence artifacts',
    icon: Upload,
    href: '/evidence?upload=1',
    keywords: ['upload', 'evidence', 'artifact', 'document'],
  },
  {
    id: 'action-create-exception',
    label: 'Create Exception',
    description: 'Request a policy exception',
    icon: AlertTriangle,
    href: '/exceptions?new=1',
    keywords: ['create', 'exception', 'waiver'],
  },
  {
    id: 'action-start-audit',
    label: 'Go to Audits',
    description: 'Open the audit workspace',
    icon: Play,
    href: '/audits',
    keywords: ['start', 'audit', 'begin', 'initiate', 'view'],
  },
];

// ── Recent Pages Helpers ────────────────────────────────────────

interface RecentPage {
  id: string;
  label: string;
  href: string;
  visitedAt: number;
}

function getRecentPages(): RecentPage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_PAGES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentPage[];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT_PAGES) : [];
  } catch {
    return [];
  }
}

function addRecentPage(label: string, href: string): void {
  if (typeof window === 'undefined') return;
  try {
    const pages = getRecentPages().filter((p) => p.href !== href);
    const entry: RecentPage = {
      id: `recent-${href}`,
      label,
      href,
      visitedAt: Date.now(),
    };
    const updated = [entry, ...pages].slice(0, MAX_RECENT_PAGES);
    localStorage.setItem(RECENT_PAGES_KEY, JSON.stringify(updated));
  } catch {
    // Silently fail if localStorage is unavailable
  }
}

// ── Component ───────────────────────────────────────────────────

export function CommandPalette() {
  const router = useRouter();
  const { commandPaletteOpen, closeCommandPalette, toggleCommandPalette } =
    useUIStore();

  const [searchValue, setSearchValue] = useState('');
  const [recentPages, setRecentPages] = useState<RecentPage[]>([]);

  // Load recent pages when the palette opens
  useEffect(() => {
    if (commandPaletteOpen) {
      setRecentPages(getRecentPages());
      setSearchValue('');
    }
  }, [commandPaletteOpen]);

  // Global keyboard shortcut: Cmd+K / Ctrl+K
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        e.stopPropagation();
        toggleCommandPalette();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [toggleCommandPalette]);

  const handleSelect = useCallback(
    (item: CommandEntry) => {
      closeCommandPalette();

      if (item.action) {
        item.action();
        return;
      }

      if (item.href) {
        addRecentPage(item.label, item.href);
        router.push(item.href);
      }
    },
    [closeCommandPalette, router]
  );

  const handleRecentSelect = useCallback(
    (page: RecentPage) => {
      closeCommandPalette();
      addRecentPage(page.label, page.href);
      router.push(page.href);
    },
    [closeCommandPalette, router]
  );

  const handleClearSearch = useCallback(() => {
    setSearchValue('');
  }, []);

  // Build recent items with the matching navigation icon
  const recentItems = useMemo(() => {
    return recentPages.map((page) => {
      const navItem = NAVIGATION_ITEMS.find((n) => n.href === page.href);
      return {
        ...page,
        icon: navItem?.icon ?? Clock,
      };
    });
  }, [recentPages]);

  return (
    <CommandDialog
      open={commandPaletteOpen}
      onOpenChange={(open) => {
        if (!open) closeCommandPalette();
      }}
      title="Command Palette"
    >
      <CommandInput
        placeholder="Search pages, actions, or type a command..."
        value={searchValue}
        onValueChange={setSearchValue}
        onClear={handleClearSearch}
      />
      <CommandList>
        <CommandEmpty>
          <div className="flex flex-col items-center gap-1.5 py-2">
            <SearchIcon className="h-8 w-8 text-slate-300" />
            <p className="text-sm text-muted-foreground">No results found.</p>
            <p className="text-xs text-slate-400">
              Try a different search term or browse the options below.
            </p>
          </div>
        </CommandEmpty>

        {/* Recent pages — only shown when not actively searching */}
        {recentItems.length > 0 && !searchValue && (
          <>
            <CommandGroup heading="Recent">
              {recentItems.map((page) => {
                const Icon = page.icon;
                return (
                  <CommandItem
                    key={page.id}
                    value={`recent ${page.label} ${page.href}`}
                    onSelect={() => handleRecentSelect(page)}
                  >
                    <Icon className="mr-2 h-4 w-4 text-slate-400" />
                    <span>{page.label}</span>
                    <CommandShortcut>
                      <Clock className="h-3 w-3 text-slate-300" />
                    </CommandShortcut>
                  </CommandItem>
                );
              })}
            </CommandGroup>
            <CommandSeparator />
          </>
        )}

        {/* Navigation */}
        <CommandGroup heading="Navigation">
          {NAVIGATION_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={item.id}
                value={`${item.label} ${item.description ?? ''} ${(item.keywords ?? []).join(' ')}`}
                onSelect={() => handleSelect(item)}
              >
                <Icon className="mr-2 h-4 w-4 text-slate-400" />
                <div className="flex flex-col gap-0">
                  <span>{item.label}</span>
                  {item.description && (
                    <span className="text-xs text-muted-foreground">
                      {item.description}
                    </span>
                  )}
                </div>
                {item.shortcut && (
                  <CommandShortcut>
                    <kbd className="inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 font-mono text-[10px]" style={{ borderColor: 'var(--theme-kbd-border)', backgroundColor: 'var(--theme-kbd-bg)', color: 'var(--theme-text-muted)' }}>
                      {item.shortcut}
                    </kbd>
                  </CommandShortcut>
                )}
              </CommandItem>
            );
          })}
        </CommandGroup>

        <CommandSeparator />

        {/* Quick Actions */}
        <CommandGroup heading="Quick Actions">
          {QUICK_ACTION_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={item.id}
                value={`${item.label} ${item.description ?? ''} ${(item.keywords ?? []).join(' ')}`}
                onSelect={() => handleSelect(item)}
              >
                <Icon className="mr-2 h-4 w-4 text-slate-400" />
                <div className="flex flex-col gap-0">
                  <span>{item.label}</span>
                  {item.description && (
                    <span className="text-xs text-muted-foreground">
                      {item.description}
                    </span>
                  )}
                </div>
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
