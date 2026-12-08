import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateTemplateDto {
  @ApiProperty({ example: 'Acceptable Use Policy v1' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiProperty({
    example: 'policy',
    description:
      'Stable category key — must be present in the template-categories catalogue (GET /templates/categories).',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  category: string;

  @ApiPropertyOptional({ example: 'Standard AUP starter for tenants on the SOC 2 track.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({
    description:
      'Free-form template content — shape depends on `category`. Markdown lives in `body`.',
    example: { body: '# Acceptable Use\n...' },
  })
  @IsObject()
  content: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Variable names referenced inside `content` (e.g. ["companyName", "year"]).',
    example: ['companyName', 'year'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  variables?: string[];

  @ApiPropertyOptional({
    description: 'Free-form tag list for filtering.',
    example: ['soc2', 'aup'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;
}
