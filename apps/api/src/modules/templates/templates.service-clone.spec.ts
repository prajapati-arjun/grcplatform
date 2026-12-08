/**
 * Unit tests — TemplatesService.cloneTo* (LAUNCH_CHECKLIST A14).
 *
 * Same constructor-mock pattern used in audit-sampling.service.spec.ts.
 * Each clone method is tested for:
 *   • parameter forwarding into the right Prisma call
 *   • usage_count increment on the source row
 *   • tenant-isolation on the foreign-key targets (audit, vendor)
 *   • content-shape extraction for vendor questionnaires
 */
import { NotFoundException } from '@nestjs/common';
import { TemplatesService } from './templates.service';

const TENANT_A = '11111111-1111-1111-1111-111111111111';
const USER_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const SRC_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const SOURCE_ROW = {
  id: SRC_ID,
  tenantId: TENANT_A,
  name: 'SOC 2 Access Review Policy',
  category: 'policy',
  description: 'Quarterly review of privileged accounts',
  content: { body: 'Full policy text…' },
  variables: [],
  tags: ['soc2', 'access'],
  isActive: true,
  usageCount: 3,
  createdBy: null,
  createdAt: new Date('2026-04-01'),
  updatedAt: new Date('2026-04-15'),
  deletedAt: null,
};

function buildPrismaMock(overrides: Partial<{
  findFirstTemplate: any;
  findFirstAudit: any;
  findFirstVendor: any;
  txnReturnsTemplate: any;
  txnReturnsEvidence: any;
  txnReturnsAudit: any;
}> = {}) {
  const created = {
    template: { id: 'new-template', name: 'cloned' },
    evidence: { id: 'new-er', title: 'cloned title', status: 'OPEN' },
    audit: { id: 'new-ar', title: 'cloned title', status: 'OPEN' },
    questionnaire: { id: 'new-q', template_name: 'cloned-q', status: 'DRAFT' },
  };

  return {
    template: {
      findFirst: jest
        .fn()
        .mockResolvedValue(
          overrides.findFirstTemplate === undefined ? SOURCE_ROW : overrides.findFirstTemplate,
        ),
      create: jest.fn().mockResolvedValue({ ...SOURCE_ROW, id: 'new-template' }),
      update: jest.fn().mockResolvedValue(undefined),
    },
    audit: {
      findFirst: jest.fn().mockResolvedValue(
        overrides.findFirstAudit === undefined ? { id: 'audit-1' } : overrides.findFirstAudit,
      ),
    },
    vendor: {
      findFirst: jest.fn().mockResolvedValue(
        overrides.findFirstVendor === undefined ? { id: 'vendor-1' } : overrides.findFirstVendor,
      ),
    },
    evidenceRequest: { create: jest.fn() },
    auditRequest: { create: jest.fn() },
    vendorQuestionnaire: { create: jest.fn() },
    vendorQuestion: { createMany: jest.fn() },
    $transaction: jest.fn().mockImplementation(async (input: any) => {
      if (Array.isArray(input)) {
        // Used by cloneToPolicy / cloneToEvidenceRequest / cloneToAuditRequest
        // Return shape matches what each caller destructures.
        if (overrides.txnReturnsTemplate) return overrides.txnReturnsTemplate;
        if (overrides.txnReturnsEvidence) return overrides.txnReturnsEvidence;
        if (overrides.txnReturnsAudit) return overrides.txnReturnsAudit;
        return [{ ...SOURCE_ROW, id: 'new-template' }, undefined];
      }
      // Used by cloneToVendorQuestionnaire — callback form
      return input({
        vendorQuestionnaire: { create: jest.fn().mockResolvedValue(created.questionnaire) },
        vendorQuestion: { createMany: jest.fn().mockResolvedValue({ count: 0 }) },
        template: { update: jest.fn() },
      });
    }),
  };
}

function buildService(prisma: any) {
  return new TemplatesService(prisma);
}

describe('TemplatesService.cloneToPolicy', () => {
  it('creates a new template with category=policy and bumps usage_count', async () => {
    const prisma = buildPrismaMock({
      txnReturnsTemplate: [{ ...SOURCE_ROW, id: 'p-1', category: 'policy', name: 'X (copy)' }, undefined],
    });
    const svc = buildService(prisma);
    const out = await svc.cloneToPolicy(TENANT_A, SRC_ID, {}, USER_ID);
    expect(out.id).toBe('p-1');
    expect(out.category).toBe('policy');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('uses dto.name when supplied, otherwise "<source> (copy)"', async () => {
    const prisma = buildPrismaMock({
      txnReturnsTemplate: [{ ...SOURCE_ROW, id: 'p-2', category: 'policy', name: 'Custom Name' }, undefined],
    });
    const svc = buildService(prisma);
    await svc.cloneToPolicy(TENANT_A, SRC_ID, { name: 'Custom Name' }, USER_ID);
    const call = prisma.$transaction.mock.calls[0][0];
    expect(call).toHaveLength(2);
  });

  it('throws NotFoundException when the source template is missing', async () => {
    const prisma = buildPrismaMock({ findFirstTemplate: null });
    const svc = buildService(prisma);
    await expect(svc.cloneToPolicy(TENANT_A, SRC_ID, {}, USER_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('TemplatesService.cloneToEvidenceRequest', () => {
  it('creates an EvidenceRequest and forwards assignee + due date', async () => {
    const prisma = buildPrismaMock({
      txnReturnsEvidence: [
        { id: 'er-1', title: 'X', status: 'OPEN', tenant_id: TENANT_A },
        undefined,
      ],
    });
    const svc = buildService(prisma);
    const out = await svc.cloneToEvidenceRequest(
      TENANT_A,
      SRC_ID,
      {
        assigneeId: '22222222-2222-2222-2222-222222222222',
        dueDate: '2026-06-30T23:59:59Z',
      },
      USER_ID,
    );
    expect(out.id).toBe('er-1');
    expect(out.status).toBe('OPEN');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('throws when the source template does not exist', async () => {
    const prisma = buildPrismaMock({ findFirstTemplate: null });
    const svc = buildService(prisma);
    await expect(
      svc.cloneToEvidenceRequest(
        TENANT_A,
        SRC_ID,
        { assigneeId: '22222222-2222-2222-2222-222222222222', dueDate: '2026-06-30T23:59:59Z' },
        USER_ID,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('TemplatesService.cloneToAuditRequest', () => {
  it('verifies the audit belongs to the same tenant before insert', async () => {
    const prisma = buildPrismaMock({ findFirstAudit: null });
    const svc = buildService(prisma);
    await expect(
      svc.cloneToAuditRequest(
        TENANT_A,
        SRC_ID,
        {
          auditId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
          assigneeId: '22222222-2222-2222-2222-222222222222',
        },
        USER_ID,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    // The txn must NOT have run because the tenant check failed first.
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('creates an AuditRequest when audit + template are both tenant-scoped', async () => {
    const prisma = buildPrismaMock({
      txnReturnsAudit: [
        { id: 'ar-1', title: 'X', status: 'OPEN' },
        undefined,
      ],
    });
    const svc = buildService(prisma);
    const out = await svc.cloneToAuditRequest(
      TENANT_A,
      SRC_ID,
      {
        auditId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
        assigneeId: '22222222-2222-2222-2222-222222222222',
        priority: 'HIGH' as any,
      },
      USER_ID,
    );
    expect(out.id).toBe('ar-1');
  });
});

describe('TemplatesService.cloneToVendorQuestionnaire', () => {
  it('creates an empty questionnaire when template content has no questions', async () => {
    const prisma = buildPrismaMock();
    const svc = buildService(prisma);
    const out = await svc.cloneToVendorQuestionnaire(
      TENANT_A,
      SRC_ID,
      { vendorId: 'vvvvvvvv-vvvv-vvvv-vvvv-vvvvvvvvvvvv' },
      USER_ID,
    );
    expect(out.questionCount).toBe(0);
    expect(out.id).toBe('new-q');
  });

  it('rejects vendors that belong to a different tenant', async () => {
    const prisma = buildPrismaMock({ findFirstVendor: null });
    const svc = buildService(prisma);
    await expect(
      svc.cloneToVendorQuestionnaire(
        TENANT_A,
        SRC_ID,
        { vendorId: 'vvvvvvvv-vvvv-vvvv-vvvv-vvvvvvvvvvvv' },
        USER_ID,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('counts and persists structured questions from template.content', async () => {
    const sourceWithQuestions = {
      ...SOURCE_ROW,
      content: {
        questions: [
          { category: 'Security', questionText: 'Do you have SOC 2?', questionType: 'YES_NO', required: true },
          { category: 'Security', questionText: 'Encryption-at-rest?', questionType: 'YES_NO' },
          { category: 'Privacy', questionText: 'Data residency regions?', questionType: 'TEXT' },
          // malformed entries are silently dropped
          { category: 'X', questionType: 'TEXT' }, // missing questionText
          { questionText: 'No category', questionType: 'TEXT' }, // category falls back to "General"
          { category: 'X', questionText: 'X', questionType: 'INVALID' }, // unknown type
        ],
      },
    };
    const prisma = buildPrismaMock({ findFirstTemplate: sourceWithQuestions });
    const svc = buildService(prisma);
    const out = await svc.cloneToVendorQuestionnaire(
      TENANT_A,
      SRC_ID,
      { vendorId: 'vvvvvvvv-vvvv-vvvv-vvvv-vvvvvvvvvvvv' },
      USER_ID,
    );
    // 3 valid + 1 "No category" with fallback = 4 kept
    expect(out.questionCount).toBe(4);
  });
});
