import { SetMetadata } from '@nestjs/common';

/**
 * Metadata key used by the OPA guard to read the resource type.
 */
export const OPA_RESOURCE_KEY = 'opa:resource';

/**
 * Metadata key used by the OPA guard to read an explicit action override.
 */
export const OPA_ACTION_KEY = 'opa:action';

/**
 * Sets the OPA resource type for a controller or route handler.
 *
 * The OPA guard uses this value as `input.resource.type` when
 * evaluating the authorization policy.
 *
 * @example
 * @OpaResource('control')
 * @Controller('controls')
 * export class ControlsController { ... }
 *
 * @example
 * @OpaResource('evidence_item')
 * @Post('upload')
 * async uploadEvidence() { ... }
 */
export const OpaResource = (resourceType: string) =>
  SetMetadata(OPA_RESOURCE_KEY, resourceType);

/**
 * Overrides the default HTTP-method-to-action mapping used by
 * the OPA guard.
 *
 * By default the guard maps:
 *   GET    → "read"
 *   POST   → "write"
 *   PUT    → "write"
 *   PATCH  → "write"
 *   DELETE → "delete"
 *
 * Use this decorator when the semantic action differs from the
 * HTTP method (e.g. an approval endpoint that uses POST).
 *
 * @example
 * @OpaAction('approve')
 * @Post(':id/approve')
 * async approveControl() { ... }
 *
 * @example
 * @OpaAction('upload_evidence')
 * @Post('evidence')
 * async uploadEvidence() { ... }
 */
export const OpaAction = (action: string) =>
  SetMetadata(OPA_ACTION_KEY, action);
