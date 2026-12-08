import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsArray, ValidateNested, IsEnum } from 'class-validator';
import { Type } from 'class-transformer';

export class RequirementDto {
  @ApiProperty({ example: 'CC6.1' })
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty({ example: 'Logical and Physical Access Controls' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'Parent requirement code for nested requirements' })
  @IsOptional()
  @IsString()
  parentCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  guidance?: string;
}

export class ImportFrameworkDto {
  @ApiProperty({ example: 'SOC 2 Type II' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'SOC2' })
  @IsString()
  @IsNotEmpty()
  shortName: string;

  @ApiProperty({ example: '2022' })
  @IsString()
  @IsNotEmpty()
  version: string;

  @ApiPropertyOptional({ example: 'AICPA Trust Services Criteria' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'https://www.aicpa.org' })
  @IsOptional()
  @IsString()
  referenceUrl?: string;

  @ApiProperty({ type: [RequirementDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RequirementDto)
  requirements: RequirementDto[];
}
