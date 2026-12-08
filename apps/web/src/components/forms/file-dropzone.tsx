"use client";

import * as React from "react";
import { Upload, X, FileIcon, CheckCircle2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatFileSize } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

export interface FileWithStatus {
  id: string;
  file: File;
  status: "pending" | "uploading" | "success" | "error";
  progress?: number;
  error?: string;
  url?: string;
}

interface FileDropzoneProps {
  accept?: string;
  multiple?: boolean;
  maxSizeMb?: number;
  maxFiles?: number;
  files?: FileWithStatus[];
  onFilesAdd?: (files: File[]) => void;
  onFileRemove?: (fileId: string) => void;
  disabled?: boolean;
  className?: string;
  label?: string;
  hint?: string;
}

const ICON_MAP: Record<string, string> = {
  "application/pdf": "📄",
  "image/png": "🖼️",
  "image/jpeg": "🖼️",
  "image/gif": "🖼️",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "📊",
  "text/csv": "📊",
  "application/vnd.ms-excel": "📊",
  "application/zip": "🗜️",
  default: "📎",
};

function getFileIcon(mimeType: string) {
  return ICON_MAP[mimeType] ?? ICON_MAP.default;
}

function FileDropzone({
  accept,
  multiple = true,
  maxSizeMb = 10,
  maxFiles = 10,
  files = [],
  onFilesAdd,
  onFileRemove,
  disabled = false,
  className,
  label = "Drop files here or click to upload",
  hint,
}: FileDropzoneProps) {
  const [isDragging, setIsDragging] = React.useState(false);
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const maxBytes = maxSizeMb * 1024 * 1024;

  function validateAndAdd(rawFiles: File[]) {
    setValidationError(null);

    // Check max files
    if (files.length + rawFiles.length > maxFiles) {
      setValidationError(`Maximum ${maxFiles} files allowed.`);
      return;
    }

    // Validate each file
    const validFiles: File[] = [];
    const errors: string[] = [];

    for (const file of rawFiles) {
      if (file.size > maxBytes) {
        errors.push(`"${file.name}" exceeds ${maxSizeMb}MB limit.`);
        continue;
      }
      if (accept) {
        const acceptedTypes = accept.split(",").map((t) => t.trim());
        const isAccepted = acceptedTypes.some((type) => {
          if (type.startsWith(".")) {
            return file.name.toLowerCase().endsWith(type.toLowerCase());
          }
          if (type.endsWith("/*")) {
            return file.type.startsWith(type.slice(0, -1));
          }
          return file.type === type;
        });
        if (!isAccepted) {
          errors.push(`"${file.name}" is not an accepted file type.`);
          continue;
        }
      }
      validFiles.push(file);
    }

    if (errors.length > 0) {
      setValidationError(errors[0]);
    }

    if (validFiles.length > 0) {
      onFilesAdd?.(validFiles);
    }
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (disabled) return;
    const dropped = Array.from(e.dataTransfer.files);
    validateAndAdd(dropped);
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    validateAndAdd(selected);
    // Reset input so same file can be re-added
    e.target.value = "";
  }

  return (
    <div className={cn("space-y-3", className)}>
      {/* Drop zone */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label="File upload area"
        aria-disabled={disabled}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (!disabled && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors",
          "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          isDragging
            ? "border-primary bg-primary/5"
            : "border-border hover:border-primary/50 hover:bg-muted/30",
          disabled && "pointer-events-none opacity-50",
          validationError && "border-destructive"
        )}
      >
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onChange={handleInputChange}
          aria-hidden="true"
        />

        <div
          className={cn(
            "mb-3 flex h-12 w-12 items-center justify-center rounded-full",
            isDragging ? "bg-primary/10" : "bg-muted"
          )}
          aria-hidden="true"
        >
          <Upload
            className={cn(
              "h-6 w-6",
              isDragging ? "text-primary" : "text-muted-foreground"
            )}
          />
        </div>

        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {hint ??
            `${accept ? `${accept} · ` : ""}Max ${maxSizeMb}MB per file${
              multiple ? ` · Up to ${maxFiles} files` : ""
            }`}
        </p>
      </div>

      {/* Validation error */}
      {validationError && (
        <p className="flex items-center gap-1.5 text-xs text-destructive" role="alert">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {validationError}
        </p>
      )}

      {/* File list */}
      {files.length > 0 && (
        <ul className="space-y-2" role="list" aria-label="Uploaded files">
          {files.map((fw) => (
            <li
              key={fw.id}
              className="flex items-center gap-3 rounded-md border bg-muted/30 px-3 py-2"
            >
              <span
                className="text-lg leading-none shrink-0"
                aria-hidden="true"
              >
                {getFileIcon(fw.file.type)}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-medium text-foreground">
                    {fw.file.name}
                  </p>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatFileSize(fw.file.size)}
                  </span>
                </div>

                {fw.status === "uploading" && fw.progress !== undefined && (
                  <Progress
                    value={fw.progress}
                    size="sm"
                    className="mt-1.5"
                    variant="default"
                  />
                )}

                {fw.status === "error" && fw.error && (
                  <p className="mt-0.5 text-xs text-destructive">{fw.error}</p>
                )}
              </div>

              {/* Status icon */}
              <div className="shrink-0 ml-1" aria-hidden="true">
                {fw.status === "success" && (
                  <CheckCircle2 className="h-4 w-4 text-green-500" />
                )}
                {fw.status === "error" && (
                  <AlertCircle className="h-4 w-4 text-destructive" />
                )}
                {(fw.status === "pending" || fw.status === "uploading") &&
                  onFileRemove && (
                    <button
                      onClick={() => onFileRemove(fw.id)}
                      className="rounded p-0.5 text-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                      aria-label={`Remove ${fw.file.name}`}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                {fw.status === "success" && onFileRemove && (
                  <button
                    onClick={() => onFileRemove(fw.id)}
                    className="ml-1 rounded p-0.5 text-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    aria-label={`Remove ${fw.file.name}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export { FileDropzone };
export type { FileDropzoneProps };
