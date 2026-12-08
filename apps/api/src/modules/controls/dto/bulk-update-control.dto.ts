import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsUUID, ArrayMinSize, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { UpdateControlDto } from './update-control.dto';

export class BulkUpdateControlDto {
  @ApiProperty({
    type: [String],
    description: 'IDs of controls to update',
    example: ['550e8400-e29b-41d4-a716-446655440000'],
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  ids: string[];

  @ApiProperty({ type: UpdateControlDto, description: 'Fields to apply to all selected controls' })
  @ValidateNested()
  @Type(() => UpdateControlDto)
  data: UpdateControlDto;
}
