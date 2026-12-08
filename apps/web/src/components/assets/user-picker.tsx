'use client';

import { useState } from 'react';
import { Check, ChevronDown, User } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { useLiveUsers } from '@/hooks/api';

interface UserPickerProps {
  value?: string;
  onChange: (id: string | undefined) => void;
  placeholder?: string;
}

export function UserPicker({ value, onChange, placeholder = 'Select owner…' }: UserPickerProps) {
  const { data: usersRaw = [] } = useLiveUsers();
  const users = usersRaw as any[];
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const selected = users.find((u) => u.id === value);
  const filtered = users.filter((u) =>
    `${u.firstName ?? ''} ${u.lastName ?? ''} ${u.email ?? ''}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  const displayName = selected
    ? `${selected.firstName ?? ''} ${selected.lastName ?? ''}`.trim() || selected.email
    : null;

  const handleSelect = (id: string) => {
    onChange(id === value ? undefined : id);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (!v) setSearch(''); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex h-9 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm',
            'focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
            !displayName && 'text-muted-foreground',
          )}
        >
          <span className="flex items-center gap-2 truncate min-w-0">
            <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="truncate">{displayName ?? placeholder}</span>
          </span>
          <ChevronDown className="w-4 h-4 opacity-50 shrink-0 ml-2" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2" align="start">
        <Input
          placeholder="Search users…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-7 text-xs mb-2"
        />
        <div className="max-h-52 overflow-y-auto space-y-0.5">
          {value && (
            <button
              type="button"
              className="w-full text-left px-2 py-1 rounded hover:bg-muted text-xs text-muted-foreground"
              onClick={() => { onChange(undefined); setOpen(false); }}
            >
              Clear selection
            </button>
          )}
          {filtered.length === 0 && (
            <p className="text-xs text-muted-foreground px-2 py-1">No users found</p>
          )}
          {filtered.map((u: any) => {
            const name = `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.email;
            const isSelected = value === u.id;
            return (
              <button
                key={u.id}
                type="button"
                className={cn(
                  'w-full text-left px-2 py-1.5 rounded hover:bg-muted text-xs flex items-start gap-2',
                  isSelected && 'bg-muted',
                )}
                onClick={() => handleSelect(u.id)}
              >
                <Check className={cn('w-3 h-3 text-primary mt-0.5 shrink-0', !isSelected && 'invisible')} />
                <span className="min-w-0">
                  <span className="font-medium block truncate">{name}</span>
                  <span className="text-muted-foreground block truncate">{u.email}</span>
                </span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
