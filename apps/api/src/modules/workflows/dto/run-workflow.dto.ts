import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Body for `POST /v1/workflows/:id/run` and the dispatcher-driven
 * trigger path.
 *
 * `triggerType` defaults to "manual" when this body is used directly
 * (the run endpoint). The dispatcher constructs the same shape with
 * the actual event key and a real payload.
 */
export class RunWorkflowDto {
  @ApiPropertyOptional({
    description:
      'Trigger key. Defaults to `manual` for run-button initiated executions.',
    example: 'manual',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  triggerType?: string;

  @ApiPropertyOptional({
    description:
      'Optional payload forwarded to every step (e.g. findingId, severity).',
    example: { findingId: '00000000-0000-0000-0000-000000000000' },
  })
  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}
