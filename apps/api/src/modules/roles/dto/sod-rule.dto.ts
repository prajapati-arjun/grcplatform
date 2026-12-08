import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateSodRuleDto {
  @ApiProperty({ example: 'No Create + Approve on same record' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({ example: 'Users cannot both create and approve the same risk record.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ description: 'First conflicting role ID (role-level conflict)' })
  @IsOptional()
  @IsUUID()
  roleAId?: string;

  @ApiPropertyOptional({ description: 'Second conflicting role ID' })
  @IsOptional()
  @IsUUID()
  roleBId?: string;

  @ApiPropertyOptional({ description: 'First conflicting permission key (perm-level conflict)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  permA?: string;

  @ApiPropertyOptional({ description: 'Second conflicting permission key' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  permB?: string;

  @ApiPropertyOptional({ enum: ['ROLE_CONFLICT', 'PERM_CONFLICT', 'MIXED'], default: 'ROLE_CONFLICT' })
  @IsOptional()
  @IsIn(['ROLE_CONFLICT', 'PERM_CONFLICT', 'MIXED'])
  ruleType?: string;

  @ApiPropertyOptional({ enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], default: 'HIGH' })
  @IsOptional()
  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
  severity?: string;
}

export class UpdateSodRuleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] })
  @IsOptional()
  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
  severity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  isActive?: boolean;
}

export class ResolveSodViolationDto {
  @ApiProperty({ enum: ['ACKNOWLEDGED', 'REMEDIATED', 'WAIVED'] })
  @IsIn(['ACKNOWLEDGED', 'REMEDIATED', 'WAIVED'])
  status: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class AssignRoleToUserDto {
  @ApiProperty({ description: 'Target user ID' })
  @IsUUID()
  userId: string;

  @ApiPropertyOptional({ description: 'Business unit ID for the assignment' })
  @IsOptional()
  @IsUUID()
  businessUnitId?: string;
}

export class BulkAssignRoleDto {
  @ApiProperty({ type: [String], description: 'List of user IDs to assign' })
  @IsUUID('all', { each: true })
  userIds: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  businessUnitId?: string;
}

export class RoleListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: ['DRAFT', 'ACTIVE', 'PUBLISHED', 'ARCHIVED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'ACTIVE', 'PUBLISHED', 'ARCHIVED'])
  status?: string;

  @ApiPropertyOptional({ enum: ['SYSTEM', 'CUSTOM', 'TEMPLATE'] })
  @IsOptional()
  @IsIn(['SYSTEM', 'CUSTOM', 'TEMPLATE'])
  roleType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  businessUnitId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  ownerId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  includeSystem?: boolean;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  limit?: number;
}
