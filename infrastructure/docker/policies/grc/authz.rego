# ==============================================================
# Secureline GRC — Main Authorization Policy
# Package: grc.authz
#
# Input document shape:
#   input.user = {
#     "id":        string,           # UUID
#     "tenant_id": string,           # UUID
#     "role":      string,           # Role code — see ROLE_* constants
#     "email":     string,
#     "permissions": [string]        # Explicit permission grants (optional)
#   }
#   input.resource = {
#     "tenant_id": string,           # UUID — resource owner tenant
#     "type":      string,           # Entity type: "control", "risk", etc.
#     "id":        string,           # UUID
#     "owner_id":  string,           # Optional: resource owner user ID
#     "approver_id": string          # Optional: resource approver user ID
#   }
#   input.action = string            # HTTP verb or named operation:
#                                    #   "read", "write", "delete",
#                                    #   "approve", "upload_evidence",
#                                    #   "manage_audit", "manage_finding"
# ==============================================================

package grc.authz

import future.keywords.if
import future.keywords.in
import future.keywords.contains

# ==============================================================
# ROLE CONSTANTS
# ==============================================================

# Role codes must match the `code` column in the `roles` table.
SUPER_ADMIN   := "SUPER_ADMIN"
GRC_ADMIN     := "GRC_ADMIN"
AUDITOR       := "AUDITOR"
CONTROL_OWNER := "CONTROL_OWNER"
RISK_OWNER    := "RISK_OWNER"
EXECUTIVE     := "EXECUTIVE"

# ==============================================================
# DEFAULT DENY
# ==============================================================

default allow := false

# ==============================================================
# RULE 0 — TENANT ISOLATION
# All non-super-admin decisions are subject to tenant isolation.
# A user may never act on resources belonging to a different tenant.
# ==============================================================

tenant_match if {
  input.user.role == SUPER_ADMIN
}

tenant_match if {
  input.user.tenant_id == input.resource.tenant_id
}

# ==============================================================
# RULE 1 — SUPER ADMIN
# Super admins bypass all other checks (cross-tenant access).
# ==============================================================

allow if {
  input.user.role == SUPER_ADMIN
}

# ==============================================================
# RULE 2 — GRC ADMIN
# Full read/write/delete across all entities within their tenant.
# Cannot approve resources they own (segregation of duties).
# ==============================================================

allow if {
  input.user.role == GRC_ADMIN
  tenant_match
  not sod_violation
}

# ==============================================================
# RULE 3 — AUDITOR
# Read: all entity types.
# Write: audits, audit_requests, audit_walkthroughs, findings.
# Cannot modify controls, risks, or exceptions.
# ==============================================================

auditor_read_types := {
  "control", "control_test", "control_objective",
  "framework", "requirement", "requirement_mapping",
  "risk", "risk_control_link",
  "audit", "audit_request", "audit_walkthrough",
  "finding", "capa_action",
  "evidence_item", "evidence_request", "evidence_link",
  "exception",
  "vendor", "vendor_assessment",
  "activity_log", "comment", "notification",
  "compliance_assessment",
}

auditor_write_types := {
  "audit", "audit_request", "audit_walkthrough",
  "finding", "capa_action",
  "comment",
}

allow if {
  input.user.role == AUDITOR
  tenant_match
  input.action == "read"
  input.resource.type in auditor_read_types
}

allow if {
  input.user.role == AUDITOR
  tenant_match
  input.action in {"write", "delete"}
  input.resource.type in auditor_write_types
}

# Auditors can upload evidence for audit requests they manage
allow if {
  input.user.role == AUDITOR
  tenant_match
  input.action == "upload_evidence"
  input.resource.type in {"evidence_item", "evidence_request"}
}

# ==============================================================
# RULE 4 — CONTROL OWNER
# Read: all entity types (within tenant).
# Write: controls they own, evidence for their controls.
# Cannot approve their own controls (segregation of duties).
# ==============================================================

allow if {
  input.user.role == CONTROL_OWNER
  tenant_match
  input.action == "read"
}

allow if {
  input.user.role == CONTROL_OWNER
  tenant_match
  input.action in {"write", "delete"}
  input.resource.type == "control"
  input.resource.owner_id == input.user.id
  not sod_violation
}

allow if {
  input.user.role == CONTROL_OWNER
  tenant_match
  input.action == "upload_evidence"
  input.resource.type in {"evidence_item", "evidence_request"}
  # Must be the owner of the linked control
  control_owner_of_resource
}

allow if {
  input.user.role == CONTROL_OWNER
  tenant_match
  input.action == "write"
  input.resource.type == "comment"
}

# ==============================================================
# RULE 5 — RISK OWNER
# Read: all entity types (within tenant).
# Write: risks they own, risk-control links for their risks.
# ==============================================================

allow if {
  input.user.role == RISK_OWNER
  tenant_match
  input.action == "read"
}

allow if {
  input.user.role == RISK_OWNER
  tenant_match
  input.action in {"write", "delete"}
  input.resource.type in {"risk", "risk_control_link"}
  input.resource.owner_id == input.user.id
}

allow if {
  input.user.role == RISK_OWNER
  tenant_match
  input.action == "write"
  input.resource.type == "comment"
}

# ==============================================================
# RULE 6 — EXECUTIVE (view-only)
# Read: dashboards, reports, and summary entities only.
# No write access of any kind.
# ==============================================================

executive_read_types := {
  "control",
  "risk",
  "finding",
  "audit",
  "compliance_assessment",
  "vendor",
  "exception",
  "notification",
}

allow if {
  input.user.role == EXECUTIVE
  tenant_match
  input.action == "read"
  input.resource.type in executive_read_types
}

# ==============================================================
# HELPER RULES
# ==============================================================

# Segregation of duties: a user cannot approve a resource
# that they created/own. Applies to controls and exceptions.
sod_violation if {
  input.action == "approve"
  input.resource.owner_id == input.user.id
}

sod_violation if {
  input.action == "approve"
  input.resource.approver_id == input.user.id
  input.user.id == input.resource.owner_id
}

# Control owner check: the resource is linked to a control owned by this user.
# Workflows must pass resource.owner_id = control.owner_user_id.
control_owner_of_resource if {
  input.resource.owner_id == input.user.id
}

# ==============================================================
# DECISION METADATA (for audit logging)
# ==============================================================

# Expose which rule produced the allow decision so the API
# can include it in the ActivityLog.
reason := r if {
  allow
  input.user.role == SUPER_ADMIN
  r := "super_admin_bypass"
}

reason := r if {
  allow
  input.user.role == GRC_ADMIN
  r := "grc_admin_full_access"
}

reason := r if {
  allow
  input.user.role == AUDITOR
  r := "auditor_access"
}

reason := r if {
  allow
  input.user.role == CONTROL_OWNER
  r := "control_owner_access"
}

reason := r if {
  allow
  input.user.role == RISK_OWNER
  r := "risk_owner_access"
}

reason := r if {
  allow
  input.user.role == EXECUTIVE
  r := "executive_read_only"
}
