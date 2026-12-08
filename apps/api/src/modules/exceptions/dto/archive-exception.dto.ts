import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ArchiveExceptionDto {
  @ApiPropertyOptional({ description: 'Reason for archiving the exception' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
