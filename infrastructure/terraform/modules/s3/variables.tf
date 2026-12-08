variable "project" {
  description = "Project identifier"
  type        = string
}

variable "environment" {
  description = "Deployment environment"
  type        = string
}

variable "bucket_name" {
  description = "Globally unique S3 bucket name (include account ID for uniqueness)"
  type        = string
}

variable "versioning_enabled" {
  description = "Enable S3 versioning"
  type        = bool
  default     = true
}

variable "encryption_enabled" {
  description = "Enable SSE-KMS encryption"
  type        = bool
  default     = true
}

variable "kms_key_arn" {
  description = "KMS key ARN for SSE-KMS encryption"
  type        = string
  default     = null
}

variable "block_public_access" {
  description = "Block all public access to the bucket"
  type        = bool
  default     = true
}

variable "lifecycle_transition_days" {
  description = "Days before non-current versions transition to STANDARD_IA"
  type        = number
  default     = 90
}

variable "lifecycle_expiry_days" {
  description = "Days before non-current versions are permanently deleted"
  type        = number
  default     = 365
}

variable "cors_allowed_origins" {
  description = "Allowed origins for CORS (browser pre-signed URL uploads)"
  type        = list(string)
  default     = []
}

variable "force_destroy" {
  description = "Allow bucket to be destroyed with contents (dev only — false in prod)"
  type        = bool
  default     = false
}

variable "enable_access_logging" {
  description = "Enable S3 server access logging to a separate bucket"
  type        = bool
  default     = true
}
