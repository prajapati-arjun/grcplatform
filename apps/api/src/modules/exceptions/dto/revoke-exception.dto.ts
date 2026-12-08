import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class RevokeExceptionDto {
  @ApiProperty({ description: 'Reason for revoking the exception (required — creates an immutable audit record)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  reason: string;

  @ApiPropertyOptional({ description: 'Additional notes or context for the revocation' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
