'use client';

import { cn } from '@/lib/utils';
import type { IntegrationProvider } from '@/types/integrations';

// ── Sizes ─────────────────────────────────────────────────────

const SIZE_MAP = {
  sm: { container: 'w-4 h-4', text: 'text-[6px]', icon: 12 },
  md: { container: 'w-6 h-6', text: 'text-[8px]', icon: 18 },
  lg: { container: 'w-10 h-10', text: 'text-xs', icon: 28 },
} as const;

type IconSize = keyof typeof SIZE_MAP;

// ── AWS SVG Icon ──────────────────────────────────────────────

function AwsSvg({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M11.26 9.25a3.34 3.34 0 0 0-.12.93c0 .33.04.65.12.95l-1.52.04c-.08-.31-.12-.64-.12-.99 0-.35.04-.69.12-1.01l1.52.08zM14.35 5.84c-.65 0-1.18.53-1.18 1.18v8.96c0 .65.53 1.18 1.18 1.18h11.3c.65 0 1.18-.53 1.18-1.18V7.02c0-.65-.53-1.18-1.18-1.18h-11.3zM20 7.5c1.38 0 2.5 1.12 2.5 2.5S21.38 12.5 20 12.5 17.5 11.38 17.5 10s1.12-2.5 2.5-2.5z"
        fill="#FF9900"
      />
      <path
        d="M7.18 14.85c-.36-.56-.57-1.22-.57-1.93 0-.7.2-1.36.56-1.92l1.38.68c-.22.37-.35.8-.35 1.24 0 .44.12.86.34 1.23l-1.36.7zM32.82 14.85l-1.36-.7c.22-.37.34-.79.34-1.23 0-.44-.13-.87-.35-1.24l1.38-.68c.36.56.57 1.22.57 1.92 0 .71-.21 1.37-.58 1.93z"
        fill="#FF9900"
      />
      <text x="14" y="13" fontFamily="Arial, sans-serif" fontWeight="bold" fontSize="6" fill="#232F3E">
        AWS
      </text>
    </svg>
  );
}

// ── Oracle Cloud SVG ──────────────────────────────────────────

function OracleCloudSvg({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 20" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="2" width="32" height="16" rx="8" fill="#C74634" />
      <text x="4" y="14" fontFamily="Arial, sans-serif" fontWeight="bold" fontSize="7" fill="white">
        OCI
      </text>
    </svg>
  );
}

// ── Oracle DB SVG ─────────────────────────────────────────────

function OracleDbSvg({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="16" cy="8" rx="14" ry="5" fill="#C74634" />
      <path d="M2 8v6c0 2.76 6.27 5 14 5s14-2.24 14-5V8" fill="#C74634" fillOpacity="0.8" />
      <path d="M2 14v6c0 2.76 6.27 5 14 5s14-2.24 14-5v-6" fill="#C74634" fillOpacity="0.6" />
      <ellipse cx="16" cy="20" rx="14" ry="5" fill="#C74634" fillOpacity="0.4" />
    </svg>
  );
}

// ── Provider Icon Component ───────────────────────────────────

interface ProviderIconProps {
  provider: IntegrationProvider;
  size?: IconSize;
  className?: string;
  withBackground?: boolean;
}

const PROVIDER_BACKGROUNDS: Record<IntegrationProvider, string> = {
  aws: 'bg-orange-50 border border-orange-200',
  oracle_cloud: 'bg-red-50 border border-red-200',
  oracle_db: 'bg-red-50 border border-red-100',
  azure: 'bg-blue-50 border border-blue-200',
  gcp: 'bg-emerald-50 border border-emerald-200',
};

const PROVIDER_LABELS: Record<IntegrationProvider, string> = {
  aws: 'AWS',
  oracle_cloud: 'Oracle Cloud',
  oracle_db: 'Oracle Database',
  azure: 'Azure',
  gcp: 'GCP',
};

export function ProviderIcon({
  provider,
  size = 'md',
  className,
  withBackground = false,
}: ProviderIconProps) {
  const { container, icon } = SIZE_MAP[size];
  const bg = PROVIDER_BACKGROUNDS[provider];

  const iconEl = {
    aws: <AwsSvg size={icon} />,
    oracle_cloud: <OracleCloudSvg size={icon} />,
    oracle_db: <OracleDbSvg size={icon} />,
    azure: <span className="text-[10px] font-bold text-blue-700">AZ</span>,
    gcp: <span className="text-[10px] font-bold text-emerald-700">GCP</span>,
  }[provider];

  if (withBackground) {
    return (
      <div
        className={cn(
          'rounded-lg flex items-center justify-center flex-shrink-0',
          container,
          bg,
          className
        )}
      >
        {iconEl}
      </div>
    );
  }

  return (
    <span className={cn('inline-flex items-center justify-center flex-shrink-0', className)}>
      {iconEl}
    </span>
  );
}

export function ProviderLabel({ provider }: { provider: IntegrationProvider }) {
  return <span>{PROVIDER_LABELS[provider]}</span>;
}

export { PROVIDER_LABELS };
