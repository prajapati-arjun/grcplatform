import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ApproveExceptionDto {
  @ApiPropertyOptional({ description: 'Approval notes or conditions' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
