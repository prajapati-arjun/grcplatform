'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, HardDrive, Loader2, AlertTriangle, ShieldCheck,
  ScrollText, Network, User, MapPin,
} from 'lucide-react';
import { getStatusBadgeClass, getStatusLabel } from '@/lib/utils';
import { useUIStore } from '@/stores/ui-store';
import {
  useAsset, useAssetRisks, useAssetControls, useAssetPolicies, useAssetRelationships,
} from '@/hooks/api/use-assets';
import { RelatedRecords, type RelatedRecordItem } from '@/components/shared/related-records';

function ownerName(o: { firstName?: string; lastName?: string; email?: string } | null | undefined): string {
  if (!o) return 'Unassigned';
  return [o.firstName, o.lastName].filter(Boolean).join(' ') || o.email || 'Unassigned';
}

export default function AssetDetailPage() {
  const { setBreadcrumbs } = useUIStore();
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';

  const { data: asset, isLoading } = useAsset(id);
  const { data: risks = [] } = useAssetRisks(id);
  const { data: controls = [] } = useAssetControls(id);
  const { data: policies = [] } = useAssetPolicies(id);
  const { data: relationships = [] } = useAssetRelationships(id);

  useEffect(() => {
    setBreadcrumbs([
      { label: 'Assets', href: '/asset-management' },
      { label: asset?.resourceName ?? 'Asset' },
    ]);
  }, [setBreadcrumbs, asset?.resourceName]);

  if (isLoading && !asset) {
    return (
      <div className="page-section flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (!asset) {
    return (
      <div className="max-w-[1000px] space-y-5">
        <Link href="/asset-management" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700">
          <ArrowLeft className="w-4 h-4" />
          Back to Assets
        </Link>
        <div className="card p-12 text-center">
          <HardDrive className="w-10 h-10 mx-auto mb-3 text-slate-300" />
          <p className="text-slate-600 font-medium">Asset not found</p>
        </div>
      </div>
    );
  }

  const riskItems: RelatedRecordItem[] = risks.map((r) => ({
    id: r.id,
    href: `/risks/${r.risk.id}`,
    code: r.risk.code,
    title: r.risk.title,
    tag: r.risk.status,
    tagClassName: 'bg-orange-50 text-orange-600',
    meta: r.risk.residualScore != null ? `Score ${r.risk.residualScore}` : undefined,
  }));

  const controlItems: RelatedRecordItem[] = controls.map((c) => ({
    id: c.id,
    href: `/controls/${c.control.id}`,
    code: c.control.code,
    title: c.control.title,
    tag: c.control.status,
    tagClassName: 'bg-indigo-50 text-indigo-600',
    meta: c.control.healthScore != null ? `${c.control.healthScore}%` : undefined,
  }));

  const policyItems: RelatedRecordItem[] = policies.map((p) => ({
    id: p.id,
    href: `/policies/${p.policyId}`,
    title: `Policy ${p.policyId.slice(0, 8)}`,
    tag: 'Policy',
    tagClassName: 'bg-violet-50 text-violet-600',
  }));

  const relatedAssetItems: RelatedRecordItem[] = relationships.map((rel) => ({
    id: rel.id,
    href: `/assets/${rel.relatedAsset.id}`,
    code: rel.relatedAsset.resourceId,
    title: rel.relatedAsset.resourceName,
    tag: rel.relationshipType?.replace(/_/g, ' '),
    tagClassName: 'bg-slate-100 text-slate-500',
    meta: rel.direction,
  }));

  return (
    <div className="max-w-[1100px] space-y-5">
      <Link href="/asset-management" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors">
        <ArrowLeft className="w-4 h-4" />
        Back to Assets
      </Link>

      {/* Header */}
      <div className="card p-5">
        <div className="flex items-start gap-4 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center flex-shrink-0">
            <HardDrive className="w-5 h-5 text-blue-600" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              {asset.resourceId && <span className="font-mono text-sm font-bold text-blue-600">{asset.resourceId}</span>}
              <span className={getStatusBadgeClass(asset.assetStatus)}>{getStatusLabel(asset.assetStatus)}</span>
              {asset.assetType && (
                <span className="text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5 capitalize">{String(asset.assetType).replace(/_/g, ' ')}</span>
              )}
            </div>
            <h1 className="heading-2">{asset.resourceName}</h1>
            {asset.description && <p className="text-sm text-slate-500 mt-1">{asset.description}</p>}
            <div className="flex items-center gap-4 flex-wrap text-sm text-slate-600 mt-3">
              <div className="flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-400" />
                {ownerName(asset.owner)}
              </div>
              {asset.region && (
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  {asset.region}
                </div>
              )}
              {asset.source && (
                <span className="text-xs bg-slate-100 text-slate-500 rounded px-2 py-0.5">{asset.source}</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Cross-module related records */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <RelatedRecords title="Risks" icon={AlertTriangle} items={riskItems} emptyText="No risks linked to this asset." />
        <RelatedRecords title="Controls" icon={ShieldCheck} items={controlItems} emptyText="No controls protecting this asset." />
        <RelatedRecords title="Policies" icon={ScrollText} items={policyItems} emptyText="No policies linked to this asset." />
        <RelatedRecords title="Related Assets" icon={Network} items={relatedAssetItems} emptyText="No asset relationships defined." />
      </div>
    </div>
  );
}
