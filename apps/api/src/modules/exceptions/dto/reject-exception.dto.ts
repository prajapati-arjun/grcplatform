import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class RejectExceptionDto {
  @ApiProperty({ description: 'Reason for rejecting the exception request' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  reason: string;

  @ApiPropertyOptional({ description: 'Additional reviewer notes' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
