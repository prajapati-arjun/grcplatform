'use client';

import { useEffect } from 'react';
import { FileText } from 'lucide-react';
import { ComingSoon } from '@/components/ui/coming-soon';
import { useUIStore } from '@/stores/ui-store';

export default function AuditorEvidencePage() {
  const { setBreadcrumbs } = useUIStore();

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Auditor', href: '/auditor/dashboard' },
      { label: 'Evidence', href: '/auditor/evidence' },
    ]);
  }, [setBreadcrumbs]);

  return (
    <ComingSoon
      title="Auditor Portal — Evidence"
      description="A sealed, watermarked evidence locker for your external auditors — with request-for-information workflows and a full chain-of-custody log."
      icon={FileText}
      eta="Q3 2026"
      capabilities={[
        'Watermarked, time-limited evidence downloads per engagement',
        'Structured request-for-information (RFI) workflow with SLAs',
        'Redaction tooling for sensitive fields before auditor access',
        'One-click handover package at the end of an audit window',
      ]}
    />
  );
}
