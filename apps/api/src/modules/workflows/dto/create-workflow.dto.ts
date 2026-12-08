import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * One ordered step in a workflow.
 *
 * `type` is a string column rather than an enum on the wire so that we
 * can ship new step kinds (e.g. `webhook`, `evidence_request`) without
 * a frontend redeploy. The handler registry inside the workflow runner
 * validates `type` at execution time and rejects unknown kinds.
 *
 * `config` is a free-form object — its shape depends on `type`:
 *   approval     → { approverRole?: string, approverUserIds?: string[], message?: string }
 *   notification → { channel: 'email'|'slack'|'webhook', recipients: string[], template?: string }
 *   task         → { title: string, assigneeId?: string, dueInDays?: number }
 *   transition   → { targetState: string }
 *   wait         → { hours: number }
 *   http_call    → { url: string, method: 'GET'|'POST', headers?: object, body?: object }
 */
export class WorkflowStepDto {
  @ApiProperty({ example: 'step-1', description: 'Stable id for this step within the workflow' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  id: string;

  @ApiProperty({
    example: 'notification',
    enum: ['approval', 'notification', 'task', 'transition', 'wait', 'http_call'],
  })
  @IsString()
  @IsIn(['approval', 'notification', 'task', 'transition', 'wait', 'http_call'])
  type: string;

  @ApiPropertyOptional({ example: 'Notify GRC manager' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;

  @ApiProperty({
    example: { channel: 'email', recipients: ['grc@acme.com'] },
    description: 'Step-specific configuration. Schema depends on `type`.',
  })
  @IsObject()
  config: Record<string, unknown>;
}

export class CreateWorkflowDto {
  @ApiProperty({ example: 'Notify on critical findings' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({ example: 'Sends email + slack ping when a CRITICAL finding is created.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({
    example: 'finding.severity_high_or_critical',
    description: 'Trigger key — must be present in the workflow-triggers catalogue',
  })
  @IsString()
  @IsNotEmpty()
  trigger: string;

  @ApiProperty({ type: [WorkflowStepDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepDto)
  steps: WorkflowStepDto[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;
}
