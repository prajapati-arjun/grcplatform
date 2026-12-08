import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { Transform } from 'class-transformer';
import { UserRole } from '../../../common/guards/roles.guard';

export class InviteUserDto {
  @ApiProperty({ example: 'newuser@company.com' })
  @IsEmail()
  @Transform(({ value }: { value: string }) => value?.toLowerCase().trim())
  email: string;

  @ApiPropertyOptional({ enum: UserRole, default: UserRole.READ_ONLY })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole = UserRole.READ_ONLY;

  @ApiPropertyOptional({ description: 'Tenant to invite user to (defaults to requester\'s active tenant)' })
  @IsOptional()
  @IsUUID('4')
  tenantId?: string;
}
