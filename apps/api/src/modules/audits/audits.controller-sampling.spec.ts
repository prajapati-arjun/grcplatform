/**
 * Unit tests — AuditsController: sampling + retest endpoints.
 *
 * The controller is a thin wrapper. We mostly assert it forwards
 * parameters in the correct order (auditId, tenantId, dto, userId)
 * to the service — bugs in that mapping are surprisingly common.
 *
 * Cross-tenant cases are handled at the service layer (returns 404
 * via NotFoundException). The controller just needs to propagate the
 * exception, which is the framework's default behaviour.
 */

import { NotFoundException } from '@nestjs/common';
import { AuditsController } from './audits.controller';
import type { AuditsService } from './audits.service';
import {
  CreateSampleDto,
  SamplingMethod,
  SamplingPopulationType,
} from './dto/sample-audit.dto';
import type { RetestFindingDto } from './dto/retest-finding.dto';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';

const TENANT_A = '11111111-1111-1111-1111-111111111111';
const TENANT_B = '22222222-2222-2222-2222-222222222222';
const AUDIT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const FINDING_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const USER_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

function buildController() {
  const auditsService: jest.Mocked<
    Pick<
      AuditsService,
      'createSample' | 'listSamples' | 'requestRetest' | 'listRetests'
    >
  > = {
    createSample: jest.fn(),
    listSamples: jest.fn(),
    requestRetest: jest.fn(),
    listRetests: jest.fn(),
  } as any;

  const controller = new AuditsController(auditsService as any);
  return { controller, auditsService };
}

const user: CurrentUserPayload = {
  id: USER_ID,
  email: 'auditor@x.io',
  tenantId: TENANT_A,
} as any;

describe('AuditsController — POST /audits/:id/samples', () => {
  it('forwards parameters and returns the service result', async () => {
    const { controller, auditsService } = buildController();
    const dto: CreateSampleDto = {
      method: SamplingMethod.RANDOM,
      populationType: SamplingPopulationType.CONTROLS,
      sampleSize: 10,
    };
    auditsService.createSample.mockResolvedValue({
      id: 'sample-1',
      sampleSize: 10,
    } as any);

    const result = await controller.createSample(AUDIT_ID, dto, TENANT_A, user);

    expect(auditsService.createSample).toHaveBeenCalledWith(
      AUDIT_ID,
      TENANT_A,
      dto,
      USER_ID,
    );
    expect(result).toEqual({ id: 'sample-1', sampleSize: 10 });
  });

  it('cross-tenant audit id propagates NotFoundException', async () => {
    const { controller, auditsService } = buildController();
    auditsService.createSample.mockRejectedValue(
      new NotFoundException(`Audit ${AUDIT_ID} not found`),
    );

    await expect(
      controller.createSample(
        AUDIT_ID,
        {
          method: SamplingMethod.RANDOM,
          populationType: SamplingPopulationType.CONTROLS,
          sampleSize: 5,
        },
        TENANT_B, // wrong tenant
        { ...user, tenantId: TENANT_B } as any,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AuditsController — GET /audits/:id/samples', () => {
  it('forwards the pagination query', async () => {
    const { controller, auditsService } = buildController();
    auditsService.listSamples.mockResolvedValue({
      data: [],
      meta: { page: 1, limit: 20, total: 0 },
    } as any);

    const query = { page: 2, limit: 10 } as any;
    await controller.listSamples(AUDIT_ID, query, TENANT_A);

    expect(auditsService.listSamples).toHaveBeenCalledWith(
      AUDIT_ID,
      TENANT_A,
      query,
    );
  });
});

describe('AuditsController — POST /audits/:id/findings/:findingId/retest', () => {
  it('forwards parameters and returns the service result', async () => {
    const { controller, auditsService } = buildController();
    const dto: RetestFindingDto = { reason: 'remediation evidence uploaded' };
    auditsService.requestRetest.mockResolvedValue({
      id: 'retest-1',
      status: 'pending',
    } as any);

    const result = await controller.requestRetest(
      AUDIT_ID,
      FINDING_ID,
      dto,
      TENANT_A,
      user,
    );

    expect(auditsService.requestRetest).toHaveBeenCalledWith(
      AUDIT_ID,
      FINDING_ID,
      TENANT_A,
      dto,
      USER_ID,
    );
    expect(result).toEqual({ id: 'retest-1', status: 'pending' });
  });

  it('cross-tenant finding id propagates NotFoundException', async () => {
    const { controller, auditsService } = buildController();
    auditsService.requestRetest.mockRejectedValue(
      new NotFoundException(`Finding ${FINDING_ID} not found`),
    );

    await expect(
      controller.requestRetest(
        AUDIT_ID,
        FINDING_ID,
        { reason: 'r' },
        TENANT_B,
        { ...user, tenantId: TENANT_B } as any,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AuditsController — GET /audits/:id/findings/:findingId/retests', () => {
  it('forwards the pagination query', async () => {
    const { controller, auditsService } = buildController();
    auditsService.listRetests.mockResolvedValue({
      data: [],
      meta: { page: 1, limit: 20, total: 0 },
    } as any);

    const query = { page: 1, limit: 20 } as any;
    await controller.listRetests(AUDIT_ID, FINDING_ID, query, TENANT_A);

    expect(auditsService.listRetests).toHaveBeenCalledWith(
      AUDIT_ID,
      FINDING_ID,
      TENANT_A,
      query,
    );
  });
});
