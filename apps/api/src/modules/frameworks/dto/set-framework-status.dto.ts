import { IsBoolean } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SetFrameworkStatusDto {
  @ApiProperty({
    description:
      'Whether the framework is enabled for the tenant. Disabling keeps the ' +
      'adoption, control mappings and requirement scopes but removes the ' +
      'framework from compliance dashboards, scoring and gap analysis.',
    example: true,
  })
  @IsBoolean()
  isActive: boolean;
}
