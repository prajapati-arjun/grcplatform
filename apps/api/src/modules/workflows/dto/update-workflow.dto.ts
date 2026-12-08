import { PartialType } from '@nestjs/swagger';
import { CreateWorkflowDto } from './create-workflow.dto';

/**
 * PATCH /workflows/:id — every field on `CreateWorkflowDto` is optional.
 * Validation is enforced by `class-validator` against the partial type
 * via Nest's `ValidationPipe(transform: true, whitelist: true)`.
 */
export class UpdateWorkflowDto extends PartialType(CreateWorkflowDto) {}
