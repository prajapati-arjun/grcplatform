import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
  IsUUID,
  MaxLength,
  IsArray,
} from 'class-validator';

export enum WalkthroughResult {
  PASS = 'PASS',
  FAIL = 'FAIL',
  PARTIAL = 'PARTIAL',
}

export class CreateWalkthroughDto {
  @ApiProperty({ example: 'Access Review Walkthrough' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'Control ID being walked through' })
  @IsOptional()
  @IsUUID('4')
  controlId?: string;

  @ApiProperty({ enum: WalkthroughResult })
  @IsEnum(WalkthroughResult)
  result: WalkthroughResult;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ example: '2024-03-15' })
  @IsOptional()
  @IsDateString()
  walkthroughDate?: string;

  @ApiPropertyOptional({ type: [String], description: 'Evidence IDs supporting this walkthrough' })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  evidenceIds?: string[];
}
