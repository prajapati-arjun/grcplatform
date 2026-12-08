'use client';

import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAssetSources } from '@/hooks/api';

export interface AssetFilterState {
  ownerId?: string;
  isIgnored?: boolean;
  isCriticalData?: boolean;
  environment?: string;
  source?: string;
}

interface AssetFiltersProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: AssetFilterState;
  onFiltersChange: (filters: AssetFilterState) => void;
}

const UNSET = '__UNSET__';

export function AssetFilters({ open, onOpenChange, filters, onFiltersChange }: AssetFiltersProps) {
  const { data: sources = [] } = useAssetSources();
  const [draft, setDraft] = useState<AssetFilterState>(filters);

  const handleOpen = (v: boolean) => {
    if (v) setDraft(filters);
    onOpenChange(v);
  };

  const handleApply = () => {
    onFiltersChange(draft);
    onOpenChange(false);
  };

  const handleReset = () => {
    const cleared: AssetFilterState = {};
    setDraft(cleared);
    onFiltersChange(cleared);
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={handleOpen}>
      <SheetContent side="right" className="w-80 flex flex-col p-0">
        <SheetHeader className="px-4 py-4 border-b border-border flex-shrink-0">
          <SheetTitle>Filters</SheetTitle>
        </SheetHeader>

        {/* Scrollable filter content */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 min-h-0">
          {/* Owner */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Owner</Label>
            <Select
              value={draft.ownerId ?? UNSET}
              onValueChange={(v) => setDraft({ ...draft, ownerId: v === UNSET ? undefined : v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Any owner" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNSET}>Any owner</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Ignored */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Ignored</Label>
            <Select
              value={draft.isIgnored === undefined ? UNSET : String(draft.isIgnored)}
              onValueChange={(v) =>
                setDraft({ ...draft, isIgnored: v === UNSET ? undefined : v === 'true' })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Any" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNSET}>Any</SelectItem>
                <SelectItem value="true">Yes — ignored</SelectItem>
                <SelectItem value="false">No — not ignored</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Critical Data */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Critical Data</Label>
            <Select
              value={draft.isCriticalData === undefined ? UNSET : String(draft.isCriticalData)}
              onValueChange={(v) =>
                setDraft({ ...draft, isCriticalData: v === UNSET ? undefined : v === 'true' })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Any" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNSET}>Any</SelectItem>
                <SelectItem value="true">Yes — critical data</SelectItem>
                <SelectItem value="false">No — not critical</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Environment */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Environment</Label>
            <Select
              value={draft.environment ?? UNSET}
              onValueChange={(v) => setDraft({ ...draft, environment: v === UNSET ? undefined : v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Any environment" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNSET}>Any environment</SelectItem>
                <SelectItem value="DEVELOPMENT">Development</SelectItem>
                <SelectItem value="TEST">Test</SelectItem>
                <SelectItem value="UAT">UAT</SelectItem>
                <SelectItem value="PRODUCTION">Production</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Source */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Source</Label>
            <Select
              value={draft.source ?? UNSET}
              onValueChange={(v) => setDraft({ ...draft, source: v === UNSET ? undefined : v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Any source" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNSET}>Any source</SelectItem>
                {sources.map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Sticky footer — part of the flex column, never overlapping */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-background flex-shrink-0">
          <Button variant="ghost" size="sm" onClick={handleReset}>
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            Reset
          </Button>
          <Button size="sm" onClick={handleApply}>
            Apply Filters
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
