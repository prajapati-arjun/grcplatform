# ==============================================================
# Secureline GRC — Evidence Authorization Policy
# Package: grc.evidence
#
# Supplements the main authz policy with evidence-specific
# business rules that cannot be expressed as simple RBAC.
#
# Input document shape:
#   input.user = { "id", "tenant_id", "role", "email" }
#
#   input.evidence = {
#     "id":             string,
#     "tenant_id":      string,
#     "uploaded_by_id": string,
#     "reviewed_by_id": string | null,
#     "review_status":  "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED",
#     "classification": "PUBLIC" | "INTERNAL" | "CONFIDENTIAL" | "RESTRICTED",
#     "valid_from":     string | null,   # ISO-8601
#     "valid_until":    string | null,   # ISO-8601
#     "deleted_at":     string | null
#   }
#
#   input.action = "change_review_status"
#                | "link_to_audit"
#                | "read"
#                | "delete"
#
#   input.target_status (only for change_review_status) =
#     "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED"
# ==============================================================

package grc.evidence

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
# RULE 1 — CHANGE REVIEW STATUS
#
# Only the evidence owner (uploader) or assigned reviewer may
# transition the review_status field.
#
# Additionally:
#   - Only GRC_ADMIN or SUPER_ADMIN can approve CONFIDENTIAL
#     or RESTRICTED evidence.
#   - Cannot change review_status on deleted evidence.
# ==============================================================

allow if {
  input.action == "change_review_status"
  not evidence_deleted
  is_owner_or_reviewer
  not confidential_requires_elevation
}

# Super admin can always change review status
allow if {
  input.action == "change_review_status"
  input.user.role == SUPER_ADMIN
  not evidence_deleted
}

# ==============================================================
# RULE 2 — LINK EVIDENCE TO AUDIT REQUEST
#
# Evidence can only be linked to an audit request when:
#   a) Its review_status is APPROVED
#   b) It has not expired (valid_until is null OR in the future)
#   c) It is not soft-deleted
#   d) The user has at least AUDITOR role (or higher)
# ==============================================================

allow if {
  input.action == "link_to_audit"
  not evidence_deleted
  evidence_approved
  not evidence_expired
  user_can_link_evidence
}

# ==============================================================
# RULE 3 — READ
#
# CONFIDENTIAL and RESTRICTED evidence is restricted to
# GRC_ADMIN and SUPER_ADMIN.
# All other classifications are readable by any tenant member.
# ==============================================================

allow if {
  input.action == "read"
  not evidence_deleted
  input.user.tenant_id == input.evidence.tenant_id
  not requires_elevated_read
}

allow if {
  input.action == "read"
  input.user.role in {SUPER_ADMIN, GRC_ADMIN}
  not evidence_deleted
  input.user.tenant_id == input.evidence.tenant_id
}

# ==============================================================
# RULE 4 — DELETE (soft-delete)
#
# Only the uploader or GRC_ADMIN / SUPER_ADMIN can delete.
# APPROVED evidence cannot be deleted unless by SUPER_ADMIN.
# ==============================================================

allow if {
  input.action == "delete"
  not evidence_deleted
  input.user.id == input.evidence.uploaded_by_id
  input.user.tenant_id == input.evidence.tenant_id
  not evidence_approved
}

allow if {
  input.action == "delete"
  not evidence_deleted
  input.user.role in {GRC_ADMIN}
  input.user.tenant_id == input.evidence.tenant_id
  not evidence_approved
}

allow if {
  input.action == "delete"
  input.user.role == SUPER_ADMIN
  input.user.tenant_id == input.evidence.tenant_id
}

# ==============================================================
# HELPER RULES
# ==============================================================

# Evidence is soft-deleted when deleted_at is set
evidence_deleted if {
  input.evidence.deleted_at != null
}

# Evidence is approved
evidence_approved if {
  input.evidence.review_status == "APPROVED"
}

# Evidence has expired (valid_until is in the past)
evidence_expired if {
  input.evidence.valid_until != null
  time.parse_rfc3339_ns(input.evidence.valid_until) < time.now_ns()
}

# The user performing the review status change is the uploader or reviewer
is_owner_or_reviewer if {
  input.user.id == input.evidence.uploaded_by_id
}

is_owner_or_reviewer if {
  input.user.id == input.evidence.reviewed_by_id
}

is_owner_or_reviewer if {
  input.user.role in {GRC_ADMIN, SUPER_ADMIN}
  input.user.tenant_id == input.evidence.tenant_id
}

# CONFIDENTIAL or RESTRICTED evidence requires elevated role for review
confidential_requires_elevation if {
  input.evidence.classification in {"CONFIDENTIAL", "RESTRICTED"}
  not input.user.role in {GRC_ADMIN, SUPER_ADMIN}
}

# Elevated read restriction
requires_elevated_read if {
  input.evidence.classification in {"CONFIDENTIAL", "RESTRICTED"}
  not input.user.role in {GRC_ADMIN, SUPER_ADMIN}
}

# Users allowed to link evidence to audit requests
user_can_link_evidence if {
  input.user.role in {SUPER_ADMIN, GRC_ADMIN, AUDITOR}
  input.user.tenant_id == input.evidence.tenant_id
}
