import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class RenewExceptionDto {
  @ApiProperty({ example: '2028-03-31', description: 'New expiry date after renewal' })
  @IsDateString()
  expiresAt: string;

  @ApiPropertyOptional({ description: 'Business justification for the renewal' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  justification?: string;
}
