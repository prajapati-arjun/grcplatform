# =============================================================================
# Secureline GRC — Dev Environment Outputs
# =============================================================================
# Outputs are consumed by:
#   - CI/CD pipelines (kubectl apply, helm upgrade)
#   - Application config injection (Kubernetes secrets/configmaps)
#   - Developer scripts and runbooks
#   - Remote state data sources from other Terraform roots
#
# Sensitive outputs are marked sensitive = true so Terraform redacts them
# in plan/apply output. They're still accessible via `terraform output -json`.
# =============================================================================

# ---------------------------------------------------------------------------
# VPC
# ---------------------------------------------------------------------------
output "vpc_id" {
  description = "VPC ID"
  value       = module.vpc.vpc_id
}

output "vpc_cidr" {
  description = "VPC CIDR block"
  value       = module.vpc.vpc_cidr
}

output "public_subnet_ids" {
  description = "IDs of public subnets"
  value       = module.vpc.public_subnet_ids
}

output "private_subnet_ids" {
  description = "IDs of private subnets"
  value       = module.vpc.private_subnet_ids
}

# ---------------------------------------------------------------------------
# RDS
# ---------------------------------------------------------------------------
output "rds_endpoint" {
  description = "RDS PostgreSQL endpoint (host:port)"
  value       = module.rds.endpoint
}

output "rds_db_name" {
  description = "RDS database name"
  value       = module.rds.db_name
}

output "rds_security_group_id" {
  description = "Security group ID attached to the RDS instance"
  value       = module.rds.security_group_id
}

# ---------------------------------------------------------------------------
# Redis
# ---------------------------------------------------------------------------
output "redis_endpoint" {
  description = "ElastiCache Redis primary endpoint"
  value       = module.redis.primary_endpoint
}

output "redis_port" {
  description = "ElastiCache Redis port"
  value       = module.redis.port
}

# ---------------------------------------------------------------------------
# S3
# ---------------------------------------------------------------------------
output "evidence_bucket_name" {
  description = "S3 evidence bucket name"
  value       = module.s3_evidence.bucket_name
}

output "evidence_bucket_arn" {
  description = "S3 evidence bucket ARN"
  value       = module.s3_evidence.bucket_arn
}

# ---------------------------------------------------------------------------
# EKS
# ---------------------------------------------------------------------------
output "eks_cluster_name" {
  description = "EKS cluster name"
  value       = module.eks.cluster_name
}

output "eks_cluster_endpoint" {
  description = "EKS API server endpoint"
  value       = module.eks.cluster_endpoint
  sensitive   = true
}

output "eks_cluster_ca_certificate" {
  description = "EKS cluster CA certificate (base64)"
  value       = module.eks.cluster_ca_certificate
  sensitive   = true
}

output "eks_node_group_arn" {
  description = "EKS managed node group ARN"
  value       = module.eks.node_group_arn
}

output "eks_oidc_provider_arn" {
  description = "EKS OIDC provider ARN (for IRSA role trust policies)"
  value       = module.eks.oidc_provider_arn
}

output "eks_oidc_provider_url" {
  description = "EKS OIDC provider URL (for IRSA role trust policies)"
  value       = module.eks.oidc_provider_url
}

# ---------------------------------------------------------------------------
# OpenSearch
# ---------------------------------------------------------------------------
output "opensearch_endpoint" {
  description = "OpenSearch domain endpoint"
  value       = module.opensearch.domain_endpoint
}

output "opensearch_kibana_endpoint" {
  description = "OpenSearch Dashboards endpoint"
  value       = module.opensearch.kibana_endpoint
}

output "opensearch_domain_arn" {
  description = "OpenSearch domain ARN"
  value       = module.opensearch.domain_arn
}

# ---------------------------------------------------------------------------
# KMS
# ---------------------------------------------------------------------------
output "kms_key_id" {
  description = "GRC KMS key ID"
  value       = aws_kms_key.grc.key_id
}

output "kms_key_arn" {
  description = "GRC KMS key ARN"
  value       = aws_kms_key.grc.arn
}

# ---------------------------------------------------------------------------
# Convenience: kubeconfig update command
# ---------------------------------------------------------------------------
output "kubeconfig_command" {
  description = "AWS CLI command to update local kubeconfig"
  value       = "aws eks update-kubeconfig --region ${var.aws_region} --name ${module.eks.cluster_name}"
}
