/**
 * Centralised route access control list.
 *
 * SECURITY (F3):
 *
 * Before F3, `apps/web/src/middleware.ts` verified only the JWT
 * issuer. Role/permission scoping was enforced downstream by the
 * NestJS API — but page shells, SSR data fetches, and any server
 * action attached to the Node runtime could run before the API was
 * ever called. A low-privilege `auditor` token could, in principle,
 * load an `/admin` page shell and whatever server-side props it
 * rendered.
 *
 * This helper gives the edge middleware one place to look up "which
 * role is allowed to visit this pathname". Rules use segment-aware
 * prefix matching (exact match, or the pattern followed by `/`) so
 * `/admin-preview` never matches a rule for `/admin`.
 *
 * The initial ruleset is conservative — only the most sensitive
 * surfaces (tenant + user + integration management) are gated here.
 * Everything else falls through to `allow` on the assumption that
 * the page itself (or a `<RoleGate>` component, future work) will
 * do finer-grained checks. Add rules here as new surfaces land.
 */

export interface AclRule {
  /** URL-path prefix. Either an exact match, or followed by "/". */
  readonly pattern: string;
  /** Roles allowed to visit the path. Non-empty. */
  readonly allow: readonly string[];
}

/**
 * Canonical role codes carried in the JWT `role` claim.
 *
 * The seed + provisioning script write these UPPERCASE codes verbatim
 * into the `roles.code` column, the auth service stamps `Role.code`
 * onto the JWT without case-folding, and the edge middleware reads
 * `payload.role` as-is. So the allow-lists below MUST use the
 * UPPERCASE form — not the lowercase aliases that older frontend
 * code used (`tenant_admin`, `compliance_manager`, etc).
 *
 * Note: there is no `TENANT_ADMIN` role code. The "tenant admin"
 * persona is realised through `GRC_ADMIN` — the seeded role with
 * full single-tenant ownership rights. See
 * `apps/api/src/common/guards/roles.guard.ts` for the canonical
 * enum + alias map.
 *
 * Bug history: between v9 and the v10 release this list used
 * lowercase aliases that never matched the JWT, so a logged-in
 * GRC_ADMIN clicking `/admin/users` got redirected to `/403` with
 * the message "You are signed in as GRC_ADMIN, and this page
 * requires a higher privilege". Fix: use the JWT's canonical codes
 * and stop guessing.
 */
const SUPER_ADMIN: readonly string[] = ['SUPER_ADMIN'];
const TENANT_ADMINS: readonly string[] = [
  'SUPER_ADMIN',
  'GRC_ADMIN',
  'COMPLIANCE_MANAGER',
];

/**
 * Route ACL. Order does not matter — the helper picks the
 * longest-prefix match. Keep the list small; deeper per-feature
 * gating belongs on the page or inside the API.
 *
 * Model note:
 *   - `SUPER_ADMIN` → cross-tenant (provisioning, tenant switcher,
 *     cross-tenant list views). Only a handful of platform
 *     operators ever get this role.
 *   - `GRC_ADMIN` → owns a single tenant end-to-end (invite users,
 *     set SSO, configure integrations, manage roles). This is who
 *     the customer's "admin" usually is.
 *   - `COMPLIANCE_MANAGER` → can view + edit compliance/control
 *     surfaces but not manage tenant-wide settings or users.
 */
export const ROUTE_ACL_RULES: readonly AclRule[] = [
  // ── Cross-tenant surfaces (SUPER_ADMIN only) ──────────────────
  // `/admin/tenants` lists every tenant in the deployment and is
  // the entry point for provisioning new ones — leaking any row
  // here is a cross-tenant breach. Strictest rule, longest prefix.
  { pattern: '/admin/tenants', allow: SUPER_ADMIN },
  // Legacy top-level tenant route (kept for safety; any future
  // `/tenants/*` surface also requires SUPER_ADMIN).
  { pattern: '/tenants', allow: SUPER_ADMIN },

  // ── Tenant-scoped admin surfaces ─────────────────────────────
  // Everything else under /admin (users, roles, workflows,
  // templates) is owned by the tenant's own admin + compliance
  // manager. Control owners / auditors / viewers are still denied.
  { pattern: '/admin', allow: TENANT_ADMINS },
  // Platform settings (SSO, MFA, session policy, branding) —
  // tenant-scoped.
  { pattern: '/settings', allow: TENANT_ADMINS },
  // User management shortcut if any `/users` surface appears —
  // same bar as /admin/users.
  { pattern: '/users', allow: TENANT_ADMINS },
  // Integration credentials — tenant-scoped. Auditors are
  // read-only and must not reconfigure cloud connectors.
  { pattern: '/integrations', allow: TENANT_ADMINS },
];

/**
 * `true` iff `candidate` starts with `pattern` **and** the next
 * character (if any) is `/`. This prevents `/admin-preview` from
 * matching a rule for `/admin`.
 */
function isPrefixMatch(candidate: string, pattern: string): boolean {
  if (!candidate.startsWith(pattern)) return false;
  if (candidate.length === pattern.length) return true;
  return candidate[pattern.length] === '/';
}

/**
 * Look up the strictest applicable ACL rule for `pathname` and
 * return whether `role` may visit it. When no rule applies the
 * caller (the middleware) should default-allow.
 *
 * Comparison is case-insensitive so the canonical UPPERCASE codes
 * match regardless of casing drift between the JWT (uppercase) and
 * any frontend code that historically used lowercase aliases.
 */
export function checkRouteACL(
  pathname: string,
  role: string | undefined,
): 'allow' | 'deny' {
  let match: AclRule | undefined;
  for (const rule of ROUTE_ACL_RULES) {
    if (!isPrefixMatch(pathname, rule.pattern)) continue;
    if (!match || rule.pattern.length > match.pattern.length) {
      match = rule;
    }
  }
  if (!match) return 'allow';
  if (!role) return 'deny';
  const normalized = role.toUpperCase();
  return match.allow.some((entry) => entry.toUpperCase() === normalized)
    ? 'allow'
    : 'deny';
}
