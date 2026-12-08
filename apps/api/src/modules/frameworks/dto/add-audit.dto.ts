import { IsString, IsOptional, IsDateString, IsIn, IsArray, MinLength, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AddAuditDto {
  @ApiProperty({ description: 'Audit name', maxLength: 100 })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @ApiProperty({ description: 'Audit type', enum: ['internal', 'external'] })
  @IsIn(['internal', 'external'])
  auditType: 'internal' | 'external';

  @ApiProperty({ description: 'Audit date (ISO 8601)' })
  @IsDateString()
  auditDate: string;

  @ApiPropertyOptional({ description: 'Observation period start date' })
  @IsOptional()
  @IsDateString()
  observationStart?: string;

  @ApiPropertyOptional({ description: 'Observation period end date' })
  @IsOptional()
  @IsDateString()
  observationEnd?: string;

  @ApiPropertyOptional({ description: 'Entity scope labels', default: ['Organization Wide'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  entities?: string[];
}
