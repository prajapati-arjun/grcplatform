import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID, IsOptional, IsString, IsEnum } from 'class-validator';

/**
 * Entity types that evidence can be linked to. Stored verbatim in
 * `evidence_links.entity_type`. Keep in sync with UI filters.
 */
export enum EvidenceLinkEntity {
  CONTROL = 'CONTROL',
  REQUIREMENT = 'REQUIREMENT',
  AUDIT_REQUEST = 'AUDIT_REQUEST',
  FINDING = 'FINDING',
  RISK = 'RISK',
  CAPA_ACTION = 'CAPA_ACTION',
}

export class LinkEvidenceDto {
  @ApiProperty({ enum: EvidenceLinkEntity, description: 'Type of entity to link to' })
  @IsEnum(EvidenceLinkEntity)
  entityType: EvidenceLinkEntity;

  @ApiProperty({ description: 'UUID of the target entity' })
  @IsUUID('4')
  entityId: string;

  @ApiPropertyOptional({ description: 'Why this link exists (e.g. "evidence for SOC2 CC6.1")' })
  @IsOptional()
  @IsString()
  purpose?: string;
}
