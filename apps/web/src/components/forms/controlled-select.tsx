"use client";

import * as React from "react";
import {
  useController,
  type UseControllerProps,
  type FieldValues,
} from "react-hook-form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectGroup,
  SelectTrigger,
  SelectValue,
  SelectSeparator,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export interface SelectOption {
  label: string;
  value: string;
  disabled?: boolean;
  description?: string;
}

export interface SelectOptionGroup {
  label: string;
  options: SelectOption[];
}

type ControlledSelectProps<T extends FieldValues> = UseControllerProps<T> & {
  label?: string;
  placeholder?: string;
  options?: SelectOption[];
  groups?: SelectOptionGroup[];
  description?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
};

function ControlledSelect<T extends FieldValues>({
  name,
  control,
  rules,
  defaultValue,
  shouldUnregister,
  label,
  placeholder = "Select an option",
  options = [],
  groups = [],
  description,
  disabled,
  className,
  triggerClassName,
}: ControlledSelectProps<T>) {
  const {
    field,
    fieldState: { error },
  } = useController({
    name,
    control,
    rules,
    defaultValue,
    shouldUnregister,
  });

  const inputId = name;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <Label htmlFor={inputId} required={!!rules?.required}>
          {label}
        </Label>
      )}
      <Select
        value={field.value ?? ""}
        onValueChange={field.onChange}
        disabled={disabled}
      >
        <SelectTrigger
          id={inputId}
          className={cn(triggerClassName)}
          error={!!error}
          aria-describedby={
            error
              ? `${inputId}-error`
              : description
                ? `${inputId}-helper`
                : undefined
          }
          ref={field.ref}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {/* Flat options */}
          {options.length > 0 &&
            options.map((opt) => (
              <SelectItem
                key={opt.value}
                value={opt.value}
                disabled={opt.disabled}
              >
                {opt.label}
              </SelectItem>
            ))}

          {/* Grouped options */}
          {groups.map((group, gIndex) => (
            <React.Fragment key={group.label}>
              {gIndex > 0 && <SelectSeparator />}
              <SelectGroup>
                <SelectLabel>{group.label}</SelectLabel>
                {group.options.map((opt) => (
                  <SelectItem
                    key={opt.value}
                    value={opt.value}
                    disabled={opt.disabled}
                  >
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </React.Fragment>
          ))}
        </SelectContent>
      </Select>
      {error && (
        <p id={`${inputId}-error`} className="text-xs text-destructive" role="alert">
          {error.message}
        </p>
      )}
      {description && !error && (
        <p id={`${inputId}-helper`} className="text-xs text-muted-foreground">
          {description}
        </p>
      )}
    </div>
  );
}

export { ControlledSelect };
