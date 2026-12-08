# =============================================================================
# Secureline GRC Platform — Dev Environment
# =============================================================================
# This file orchestrates all infrastructure modules for the dev environment.
# Each module is a reusable building block defined in ../../modules/.
#
# Module dependency order (implicit via outputs used as inputs):
#   vpc → rds, redis, opensearch, eks
#   eks → (kubeconfig / cluster context)
#
# Cost optimisation for dev:
#   - Single-AZ deployments (multi_az = false)
#   - Smaller instance sizes (db.t3.medium, cache.t3.micro)
#   - EKS managed node group with on-demand t3.large (spot in staging/prod)
#   - OpenSearch single-node t3.small.search
# =============================================================================

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.25"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.12"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

# ---------------------------------------------------------------------------
# AWS Provider
# Credentials resolved via environment (AWS_PROFILE, instance role, OIDC).
# Never hardcode credentials here.
# ---------------------------------------------------------------------------
provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "secureline-grc"
      Environment = var.environment
      ManagedBy   = "terraform"
      Team        = "platform"
      CostCenter  = "engineering"
    }
  }
}

# ---------------------------------------------------------------------------
# Kubernetes & Helm providers — configured after EKS cluster is created.
# Data sources pull cluster endpoint/CA from the EKS module output.
# ---------------------------------------------------------------------------
data "aws_eks_cluster_auth" "cluster" {
  name = module.eks.cluster_name
}

provider "kubernetes" {
  host                   = module.eks.cluster_endpoint
  cluster_ca_certificate = base64decode(module.eks.cluster_ca_certificate)
  token                  = data.aws_eks_cluster_auth.cluster.token
}

provider "helm" {
  kubernetes {
    host                   = module.eks.cluster_endpoint
    cluster_ca_certificate = base64decode(module.eks.cluster_ca_certificate)
    token                  = data.aws_eks_cluster_auth.cluster.token
  }
}

# ---------------------------------------------------------------------------
# Data Sources
# ---------------------------------------------------------------------------
data "aws_caller_identity" "current" {}
data "aws_availability_zones" "available" {
  state = "available"
}

# ---------------------------------------------------------------------------
# Module: VPC
# Creates the network foundation: VPC, public + private subnets across 3 AZs,
# NAT gateways, route tables, and VPC Flow Logs.
# ---------------------------------------------------------------------------
module "vpc" {
  source = "../../modules/vpc"

  environment         = var.environment
  project             = var.project
  vpc_cidr            = var.vpc_cidr
  availability_zones  = slice(data.aws_availability_zones.available.names, 0, 3)
  public_subnet_cidrs = var.public_subnet_cidrs
  private_subnet_cidrs = var.private_subnet_cidrs

  # Flow logs help with security investigations and compliance audits
  enable_flow_logs    = true
  flow_logs_retention = 30  # days; increase for production (90-365)
}

# ---------------------------------------------------------------------------
# Module: RDS PostgreSQL
# Primary relational database for all GRC entities.
# ---------------------------------------------------------------------------
module "rds" {
  source = "../../modules/rds"

  environment        = var.environment
  project            = var.project
  vpc_id             = module.vpc.vpc_id
  private_subnet_ids = module.vpc.private_subnet_ids

  db_name              = var.db_name
  db_username          = var.db_username
  db_password          = var.db_password   # Reference from AWS Secrets Manager in prod
  instance_class       = var.rds_instance_class
  allocated_storage    = var.rds_allocated_storage
  max_allocated_storage = var.rds_max_allocated_storage
  engine_version       = "16.1"
  multi_az             = var.rds_multi_az
  deletion_protection  = var.rds_deletion_protection
  backup_retention_days = var.rds_backup_retention_days

  # Allow inbound from EKS node security group
  allowed_security_group_ids = [module.eks.node_security_group_id]
}

# ---------------------------------------------------------------------------
# Module: ElastiCache Redis
# In-memory cache, job queue broker, and distributed lock manager.
# ---------------------------------------------------------------------------
module "redis" {
  source = "../../modules/redis"

  environment        = var.environment
  project            = var.project
  vpc_id             = module.vpc.vpc_id
  private_subnet_ids = module.vpc.private_subnet_ids

  node_type              = var.redis_node_type
  num_cache_nodes        = var.redis_num_cache_nodes
  engine_version         = "7.0"
  at_rest_encryption     = true
  in_transit_encryption  = true

  allowed_security_group_ids = [module.eks.node_security_group_id]
}

# ---------------------------------------------------------------------------
# Module: S3 Evidence Bucket
# Stores evidence files, policy documents, audit exports, and report attachments.
# ---------------------------------------------------------------------------
module "s3_evidence" {
  source = "../../modules/s3"

  environment  = var.environment
  project      = var.project
  bucket_name  = "${var.project}-evidence-${var.environment}-${data.aws_caller_identity.current.account_id}"

  versioning_enabled        = true
  encryption_enabled        = true
  kms_key_arn               = aws_kms_key.grc.arn
  lifecycle_transition_days = var.s3_lifecycle_transition_days
  lifecycle_expiry_days     = var.s3_lifecycle_expiry_days
  cors_allowed_origins      = var.s3_cors_allowed_origins
  block_public_access       = true
}

# ---------------------------------------------------------------------------
# Module: EKS Cluster
# Kubernetes cluster running all GRC microservices.
# ---------------------------------------------------------------------------
module "eks" {
  source = "../../modules/eks"

  environment        = var.environment
  project            = var.project
  vpc_id             = module.vpc.vpc_id
  private_subnet_ids = module.vpc.private_subnet_ids

  cluster_version          = var.eks_cluster_version
  node_group_instance_types = var.eks_node_instance_types
  node_group_desired_size  = var.eks_node_desired_size
  node_group_min_size      = var.eks_node_min_size
  node_group_max_size      = var.eks_node_max_size

  # Enable envelope encryption of Kubernetes secrets at rest
  enable_secrets_encryption = true
  kms_key_arn               = aws_kms_key.grc.arn

  # Enable IRSA (IAM Roles for Service Accounts) for workload identity
  enable_irsa = true
}

# ---------------------------------------------------------------------------
# Module: OpenSearch
# Full-text search and audit log indexing.
# ---------------------------------------------------------------------------
module "opensearch" {
  source = "../../modules/opensearch"

  environment        = var.environment
  project            = var.project
  vpc_id             = module.vpc.vpc_id
  private_subnet_ids = module.vpc.private_subnet_ids

  domain_name     = "${var.project}-${var.environment}"
  engine_version  = "OpenSearch_2.11"
  instance_type   = var.opensearch_instance_type
  instance_count  = var.opensearch_instance_count
  ebs_volume_size = var.opensearch_ebs_volume_size

  encrypt_at_rest       = true
  node_to_node_encryption = true
  enforce_https         = true
  kms_key_arn           = aws_kms_key.grc.arn

  allowed_security_group_ids = [module.eks.node_security_group_id]
}

# ---------------------------------------------------------------------------
# KMS Key — shared encryption key for RDS, S3, EKS secrets, OpenSearch
# Using a single key simplifies key management for dev; use separate keys
# per service in production for blast-radius reduction.
# ---------------------------------------------------------------------------
resource "aws_kms_key" "grc" {
  description             = "Secureline GRC ${var.environment} — shared encryption key"
  deletion_window_in_days = 7   # Minimum; use 30 in production
  enable_key_rotation     = true

  tags = {
    Name = "secureline-grc-${var.environment}-key"
  }
}

resource "aws_kms_alias" "grc" {
  name          = "alias/secureline-grc-${var.environment}"
  target_key_id = aws_kms_key.grc.key_id
}
