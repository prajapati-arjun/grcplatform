import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsUUID, ArrayMinSize } from 'class-validator';

export class LinkControlsDto {
  @ApiProperty({ type: [String], description: 'Control IDs to link to this risk' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  controlIds: string[];
}
