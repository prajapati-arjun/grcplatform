import { IsArray, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ManageEntitiesDto {
  @ApiProperty({ description: 'Entity scope labels', example: ['Organization Wide'] })
  @IsArray()
  @IsString({ each: true })
  entities: string[];
}
