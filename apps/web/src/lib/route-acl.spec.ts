/**
 * Unit tests — route ACL.
 *
 * Lock in:
 *   1. Paths that are not covered by any rule default-allow.
 *   2. Cross-tenant `/admin/tenants` and `/tenants/*` are SUPER_ADMIN
 *      only — denied for every other role including GRC_ADMIN.
 *   3. Tenant-scoped admin surfaces (`/admin`, `/admin/users`,
 *      `/admin/roles`, `/admin/workflows`, `/admin/templates`,
 *      `/settings`, `/users`, `/integrations`) are allowed for
 *      SUPER_ADMIN, GRC_ADMIN, COMPLIANCE_MANAGER — denied for
 *      AUDITOR, CONTROL_OWNER, EXECUTIVE_VIEWER.
 *   4. The matcher uses longest-prefix semantics — more specific
 *      rules win over generic ones.
 *   5. A missing role hits deny on any gated path (belt-and-braces).
 *   6. Comparison is case-insensitive — historical lowercase aliases
 *      ('super_admin', 'compliance_manager') from older client state
 *      still match the canonical UPPERCASE codes carried in the JWT
 *      so we never lock a real user out over a casing mismatch.
 */

import { checkRouteACL, ROUTE_ACL_RULES } from './route-acl';

describe('route-acl', () => {
  describe('uncovered paths default-allow', () => {
    it.each([
      '/dashboard',
      '/risks',
      '/controls',
      '/audits',
      '/evidence',
      '/findings',
      '/exceptions',
      '/vendors',
      '/reports',
      '/frameworks',
    ])('%s is allowed for any authenticated role', (path) => {
      expect(checkRouteACL(path, 'AUDITOR')).toBe('allow');
      expect(checkRouteACL(path, 'COMPLIANCE_MANAGER')).toBe('allow');
      expect(checkRouteACL(path, 'SUPER_ADMIN')).toBe('allow');
      expect(checkRouteACL(path, 'GRC_ADMIN')).toBe('allow');
    });
  });

  describe('cross-tenant surfaces (SUPER_ADMIN only)', () => {
    it.each(['/admin/tenants', '/admin/tenants/123', '/tenants', '/tenants/abc'])(
      '%s is allowed only for SUPER_ADMIN',
      (path) => {
        expect(checkRouteACL(path, 'SUPER_ADMIN')).toBe('allow');
        // GRC_ADMIN is the tenant-scoped admin — must NOT be able to
        // see cross-tenant rows. This is the cross-tenant isolation
        // boundary at the edge.
        expect(checkRouteACL(path, 'GRC_ADMIN')).toBe('deny');
        expect(checkRouteACL(path, 'COMPLIANCE_MANAGER')).toBe('deny');
        expect(checkRouteACL(path, 'AUDITOR')).toBe('deny');
        expect(checkRouteACL(path, 'CONTROL_OWNER')).toBe('deny');
        expect(checkRouteACL(path, 'EXECUTIVE_VIEWER')).toBe('deny');
      },
    );
  });

  describe('tenant-scoped admin surfaces', () => {
    it.each([
      '/admin',
      '/admin/users',
      '/admin/roles',
      '/admin/workflows',
      '/admin/templates',
      '/settings',
      '/settings/integrations',
      '/users',
      '/integrations',
    ])(
      '%s is allowed for SUPER_ADMIN, GRC_ADMIN, COMPLIANCE_MANAGER',
      (path) => {
        expect(checkRouteACL(path, 'SUPER_ADMIN')).toBe('allow');
        expect(checkRouteACL(path, 'GRC_ADMIN')).toBe('allow');
        expect(checkRouteACL(path, 'COMPLIANCE_MANAGER')).toBe('allow');
      },
    );

    it.each([
      '/admin',
      '/admin/users',
      '/admin/roles',
      '/admin/workflows',
      '/admin/templates',
      '/settings',
      '/users',
      '/integrations',
    ])('%s is denied for AUDITOR / CONTROL_OWNER / EXECUTIVE_VIEWER', (path) => {
      expect(checkRouteACL(path, 'AUDITOR')).toBe('deny');
      expect(checkRouteACL(path, 'CONTROL_OWNER')).toBe('deny');
      expect(checkRouteACL(path, 'EXECUTIVE_VIEWER')).toBe('deny');
    });
  });

  describe('case-insensitive role comparison', () => {
    it.each([
      ['super_admin', '/admin/tenants', 'allow'],
      ['SUPER_ADMIN', '/admin/tenants', 'allow'],
      ['Super_Admin', '/admin/tenants', 'allow'],
      ['grc_admin', '/admin/users', 'allow'],
      ['GRC_ADMIN', '/admin/users', 'allow'],
      ['compliance_manager', '/admin/users', 'allow'],
      ['COMPLIANCE_MANAGER', '/admin/users', 'allow'],
      ['auditor', '/admin/users', 'deny'],
      ['AUDITOR', '/admin/users', 'deny'],
    ] as const)(
      'role=%s on %s → %s',
      (role, path, expected) => {
        expect(checkRouteACL(path, role)).toBe(expected);
      },
    );
  });

  describe('missing role', () => {
    it('denies gated paths when role is undefined', () => {
      expect(checkRouteACL('/admin', undefined)).toBe('deny');
      expect(checkRouteACL('/admin/tenants', undefined)).toBe('deny');
      expect(checkRouteACL('/tenants', undefined)).toBe('deny');
      expect(checkRouteACL('/settings', undefined)).toBe('deny');
    });

    it('still allows default paths when role is undefined (but middleware will reject the token separately)', () => {
      expect(checkRouteACL('/dashboard', undefined)).toBe('allow');
    });
  });

  describe('prefix matching', () => {
    it('matches nested paths by longest prefix', () => {
      // /admin-preview should NOT match /admin because we use segment-
      // aware prefix matching (either exact match or followed by "/").
      expect(checkRouteACL('/admin-preview', 'AUDITOR')).toBe('allow');
      expect(checkRouteACL('/admin/x', 'AUDITOR')).toBe('deny');
      expect(checkRouteACL('/admin', 'AUDITOR')).toBe('deny');
    });

    it('/admin/tenants is more specific than /admin and wins', () => {
      // GRC_ADMIN is allowed under /admin (longest-match would let
      // them in if there was no specific tenants rule). The
      // /admin/tenants rule is longer and stricter — it MUST win.
      expect(checkRouteACL('/admin/tenants', 'GRC_ADMIN')).toBe('deny');
      expect(checkRouteACL('/admin/tenants/abc', 'GRC_ADMIN')).toBe('deny');
    });
  });

  describe('ROUTE_ACL_RULES shape', () => {
    it('exposes at least one rule for every admin-only surface', () => {
      const patterns = ROUTE_ACL_RULES.map((r) => r.pattern);
      expect(patterns).toEqual(
        expect.arrayContaining(['/admin', '/admin/tenants', '/tenants']),
      );
    });

    it('every rule has at least one allowed role', () => {
      for (const rule of ROUTE_ACL_RULES) {
        expect(rule.allow.length).toBeGreaterThan(0);
      }
    });

    it('every allowed role is UPPERCASE (canonical form carried in the JWT)', () => {
      for (const rule of ROUTE_ACL_RULES) {
        for (const role of rule.allow) {
          expect(role).toBe(role.toUpperCase());
        }
      }
    });
  });
});
