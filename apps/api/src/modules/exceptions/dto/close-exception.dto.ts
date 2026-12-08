import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CloseExceptionDto {
  @ApiPropertyOptional({ description: 'Reason for closing the exception (e.g. risk addressed, policy updated)' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}
