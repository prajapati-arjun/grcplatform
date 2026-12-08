import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString, IsNotEmpty, IsOptional, IsEnum, IsEmail, IsBoolean,
  IsDateString, IsInt, Min, Max, IsArray, MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

// ─── Lifecycle ──────────────────────────────────────────────────

export enum VendorLifecycleStatus {
  PROSPECTIVE = 'PROSPECTIVE',
  REGISTRATION = 'REGISTRATION',
  DUE_DILIGENCE = 'DUE_DILIGENCE',
  RISK_ASSESSMENT = 'RISK_ASSESSMENT',
  SECURITY_REVIEW = 'SECURITY_REVIEW',
  COMPLIANCE_REVIEW = 'COMPLIANCE_REVIEW',
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  ACTIVE = 'ACTIVE',
  PERIODIC_REVIEW = 'PERIODIC_REVIEW',
  OFFBOARDING = 'OFFBOARDING',
  TERMINATED = 'TERMINATED',
  ARCHIVED = 'ARCHIVED',
}

export class TransitionVendorDto {
  @ApiProperty({ enum: VendorLifecycleStatus })
  @IsEnum(VendorLifecycleStatus)
  toStatus: VendorLifecycleStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

// ─── Contacts ───────────────────────────────────────────────────

export class CreateVendorContactDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @ApiProperty()
  @IsEmail()
  @Transform(({ value }: { value: string }) => value?.toLowerCase().trim())
  email: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateVendorContactDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

// ─── Certificates ────────────────────────────────────────────────

export enum VendorCertificateType {
  ISO_27001 = 'ISO_27001',
  ISO_27701 = 'ISO_27701',
  ISO_22301 = 'ISO_22301',
  SOC2_TYPE1 = 'SOC2_TYPE1',
  SOC2_TYPE2 = 'SOC2_TYPE2',
  PCI_DSS_AOC = 'PCI_DSS_AOC',
  CYBER_INSURANCE = 'CYBER_INSURANCE',
  BUSINESS_LICENSE = 'BUSINESS_LICENSE',
  GDPR_DPA = 'GDPR_DPA',
  OTHER = 'OTHER',
}

export class CreateVendorCertificateDto {
  @ApiProperty({ enum: VendorCertificateType })
  @IsEnum(VendorCertificateType)
  certificateType: VendorCertificateType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  issuer?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  certificateNumber?: string;

  @ApiProperty()
  @IsDateString()
  issuedDate: string;

  @ApiProperty()
  @IsDateString()
  expiryDate: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fileUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateVendorCertificateDto {
  @ApiPropertyOptional({ enum: VendorCertificateType })
  @IsOptional()
  @IsEnum(VendorCertificateType)
  certificateType?: VendorCertificateType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  issuer?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  issuedDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  expiryDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fileUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

// ─── Risk Assessment ─────────────────────────────────────────────

export class CreateVendorRiskAssessmentDto {
  @ApiProperty({ minimum: 1, maximum: 5, description: '1=Rare … 5=Almost Certain' })
  @IsInt()
  @Min(1)
  @Max(5)
  inherentLikelihood: number;

  @ApiProperty({ minimum: 1, maximum: 5, description: '1=Negligible … 5=Catastrophic' })
  @IsInt()
  @Min(1)
  @Max(5)
  inherentImpact: number;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  residualLikelihood: number;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  residualImpact: number;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  controlsApplied?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  nextReviewDate?: string;
}

// ─── Compliance ───────────────────────────────────────────────────

export enum VendorComplianceFramework {
  ISO_27001 = 'ISO_27001',
  ISO_27701 = 'ISO_27701',
  ISO_22301 = 'ISO_22301',
  SOC2 = 'SOC2',
  PCI_DSS = 'PCI_DSS',
  GDPR = 'GDPR',
  HIPAA = 'HIPAA',
  RBI_GUIDELINES = 'RBI_GUIDELINES',
  CERT_IN = 'CERT_IN',
  INTERNAL_POLICY = 'INTERNAL_POLICY',
  OTHER = 'OTHER',
}

export enum VendorCoverageStatus {
  FULL = 'FULL',
  PARTIAL = 'PARTIAL',
  NONE = 'NONE',
  NOT_APPLICABLE = 'NOT_APPLICABLE',
}

export class UpsertVendorComplianceMappingDto {
  @ApiProperty({ enum: VendorCoverageStatus })
  @IsEnum(VendorCoverageStatus)
  coverageStatus: VendorCoverageStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  evidenceUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  reviewedAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  nextReviewDate?: string;
}

// ─── Enhanced Create Vendor ───────────────────────────────────────

export enum VendorCategoryType {
  CLOUD_PROVIDER = 'CLOUD_PROVIDER',
  SAAS_PROVIDER = 'SAAS_PROVIDER',
  INFRASTRUCTURE_PROVIDER = 'INFRASTRUCTURE_PROVIDER',
  MANAGED_SERVICE_PROVIDER = 'MANAGED_SERVICE_PROVIDER',
  OUTSOURCING_PARTNER = 'OUTSOURCING_PARTNER',
  SOFTWARE_VENDOR = 'SOFTWARE_VENDOR',
  HARDWARE_VENDOR = 'HARDWARE_VENDOR',
  SECURITY_VENDOR = 'SECURITY_VENDOR',
  TELECOM_PROVIDER = 'TELECOM_PROVIDER',
  PAYMENT_PROCESSOR = 'PAYMENT_PROCESSOR',
  DATA_PROCESSOR = 'DATA_PROCESSOR',
  HR_PARTNER = 'HR_PARTNER',
  CONSULTING_FIRM = 'CONSULTING_FIRM',
  FINANCIAL_INSTITUTION = 'FINANCIAL_INSTITUTION',
  OTHER = 'OTHER',
}

export class CreateVendorFullDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  legalName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: VendorCategoryType })
  @IsOptional()
  @IsEnum(VendorCategoryType)
  categoryType?: VendorCategoryType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  industry?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  website?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @Transform(({ value }: { value: string }) => value?.toLowerCase().trim())
  contactEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  contactName?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  criticalBusinessFunction?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  businessUnit?: string;
}
