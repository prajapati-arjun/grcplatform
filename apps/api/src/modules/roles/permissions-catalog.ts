/**
 * Enterprise Role & Permission Management — Permissions Catalog
 *
 * Permissions are stored as a JSON string[] on the `roles.permissions` column.
 * This catalog is the canonical list of permission keys that may appear in
 * that array. The frontend reads it (GET /v1/roles/permissions) to render the
 * role editor as a checkbox grid.
 *
 * Permission key format:  <module>.<action>
 * Extended format:        <module>.<submodule>.<action>
 *
 * Actions: read | write | delete | approve | export | import | admin | bulk | test
 */

export interface PermissionDef {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly group: PermissionGroup;
  readonly module: string;
  readonly action: string;
  readonly risk?: 'low' | 'medium' | 'high' | 'critical'; // sensitivity level
}

export type PermissionGroup =
  | 'Dashboard'
  | 'Policy Management'
  | 'Risk Management'
  | 'Control Management'
  | 'Control Testing'
  | 'Compliance & Frameworks'
  | 'Asset Management'
  | 'Vendor Management'
  | 'Audit Management'
  | 'Findings & CAPA'
  | 'Evidence'
  | 'Exception Management'
  | 'Action Plans'
  | 'Reports & Analytics'
  | 'Integrations'
  | 'User Management'
  | 'Role Management'
  | 'Settings & Administration'
  | 'Workflows & Templates'
  | 'API Keys';

export const PERMISSIONS: readonly PermissionDef[] = [
  // ──────────────────────────────────────────────────────────────
  // DASHBOARD
  // ──────────────────────────────────────────────────────────────
  { key: 'dashboard.read',    label: 'View dashboard',           description: 'Access executive and operational dashboards.',                 group: 'Dashboard',               module: 'dashboard',    action: 'read',   risk: 'low' },
  { key: 'dashboard.export',  label: 'Export dashboard data',    description: 'Export dashboard widgets and KPI data.',                       group: 'Dashboard',               module: 'dashboard',    action: 'export', risk: 'low' },

  // ──────────────────────────────────────────────────────────────
  // POLICY MANAGEMENT
  // ──────────────────────────────────────────────────────────────
  { key: 'policies.read',     label: 'View policies',            description: 'List and read policy documents.',                              group: 'Policy Management',       module: 'policies',     action: 'read',    risk: 'low' },
  { key: 'policies.write',    label: 'Edit policies',            description: 'Create, edit, and manage policy documents.',                   group: 'Policy Management',       module: 'policies',     action: 'write',   risk: 'medium' },
  { key: 'policies.delete',   label: 'Delete policies',          description: 'Archive and delete policy records.',                           group: 'Policy Management',       module: 'policies',     action: 'delete',  risk: 'high' },
  { key: 'policies.approve',  label: 'Approve policies',         description: 'Approve and publish policy documents.',                        group: 'Policy Management',       module: 'policies',     action: 'approve', risk: 'high' },
  { key: 'policies.export',   label: 'Export policies',          description: 'Export policy data to PDF/Excel.',                             group: 'Policy Management',       module: 'policies',     action: 'export',  risk: 'medium' },

  // ──────────────────────────────────────────────────────────────
  // RISK MANAGEMENT
  // ──────────────────────────────────────────────────────────────
  { key: 'risks.read',        label: 'View risks',               description: 'List and view risks and treatment plans.',                     group: 'Risk Management',         module: 'risks',        action: 'read',    risk: 'low' },
  { key: 'risks.write',       label: 'Edit risks',               description: 'Create, update, accept, and treat risks.',                     group: 'Risk Management',         module: 'risks',        action: 'write',   risk: 'medium' },
  { key: 'risks.delete',      label: 'Delete risks',             description: 'Archive and delete risk records.',                             group: 'Risk Management',         module: 'risks',        action: 'delete',  risk: 'high' },
  { key: 'risks.approve',     label: 'Approve risks',            description: 'Approve risk treatment plans and acceptances.',                group: 'Risk Management',         module: 'risks',        action: 'approve', risk: 'high' },
  { key: 'risks.export',      label: 'Export risk register',     description: 'Export risk register to Excel/PDF.',                          group: 'Risk Management',         module: 'risks',        action: 'export',  risk: 'medium' },
  { key: 'risks.bulk',        label: 'Bulk update risks',        description: 'Perform bulk operations on multiple risk records.',            group: 'Risk Management',         module: 'risks',        action: 'bulk',    risk: 'high' },

  // ──────────────────────────────────────────────────────────────
  // CONTROL MANAGEMENT
  // ──────────────────────────────────────────────────────────────
  { key: 'controls.read',     label: 'View controls',            description: 'List and view control library and details.',                   group: 'Control Management',      module: 'controls',     action: 'read',    risk: 'low' },
  { key: 'controls.write',    label: 'Edit controls',            description: 'Create, update, and retire controls.',                         group: 'Control Management',      module: 'controls',     action: 'write',   risk: 'medium' },
  { key: 'controls.delete',   label: 'Delete controls',          description: 'Archive and delete control records.',                          group: 'Control Management',      module: 'controls',     action: 'delete',  risk: 'high' },
  { key: 'controls.approve',  label: 'Approve controls',         description: 'Approve control status changes and definitions.',              group: 'Control Management',      module: 'controls',     action: 'approve', risk: 'high' },
  { key: 'controls.export',   label: 'Export controls',          description: 'Export control data to Excel/PDF.',                           group: 'Control Management',      module: 'controls',     action: 'export',  risk: 'medium' },
  { key: 'controls.bulk',     label: 'Bulk update controls',     description: 'Perform bulk operations on multiple control records.',         group: 'Control Management',      module: 'controls',     action: 'bulk',    risk: 'high' },

  // ──────────────────────────────────────────────────────────────
  // CONTROL TESTING
  // ──────────────────────────────────────────────────────────────
  { key: 'controls.test',          label: 'Run control tests',        description: 'Execute and record control test results.',                 group: 'Control Testing',         module: 'controls',     action: 'test',    risk: 'medium' },
  { key: 'control_testing.read',   label: 'View test plans',          description: 'View test plans, executions, and results.',               group: 'Control Testing',         module: 'controlTesting', action: 'read',  risk: 'low' },
  { key: 'control_testing.write',  label: 'Manage test plans',        description: 'Create and manage control test plans.',                   group: 'Control Testing',         module: 'controlTesting', action: 'write', risk: 'medium' },
  { key: 'control_testing.review', label: 'Review test executions',   description: 'Review and approve/reject test execution results.',       group: 'Control Testing',         module: 'controlTesting', action: 'review', risk: 'high' },
  { key: 'control_testing.export', label: 'Export test data',         description: 'Export test plan and execution data.',                    group: 'Control Testing',         module: 'controlTesting', action: 'export', risk: 'medium' },

  // ──────────────────────────────────────────────────────────────
  // COMPLIANCE & FRAMEWORKS
  // ──────────────────────────────────────────────────────────────
  { key: 'frameworks.read',        label: 'View frameworks',          description: 'List frameworks and requirements.',                       group: 'Compliance & Frameworks', module: 'frameworks',   action: 'read',    risk: 'low' },
  { key: 'frameworks.write',       label: 'Manage frameworks',        description: 'Enable/disable frameworks per tenant.',                   group: 'Compliance & Frameworks', module: 'frameworks',   action: 'write',   risk: 'medium' },
  { key: 'compliance.read',        label: 'View compliance posture',  description: 'View framework readiness and crosswalk.',                 group: 'Compliance & Frameworks', module: 'compliance',   action: 'read',    risk: 'low' },
  { key: 'compliance.write',       label: 'Update assessments',       description: 'Update requirement assessments and compliance scores.',   group: 'Compliance & Frameworks', module: 'compliance',   action: 'write',   risk: 'medium' },
  { key: 'compliance.export',      label: 'Export compliance data',   description: 'Export compliance reports and assessments.',              group: 'Compliance & Frameworks', module: 'compliance',   action: 'export',  risk: 'medium' },

  // ──────────────────────────────────────────────────────────────
  // ASSET MANAGEMENT
  // ──────────────────────────────────────────────────────────────
  { key: 'assets.read',      label: 'View assets',              description: 'List and view asset inventory.',                               group: 'Asset Management',        module: 'assets',       action: 'read',    risk: 'low' },
  { key: 'assets.write',     label: 'Manage assets',            description: 'Create, update, and manage assets.',                          group: 'Asset Management',        module: 'assets',       action: 'write',   risk: 'medium' },
  { key: 'assets.delete',    label: 'Delete assets',            description: 'Decommission and remove asset records.',                      group: 'Asset Management',        module: 'assets',       action: 'delete',  risk: 'high' },
  { key: 'assets.export',    label: 'Export assets',            description: 'Export asset inventory data.',                                group: 'Asset Management',        module: 'assets',       action: 'export',  risk: 'medium' },
  { key: 'assets.bulk',      label: 'Bulk update assets',       description: 'Perform bulk operations on multiple asset records.',          group: 'Asset Management',        module: 'assets',       action: 'bulk',    risk: 'high' },

  // ──────────────────────────────────────────────────────────────
  // VENDOR MANAGEMENT
  // ──────────────────────────────────────────────────────────────
  { key: 'vendors.read',     label: 'View vendors',             description: 'List vendors and assessments.',                                group: 'Vendor Management',       module: 'vendors',      action: 'read',    risk: 'low' },
  { key: 'vendors.write',    label: 'Manage vendors',           description: 'Create and update vendor records and send VRAs.',             group: 'Vendor Management',       module: 'vendors',      action: 'write',   risk: 'medium' },
  { key: 'vendors.delete',   label: 'Delete vendors',           description: 'Archive and remove vendor records.',                          group: 'Vendor Management',       module: 'vendors',      action: 'delete',  risk: 'high' },
  { key: 'vendors.approve',  label: 'Approve vendor decisions', description: 'Approve vendor risk assessments and lifecycle transitions.',  group: 'Vendor Management',       module: 'vendors',      action: 'approve', risk: 'high' },
  { key: 'vendors.export',   label: 'Export vendor data',       description: 'Export vendor data and risk reports.',                        group: 'Vendor Management',       module: 'vendors',      action: 'export',  risk: 'medium' },

  // ──────────────────────────────────────────────────────────────
  // AUDIT MANAGEMENT
  // ──────────────────────────────────────────────────────────────
  { key: 'audits.read',      label: 'View audits',              description: 'View audits, walkthroughs, and RFIs.',                        group: 'Audit Management',        module: 'audits',       action: 'read',    risk: 'low' },
  { key: 'audits.write',     label: 'Manage audits',            description: 'Open, close, and plan audits.',                               group: 'Audit Management',        module: 'audits',       action: 'write',   risk: 'medium' },
  { key: 'audits.requests',  label: 'Respond to RFIs',          description: 'Reply to audit information requests as a control owner.',     group: 'Audit Management',        module: 'audits',       action: 'write',   risk: 'medium' },
  { key: 'audits.export',    label: 'Export audit data',        description: 'Export audit reports and evidence.',                          group: 'Audit Management',        module: 'audits',       action: 'export',  risk: 'medium' },

  // ──────────────────────────────────────────────────────────────
  // FINDINGS & CAPA
  // ──────────────────────────────────────────────────────────────
  { key: 'findings.read',    label: 'View findings',            description: 'List and view findings and remediation plans.',               group: 'Findings & CAPA',         module: 'findings',     action: 'read',    risk: 'low' },
  { key: 'findings.write',   label: 'Manage findings',          description: 'Create, edit, close findings and CAPA actions.',             group: 'Findings & CAPA',         module: 'findings',     action: 'write',   risk: 'medium' },
  { key: 'findings.delete',  label: 'Delete findings',          description: 'Archive and delete finding records.',                         group: 'Findings & CAPA',         module: 'findings',     action: 'delete',  risk: 'high' },
  { key: 'findings.export',  label: 'Export findings',          description: 'Export findings and CAPA data.',                              group: 'Findings & CAPA',         module: 'findings',     action: 'export',  risk: 'medium' },

  // ──────────────────────────────────────────────────────────────
  // EVIDENCE
  // ──────────────────────────────────────────────────────────────
  { key: 'evidence.read',    label: 'View evidence',            description: 'List and download evidence items.',                           group: 'Evidence',                module: 'evidence',     action: 'read',    risk: 'low' },
  { key: 'evidence.upload',  label: 'Upload evidence',          description: 'Upload and version evidence files.',                          group: 'Evidence',                module: 'evidence',     action: 'write',   risk: 'medium' },
  { key: 'evidence.review',  label: 'Review evidence',          description: 'Approve or reject evidence submissions.',                     group: 'Evidence',                module: 'evidence',     action: 'approve', risk: 'high' },
  { key: 'evidence.delete',  label: 'Delete evidence',          description: 'Remove evidence items and versions.',                         group: 'Evidence',                module: 'evidence',     action: 'delete',  risk: 'high' },
  { key: 'evidence.export',  label: 'Export evidence',          description: 'Export evidence packages.',                                   group: 'Evidence',                module: 'evidence',     action: 'export',  risk: 'medium' },

  // ──────────────────────────────────────────────────────────────
  // EXCEPTION MANAGEMENT
  // ──────────────────────────────────────────────────────────────
  { key: 'exceptions.read',   label: 'View exceptions',         description: 'List and view exception requests and waivers.',               group: 'Exception Management',    module: 'exceptions',   action: 'read',    risk: 'low' },
  { key: 'exceptions.write',  label: 'Manage exceptions',       description: 'Create and submit exception requests.',                       group: 'Exception Management',    module: 'exceptions',   action: 'write',   risk: 'medium' },
  { key: 'exceptions.delete', label: 'Delete exceptions',       description: 'Revoke and archive exception records.',                       group: 'Exception Management',    module: 'exceptions',   action: 'delete',  risk: 'high' },
  { key: 'exceptions.approve',label: 'Approve exceptions',      description: 'Approve, reject, or revoke exception requests.',              group: 'Exception Management',    module: 'exceptions',   action: 'approve', risk: 'critical' },
  { key: 'exceptions.export', label: 'Export exceptions',       description: 'Export exception data and reports.',                          group: 'Exception Management',    module: 'exceptions',   action: 'export',  risk: 'medium' },

  // ──────────────────────────────────────────────────────────────
  // ACTION PLANS
  // ──────────────────────────────────────────────────────────────
  { key: 'action_plans.read',   label: 'View action plans',     description: 'List and view remediation action plans.',                     group: 'Action Plans',            module: 'actionPlans',  action: 'read',    risk: 'low' },
  { key: 'action_plans.write',  label: 'Manage action plans',   description: 'Create, update, and close action plans.',                    group: 'Action Plans',            module: 'actionPlans',  action: 'write',   risk: 'medium' },
  { key: 'action_plans.approve',label: 'Approve action plans',  description: 'Approve action plan closures and status changes.',            group: 'Action Plans',            module: 'actionPlans',  action: 'approve', risk: 'high' },
  { key: 'action_plans.export', label: 'Export action plans',   description: 'Export action plan data.',                                    group: 'Action Plans',            module: 'actionPlans',  action: 'export',  risk: 'medium' },

  // ──────────────────────────────────────────────────────────────
  // REPORTS & ANALYTICS
  // ──────────────────────────────────────────────────────────────
  { key: 'reports.read',       label: 'View reports',           description: 'View generated report archive.',                              group: 'Reports & Analytics',     module: 'reports',      action: 'read',    risk: 'low' },
  { key: 'reports.generate',   label: 'Generate reports',       description: 'Kick off new report exports.',                                group: 'Reports & Analytics',     module: 'reports',      action: 'write',   risk: 'medium' },
  { key: 'reports.delete',     label: 'Delete reports',         description: 'Delete report archives.',                                     group: 'Reports & Analytics',     module: 'reports',      action: 'delete',  risk: 'high' },
  { key: 'analytics.read',     label: 'View analytics',         description: 'Access advanced analytics and trend data.',                   group: 'Reports & Analytics',     module: 'analytics',    action: 'read',    risk: 'low' },

  // ──────────────────────────────────────────────────────────────
  // INTEGRATIONS
  // ──────────────────────────────────────────────────────────────
  { key: 'integrations.read',  label: 'View integrations',      description: 'List configured integrations and sync history.',              group: 'Integrations',            module: 'integrations', action: 'read',    risk: 'low' },
  { key: 'integrations.write', label: 'Manage integrations',    description: 'Connect, configure, and rotate integration credentials.',     group: 'Integrations',            module: 'integrations', action: 'write',   risk: 'critical' },
  { key: 'integrations.delete',label: 'Remove integrations',    description: 'Disconnect and remove integration configurations.',           group: 'Integrations',            module: 'integrations', action: 'delete',  risk: 'critical' },

  // ──────────────────────────────────────────────────────────────
  // USER MANAGEMENT
  // ──────────────────────────────────────────────────────────────
  { key: 'admin.users',         label: 'Manage users',          description: 'Invite, deactivate, and reassign users.',                     group: 'User Management',         module: 'admin',        action: 'write',   risk: 'high' },
  { key: 'admin.users.read',    label: 'View user directory',   description: 'View users, profiles, and session data.',                     group: 'User Management',         module: 'admin',        action: 'read',    risk: 'medium' },
  { key: 'admin.users.export',  label: 'Export user data',      description: 'Export user list and activity data.',                         group: 'User Management',         module: 'admin',        action: 'export',  risk: 'high' },
  { key: 'admin.departments',   label: 'Manage departments',    description: 'Create and manage department hierarchy.',                      group: 'User Management',         module: 'admin',        action: 'write',   risk: 'medium' },
  { key: 'admin.approvals',     label: 'Manage access requests','description': 'Review and decide on IAM approval requests.',              group: 'User Management',         module: 'admin',        action: 'approve', risk: 'critical' },
  { key: 'admin.access_reviews',label: 'Run access reviews',    description: 'Create and manage periodic access certification campaigns.',   group: 'User Management',         module: 'admin',        action: 'write',   risk: 'high' },

  // ──────────────────────────────────────────────────────────────
  // ROLE MANAGEMENT
  // ──────────────────────────────────────────────────────────────
  { key: 'admin.roles',         label: 'Manage roles',          description: 'Author custom roles and edit permissions.',                    group: 'Role Management',         module: 'admin',        action: 'write',   risk: 'critical' },
  { key: 'admin.roles.read',    label: 'View roles',            description: 'View role definitions and permission matrices.',               group: 'Role Management',         module: 'admin',        action: 'read',    risk: 'medium' },
  { key: 'admin.sod',           label: 'Manage SoD rules',      description: 'Create and manage Separation of Duties rules.',               group: 'Role Management',         module: 'admin',        action: 'write',   risk: 'critical' },
  { key: 'admin.role_assign',   label: 'Assign roles to users', description: 'Assign and revoke roles from users.',                         group: 'Role Management',         module: 'admin',        action: 'write',   risk: 'critical' },
  { key: 'admin.delegations',   label: 'Manage delegations',    description: 'Create and manage temporary responsibility delegations.',      group: 'Role Management',         module: 'admin',        action: 'write',   risk: 'high' },

  // ──────────────────────────────────────────────────────────────
  // SETTINGS & ADMINISTRATION
  // ──────────────────────────────────────────────────────────────
  { key: 'admin.tenants',       label: 'Manage tenants',        description: 'Cross-tenant — provision and manage tenant accounts.',         group: 'Settings & Administration', module: 'admin',      action: 'admin',   risk: 'critical' },
  { key: 'admin.settings',      label: 'Manage settings',       description: 'Edit org-wide settings (SSO, MFA, retention, branding).',     group: 'Settings & Administration', module: 'admin',      action: 'write',   risk: 'critical' },
  { key: 'admin.audit_logs',    label: 'View audit logs',       description: 'Access immutable audit and activity log archives.',            group: 'Settings & Administration', module: 'admin',      action: 'read',    risk: 'medium' },
  { key: 'admin.password_policy',label: 'Manage password policy','description': 'Configure password complexity and session policies.',     group: 'Settings & Administration', module: 'admin',      action: 'write',   risk: 'critical' },

  // ──────────────────────────────────────────────────────────────
  // WORKFLOWS & TEMPLATES
  // ──────────────────────────────────────────────────────────────
  { key: 'workflows.read',      label: 'View workflows',        description: 'List and view automation workflows.',                          group: 'Workflows & Templates',   module: 'workflows',    action: 'read',    risk: 'low' },
  { key: 'workflows.write',     label: 'Manage workflows',      description: 'Author and run automation workflows.',                         group: 'Workflows & Templates',   module: 'workflows',    action: 'write',   risk: 'high' },
  { key: 'templates.read',      label: 'View templates',        description: 'Browse the template library.',                                 group: 'Workflows & Templates',   module: 'templates',    action: 'read',    risk: 'low' },
  { key: 'templates.write',     label: 'Manage templates',      description: 'Author and edit reusable templates.',                          group: 'Workflows & Templates',   module: 'templates',    action: 'write',   risk: 'medium' },

  // ──────────────────────────────────────────────────────────────
  // API KEYS
  // ──────────────────────────────────────────────────────────────
  { key: 'api_keys.read',       label: 'View API keys',         description: 'List API key metadata (not secrets).',                        group: 'API Keys',                module: 'apiKeys',      action: 'read',    risk: 'medium' },
  { key: 'api_keys.write',      label: 'Manage API keys',       description: 'Create, rotate, and revoke API keys.',                        group: 'API Keys',                module: 'apiKeys',      action: 'write',   risk: 'critical' },
] as const;

const PERMISSION_KEYS = new Set(PERMISSIONS.map((p) => p.key));

export function isValidPermission(key: string): boolean {
  return PERMISSION_KEYS.has(key);
}

export function filterValidPermissions(keys: readonly string[]): string[] {
  return keys.filter((k) => PERMISSION_KEYS.has(k));
}

export function getPermissionsByModule(module: string): PermissionDef[] {
  return PERMISSIONS.filter((p) => p.module === module) as PermissionDef[];
}

export function getPermissionsByGroup(group: PermissionGroup): PermissionDef[] {
  return PERMISSIONS.filter((p) => p.group === group) as PermissionDef[];
}

export function getPermissionsByRisk(risk: PermissionDef['risk']): PermissionDef[] {
  return PERMISSIONS.filter((p) => p.risk === risk) as PermissionDef[];
}

// ── Predefined system role permission sets ──────────────────────────────────

export const SYSTEM_ROLE_PERMISSIONS: Record<string, string[]> = {
  SUPER_ADMIN: PERMISSIONS.map((p) => p.key),

  GRC_ADMIN: [
    'dashboard.read', 'dashboard.export',
    'policies.read', 'policies.write', 'policies.approve', 'policies.export',
    'risks.read', 'risks.write', 'risks.approve', 'risks.export', 'risks.bulk',
    'controls.read', 'controls.write', 'controls.approve', 'controls.export', 'controls.bulk', 'controls.test',
    'control_testing.read', 'control_testing.write', 'control_testing.review', 'control_testing.export',
    'frameworks.read', 'frameworks.write', 'compliance.read', 'compliance.write', 'compliance.export',
    'assets.read', 'assets.write', 'assets.export',
    'vendors.read', 'vendors.write', 'vendors.approve', 'vendors.export',
    'audits.read', 'audits.write', 'audits.export',
    'findings.read', 'findings.write', 'findings.export',
    'evidence.read', 'evidence.upload', 'evidence.review', 'evidence.export',
    'exceptions.read', 'exceptions.write', 'exceptions.approve', 'exceptions.export',
    'action_plans.read', 'action_plans.write', 'action_plans.approve', 'action_plans.export',
    'reports.read', 'reports.generate', 'analytics.read',
    'integrations.read',
    'admin.users', 'admin.users.read', 'admin.departments', 'admin.approvals', 'admin.access_reviews',
    'admin.roles', 'admin.roles.read', 'admin.sod', 'admin.role_assign',
    'admin.audit_logs',
    'workflows.read', 'workflows.write', 'templates.read', 'templates.write',
  ],

  RISK_MANAGER: [
    'dashboard.read',
    'risks.read', 'risks.write', 'risks.approve', 'risks.export', 'risks.bulk',
    'controls.read', 'compliance.read',
    'findings.read', 'findings.write',
    'action_plans.read', 'action_plans.write',
    'reports.read', 'reports.generate', 'analytics.read',
    'vendors.read', 'assets.read',
  ],

  COMPLIANCE_MANAGER: [
    'dashboard.read',
    'policies.read', 'policies.write', 'policies.approve', 'policies.export',
    'frameworks.read', 'frameworks.write', 'compliance.read', 'compliance.write', 'compliance.export',
    'controls.read', 'control_testing.read',
    'evidence.read', 'evidence.review', 'evidence.export',
    'exceptions.read', 'exceptions.approve', 'exceptions.export',
    'audits.read', 'audits.write',
    'findings.read',
    'reports.read', 'reports.generate', 'analytics.read',
  ],

  POLICY_MANAGER: [
    'dashboard.read',
    'policies.read', 'policies.write', 'policies.approve', 'policies.delete', 'policies.export',
    'frameworks.read', 'compliance.read',
    'reports.read',
  ],

  CONTROL_OWNER: [
    'dashboard.read',
    'controls.read', 'controls.write', 'controls.test',
    'control_testing.read', 'control_testing.write',
    'evidence.read', 'evidence.upload',
    'findings.read', 'findings.write',
    'action_plans.read', 'action_plans.write',
    'audits.requests',
    'reports.read',
  ],

  CONTROL_TESTER: [
    'dashboard.read',
    'controls.read', 'controls.test',
    'control_testing.read', 'control_testing.write',
    'evidence.read', 'evidence.upload',
    'findings.read',
  ],

  AUDITOR: [
    'dashboard.read',
    'controls.read', 'control_testing.read', 'control_testing.export',
    'frameworks.read', 'compliance.read', 'compliance.export',
    'audits.read', 'audits.export',
    'findings.read', 'findings.export',
    'evidence.read', 'evidence.export',
    'risks.read', 'risks.export',
    'vendors.read', 'assets.read',
    'reports.read', 'analytics.read',
    'admin.audit_logs',
  ],

  ASSET_MANAGER: [
    'dashboard.read',
    'assets.read', 'assets.write', 'assets.export', 'assets.bulk',
    'risks.read', 'controls.read',
    'reports.read',
  ],

  VENDOR_MANAGER: [
    'dashboard.read',
    'vendors.read', 'vendors.write', 'vendors.approve', 'vendors.export',
    'risks.read', 'controls.read',
    'evidence.read',
    'reports.read',
  ],

  EXCEPTION_MANAGER: [
    'dashboard.read',
    'exceptions.read', 'exceptions.write', 'exceptions.approve', 'exceptions.delete', 'exceptions.export',
    'policies.read', 'controls.read', 'risks.read',
    'action_plans.read', 'action_plans.write',
    'reports.read',
  ],

  ACTION_PLAN_OWNER: [
    'dashboard.read',
    'action_plans.read', 'action_plans.write', 'action_plans.approve',
    'findings.read',
    'risks.read',
    'reports.read',
  ],

  REVIEWER: [
    'dashboard.read',
    'policies.read', 'risks.read', 'controls.read', 'compliance.read',
    'findings.read', 'evidence.read', 'exceptions.read',
    'vendors.read', 'assets.read', 'audits.read',
    'reports.read',
  ],

  APPROVER: [
    'dashboard.read',
    'policies.read', 'policies.approve',
    'risks.read', 'risks.approve',
    'controls.read', 'controls.approve',
    'exceptions.read', 'exceptions.approve',
    'evidence.read', 'evidence.review',
    'action_plans.read', 'action_plans.approve',
    'admin.approvals',
    'reports.read',
  ],

  EXECUTIVE_VIEWER: [
    'dashboard.read', 'dashboard.export',
    'risks.read', 'risks.export',
    'compliance.read', 'compliance.export',
    'reports.read', 'analytics.read',
    'vendors.read', 'assets.read',
  ],

  VIEWER: [
    'dashboard.read',
    'compliance.read', 'risks.read', 'controls.read',
    'reports.read',
  ],
};
