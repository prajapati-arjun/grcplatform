'use client';

import { useState, useCallback } from 'react';
import {
  Paperclip, Upload, Download, Trash2, FileText, Image, FileSpreadsheet,
  Archive, File, Clock, CheckCircle2, AlertCircle, X, ChevronDown, ChevronUp,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatFileSize, formatDate, formatRelativeTime } from '@/lib/utils';
import { useAttachmentStore } from '@/stores/attachment-store';
import type { Attachment, AttachmentEntityType, AttachmentCategory } from '@/types/attachments';

// ── Allowed File Types ───────────────────────────────────────

const ALLOWED_EXTENSIONS = [
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt', '.rtf',
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg',
  '.zip', '.gz', '.tar',
  '.json', '.xml', '.yaml', '.yml',
  '.pptx', '.ppt',
];

const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv', 'text/plain',
  'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml',
  'application/zip', 'application/gzip',
  'application/json', 'text/xml', 'text/yaml',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

const MAX_FILE_SIZE_MB = 50;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_FILES_PER_UPLOAD = 10;

// ── File Icon Mapping ────────────────────────────────────────

function getFileIcon(contentType: string) {
  if (contentType.startsWith('image/')) return Image;
  if (contentType.includes('spreadsheet') || contentType.includes('excel') || contentType === 'text/csv') return FileSpreadsheet;
  if (contentType.includes('zip') || contentType.includes('gzip') || contentType.includes('tar')) return Archive;
  if (contentType === 'application/pdf' || contentType.includes('document') || contentType.includes('word')) return FileText;
  return File;
}

function getFileIconColor(contentType: string) {
  if (contentType.startsWith('image/')) return 'text-purple-500 bg-purple-50';
  if (contentType.includes('spreadsheet') || contentType.includes('excel') || contentType === 'text/csv') return 'text-green-500 bg-green-50';
  if (contentType.includes('zip') || contentType.includes('gzip')) return 'text-orange-500 bg-orange-50';
  if (contentType === 'application/pdf') return 'text-red-500 bg-red-50';
  return 'text-blue-500 bg-blue-50';
}

// ── Category Badge ───────────────────────────────────────────

const CATEGORY_LABELS: Record<string, { label: string; cls: string }> = {
  evidence: { label: 'Evidence', cls: 'bg-green-50 text-green-700 border-green-200' },
  remediation: { label: 'Remediation', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  documentation: { label: 'Documentation', cls: 'bg-slate-50 text-slate-700 border-slate-200' },
  report: { label: 'Report', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  assessment: { label: 'Assessment', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
  contract: { label: 'Contract', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  certification: { label: 'Certification', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  approval: { label: 'Approval', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  screenshot: { label: 'Screenshot', cls: 'bg-pink-50 text-pink-700 border-pink-200' },
  other: { label: 'Other', cls: 'bg-slate-50 text-slate-600 border-slate-200' },
};

function CategoryBadge({ category }: { category?: string }) {
  if (!category) return null;
  const cfg = CATEGORY_LABELS[category] ?? CATEGORY_LABELS.other;
  return (
    <span className={cn('text-xs px-1.5 py-0.5 rounded border font-medium', cfg.cls)}>
      {cfg.label}
    </span>
  );
}

// ── Upload State ─────────────────────────────────────────────

interface PendingUpload {
  id: string;
  file: File;
  status: 'pending' | 'uploading' | 'success' | 'error';
  progress: number;
  error?: string;
}

// ── Sanitize Filename ────────────────────────────────────────

function sanitizeFileName(name: string): string {
  return name
    .replace(/[^\w\s.\-()]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 255);
}

// ── Props ────────────────────────────────────────────────────

interface AttachmentSectionProps {
  entityType: AttachmentEntityType;
  entityId: string;
  title?: string;
  description?: string;
  defaultCategory?: AttachmentCategory;
  allowUpload?: boolean;
  allowDelete?: boolean;
  compact?: boolean;
  maxFiles?: number;
  className?: string;
}

// ── Component ────────────────────────────────────────────────

export function AttachmentSection({
  entityType,
  entityId,
  title = 'Attachments',
  description,
  defaultCategory = 'other',
  allowUpload = true,
  allowDelete = true,
  compact = false,
  maxFiles = MAX_FILES_PER_UPLOAD,
  className,
}: AttachmentSectionProps) {
  const { getByEntity, addAttachment, removeAttachment } = useAttachmentStore();
  const attachments = getByEntity(entityType, entityId);

  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showUploadZone, setShowUploadZone] = useState(false);
  const [expanded, setExpanded] = useState(!compact || attachments.length > 0);

  // ── Validate & Stage Files ──────────────────────────────────

  const validateAndStage = useCallback((files: File[]) => {
    setValidationError(null);
    const staged: PendingUpload[] = [];
    const errors: string[] = [];

    if (files.length > maxFiles) {
      setValidationError(`Maximum ${maxFiles} files per upload.`);
      return;
    }

    for (const file of files) {
      const sanitized = sanitizeFileName(file.name);

      if (file.size > MAX_FILE_SIZE_BYTES) {
        errors.push(`"${sanitized}" exceeds ${MAX_FILE_SIZE_MB}MB limit.`);
        continue;
      }

      if (file.size === 0) {
        errors.push(`"${sanitized}" is empty.`);
        continue;
      }

      const ext = '.' + file.name.split('.').pop()?.toLowerCase();
      const isAccepted =
        ALLOWED_MIME_TYPES.includes(file.type) ||
        ALLOWED_EXTENSIONS.includes(ext);

      if (!isAccepted) {
        errors.push(`"${sanitized}" is not an accepted file type.`);
        continue;
      }

      staged.push({
        id: `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        status: 'pending',
        progress: 0,
      });
    }

    if (errors.length > 0) {
      setValidationError(errors[0]);
    }

    if (staged.length > 0) {
      setPendingUploads((prev) => [...prev, ...staged]);
    }
  }, [maxFiles]);

  // ── Simulate Upload ─────────────────────────────────────────

  const uploadFiles = useCallback(async () => {
    const toUpload = pendingUploads.filter((u) => u.status === 'pending');
    if (toUpload.length === 0) return;

    for (const upload of toUpload) {
      // Mark as uploading
      setPendingUploads((prev) =>
        prev.map((u) => u.id === upload.id ? { ...u, status: 'uploading' as const } : u)
      );

      // Simulate upload progress
      for (let p = 0; p <= 100; p += 20) {
        await new Promise((r) => setTimeout(r, 120));
        setPendingUploads((prev) =>
          prev.map((u) => u.id === upload.id ? { ...u, progress: Math.min(p, 100) } : u)
        );
      }

      // Create attachment record
      const attachment: Attachment = {
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        entityType,
        entityId,
        fileName: sanitizeFileName(upload.file.name),
        fileSize: upload.file.size,
        contentType: upload.file.type || 'application/octet-stream',
        storageKey: `${entityType}/${entityId}/${sanitizeFileName(upload.file.name)}`,
        uploadedBy: 'Current User',
        uploadedAt: new Date().toISOString(),
        category: defaultCategory,
      };

      addAttachment(attachment);

      // Mark success
      setPendingUploads((prev) =>
        prev.map((u) => u.id === upload.id ? { ...u, status: 'success' as const, progress: 100 } : u)
      );
    }

    // Clear completed uploads after a delay
    setTimeout(() => {
      setPendingUploads((prev) => prev.filter((u) => u.status !== 'success'));
      setShowUploadZone(false);
    }, 1500);
  }, [pendingUploads, entityType, entityId, defaultCategory, addAttachment]);

  // ── Drag & Drop ─────────────────────────────────────────────

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const dropped = Array.from(e.dataTransfer.files);
    if (dropped.length > 0) {
      setShowUploadZone(true);
      validateAndStage(dropped);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    validateAndStage(files);
    e.target.value = '';
  };

  const removePending = (id: string) => {
    setPendingUploads((prev) => prev.filter((u) => u.id !== id));
  };

  const handleDelete = (id: string) => {
    removeAttachment(id);
  };

  // ── Render ──────────────────────────────────────────────────

  return (
    <div
      className={cn('card', className)}
      onDragOver={allowUpload ? handleDragOver : undefined}
      onDragLeave={allowUpload ? handleDragLeave : undefined}
      onDrop={allowUpload ? handleDrop : undefined}
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <button
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-2 text-left"
        >
          <Paperclip className="w-4 h-4 text-slate-400" />
          <h3 className="heading-3 text-sm">{title}</h3>
          <span className="text-xs text-slate-400 bg-slate-100 rounded-full px-2 py-0.5">
            {attachments.length}
          </span>
          {compact && (
            expanded
              ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
              : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          )}
        </button>
        {allowUpload && expanded && (
          <button
            onClick={() => setShowUploadZone(!showUploadZone)}
            className="btn btn-primary text-xs h-8 gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload
          </button>
        )}
      </div>

      {expanded && (
        <div className="p-5 space-y-4">
          {/* Drag overlay indicator */}
          {isDragging && allowUpload && (
            <div className="border-2 border-dashed border-blue-400 bg-blue-50/50 rounded-lg p-6 text-center animate-fade-in">
              <Upload className="w-6 h-6 text-blue-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-blue-700">Drop files to attach</p>
            </div>
          )}

          {/* Upload Zone */}
          {showUploadZone && allowUpload && !isDragging && (
            <div className="space-y-3 animate-fade-in">
              <div
                role="button"
                tabIndex={0}
                onClick={() => document.getElementById(`file-input-${entityType}-${entityId}`)?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    document.getElementById(`file-input-${entityType}-${entityId}`)?.click();
                  }
                }}
                className={cn(
                  'border-2 border-dashed rounded-lg px-6 py-6 text-center cursor-pointer transition-colors',
                  'border-slate-200 hover:border-blue-300 hover:bg-blue-50/30',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2'
                )}
              >
                <input
                  id={`file-input-${entityType}-${entityId}`}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={handleFileInput}
                  accept={ALLOWED_EXTENSIONS.join(',')}
                />
                <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-2">
                  <Upload className="w-5 h-5 text-slate-400" />
                </div>
                <p className="text-sm font-medium text-slate-700">
                  Click to select files or drag & drop
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  PDF, Word, Excel, Images, CSV — up to {MAX_FILE_SIZE_MB}MB per file
                </p>
              </div>

              {/* Validation Error */}
              {validationError && (
                <p className="flex items-center gap-1.5 text-xs text-red-600" role="alert">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  {validationError}
                </p>
              )}

              {/* Pending Files */}
              {pendingUploads.length > 0 && (
                <div className="space-y-2">
                  {pendingUploads.map((upload) => {
                    const Icon = getFileIcon(upload.file.type);
                    const iconColor = getFileIconColor(upload.file.type);
                    return (
                      <div
                        key={upload.id}
                        className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2.5"
                      >
                        <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0', iconColor)}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium text-slate-700 truncate">
                              {sanitizeFileName(upload.file.name)}
                            </p>
                            <span className="text-xs text-slate-400 flex-shrink-0">
                              {formatFileSize(upload.file.size)}
                            </span>
                          </div>
                          {upload.status === 'uploading' && (
                            <div className="h-1.5 bg-slate-200 rounded-full mt-1.5 overflow-hidden">
                              <div
                                className="h-full bg-blue-500 rounded-full transition-all duration-200"
                                style={{ width: `${upload.progress}%` }}
                              />
                            </div>
                          )}
                          {upload.status === 'error' && upload.error && (
                            <p className="text-xs text-red-500 mt-0.5">{upload.error}</p>
                          )}
                        </div>
                        <div className="flex-shrink-0">
                          {upload.status === 'success' && (
                            <CheckCircle2 className="w-4 h-4 text-green-500" />
                          )}
                          {upload.status === 'error' && (
                            <AlertCircle className="w-4 h-4 text-red-500" />
                          )}
                          {(upload.status === 'pending') && (
                            <button
                              onClick={() => removePending(upload.id)}
                              className="p-0.5 rounded text-slate-400 hover:text-slate-600"
                              aria-label={`Remove ${upload.file.name}`}
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Upload button */}
                  {pendingUploads.some((u) => u.status === 'pending') && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={uploadFiles}
                        className="btn btn-primary text-xs h-8 gap-1.5"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload {pendingUploads.filter((u) => u.status === 'pending').length} file{pendingUploads.filter((u) => u.status === 'pending').length !== 1 ? 's' : ''}
                      </button>
                      <button
                        onClick={() => {
                          setPendingUploads([]);
                          setShowUploadZone(false);
                          setValidationError(null);
                        }}
                        className="btn btn-ghost text-xs h-8"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Existing Attachments List */}
          {attachments.length > 0 ? (
            <div className="space-y-2">
              {attachments.map((att) => {
                const Icon = getFileIcon(att.contentType);
                const iconColor = getFileIconColor(att.contentType);
                return (
                  <div
                    key={att.id}
                    className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5 hover:border-slate-300 hover:bg-slate-50/50 transition-colors group"
                  >
                    <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0', iconColor)}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-slate-700 truncate">{att.fileName}</p>
                        <CategoryBadge category={att.category} />
                      </div>
                      <div className="flex items-center gap-3 mt-0.5">
                        <span className="text-xs text-slate-400">{formatFileSize(att.fileSize)}</span>
                        <span className="text-xs text-slate-400">by {att.uploadedBy}</span>
                        <span className="text-xs text-slate-400">{formatRelativeTime(att.uploadedAt)}</span>
                      </div>
                      {att.description && (
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{att.description}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                        title="Download"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {allowDelete && (
                        <button
                          onClick={() => handleDelete(att.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                          title="Remove"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : !showUploadZone ? (
            <div className="text-center py-8">
              <Paperclip className="w-8 h-8 text-slate-200 mx-auto mb-2" />
              <p className="text-sm text-slate-400">No files uploaded yet</p>
              {allowUpload && (
                <button
                  onClick={() => setShowUploadZone(true)}
                  className="text-xs text-blue-600 hover:underline mt-1"
                >
                  Upload your first file
                </button>
              )}
            </div>
          ) : null}

          {description && (
            <p className="text-xs text-slate-400 pt-1">{description}</p>
          )}
        </div>
      )}
    </div>
  );
}
