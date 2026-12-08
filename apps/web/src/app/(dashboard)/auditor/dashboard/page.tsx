'use client';

import { useEffect } from 'react';
import { FileSearch } from 'lucide-react';
import { ComingSoon } from '@/components/ui/coming-soon';
import { useUIStore } from '@/stores/ui-store';

export default function AuditorDashboardPage() {
  const { setBreadcrumbs } = useUIStore();

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Auditor', href: '/auditor/dashboard' },
      { label: 'Dashboard', href: '/auditor/dashboard' },
    ]);
  }, [setBreadcrumbs]);

  return (
    <ComingSoon
      title="Auditor Portal — Dashboard"
      description="A read-only view purpose-built for external auditors: scoped framework walkthroughs, evidence packets, and an activity log of everything they reviewed."
      icon={FileSearch}
      eta="Q3 2026"
      capabilities={[
        'Time-bound, scoped auditor accounts with IP-allowlist and MFA',
        'Pre-packaged walkthrough flows for SOC 2 / ISO 27001 / DPDP',
        'Every download, view, and comment logged for chain-of-custody',
        'Direct Q&A channel with control owners, without email sprawl',
      ]}
    />
  );
}
