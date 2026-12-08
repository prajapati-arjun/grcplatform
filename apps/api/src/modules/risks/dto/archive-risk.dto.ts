import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ArchiveRiskDto {
  @ApiPropertyOptional({ description: 'Reason for archiving' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
