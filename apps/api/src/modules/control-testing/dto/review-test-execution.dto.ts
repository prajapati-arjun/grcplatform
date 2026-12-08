import { IsOptional, IsString, IsNotEmpty } from 'class-validator';
import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';

export class ApproveTestExecutionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  comments?: string;
}

export class RejectTestExecutionDto {
  @ApiProperty({ description: 'Reason the test must be revised' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  comments?: string;
}

export class CloseTestExecutionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  closureNotes?: string;
}

export class CancelTestExecutionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class RetestExecutionDto {
  @ApiProperty({ description: 'Reason this execution needs to be retested' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  testerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reviewerId?: string;
}
