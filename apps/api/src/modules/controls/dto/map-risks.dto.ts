import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsUUID, ArrayMinSize } from 'class-validator';

export class MapRisksDto {
  @ApiProperty({
    type: [String],
    description: 'Array of risk IDs to link to this control',
    example: ['550e8400-e29b-41d4-a716-446655440000'],
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  riskIds: string[];
}
