"use client";

import * as React from "react";
import {
  useController,
  type UseControllerProps,
  type FieldValues,
} from "react-hook-form";
import { Textarea, type TextareaProps } from "@/components/ui/textarea";

type ControlledTextareaProps<T extends FieldValues> = UseControllerProps<T> &
  Omit<TextareaProps, "name" | "value" | "onChange" | "onBlur" | "defaultValue"> & {
    label?: string;
    description?: string;
    maxLength?: number;
    showCount?: boolean;
  };

function ControlledTextarea<T extends FieldValues>({
  name,
  control,
  rules,
  defaultValue,
  shouldUnregister,
  label,
  description,
  maxLength,
  showCount = false,
  ...textareaProps
}: ControlledTextareaProps<T>) {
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

  const currentLength = (field.value ?? "").length;

  return (
    <div className="space-y-1">
      <Textarea
        {...textareaProps}
        {...field}
        id={textareaProps.id ?? name}
        label={label}
        error={error?.message}
        helperText={!error ? description : undefined}
        value={field.value ?? ""}
        maxLength={maxLength}
        aria-invalid={!!error}
      />
      {showCount && maxLength && (
        <div className="flex justify-end">
          <span
            className={`text-xs ${
              currentLength > maxLength * 0.9
                ? "text-destructive"
                : "text-muted-foreground"
            }`}
          >
            {currentLength}/{maxLength}
          </span>
        </div>
      )}
    </div>
  );
}

export { ControlledTextarea };
