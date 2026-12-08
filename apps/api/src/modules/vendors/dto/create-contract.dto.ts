import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsDateString,
  IsNumber,
  IsBoolean,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum ContractStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  TERMINATED = 'TERMINATED',
  RENEWED = 'RENEWED',
}

export class CreateContractDto {
  @ApiProperty({ example: 'Cloud Services Agreement - 2026' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'CNT-2026-001' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  contractNumber?: string;

  @ApiProperty({ example: '2026-01-01' })
  @IsDateString()
  startDate: string;

  @ApiProperty({ example: '2027-01-01' })
  @IsDateString()
  endDate: string;

  @ApiPropertyOptional({ example: '2026-11-01', description: 'Date to trigger renewal notification' })
  @IsOptional()
  @IsDateString()
  renewalDate?: string;

  @ApiPropertyOptional({ example: 120000, description: 'Annual contract value in cents' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  value?: number;

  @ApiPropertyOptional({ example: 'USD' })
  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @ApiPropertyOptional({ enum: ContractStatus, default: ContractStatus.DRAFT })
  @IsOptional()
  @IsEnum(ContractStatus)
  status?: ContractStatus = ContractStatus.DRAFT;

  @ApiPropertyOptional({ example: '99.9% uptime SLA' })
  @IsOptional()
  @IsString()
  slaTerms?: string;

  @ApiPropertyOptional({ description: 'Whether a Data Processing Agreement is in place' })
  @IsOptional()
  @IsBoolean()
  dpaInPlace?: boolean;

  @ApiPropertyOptional({ example: '2026-01-15', description: 'Date DPA was signed' })
  @IsOptional()
  @IsDateString()
  dpaSignedDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateContractDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  contractNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  renewalDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  value?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;

  @ApiPropertyOptional({ enum: ContractStatus })
  @IsOptional()
  @IsEnum(ContractStatus)
  status?: ContractStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  slaTerms?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  dpaInPlace?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dpaSignedDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class RenewContractDto {
  @ApiProperty({ example: '2028-01-01', description: 'New contract end date' })
  @IsDateString()
  newEndDate: string;

  @ApiPropertyOptional({ example: 'Renewed for another year per MSA terms.' })
  @IsOptional()
  @IsString()
  notes?: string;
}
