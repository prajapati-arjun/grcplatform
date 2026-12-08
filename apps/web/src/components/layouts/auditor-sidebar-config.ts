// ============================================================
// Secureline GRC Platform — Role-Specific Navigation Configs
// ============================================================

import {
  LayoutDashboard,
  FileSearch,
  ShieldCheck,
  FileText,
  ClipboardList,
  AlertTriangle,
  Bug,
  BarChart3,
  type LucideIcon,
} from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: number;
  exact?: boolean;
}

interface NavSection {
  label?: string;
  items: NavItem[];
}

// ── Auditor Navigation ────────────────────────────────────────
// Auditors see a restricted subset of modules — all read-only
// except Audits which have full operational access.

export const AUDITOR_NAV_SECTIONS: NavSection[] = [
  {
    items: [
      { label: 'Auditor Dashboard', href: '/auditor/dashboard', icon: LayoutDashboard, exact: true },
    ],
  },
  {
    label: 'Audit Operations',
    items: [
      { label: 'Audits', href: '/audits', icon: FileSearch },
      { label: 'Evidence', href: '/auditor/evidence', icon: FileText },
      { label: 'Findings', href: '/findings', icon: Bug },
    ],
  },
  {
    label: 'Read-Only Views',
    items: [
      { label: 'Controls', href: '/controls', icon: ShieldCheck },
      { label: 'Compliance', href: '/compliance', icon: ClipboardList },
      { label: 'Risks', href: '/risks', icon: AlertTriangle },
    ],
  },
  {
    label: 'Insights',
    items: [
      { label: 'Reports', href: '/reports', icon: BarChart3 },
    ],
  },
];

// ── Executive Viewer Navigation ───────────────────────────────
// Executive viewers see only dashboards, compliance posture,
// and reports. No operational modules.

export const EXECUTIVE_VIEWER_NAV_SECTIONS: NavSection[] = [
  {
    items: [
      { label: 'Dashboard', href: '/', icon: LayoutDashboard, exact: true },
    ],
  },
  {
    label: 'Insights',
    items: [
      { label: 'Compliance', href: '/compliance', icon: ClipboardList },
      { label: 'Reports', href: '/reports', icon: BarChart3 },
    ],
  },
];
