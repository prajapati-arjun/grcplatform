import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateAssessmentDto {
  @ApiProperty({ description: 'Framework ID to assess', format: 'uuid' })
  @IsNotEmpty()
  @IsUUID()
  frameworkId: string;

  @ApiProperty({ description: 'Title of the assessment' })
  @IsNotEmpty()
  @IsString()
  title: string;

  @ApiPropertyOptional({ description: 'Notes for the assessment' })
  @IsOptional()
  @IsString()
  notes?: string;
}
