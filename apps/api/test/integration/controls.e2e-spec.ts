/**
 * Integration Tests — Controls API
 *
 * Tests the full HTTP request lifecycle for /api/v1/controls:
 *  - CRUD operations against a real PostgreSQL test database
 *  - Tenant isolation enforcement
 *  - Pagination and filtering
 *  - Requirement mapping (crosswalk)
 *  - Audit log creation on mutations
 *  - Role-based access enforcement
 *
 * Prerequisites:
 *  - PostgreSQL running at DATABASE_URL (set in .env.test or CI environment)
 *  - Redis running at REDIS_URL
 *  - pnpm prisma migrate deploy --schema=prisma/schema.prisma run against the test DB
 */

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma.service';

// ─────────────────────────────────────────────────────────────────────────────
// Test Fixtures
// ─────────────────────────────────────────────────────────────────────────────

interface TestUser {
  id: string;
  email: string;
  token: string;
  tenantId: string;
}

interface TestControl {
  id: string;
  code: string;
  title: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Helpers
// ─────────────────────────────────────────────────────────────────────────────

async function loginAs(
  app: INestApplication,
  email: string,
  password: string,
  tenantId: string,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email, password, tenantId })
    .expect(200);

  return response.body.accessToken as string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Test Suite
// ─────────────────────────────────────────────────────────────────────────────

describe('ControlsController (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  // ── Seeded state shared across tests ──────────────────────────────────────
  let tenantA: { id: string };
  let tenantB: { id: string };
  let adminUser: TestUser;
  let controlOwnerUser: TestUser;
  let auditorUser: TestUser;
  let executiveUser: TestUser;

  let createdControlId: string;

  // ─────────────────────────────────────────────────────────────────────────
  // Setup
  // ─────────────────────────────────────────────────────────────────────────

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.setGlobalPrefix('api/v1');
    await app.init();

    prisma = app.get(PrismaService);

    // Create isolated test tenants
    tenantA = await prisma.tenant.create({
      data: {
        name: 'Test Tenant A',
        slug: `test-tenant-a-${Date.now()}`,
        status: 'ACTIVE',
        settings: {},
      },
    });

    tenantB = await prisma.tenant.create({
      data: {
        name: 'Test Tenant B',
        slug: `test-tenant-b-${Date.now()}`,
        status: 'ACTIVE',
        settings: {},
      },
    });

    // Create test users and get auth tokens
    const password = 'TestPassword@2026!';
    const bcrypt = await import('bcrypt');
    const passwordHash = await bcrypt.hash(password, 10);

    const grcAdminRole = await prisma.role.findFirstOrThrow({ where: { code: 'GRC_ADMIN' } });
    const auditorRole = await prisma.role.findFirstOrThrow({ where: { code: 'AUDITOR' } });
    const controlOwnerRole = await prisma.role.findFirstOrThrow({ where: { code: 'CONTROL_OWNER' } });
    const executiveRole = await prisma.role.findFirstOrThrow({ where: { code: 'EXECUTIVE_VIEWER' } });

    // Admin user in tenant A
    const adminDbUser = await prisma.user.create({
      data: {
        email: `admin-a-${Date.now()}@test.example.com`,
        first_name: 'Admin',
        last_name: 'A',
        password_hash: passwordHash,
        status: 'ACTIVE',
      },
    });
    await prisma.userTenant.create({
      data: {
        user_id: adminDbUser.id,
        tenant_id: tenantA.id,
        role_id: grcAdminRole.id,
        is_default: true,
      },
    });
    const adminToken = await loginAs(app, adminDbUser.email, password, tenantA.id);
    adminUser = { id: adminDbUser.id, email: adminDbUser.email, token: adminToken, tenantId: tenantA.id };

    // Auditor in tenant A
    const auditorDbUser = await prisma.user.create({
      data: {
        email: `auditor-a-${Date.now()}@test.example.com`,
        first_name: 'Auditor',
        last_name: 'A',
        password_hash: passwordHash,
        status: 'ACTIVE',
      },
    });
    await prisma.userTenant.create({
      data: {
        user_id: auditorDbUser.id,
        tenant_id: tenantA.id,
        role_id: auditorRole.id,
        is_default: true,
      },
    });
    const auditorToken = await loginAs(app, auditorDbUser.email, password, tenantA.id);
    auditorUser = { id: auditorDbUser.id, email: auditorDbUser.email, token: auditorToken, tenantId: tenantA.id };

    // Control owner in tenant A
    const ctrlOwnerDbUser = await prisma.user.create({
      data: {
        email: `controlowner-a-${Date.now()}@test.example.com`,
        first_name: 'ControlOwner',
        last_name: 'A',
        password_hash: passwordHash,
        status: 'ACTIVE',
      },
    });
    await prisma.userTenant.create({
      data: {
        user_id: ctrlOwnerDbUser.id,
        tenant_id: tenantA.id,
        role_id: controlOwnerRole.id,
        is_default: true,
      },
    });
    const ctrlOwnerToken = await loginAs(app, ctrlOwnerDbUser.email, password, tenantA.id);
    controlOwnerUser = { id: ctrlOwnerDbUser.id, email: ctrlOwnerDbUser.email, token: ctrlOwnerToken, tenantId: tenantA.id };

    // Executive (read-only) in tenant A
    const executiveDbUser = await prisma.user.create({
      data: {
        email: `executive-a-${Date.now()}@test.example.com`,
        first_name: 'Executive',
        last_name: 'A',
        password_hash: passwordHash,
        status: 'ACTIVE',
      },
    });
    await prisma.userTenant.create({
      data: {
        user_id: executiveDbUser.id,
        tenant_id: tenantA.id,
        role_id: executiveRole.id,
        is_default: true,
      },
    });
    const executiveToken = await loginAs(app, executiveDbUser.email, password, tenantA.id);
    executiveUser = { id: executiveDbUser.id, email: executiveDbUser.email, token: executiveToken, tenantId: tenantA.id };
  });

  afterAll(async () => {
    // Clean up test data in FK-safe order
    if (tenantA?.id) {
      await prisma.activityLog.deleteMany({ where: { tenant_id: tenantA.id } });
      await prisma.requirementMapping.deleteMany({ where: { tenant_id: tenantA.id } });
      await prisma.control.deleteMany({ where: { tenant_id: tenantA.id } });
      await prisma.userTenant.deleteMany({ where: { tenant_id: tenantA.id } });
      await prisma.tenant.delete({ where: { id: tenantA.id } });
    }
    if (tenantB?.id) {
      await prisma.control.deleteMany({ where: { tenant_id: tenantB.id } });
      await prisma.userTenant.deleteMany({ where: { tenant_id: tenantB.id } });
      await prisma.tenant.delete({ where: { id: tenantB.id } });
    }
    await app.close();
  });

  // ─────────────────────────────────────────────────────────────────────────
  // POST /api/v1/controls — Create
  // ─────────────────────────────────────────────────────────────────────────

  describe('POST /api/v1/controls', () => {
    it('should create a new control and return 201', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/controls')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .send({
          code: `INT-001-${Date.now()}`,
          title: 'Integration Test Control',
          description: 'Control created by integration test.',
          category: 'Access Control',
          ownerUserId: adminUser.id,
          approverUserId: adminUser.id,
          automationLevel: 'MANUAL',
          frequency: 'MONTHLY',
          status: 'DRAFT',
        })
        .expect(201);

      expect(response.body).toMatchObject({
        code: expect.stringContaining('INT-001'),
        title: 'Integration Test Control',
        status: 'DRAFT',
      });
      expect(response.body.id).toBeDefined();
      expect(response.body.tenantId).toBe(tenantA.id);

      createdControlId = response.body.id as string;
    });

    it('should return 409 when control code already exists in the same tenant', async () => {
      // Use the code from the previously created control
      const existingControl = await prisma.control.findFirst({
        where: { tenant_id: tenantA.id, deleted_at: null },
      });

      if (!existingControl) {
        return; // Skip if no existing control (test ordering issue)
      }

      await request(app.getHttpServer())
        .post('/api/v1/controls')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .send({
          code: existingControl.code,
          title: 'Duplicate Control',
          category: 'Access Control',
          ownerUserId: adminUser.id,
          approverUserId: adminUser.id,
          automationLevel: 'MANUAL',
          frequency: 'MONTHLY',
        })
        .expect(409);
    });

    it('should return 400 when required fields are missing', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/controls')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .send({
          title: 'Missing required fields',
          // Missing: code, category, ownerUserId, approverUserId, frequency
        })
        .expect(400);

      expect(response.body.message).toBeDefined();
    });

    it('should return 403 when called by EXECUTIVE_VIEWER (no write permission)', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/controls')
        .set('Authorization', `Bearer ${executiveUser.token}`)
        .send({
          code: 'EXEC-ATTEMPT-001',
          title: 'Exec Attempt',
          category: 'Access Control',
          ownerUserId: executiveUser.id,
          approverUserId: executiveUser.id,
          automationLevel: 'MANUAL',
          frequency: 'MONTHLY',
        })
        .expect(403);
    });

    it('should return 401 when no authentication token is provided', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/controls')
        .send({ code: 'NO-AUTH', title: 'No Auth' })
        .expect(401);
    });

    it('should create an activity log entry on successful control creation', async () => {
      const uniqueCode = `LOG-TEST-${Date.now()}`;

      await request(app.getHttpServer())
        .post('/api/v1/controls')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .send({
          code: uniqueCode,
          title: 'Audit Log Test Control',
          category: 'Risk Management',
          ownerUserId: adminUser.id,
          approverUserId: adminUser.id,
          automationLevel: 'MANUAL',
          frequency: 'ANNUAL',
        })
        .expect(201);

      // Verify activity log was created
      const logEntry = await prisma.activityLog.findFirst({
        where: {
          tenant_id: tenantA.id,
          actor_id: adminUser.id,
          action: 'control.created',
          entity_type: 'control',
        },
        orderBy: { timestamp: 'desc' },
      });

      expect(logEntry).not.toBeNull();
      expect(logEntry?.actor_email).toBe(adminUser.email);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // GET /api/v1/controls — List with Pagination & Filtering
  // ─────────────────────────────────────────────────────────────────────────

  describe('GET /api/v1/controls', () => {
    it('should return paginated list of controls', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/controls')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .query({ page: 1, limit: 10 })
        .expect(200);

      expect(response.body).toMatchObject({
        data: expect.any(Array),
        total: expect.any(Number),
        page: 1,
        limit: 10,
        totalPages: expect.any(Number),
      });
    });

    it('should return only controls belonging to the authenticated tenant', async () => {
      // Create a control in tenantB to verify it does not appear in tenantA results
      await prisma.control.create({
        data: {
          tenant_id: tenantB.id,
          code: 'TENANT-B-CTRL',
          title: 'Tenant B Control',
          category: 'Test',
          owner_user_id: adminUser.id, // Reusing user ID — cross-tenant deliberate for test
          approver_user_id: adminUser.id,
          automation_level: 'MANUAL',
          frequency: 'MONTHLY',
          status: 'ACTIVE',
          created_by: adminUser.id,
          updated_by: adminUser.id,
        },
      });

      const response = await request(app.getHttpServer())
        .get('/api/v1/controls')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(200);

      const controlIds = (response.body.data as Array<{ id: string }>).map((c) => c.id);

      // Verify tenantB's control is not in the response
      const tenantBControl = await prisma.control.findFirst({
        where: { tenant_id: tenantB.id, code: 'TENANT-B-CTRL' },
      });
      if (tenantBControl) {
        expect(controlIds).not.toContain(tenantBControl.id);
      }
    });

    it('should filter controls by status', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/controls')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .query({ status: 'DRAFT' })
        .expect(200);

      const statuses = (response.body.data as Array<{ status: string }>).map((c) => c.status);
      expect(statuses.every((s) => s === 'DRAFT')).toBe(true);
    });

    it('should support full-text search by title', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/controls')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .query({ search: 'Integration Test' })
        .expect(200);

      const titles = (response.body.data as Array<{ title: string }>).map((c) => c.title);
      expect(titles.some((t) => t.includes('Integration Test'))).toBe(true);
    });

    it('should enforce maximum page limit of 100', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/controls')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .query({ limit: 9999 }) // Exceeds max
        .expect(200);

      // Response limit should be capped at 100
      expect(response.body.limit).toBeLessThanOrEqual(100);
    });

    it('should be accessible by AUDITOR role (read access)', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/controls')
        .set('Authorization', `Bearer ${auditorUser.token}`)
        .expect(200);
    });

    it('should be accessible by EXECUTIVE_VIEWER role (read access)', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/controls')
        .set('Authorization', `Bearer ${executiveUser.token}`)
        .expect(200);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // GET /api/v1/controls/:id — Find One
  // ─────────────────────────────────────────────────────────────────────────

  describe('GET /api/v1/controls/:id', () => {
    it('should return a control by ID', async () => {
      if (!createdControlId) return;

      const response = await request(app.getHttpServer())
        .get(`/api/v1/controls/${createdControlId}`)
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(200);

      expect(response.body.id).toBe(createdControlId);
    });

    it('should return 404 for a non-existent control', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/controls/00000000-0000-0000-0000-000000000000')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(404);
    });

    it('should return 404 when accessing a control from another tenant (prevents information disclosure)', async () => {
      const tenantBControl = await prisma.control.findFirst({
        where: { tenant_id: tenantB.id },
      });

      if (!tenantBControl) return;

      await request(app.getHttpServer())
        .get(`/api/v1/controls/${tenantBControl.id}`)
        .set('Authorization', `Bearer ${adminUser.token}`) // Tenant A token
        .expect(404); // NOT 403 — must not reveal existence
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // PATCH /api/v1/controls/:id — Update
  // ─────────────────────────────────────────────────────────────────────────

  describe('PATCH /api/v1/controls/:id', () => {
    it('should update a control successfully', async () => {
      if (!createdControlId) return;

      const response = await request(app.getHttpServer())
        .patch(`/api/v1/controls/${createdControlId}`)
        .set('Authorization', `Bearer ${adminUser.token}`)
        .send({ title: 'Updated Control Title' })
        .expect(200);

      expect(response.body.title).toBe('Updated Control Title');
    });

    it('should return 403 when CONTROL_OWNER tries to update a control they do not own', async () => {
      if (!createdControlId) return;

      // Control was created with adminUser as owner — controlOwnerUser does not own it
      // (implementation-dependent: may return 403 or 404)
      const response = await request(app.getHttpServer())
        .patch(`/api/v1/controls/${createdControlId}`)
        .set('Authorization', `Bearer ${controlOwnerUser.token}`)
        .send({ title: 'Unauthorised Update Attempt' });

      expect([403, 404]).toContain(response.status);
    });

    it('should reject updates with unknown fields (whitelist validation)', async () => {
      if (!createdControlId) return;

      await request(app.getHttpServer())
        .patch(`/api/v1/controls/${createdControlId}`)
        .set('Authorization', `Bearer ${adminUser.token}`)
        .send({
          title: 'Valid Field',
          unknownField: 'should be rejected',
          __proto__: { polluted: true }, // Prototype pollution attempt
        })
        .expect(400);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // DELETE /api/v1/controls/:id — Soft Delete
  // ─────────────────────────────────────────────────────────────────────────

  describe('DELETE /api/v1/controls/:id', () => {
    it('should soft-delete a control (set deleted_at) and return 204', async () => {
      // Create a fresh control to delete
      const createResponse = await request(app.getHttpServer())
        .post('/api/v1/controls')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .send({
          code: `DEL-TEST-${Date.now()}`,
          title: 'Control To Delete',
          category: 'Test',
          ownerUserId: adminUser.id,
          approverUserId: adminUser.id,
          automationLevel: 'MANUAL',
          frequency: 'MONTHLY',
        })
        .expect(201);

      const controlToDelete = createResponse.body as TestControl;

      await request(app.getHttpServer())
        .delete(`/api/v1/controls/${controlToDelete.id}`)
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(204);

      // Verify the record still exists but with deleted_at set
      const dbRecord = await prisma.control.findFirst({
        where: { id: controlToDelete.id },
      });
      expect(dbRecord?.deleted_at).not.toBeNull();

      // Verify the control is no longer accessible via API
      await request(app.getHttpServer())
        .get(`/api/v1/controls/${controlToDelete.id}`)
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(404);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // POST /api/v1/controls/:id/requirements — Requirement Mapping
  // ─────────────────────────────────────────────────────────────────────────

  describe('POST /api/v1/controls/:id/requirements', () => {
    it('should map framework requirements to a control', async () => {
      if (!createdControlId) return;

      // Get real requirement IDs from seeded frameworks
      const requirements = await prisma.requirement.findMany({
        take: 3,
      });

      if (requirements.length < 1) return;

      const response = await request(app.getHttpServer())
        .post(`/api/v1/controls/${createdControlId}/requirements`)
        .set('Authorization', `Bearer ${adminUser.token}`)
        .send({ requirementIds: requirements.map((r) => r.id) })
        .expect(200);

      const mappings = response.body.requirement_mappings as Array<{ requirement_id: string }>;
      expect(Array.isArray(mappings)).toBe(true);
      requirements.forEach((req) => {
        expect(mappings.some((m) => m.requirement_id === req.id)).toBe(true);
      });
    });

    it('should be idempotent — mapping the same requirements twice does not create duplicates', async () => {
      if (!createdControlId) return;

      const requirements = await prisma.requirement.findMany({ take: 2 });
      if (requirements.length < 1) return;

      const reqIds = requirements.map((r) => r.id);

      await request(app.getHttpServer())
        .post(`/api/v1/controls/${createdControlId}/requirements`)
        .set('Authorization', `Bearer ${adminUser.token}`)
        .send({ requirementIds: reqIds })
        .expect(200);

      // Second call — should not throw or create duplicates
      await request(app.getHttpServer())
        .post(`/api/v1/controls/${createdControlId}/requirements`)
        .set('Authorization', `Bearer ${adminUser.token}`)
        .send({ requirementIds: reqIds })
        .expect(200);

      const mappingCount = await prisma.requirementMapping.count({
        where: {
          tenant_id: tenantA.id,
          control_id: createdControlId,
          requirement_id: { in: reqIds },
        },
      });

      expect(mappingCount).toBe(reqIds.length); // Exactly one mapping per requirement
    });

    it('should return 403 when AUDITOR tries to create requirement mappings (read-only role)', async () => {
      if (!createdControlId) return;

      const requirements = await prisma.requirement.findMany({ take: 1 });
      if (requirements.length < 1) return;

      await request(app.getHttpServer())
        .post(`/api/v1/controls/${createdControlId}/requirements`)
        .set('Authorization', `Bearer ${auditorUser.token}`)
        .send({ requirementIds: [requirements[0].id] })
        .expect(403);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Tenant Isolation (Comprehensive)
  // ─────────────────────────────────────────────────────────────────────────

  describe('Tenant Isolation', () => {
    let tenantBControl: { id: string };

    beforeAll(async () => {
      // Create a control in tenantB
      tenantBControl = await prisma.control.create({
        data: {
          tenant_id: tenantB.id,
          code: `ISOLATION-${Date.now()}`,
          title: 'Tenant B Isolation Control',
          category: 'Test',
          owner_user_id: adminUser.id,
          approver_user_id: adminUser.id,
          automation_level: 'MANUAL',
          frequency: 'MONTHLY',
          status: 'ACTIVE',
          created_by: adminUser.id,
          updated_by: adminUser.id,
        },
      });
    });

    it('should not return tenantB controls in tenantA list response', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/controls')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(200);

      const ids = (response.body.data as Array<{ id: string }>).map((c) => c.id);
      expect(ids).not.toContain(tenantBControl.id);
    });

    it('should return 404 when tenantA user attempts to GET tenantB control by ID', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/controls/${tenantBControl.id}`)
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(404);
    });

    it('should return 404 when tenantA user attempts to PATCH tenantB control', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/controls/${tenantBControl.id}`)
        .set('Authorization', `Bearer ${adminUser.token}`)
        .send({ title: 'Cross-tenant attack' })
        .expect(404);
    });

    it('should return 404 when tenantA user attempts to DELETE tenantB control', async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/controls/${tenantBControl.id}`)
        .set('Authorization', `Bearer ${adminUser.token}`)
        .expect(404);
    });

    it('should reject attempts to override tenantId via request body', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/controls')
        .set('Authorization', `Bearer ${adminUser.token}`)
        .send({
          code: `INJECTION-${Date.now()}`,
          title: 'Tenant Injection Attempt',
          category: 'Test',
          tenantId: tenantB.id, // Attempting to inject a different tenantId
          ownerUserId: adminUser.id,
          approverUserId: adminUser.id,
          automationLevel: 'MANUAL',
          frequency: 'MONTHLY',
        });

      if (response.status === 201) {
        // If created, verify it was assigned to tenantA (from JWT), not tenantB
        expect(response.body.tenantId).toBe(tenantA.id);
        expect(response.body.tenantId).not.toBe(tenantB.id);
      } else {
        // 400 is acceptable (field rejected by DTO whitelist)
        expect(response.status).toBe(400);
      }
    });
  });
});
