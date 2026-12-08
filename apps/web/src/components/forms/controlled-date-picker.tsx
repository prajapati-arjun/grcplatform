"use client";

import * as React from "react";
import {
  useController,
  type UseControllerProps,
  type FieldValues,
} from "react-hook-form";
import { CalendarIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";

type ControlledDatePickerProps<T extends FieldValues> = UseControllerProps<T> & {
  label?: string;
  description?: string;
  placeholder?: string;
  disabled?: boolean;
  min?: string;
  max?: string;
  className?: string;
  containerClassName?: string;
};

function ControlledDatePicker<T extends FieldValues>({
  name,
  control,
  rules,
  defaultValue,
  shouldUnregister,
  label,
  description,
  placeholder,
  disabled,
  min,
  max,
  className,
  containerClassName,
}: ControlledDatePickerProps<T>) {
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

  // Normalize value: if Date object, convert to YYYY-MM-DD
  const normalizedValue = React.useMemo(() => {
    if (!field.value) return "";
    if (typeof field.value === "string") return field.value.slice(0, 10);
    if ((field.value as unknown) instanceof Date) {
      return field.value.toISOString().slice(0, 10);
    }
    return "";
  }, [field.value]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    if (!val) {
      field.onChange(null);
      return;
    }
    // Store as ISO string or Date depending on use case — store as string for portability
    field.onChange(val);
  }

  return (
    <div className={cn("flex flex-col gap-1.5", containerClassName)}>
      {label && (
        <Label htmlFor={inputId} required={!!rules?.required}>
          {label}
        </Label>
      )}
      <div className="relative">
        <CalendarIcon
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          ref={field.ref}
          id={inputId}
          type="date"
          value={normalizedValue}
          onChange={handleChange}
          onBlur={field.onBlur}
          disabled={disabled}
          min={min}
          max={max}
          placeholder={placeholder}
          className={cn(
            "flex h-9 w-full rounded-md border border-input bg-transparent pl-9 pr-3 py-1 text-sm shadow-sm transition-colors",
            "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
            "disabled:cursor-not-allowed disabled:opacity-50",
            "dark:[color-scheme:dark]",
            error && "border-destructive focus-visible:ring-destructive",
            className
          )}
          aria-invalid={!!error}
          aria-describedby={
            error
              ? `${inputId}-error`
              : description
                ? `${inputId}-helper`
                : undefined
          }
        />
      </div>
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

export { ControlledDatePicker };
