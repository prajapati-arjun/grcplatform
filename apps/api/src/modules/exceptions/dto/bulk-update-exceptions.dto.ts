import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import { ExceptionStatus, ExceptionPriority } from './create-exception.dto';

class BulkExceptionPatch {
  @ApiPropertyOptional({ enum: ExceptionStatus })
  @IsOptional()
  @IsEnum(ExceptionStatus)
  status?: ExceptionStatus;

  @ApiPropertyOptional({ enum: ExceptionPriority })
  @IsOptional()
  @IsEnum(ExceptionPriority)
  priority?: ExceptionPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  department?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  reviewerId?: string;
}

export class BulkUpdateExceptionsDto {
  @ApiProperty({ type: [String], description: 'Exception IDs to update' })
  @IsArray()
  @IsUUID('4', { each: true })
  @IsNotEmpty()
  ids: string[];

  @ApiProperty({ type: () => BulkExceptionPatch })
  @ValidateNested()
  @Type(() => BulkExceptionPatch)
  data: BulkExceptionPatch;
}
