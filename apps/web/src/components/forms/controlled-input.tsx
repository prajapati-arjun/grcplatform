"use client";

import * as React from "react";
import {
  useController,
  type UseControllerProps,
  type FieldValues,
  type Path,
} from "react-hook-form";
import { Input, type InputProps } from "@/components/ui/input";

type ControlledInputProps<T extends FieldValues> = UseControllerProps<T> &
  Omit<InputProps, "name" | "value" | "onChange" | "onBlur" | "defaultValue"> & {
    label?: string;
    description?: string;
  };

function ControlledInput<T extends FieldValues>({
  name,
  control,
  rules,
  defaultValue,
  shouldUnregister,
  // Input props
  label,
  description,
  ...inputProps
}: ControlledInputProps<T>) {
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

  return (
    <Input
      {...inputProps}
      {...field}
      id={inputProps.id ?? name}
      label={label}
      error={error?.message}
      helperText={!error ? description : undefined}
      value={field.value ?? ""}
      aria-invalid={!!error}
    />
  );
}

export { ControlledInput };
