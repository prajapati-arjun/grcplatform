import type { Metadata } from 'next';
import { AppShell } from '@/components/layouts/app-shell';

export const metadata: Metadata = {
  title: {
    default: 'Dashboard',
    template: '%s | Secureline GRC',
  },
};

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  return <AppShell>{children}</AppShell>;
}
