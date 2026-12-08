# ==============================================================
# Secureline GRC — Exception Authorization Policy
# Package: grc.exceptions
#
# Business rules governing who may approve exceptions and under
# what conditions, beyond the base RBAC in grc.authz.
#
# Input document shape:
#   input.user = { "id", "tenant_id", "role", "email" }
#
#   input.exception = {
#     "id":              string,
#     "tenant_id":       string,
#     "requested_by_id": string,
#     "approved_by_id":  string | null,
#     "status":          string,        # ExceptionStatus enum
#     "risk_impact":     string,        # "LOW"|"MEDIUM"|"HIGH"|"CRITICAL"
#     "valid_from":      string,        # ISO-8601
#     "valid_until":     string,        # ISO-8601
#     "approved_at":     string | null  # ISO-8601
#   }
#
#   input.action = "approve"
#                | "reject"
#                | "revoke"
#                | "extend"
#                | "read"
#                | "write"
#                | "delete"
# ==============================================================

package grc.exceptions

import future.keywords.if
import future.keywords.in

# ==============================================================
# ROLE CONSTANTS
# ==============================================================

SUPER_ADMIN   := "SUPER_ADMIN"
GRC_ADMIN     := "GRC_ADMIN"
AUDITOR       := "AUDITOR"
CONTROL_OWNER := "CONTROL_OWNER"

# ==============================================================
# DEFAULT DENY
# ==============================================================

default allow := false

# ==============================================================
# RULE 1 — SELF-APPROVAL NOT ALLOWED
#
# A user cannot approve their own exception request.
# This is an absolute rule — no role can bypass it.
# ==============================================================

self_approval if {
  input.user.id == input.exception.requested_by_id
  input.action in {"approve", "reject"}
}

# ==============================================================
# RULE 2 — APPROVAL ROUTING BY RISK IMPACT
#
# LOW / MEDIUM  → GRC_ADMIN or SUPER_ADMIN can approve
# HIGH          → GRC_ADMIN or SUPER_ADMIN can approve
# CRITICAL      → SUPER_ADMIN only
# ==============================================================

allow if {
  input.action in {"approve", "reject"}
  not self_approval
  tenant_match
  exception_awaiting_approval
  input.exception.risk_impact in {"LOW", "MEDIUM", "HIGH"}
  input.user.role in {GRC_ADMIN, SUPER_ADMIN}
}

allow if {
  input.action in {"approve", "reject"}
  not self_approval
  tenant_match
  exception_awaiting_approval
  input.exception.risk_impact == "CRITICAL"
  input.user.role == SUPER_ADMIN
}

# ==============================================================
# RULE 3 — EXTEND (renewal)
#
# Active exceptions can be extended, but:
#   a) Only GRC_ADMIN or SUPER_ADMIN may extend.
#   b) An EXPIRED exception requires a new approval cycle —
#      it cannot be extended without a fresh approval.
#   c) CRITICAL exceptions can only be extended by SUPER_ADMIN.
# ==============================================================

allow if {
  input.action == "extend"
  tenant_match
  exception_active
  not exception_expired
  input.exception.risk_impact in {"LOW", "MEDIUM", "HIGH"}
  input.user.role in {GRC_ADMIN, SUPER_ADMIN}
}

allow if {
  input.action == "extend"
  tenant_match
  exception_active
  not exception_expired
  input.exception.risk_impact == "CRITICAL"
  input.user.role == SUPER_ADMIN
}

# ==============================================================
# RULE 4 — REVOKE
#
# GRC_ADMIN can revoke active exceptions in their tenant.
# SUPER_ADMIN can revoke any active exception.
# An already-expired exception cannot be revoked — it is a no-op.
# ==============================================================

allow if {
  input.action == "revoke"
  tenant_match
  exception_active
  not exception_expired
  input.user.role in {GRC_ADMIN, SUPER_ADMIN}
}

# ==============================================================
# RULE 5 — READ
#
# All authenticated tenant members can read exceptions.
# ==============================================================

allow if {
  input.action == "read"
  tenant_match
}

# ==============================================================
# RULE 6 — WRITE (create / update non-approval fields)
#
# Requester can update their own REQUESTED exception (pre-approval).
# GRC_ADMIN / SUPER_ADMIN can update any exception.
# ==============================================================

allow if {
  input.action == "write"
  tenant_match
  input.user.id == input.exception.requested_by_id
  input.exception.status == "REQUESTED"
}

allow if {
  input.action == "write"
  tenant_match
  input.user.role in {GRC_ADMIN, SUPER_ADMIN}
}

# ==============================================================
# RULE 7 — DELETE
#
# Only SUPER_ADMIN can hard-delete exception records.
# GRC_ADMIN can cancel/close exceptions but not delete.
# ==============================================================

allow if {
  input.action == "delete"
  tenant_match
  input.user.role == SUPER_ADMIN
}

# ==============================================================
# HELPER RULES
# ==============================================================

# Tenant isolation
tenant_match if {
  input.user.role == SUPER_ADMIN
}

tenant_match if {
  input.user.tenant_id == input.exception.tenant_id
}

# Exception is in an approval-pending state
exception_awaiting_approval if {
  input.exception.status in {"REQUESTED", "UNDER_REVIEW"}
}

# Exception is currently active (approved and within valid period)
exception_active if {
  input.exception.status == "APPROVED"
}

exception_active if {
  input.exception.status == "REQUESTED"
}

exception_active if {
  input.exception.status == "UNDER_REVIEW"
}

# Exception has passed its valid_until date
exception_expired if {
  input.exception.valid_until != null
  time.parse_rfc3339_ns(input.exception.valid_until) < time.now_ns()
}

exception_expired if {
  input.exception.status == "EXPIRED"
}

# ==============================================================
# VIOLATION EXPLANATIONS (for API error responses)
# ==============================================================

violations[msg] if {
  input.action in {"approve", "reject"}
  self_approval
  msg := "Self-approval is not permitted. The approver cannot be the same person who requested the exception."
}

violations[msg] if {
  input.action in {"approve", "reject"}
  not self_approval
  tenant_match
  input.exception.risk_impact == "CRITICAL"
  input.user.role == GRC_ADMIN
  msg := "Critical-risk exceptions require Super Admin approval."
}

violations[msg] if {
  input.action == "extend"
  exception_expired
  msg := "An expired exception cannot be extended. Please submit a new exception request."
}

violations[msg] if {
  input.action == "extend"
  not exception_active
  msg := "Only active (approved) exceptions can be extended."
}
