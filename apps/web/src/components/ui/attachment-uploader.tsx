'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { formatFileSize, formatRelativeTime } from '@/lib/utils';
import { useAttachmentStore } from '@/stores/attachment-store';
import type { Attachment, AttachmentEntityType } from '@/types/attachments';
import { useToast } from '@/components/ui/use-toast';
import {
  Upload,
  File,
  FileText,
  Image,
  Archive,
  Trash2,
  Download,
  Eye,
  X,
  Paperclip,
  Loader2,
} from 'lucide-react';

// ── Helpers ─────────────────────────────────────────────────────

const DEFAULT_MAX_FILES = 10;
const DEFAULT_MAX_SIZE = 25 * 1024 * 1024; // 25 MB

function getExtension(fileName: string): string {
  const parts = fileName.split('.');
  return parts.length > 1 ? parts.pop()!.toLowerCase() : '';
}

type FileColorKey = 'pdf' | 'doc' | 'docx' | 'xls' | 'xlsx' | 'csv' | 'png' | 'jpg' | 'jpeg' | 'gif' | 'svg' | 'webp' | 'zip' | 'rar' | '7z' | 'tar' | 'gz';

const FILE_ICON_CONFIG: Record<string, { icon: React.ElementType; color: string }> = {
  pdf:  { icon: FileText, color: 'red' },
  doc:  { icon: FileText, color: 'blue' },
  docx: { icon: FileText, color: 'blue' },
  xls:  { icon: FileText, color: 'green' },
  xlsx: { icon: FileText, color: 'green' },
  csv:  { icon: FileText, color: 'green' },
  png:  { icon: Image, color: 'purple' },
  jpg:  { icon: Image, color: 'purple' },
  jpeg: { icon: Image, color: 'purple' },
  gif:  { icon: Image, color: 'purple' },
  svg:  { icon: Image, color: 'purple' },
  webp: { icon: Image, color: 'purple' },
  zip:  { icon: Archive, color: 'amber' },
  rar:  { icon: Archive, color: 'amber' },
  '7z': { icon: Archive, color: 'amber' },
  tar:  { icon: Archive, color: 'amber' },
  gz:   { icon: Archive, color: 'amber' },
};

const COLOR_CLASSES: Record<string, { bg: string; text: string }> = {
  red:    { bg: 'bg-red-50', text: 'text-red-600' },
  blue:   { bg: 'bg-blue-50', text: 'text-blue-600' },
  green:  { bg: 'bg-green-50', text: 'text-green-600' },
  purple: { bg: 'bg-purple-50', text: 'text-purple-600' },
  amber:  { bg: 'bg-amber-50', text: 'text-amber-600' },
  slate:  { bg: 'bg-slate-50', text: 'text-slate-600' },
};

function getFileIconConfig(fileName: string) {
  const ext = getExtension(fileName);
  const config = FILE_ICON_CONFIG[ext] ?? { icon: File, color: 'slate' };
  const colors = COLOR_CLASSES[config.color] ?? COLOR_CLASSES.slate;
  return { Icon: config.icon, ...colors };
}

function isPreviewable(fileName: string): boolean {
  const ext = getExtension(fileName);
  return ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext);
}

const CATEGORY_LABELS: Record<string, string> = {
  evidence: 'Evidence',
  remediation: 'Remediation',
  documentation: 'Documentation',
  report: 'Report',
  assessment: 'Assessment',
  contract: 'Contract',
  certification: 'Certification',
  approval: 'Approval',
  screenshot: 'Screenshot',
  other: 'Other',
};

// ── AttachmentItem ──────────────────────────────────────────────

export interface AttachmentItemProps {
  attachment: Attachment;
  readOnly?: boolean;
  onDelete?: (attachmentId: string) => void;
}

export function AttachmentItem({ attachment, readOnly, onDelete }: AttachmentItemProps) {
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const { removeAttachment } = useAttachmentStore();
  const { Icon, bg, text } = getFileIconConfig(attachment.fileName);

  const handleDelete = React.useCallback(() => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    removeAttachment(attachment.id);
    onDelete?.(attachment.id);
    setConfirmDelete(false);
  }, [confirmDelete, attachment.id, removeAttachment, onDelete]);

  const handleCancelDelete = React.useCallback(() => {
    setConfirmDelete(false);
  }, []);

  const handleDownload = React.useCallback(() => {
    if (attachment.url) {
      window.open(attachment.url, '_blank', 'noopener,noreferrer');
    }
  }, [attachment.url]);

  const handlePreview = React.useCallback(() => {
    if (attachment.url) {
      window.open(attachment.url, '_blank', 'noopener,noreferrer');
    }
  }, [attachment.url]);

  return (
    <div className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50/80">
      {/* File icon */}
      <div
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
          bg,
          text
        )}
      >
        <Icon className="h-4 w-4" />
      </div>

      {/* File info */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-slate-900">
            {attachment.fileName}
          </p>
          {attachment.category && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-600">
              {CATEGORY_LABELS[attachment.category] ?? attachment.category}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          {formatFileSize(attachment.fileSize)}
          <span className="mx-1.5 text-slate-300">&middot;</span>
          {formatRelativeTime(attachment.uploadedAt)}
          <span className="mx-1.5 text-slate-300">&middot;</span>
          {attachment.uploadedBy}
        </p>
      </div>

      {/* Actions */}
      <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        {isPreviewable(attachment.fileName) && (
          <button
            type="button"
            onClick={handlePreview}
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
            title="Preview"
          >
            <Eye className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={handleDownload}
          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          title="Download"
        >
          <Download className="h-4 w-4" />
        </button>
        {!readOnly && (
          <>
            {confirmDelete ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleDelete}
                  className="rounded-md px-2 py-1 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={handleCancelDelete}
                  className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                title="Delete"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ── AttachmentList ──────────────────────────────────────────────

export interface AttachmentListProps {
  entityType: AttachmentEntityType;
  entityId: string;
  readOnly?: boolean;
  onDelete?: (attachmentId: string) => void;
  className?: string;
}

export function AttachmentList({
  entityType,
  entityId,
  readOnly,
  onDelete,
  className,
}: AttachmentListProps) {
  const { getByEntity } = useAttachmentStore();
  const attachments = getByEntity(entityType, entityId);

  if (attachments.length === 0) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center rounded-lg border border-slate-200 px-4 py-8 text-center',
          className
        )}
      >
        <Paperclip className="mb-2 h-8 w-8 text-slate-300" />
        <p className="text-sm font-medium text-slate-500">No attachments yet</p>
        <p className="mt-0.5 text-xs text-slate-400">
          Upload files to attach them to this record
        </p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'divide-y divide-slate-100 rounded-lg border border-slate-200',
        className
      )}
    >
      {attachments.map((attachment) => (
        <AttachmentItem
          key={attachment.id}
          attachment={attachment}
          readOnly={readOnly}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
}

// ── Upload Progress Row ────────────────────────────────────────

function UploadProgressRow({
  fileName,
  progress,
}: {
  fileName: string;
  progress: number;
}) {
  const { Icon, bg, text } = getFileIconConfig(fileName);

  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
          bg,
          text
        )}
      >
        <Loader2 className="h-4 w-4 animate-spin" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-700">{fileName}</p>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-indigo-500 transition-all duration-300 ease-out"
            style={{ width: `${Math.min(progress, 100)}%` }}
          />
        </div>
      </div>
      <span className="shrink-0 text-xs tabular-nums text-slate-500">
        {Math.round(progress)}%
      </span>
    </div>
  );
}

// ── AttachmentUploader ─────────────────────────────────────────

export interface AttachmentUploaderProps {
  entityType: AttachmentEntityType;
  entityId: string;
  maxFiles?: number;
  maxSize?: number;
  accept?: string[];
  onUpload?: (file: File) => Promise<void>;
  onDelete?: (attachmentId: string) => void;
  readOnly?: boolean;
  compact?: boolean;
  className?: string;
}

export function AttachmentUploader({
  entityType,
  entityId,
  maxFiles = DEFAULT_MAX_FILES,
  maxSize = DEFAULT_MAX_SIZE,
  accept,
  onUpload,
  onDelete,
  readOnly = false,
  compact = false,
  className,
}: AttachmentUploaderProps) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = React.useState(false);
  const dragCounterRef = React.useRef(0);
  const { toast } = useToast();

  const {
    getByEntity,
    addAttachment,
    setUploadProgress,
    clearUploadProgress,
    uploading,
  } = useAttachmentStore();

  const existingAttachments = getByEntity(entityType, entityId);

  // ── Validation ──────────────────────────────────

  const validateFile = React.useCallback(
    (file: File): string | null => {
      if (file.size > maxSize) {
        return `"${file.name}" exceeds the ${formatFileSize(maxSize)} size limit.`;
      }

      if (accept && accept.length > 0) {
        const ext = '.' + getExtension(file.name);
        const isAccepted = accept.some(
          (a) => a.toLowerCase() === ext.toLowerCase()
        );
        if (!isAccepted) {
          return `"${file.name}" is not an accepted file type. Allowed: ${accept.join(', ')}`;
        }
      }

      if (existingAttachments.length >= maxFiles) {
        return `Maximum of ${maxFiles} attachments reached.`;
      }

      return null;
    },
    [maxSize, accept, maxFiles, existingAttachments.length]
  );

  // ── Upload handler ──────────────────────────────

  const processFiles = React.useCallback(
    async (files: FileList | File[]) => {
      const fileArray = Array.from(files);

      for (const file of fileArray) {
        const error = validateFile(file);
        if (error) {
          toast({ title: 'Upload Error', description: error, variant: 'destructive' });
          continue;
        }

        const tempId = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

        try {
          setUploadProgress(tempId, 0);

          // Simulate progress if no custom handler, or let the handler manage
          if (onUpload) {
            // Start simulated progress during async upload
            const progressInterval = setInterval(() => {
              const store = useAttachmentStore.getState();
              const current = store.uploading[tempId];
              if (current !== undefined && current < 90) {
                store.setUploadProgress(tempId, current + Math.random() * 15);
              }
            }, 200);

            try {
              await onUpload(file);
            } finally {
              clearInterval(progressInterval);
            }
          } else {
            // Simulate upload with progress
            for (let p = 0; p <= 100; p += 20) {
              setUploadProgress(tempId, p);
              await new Promise((r) => setTimeout(r, 100));
            }
          }

          setUploadProgress(tempId, 100);

          // Add to store
          const attachment: Attachment = {
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            entityType,
            entityId,
            fileName: file.name,
            fileSize: file.size,
            contentType: file.type || 'application/octet-stream',
            storageKey: `${entityType}/${entityId}/${file.name}`,
            uploadedBy: 'Current User',
            uploadedAt: new Date().toISOString(),
          };

          addAttachment(attachment);

          toast({
            title: 'File Uploaded',
            description: `"${file.name}" uploaded successfully.`,
            variant: 'success',
          });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'An unexpected error occurred.';
          toast({
            title: 'Upload Failed',
            description: `Failed to upload "${file.name}": ${message}`,
            variant: 'destructive',
          });
        } finally {
          clearUploadProgress(tempId);
        }
      }
    },
    [
      validateFile,
      toast,
      onUpload,
      setUploadProgress,
      clearUploadProgress,
      addAttachment,
      entityType,
      entityId,
    ]
  );

  // ── Drag & drop ─────────────────────────────────

  const handleDragEnter = React.useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (dragCounterRef.current === 1) {
      setIsDragOver(true);
    }
  }, []);

  const handleDragLeave = React.useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current === 0) {
      setIsDragOver(false);
    }
  }, []);

  const handleDragOver = React.useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = React.useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounterRef.current = 0;
      setIsDragOver(false);

      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        processFiles(e.dataTransfer.files);
      }
    },
    [processFiles]
  );

  const handleFileInputChange = React.useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        processFiles(e.target.files);
      }
      // Reset input so re-selecting same file works
      e.target.value = '';
    },
    [processFiles]
  );

  const handleClick = React.useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  // Collect active uploads for this entity
  const activeUploads = Object.entries(uploading);

  const acceptString = accept?.join(',');

  return (
    <div className={cn('space-y-3', className)}>
      {/* Drop zone */}
      {!readOnly && (
        <div
          role="button"
          tabIndex={0}
          onClick={handleClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleClick();
            }
          }}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          className={cn(
            'cursor-pointer rounded-lg border-2 border-dashed text-center transition-colors',
            compact ? 'px-4 py-5' : 'px-8 py-8',
            isDragOver
              ? 'border-indigo-400 bg-indigo-50/50'
              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={acceptString}
            onChange={handleFileInputChange}
            className="hidden"
            aria-label="Upload files"
          />

          <div className="flex flex-col items-center gap-2">
            <div
              className={cn(
                'flex items-center justify-center rounded-lg',
                compact ? 'h-8 w-8' : 'h-10 w-10',
                isDragOver
                  ? 'bg-indigo-100 text-indigo-600'
                  : 'bg-slate-100 text-slate-400'
              )}
            >
              <Upload className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
            </div>

            <div>
              <p
                className={cn(
                  'font-medium',
                  compact ? 'text-xs' : 'text-sm',
                  isDragOver ? 'text-indigo-600' : 'text-slate-600'
                )}
              >
                {isDragOver
                  ? 'Drop files to upload'
                  : 'Drop files here or click to browse'}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                Max {formatFileSize(maxSize)} per file
                {accept && accept.length > 0 && (
                  <span>
                    <span className="mx-1 text-slate-300">&middot;</span>
                    {accept.join(', ')}
                  </span>
                )}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Active uploads */}
      {activeUploads.length > 0 && (
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {activeUploads.map(([id, progress]) => (
            <UploadProgressRow
              key={id}
              fileName="Uploading..."
              progress={progress}
            />
          ))}
        </div>
      )}

      {/* Existing attachments */}
      <AttachmentList
        entityType={entityType}
        entityId={entityId}
        readOnly={readOnly}
        onDelete={onDelete}
      />
    </div>
  );
}
