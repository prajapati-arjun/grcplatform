import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { SeverityLevel, EntityStatus, RiskStatus, EvidenceStatus, FindingStatus, AuditStatus } from '@/types/api';

// ── Class Name Utility ───────────────────────────────────────

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

// ── Severity ─────────────────────────────────────────────────

export function getSeverityBadgeClass(severity: SeverityLevel): string {
  const map: Record<SeverityLevel, string> = {
    critical: 'badge badge-critical',
    high: 'badge badge-high',
    medium: 'badge badge-medium',
    low: 'badge badge-low',
    info: 'badge badge-info',
  };
  return map[severity] ?? 'badge badge-info';
}

export function getSeverityLabel(severity: SeverityLevel): string {
  return severity.charAt(0).toUpperCase() + severity.slice(1);
}

export function getSeverityColor(severity: SeverityLevel): string {
  const map: Record<SeverityLevel, string> = {
    critical: '#dc2626',
    high: '#ea580c',
    medium: '#ca8a04',
    low: '#16a34a',
    info: '#0284c7',
  };
  return map[severity] ?? '#64748b';
}

// ── Status Utilities ─────────────────────────────────────────

export function getStatusBadgeClass(status: EntityStatus | RiskStatus | EvidenceStatus | FindingStatus | AuditStatus | string): string {
  const map: Record<string, string> = {
    active: 'badge badge-active',
    draft: 'badge badge-draft',
    review: 'badge badge-review',
    archived: 'badge badge-archived',
    open: 'badge badge-high',
    closed: 'badge badge-archived',
    mitigated: 'badge badge-active',
    accepted: 'badge badge-medium',
    transferred: 'badge badge-info',
    approved: 'badge badge-active',
    pending_review: 'badge badge-pending',
    rejected: 'badge badge-critical',
    expired: 'badge badge-overdue',
    expiring_soon: 'badge badge-medium',
    in_progress: 'badge badge-review',
    remediated: 'badge badge-active',
    reopened: 'badge badge-high',
    planning: 'badge badge-draft',
    fieldwork: 'badge badge-review',
    final: 'badge badge-active',
    cancelled: 'badge badge-archived',
    deprecated: 'badge badge-archived',
  };
  return map[status] ?? 'badge badge-draft';
}

export function getStatusLabel(status: string): string {
  return status
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

// ── Risk Score ───────────────────────────────────────────────

export function getRiskScoreColor(score: number): string {
  if (score >= 20) return '#ef4444'; // critical
  if (score >= 15) return '#f97316'; // high
  if (score >= 10) return '#eab308'; // medium
  if (score >= 5) return '#84cc16';  // low
  return '#22c55e';                   // minimal
}

export function getRiskScoreLabel(score: number): string {
  if (score >= 20) return 'Critical';
  if (score >= 15) return 'High';
  if (score >= 10) return 'Medium';
  if (score >= 5) return 'Low';
  return 'Minimal';
}

export function getRiskHeatmapColor(likelihood: number, impact: number): string {
  const score = likelihood * impact;
  if (score >= 20) return 'bg-red-500';
  if (score >= 15) return 'bg-orange-500';
  if (score >= 10) return 'bg-yellow-400';
  if (score >= 5) return 'bg-green-400';
  return 'bg-green-200';
}

// ── Number Formatting ────────────────────────────────────────

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat('en-US', options).format(value);
}

export function formatPercent(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}%`;
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

// ── Date Utilities ───────────────────────────────────────────

export function formatDate(date: string | Date | null | undefined, format = 'MMM D, YYYY'): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '—';

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[d.getMonth()];
  const day = d.getDate();
  const year = d.getFullYear();

  if (format === 'MMM D, YYYY') return `${month} ${day}, ${year}`;
  if (format === 'MM/DD/YYYY') return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(day).padStart(2, '0')}/${year}`;
  if (format === 'YYYY-MM-DD') return `${year}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return d.toLocaleDateString();
}

export function formatRelativeTime(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSecs < 60) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDate(d);
}

export function getDaysUntil(date: string | Date): number {
  const d = typeof date === 'string' ? new Date(date) : date;
  const now = new Date();
  const diffMs = d.getTime() - now.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function isOverdue(date: string | Date): boolean {
  return getDaysUntil(date) < 0;
}

// ── String Utilities ─────────────────────────────────────────

export function truncate(str: string, length = 50): string {
  if (str.length <= length) return str;
  return `${str.slice(0, length)}…`;
}

export function initials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

export function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// ── Health Score ─────────────────────────────────────────────

export function getHealthScoreColor(score: number): string {
  if (score >= 80) return 'text-green-600';
  if (score >= 60) return 'text-yellow-600';
  if (score >= 40) return 'text-orange-600';
  return 'text-red-600';
}

export function getHealthScoreBarColor(score: number): string {
  if (score >= 80) return 'bg-green-500';
  if (score >= 60) return 'bg-yellow-400';
  if (score >= 40) return 'bg-orange-500';
  return 'bg-red-500';
}

// ── Avatar Color ─────────────────────────────────────────────

const AVATAR_COLORS = [
  'bg-blue-500',
  'bg-purple-500',
  'bg-green-500',
  'bg-red-500',
  'bg-orange-500',
  'bg-teal-500',
  'bg-pink-500',
  'bg-indigo-500',
];

export function getAvatarColor(name: string): string {
  const index = name.charCodeAt(0) % AVATAR_COLORS.length;
  return AVATAR_COLORS[index];
}

// ── Misc ─────────────────────────────────────────────────────

export function noop(): void {
  // intentional no-op
}

export function assertUnreachable(value: never): never {
  throw new Error(`Unexpected value: ${String(value)}`);
}
