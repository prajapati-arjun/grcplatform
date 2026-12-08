import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, MaxLength, IsOptional } from 'class-validator';

export class DuplicateRiskDto {
  @ApiProperty({ example: 'RSK-042-COPY', description: 'Unique code for the duplicated risk' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  newCode: string;

  @ApiPropertyOptional({ description: 'Optional override title; defaults to "Copy of <original>"' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;
}
