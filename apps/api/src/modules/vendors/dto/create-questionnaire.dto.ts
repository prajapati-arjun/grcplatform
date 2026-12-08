import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsArray,
  ValidateNested,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum QuestionnaireStatus {
  DRAFT = 'DRAFT',
  SENT = 'SENT',
  IN_PROGRESS = 'IN_PROGRESS',
  SUBMITTED = 'SUBMITTED',
  SCORED = 'SCORED',
  EXPIRED = 'EXPIRED',
}

export enum TemplateName {
  SIG_LITE = 'SIG Lite',
  CAIQ_V4 = 'CAIQ v4',
  CUSTOM = 'Custom',
}

export class CreateQuestionnaireDto {
  @ApiProperty({ example: 'Annual Security Assessment 2026' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ enum: TemplateName, example: TemplateName.SIG_LITE })
  @IsEnum(TemplateName)
  templateName: TemplateName;
}

export class QuestionnaireResponseDto {
  @ApiProperty({ description: 'Question ID' })
  @IsString()
  @IsNotEmpty()
  questionId: string;

  @ApiProperty({ example: 'YES' })
  @IsString()
  @IsNotEmpty()
  response: string;

  @ApiPropertyOptional({ example: 'We enforce MFA via Okta for all employees.' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ example: 'https://evidence.example.com/mfa-policy.pdf' })
  @IsOptional()
  @IsString()
  evidenceUrl?: string;
}

export class SubmitResponsesDto {
  @ApiProperty({ type: [QuestionnaireResponseDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuestionnaireResponseDto)
  responses: QuestionnaireResponseDto[];
}

export class UpdateQuestionnaireDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: QuestionnaireStatus })
  @IsOptional()
  @IsEnum(QuestionnaireStatus)
  status?: QuestionnaireStatus;
}
