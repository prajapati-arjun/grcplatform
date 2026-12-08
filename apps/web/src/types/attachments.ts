// ── Attachment Data Model ─────────────────────────────────────
// Generic polymorphic attachment that can be linked to any GRC entity.

export type AttachmentEntityType =
  | 'evidence'
  | 'control'
  | 'risk'
  | 'finding'
  | 'audit'
  | 'exception'
  | 'vendor'
  | 'task';

export interface Attachment {
  id: string;
  entityType: AttachmentEntityType;
  entityId: string;
  fileName: string;
  fileSize: number;
  contentType: string;
  storageKey: string; // Backend storage path / S3 key
  uploadedBy: string;
  uploadedAt: string; // ISO 8601
  category?: AttachmentCategory;
  description?: string;
  tags?: string[];
  url?: string; // Presigned download URL (populated by backend)
}

export type AttachmentCategory =
  | 'evidence'
  | 'remediation'
  | 'documentation'
  | 'report'
  | 'assessment'
  | 'contract'
  | 'certification'
  | 'approval'
  | 'screenshot'
  | 'other';

export interface CreateAttachmentPayload {
  entityType: AttachmentEntityType;
  entityId: string;
  file: File;
  category?: AttachmentCategory;
  description?: string;
  tags?: string[];
}

export interface AttachmentFilter {
  entityType: AttachmentEntityType;
  entityId: string;
  category?: AttachmentCategory;
}
