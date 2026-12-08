/**
 * RetestFindingDto — payload for POST /v1/audits/:id/findings/:findingId/retest.
 *
 * Both fields are optional; when the caller supplies neither, we fall
 * back to:
 *   - reason: null (auditor adds context later)
 *   - assignee: the requesting user (returns to me-test path)
 */
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class RetestFindingDto {
  @ApiPropertyOptional({
    description:
      'Why a retest is needed (e.g. "remediation evidence uploaded — verify control passes").',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;

  @ApiPropertyOptional({
    description:
      'User id of the person who will run the retest. Defaults to the requester.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  assigneeUserId?: string;
}
