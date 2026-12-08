variable "project" {
  description = "Project identifier"
  type        = string
}

variable "environment" {
  description = "Deployment environment"
  type        = string
}

variable "vpc_id" {
  description = "VPC ID"
  type        = string
}

variable "private_subnet_ids" {
  description = "Private subnet IDs for OpenSearch VPC access"
  type        = list(string)
}

variable "domain_name" {
  description = "OpenSearch domain name (max 28 chars)"
  type        = string

  validation {
    condition     = length(var.domain_name) <= 28
    error_message = "OpenSearch domain names must be 28 characters or fewer."
  }
}

variable "engine_version" {
  description = "OpenSearch engine version (e.g. OpenSearch_2.11)"
  type        = string
  default     = "OpenSearch_2.11"
}

variable "instance_type" {
  description = "OpenSearch instance type"
  type        = string
  default     = "t3.small.search"
}

variable "instance_count" {
  description = "Number of OpenSearch data nodes"
  type        = number
  default     = 1
}

variable "ebs_volume_size" {
  description = "EBS volume size per node in GB"
  type        = number
  default     = 20
}

variable "dedicated_master_enabled" {
  description = "Enable dedicated master nodes (recommended for 5+ data nodes)"
  type        = bool
  default     = false
}

variable "dedicated_master_type" {
  description = "Instance type for dedicated master nodes"
  type        = string
  default     = "t3.small.search"
}

variable "dedicated_master_count" {
  description = "Number of dedicated master nodes (must be odd: 3 or 5)"
  type        = number
  default     = 3
}

variable "encrypt_at_rest" {
  description = "Enable encryption at rest"
  type        = bool
  default     = true
}

variable "node_to_node_encryption" {
  description = "Enable node-to-node TLS encryption"
  type        = bool
  default     = true
}

variable "enforce_https" {
  description = "Enforce HTTPS for all domain endpoints"
  type        = bool
  default     = true
}

variable "kms_key_arn" {
  description = "KMS key ARN for at-rest encryption"
  type        = string
  default     = null
}

variable "enable_fine_grained_access_control" {
  description = "Enable OpenSearch fine-grained access control"
  type        = bool
  default     = false
}

variable "master_user_name" {
  description = "Master user name for fine-grained access control"
  type        = string
  default     = "admin"
  sensitive   = true
}

variable "master_user_password" {
  description = "Master user password for fine-grained access control"
  type        = string
  default     = ""
  sensitive   = true
}

variable "enable_audit_logs" {
  description = "Enable OpenSearch audit logs to CloudWatch"
  type        = bool
  default     = false
}

variable "allowed_security_group_ids" {
  description = "Security group IDs allowed to connect to OpenSearch"
  type        = list(string)
  default     = []
}

variable "allowed_cidr_blocks" {
  description = "CIDR blocks allowed to connect to OpenSearch"
  type        = list(string)
  default     = []
}

variable "create_service_linked_role" {
  description = "Create OpenSearch service-linked role (false if already exists in account)"
  type        = bool
  default     = true
}
