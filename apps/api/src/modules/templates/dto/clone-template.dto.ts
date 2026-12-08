import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

/**
 * Clone-into-X DTOs — payloads for the four POST /v1/templates/:id/clone-as-*
 * endpoints.
 *
 * Each clone is a "spawn a new entity using this template as the starting
 * shape" operation. The template itself is not modified; only its
 * `usage_count` is incremented.
 *
 * What flows from the template into each target:
 *   - Policy            → name, description, content (Policy IS a Template
 *                         with category='policy', so this is essentially a
 *                         duplicate with a new id).
 *   - EvidenceRequest   → title (template.name), description.
 *                         Caller MUST supply assignee + due_date.
 *   - AuditRequest      → title, description, optional priority.
 *                         Caller MUST supply audit_id + assignee.
 *   - VendorQuestionnaire → template_name = template.name.
 *                           Caller MUST supply vendor_id. If the template
 *                           content carries a `questions` array, those
 *                           rows are also created in vendor_questions.
 */

export class CloneToPolicyDto {
  @ApiPropertyOptional({
    description:
      'Name for the cloned policy template. Defaults to "<source name> (copy)" if omitted.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;
}

export class CloneToEvidenceRequestDto {
  @ApiProperty({ description: 'User who will own the evidence request' })
  @IsUUID('4')
  assigneeId!: string;

  @ApiProperty({
    description: 'When the evidence is due. ISO-8601 timestamp.',
    example: '2026-06-30T23:59:59Z',
  })
  @IsDateString()
  dueDate!: string;

  @ApiPropertyOptional({
    description: 'Optional control this evidence request supports.',
  })
  @IsOptional()
  @IsUUID('4')
  controlId?: string;

  @ApiPropertyOptional({
    description:
      'Optional audit-request the evidence request rolls up under. ' +
      'Set when this evidence is part of a broader audit fieldwork item.',
  })
  @IsOptional()
  @IsUUID('4')
  auditRequestId?: string;
}

export enum AuditRequestPriority {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}

export class CloneToAuditRequestDto {
  @ApiProperty({ description: 'Audit this request belongs to' })
  @IsUUID('4')
  auditId!: string;

  @ApiProperty({ description: 'User who will own the audit request' })
  @IsUUID('4')
  assigneeId!: string;

  @ApiPropertyOptional({
    description: 'Optional control this audit request scopes to.',
  })
  @IsOptional()
  @IsUUID('4')
  controlId?: string;

  @ApiPropertyOptional({
    description: 'When the audit request is due. ISO-8601.',
    example: '2026-06-30T23:59:59Z',
  })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiPropertyOptional({
    enum: AuditRequestPriority,
    description: 'Priority. Defaults to MEDIUM.',
  })
  @IsOptional()
  @IsEnum(AuditRequestPriority)
  priority?: AuditRequestPriority;
}

export class CloneToVendorQuestionnaireDto {
  @ApiProperty({ description: 'Vendor this questionnaire is sent to' })
  @IsUUID('4')
  vendorId!: string;

  @ApiPropertyOptional({
    description:
      'Optional due date for the vendor to complete the questionnaire. ISO-8601.',
    example: '2026-06-30T23:59:59Z',
  })
  @IsOptional()
  @IsDateString()
  dueDate?: string;
}

/**
 * Optional shape the service looks for inside `template.content` when
 * cloning into a VendorQuestionnaire. Each entry becomes one
 * `vendor_questions` row. If the template content does NOT contain a
 * `questions` array, the questionnaire is created as an empty shell
 * for the user to author questions in later.
 *
 * Example template.content for a vendor template:
 * {
 *   "questions": [
 *     {
 *       "category": "Security",
 *       "questionText": "Do you have SOC 2 Type II certification?",
 *       "questionType": "YES_NO",
 *       "required": true,
 *       "sortOrder": 1
 *     },
 *     ...
 *   ]
 * }
 */
export interface TemplateVendorQuestion {
  category: string;
  questionText: string;
  /**
   * Must match the QuestionType enum in prisma/schema.prisma. Add a value
   * here only after adding it to the enum + a migration.
   */
  questionType: 'TEXT' | 'YES_NO' | 'RATING' | 'MULTI_CHOICE' | 'FILE_UPLOAD';
  required?: boolean;
  sortOrder?: number;
  options?: unknown;
}
