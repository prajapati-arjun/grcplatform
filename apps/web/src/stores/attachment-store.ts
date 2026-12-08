import { create } from 'zustand';
import type { Attachment, AttachmentEntityType, AttachmentCategory } from '@/types/attachments';

// ── Seed Attachments ─────────────────────────────────────────
// Pre-populated to show existing files in detail views.

const SEED_ATTACHMENTS: Attachment[] = [
  // Evidence entity attachments
  {
    id: 'att-ev-001', entityType: 'evidence', entityId: '1',
    fileName: 'pentest-2025.pdf', fileSize: 4_200_000,
    contentType: 'application/pdf', storageKey: 'evidence/1/pentest-2025.pdf',
    uploadedBy: 'Sarah Chen', uploadedAt: '2026-01-15T10:00:00Z',
    category: 'report', description: 'Annual penetration test report',
  },

  // Control CTL-001 attachments
  {
    id: 'att-ctl-001', entityType: 'control', entityId: '1',
    fileName: 'MFA-Config-Screenshot-Feb2026.png', fileSize: 892_000,
    contentType: 'image/png', storageKey: 'controls/1/mfa-config.png',
    uploadedBy: 'Sarah Chen', uploadedAt: '2026-02-05T09:30:00Z',
    category: 'screenshot', description: 'MFA enforcement configuration in Okta admin panel',
  },
  {
    id: 'att-ctl-002', entityType: 'control', entityId: '1',
    fileName: 'MFA-Enrollment-Report-Q1-2026.xlsx', fileSize: 1_340_000,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    storageKey: 'controls/1/mfa-enrollment-q1.xlsx',
    uploadedBy: 'Marcus Reed', uploadedAt: '2026-03-01T10:00:00Z',
    category: 'report', description: 'User enrollment status across all production accounts',
  },
  {
    id: 'att-ctl-003', entityType: 'control', entityId: '1',
    fileName: 'User-Access-Review-March-2026.pdf', fileSize: 2_100_000,
    contentType: 'application/pdf', storageKey: 'controls/1/uar-march-2026.pdf',
    uploadedBy: 'Ana Torres', uploadedAt: '2026-03-10T14:00:00Z',
    category: 'evidence', description: 'Quarterly user access review for production systems',
  },

  // Risk RSK-001 attachments
  {
    id: 'att-rsk-001', entityType: 'risk', entityId: '1',
    fileName: 'Ransomware-Risk-Assessment-Q1-2026.pdf', fileSize: 3_500_000,
    contentType: 'application/pdf', storageKey: 'risks/1/ransomware-assessment.pdf',
    uploadedBy: 'Sarah Chen', uploadedAt: '2026-02-01T11:00:00Z',
    category: 'assessment', description: 'Detailed risk assessment covering threat landscape and mitigation progress',
  },
  {
    id: 'att-rsk-002', entityType: 'risk', entityId: '1',
    fileName: 'EDR-Implementation-Plan.docx', fileSize: 780_000,
    contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    storageKey: 'risks/1/edr-plan.docx',
    uploadedBy: 'James Park', uploadedAt: '2025-12-01T14:00:00Z',
    category: 'documentation', description: 'Endpoint Detection and Response rollout plan',
  },

  // Audit AUD-2026-001 attachments
  {
    id: 'att-aud-001', entityType: 'audit', entityId: '1',
    fileName: 'User-Access-Review-Report.pdf', fileSize: 1_800_000,
    contentType: 'application/pdf', storageKey: 'audits/1/uar-report.pdf',
    uploadedBy: 'Marcus Reed', uploadedAt: '2026-02-12T08:00:00Z',
    category: 'evidence', description: 'Evidence submission for audit request ER-001',
    tags: ['evidence-request', 'er1'],
  },
  {
    id: 'att-aud-002', entityType: 'audit', entityId: '1',
    fileName: 'Change-Management-Logs-Q4-2025.csv', fileSize: 450_000,
    contentType: 'text/csv', storageKey: 'audits/1/cm-logs-q4.csv',
    uploadedBy: 'Ana Torres', uploadedAt: '2026-02-18T10:30:00Z',
    category: 'evidence', description: 'Change management logs for Q4 2025',
    tags: ['evidence-request', 'er2'],
  },
  {
    id: 'att-aud-003', entityType: 'audit', entityId: '1',
    fileName: 'Training-Records-2025.xlsx', fileSize: 620_000,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    storageKey: 'audits/1/training-records.xlsx',
    uploadedBy: 'David Liu', uploadedAt: '2026-02-09T15:00:00Z',
    category: 'evidence', description: 'Security awareness training completion records',
    tags: ['evidence-request', 'er5'],
  },

  // Finding attachments
  {
    id: 'att-fnd-001', entityType: 'finding', entityId: 'fnd-001',
    fileName: 'Root-Access-Key-Audit.pdf', fileSize: 920_000,
    contentType: 'application/pdf', storageKey: 'findings/fnd-001/root-access-audit.pdf',
    uploadedBy: 'Ashish Mathur', uploadedAt: '2026-03-16T08:00:00Z',
    category: 'evidence', description: 'Audit trail of root account access key usage',
  },

  // Exception attachments
  {
    id: 'att-exc-001', entityType: 'exception', entityId: 'exc-001',
    fileName: 'Legacy-System-Exception-Justification.pdf', fileSize: 540_000,
    contentType: 'application/pdf', storageKey: 'exceptions/exc-001/justification.pdf',
    uploadedBy: 'Sarah Chen', uploadedAt: '2026-01-20T09:00:00Z',
    category: 'approval', description: 'Business justification for legacy system MFA exception',
  },

  // Vendor attachments
  {
    id: 'att-vnd-001', entityType: 'vendor', entityId: 'vnd-001',
    fileName: 'AWS-SOC2-Report-2025.pdf', fileSize: 8_200_000,
    contentType: 'application/pdf', storageKey: 'vendors/vnd-001/aws-soc2.pdf',
    uploadedBy: 'Sarah Chen', uploadedAt: '2025-12-15T10:00:00Z',
    category: 'certification', description: 'AWS SOC 2 Type II report for 2025',
  },
];

// ── Store ────────────────────────────────────────────────────

interface AttachmentStore {
  attachments: Attachment[];
  uploading: Record<string, number>; // id → progress %

  getByEntity: (entityType: AttachmentEntityType, entityId: string) => Attachment[];
  addAttachment: (attachment: Attachment) => void;
  removeAttachment: (id: string) => void;
  setUploadProgress: (id: string, progress: number) => void;
  clearUploadProgress: (id: string) => void;
}

export const useAttachmentStore = create<AttachmentStore>((set, get) => ({
  attachments: SEED_ATTACHMENTS,
  uploading: {},

  getByEntity: (entityType, entityId) =>
    get().attachments.filter(
      (a) => a.entityType === entityType && a.entityId === entityId
    ),

  addAttachment: (attachment) =>
    set((state) => ({
      attachments: [attachment, ...state.attachments],
    })),

  removeAttachment: (id) =>
    set((state) => ({
      attachments: state.attachments.filter((a) => a.id !== id),
    })),

  setUploadProgress: (id, progress) =>
    set((state) => ({
      uploading: { ...state.uploading, [id]: progress },
    })),

  clearUploadProgress: (id) =>
    set((state) => {
      const { [id]: _, ...rest } = state.uploading;
      return { uploading: rest };
    }),
}));
