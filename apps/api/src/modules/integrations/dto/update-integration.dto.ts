import { PartialType } from '@nestjs/swagger';
import { CreateIntegrationDto } from './create-integration.dto';

/**
 * All fields from CreateIntegrationDto are optional for PATCH operations.
 * Swagger schema is auto-generated via PartialType.
 */
export class UpdateIntegrationDto extends PartialType(CreateIntegrationDto) {}
