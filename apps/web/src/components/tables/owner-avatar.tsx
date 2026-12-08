"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { initials, getAvatarColor } from "@/lib/utils";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { TooltipProvider, Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";

export interface Owner {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  role?: string;
}

interface OwnerAvatarProps {
  owner: Owner;
  size?: "xs" | "sm" | "default" | "lg";
  showName?: boolean;
  showTooltip?: boolean;
  className?: string;
}

function OwnerAvatar({
  owner,
  size = "sm",
  showName = false,
  showTooltip = true,
  className,
}: OwnerAvatarProps) {
  const avatarEl = (
    <Avatar
      size={size}
      className={cn(
        "ring-2 ring-background shrink-0",
        getAvatarColor(owner.name),
        className
      )}
    >
      {owner.avatarUrl && (
        <AvatarImage src={owner.avatarUrl} alt={owner.name} />
      )}
      <AvatarFallback
        className={cn("text-white text-[10px] font-semibold", getAvatarColor(owner.name))}
      >
        {initials(owner.name)}
      </AvatarFallback>
    </Avatar>
  );

  const tooltipContent = (
    <div className="text-left">
      <p className="font-medium">{owner.name}</p>
      {owner.email && (
        <p className="text-xs opacity-80">{owner.email}</p>
      )}
      {owner.role && (
        <p className="text-xs opacity-70">{owner.role}</p>
      )}
    </div>
  );

  if (!showName) {
    if (!showTooltip) return avatarEl;
    return (
      <TooltipProvider delayDuration={200}>
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="cursor-default">{avatarEl}</span>
          </TooltipTrigger>
          <TooltipContent side="top">{tooltipContent}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex items-center gap-2 cursor-default">
            {avatarEl}
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground truncate leading-none">
                {owner.name}
              </p>
              {owner.role && (
                <p className="text-xs text-muted-foreground truncate mt-0.5">
                  {owner.role}
                </p>
              )}
            </div>
          </div>
        </TooltipTrigger>
        {showTooltip && owner.email && (
          <TooltipContent side="top">{owner.email}</TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  );
}

// Avatar group for multiple owners
interface AvatarGroupProps {
  owners: Owner[];
  max?: number;
  size?: "xs" | "sm" | "default";
  showTooltip?: boolean;
  className?: string;
}

function AvatarGroup({
  owners,
  max = 4,
  size = "sm",
  showTooltip = true,
  className,
}: AvatarGroupProps) {
  const visible = owners.slice(0, max);
  const overflow = owners.length - max;

  const sizeClasses = {
    xs: "h-6 w-6 text-[9px]",
    sm: "h-8 w-8 text-[10px]",
    default: "h-10 w-10 text-xs",
  };

  const groupEl = (
    <div className={cn("flex items-center -space-x-2", className)}>
      {visible.map((owner) => (
        <Avatar
          key={owner.id}
          size={size}
          className="ring-2 ring-background"
        >
          {owner.avatarUrl && (
            <AvatarImage src={owner.avatarUrl} alt={owner.name} />
          )}
          <AvatarFallback
            className={cn(
              "text-white font-semibold",
              sizeClasses[size],
              getAvatarColor(owner.name)
            )}
          >
            {initials(owner.name)}
          </AvatarFallback>
        </Avatar>
      ))}
      {overflow > 0 && (
        <div
          className={cn(
            "flex items-center justify-center rounded-full ring-2 ring-background bg-muted font-medium text-muted-foreground",
            sizeClasses[size]
          )}
          aria-label={`${overflow} more`}
        >
          +{overflow}
        </div>
      )}
    </div>
  );

  if (!showTooltip) return groupEl;

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="cursor-default">{groupEl}</span>
        </TooltipTrigger>
        <TooltipContent side="top">
          <ul className="space-y-1">
            {owners.map((o) => (
              <li key={o.id} className="text-xs">
                {o.name}{o.role && ` · ${o.role}`}
              </li>
            ))}
          </ul>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export { OwnerAvatar, AvatarGroup };
