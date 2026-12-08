import { IsString, IsOptional, MaxLength, MinLength, IsInt, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AddRequirementDto {
  @ApiProperty({ description: 'Requirement title / name', maxLength: 500 })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  title: string;

  @ApiProperty({ description: 'Category / domain grouping', maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  category: string;

  @ApiProperty({ description: 'Short requirement code (e.g. ART5.1a)', maxLength: 20 })
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  code: string;

  @ApiPropertyOptional({ description: 'Full description / guidance text' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'Parent requirement code for nesting' })
  @IsOptional()
  @IsString()
  parentCode?: string;

  @ApiPropertyOptional({ description: 'Display sort order', default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateRequirementDto {
  @ApiPropertyOptional({ description: 'Requirement title / name', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  title?: string;

  @ApiPropertyOptional({ description: 'Category / domain grouping', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  category?: string;

  @ApiPropertyOptional({ description: 'Short requirement code', maxLength: 20 })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  code?: string;

  @ApiPropertyOptional({ description: 'Full description / guidance text' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description:
      'Parent requirement code to re-parent under. Pass an empty string to ' +
      'promote the requirement back to top-level.',
  })
  @IsOptional()
  @IsString()
  parentCode?: string;
}
