import { SetMetadata } from '@nestjs/common';

/**
 * Enforce segregation of duties on a handler: the authenticated user
 * performing the action must NOT be the same user who created/owns the
 * target entity.
 *
 * The `ownerIdPath` is a dot-path into the resolved target entity that
 * yields the owner user id. The `SeparationOfDutiesGuard` is responsible
 * for loading the entity and comparing ids.
 *
 * This decorator only tags the route — it does not enforce on its own.
 * Use together with `SeparationOfDutiesGuard` registered on the affected
 * controller or globally.
 *
 * @example
 *   @Post(':id/review')
 *   @RequireSegregationOfDuties({
 *     entity: 'evidenceItem',
 *     ownerIdPath: 'uploaded_by_id',
 *   })
 *   review(...) { ... }
 */
export interface SoDMetadata {
  /**
   * Prisma model name (camelCase) used to look up the target.
   * Example: `'evidenceItem'`, `'policyException'`, `'finding'`.
   */
  entity: string;
  /**
   * Dot-path on the loaded record that yields the owner user id.
   * Example: `'uploaded_by_id'`, `'requested_by_id'`, `'created_by_id'`.
   */
  ownerIdPath: string;
  /**
   * The route-param name that identifies the target. Defaults to `'id'`.
   */
  idParam?: string;
}

export const SOD_METADATA_KEY = 'separationOfDuties';
export const RequireSegregationOfDuties = (meta: SoDMetadata) =>
  SetMetadata(SOD_METADATA_KEY, meta);
