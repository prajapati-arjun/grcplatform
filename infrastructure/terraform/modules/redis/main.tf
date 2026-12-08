# =============================================================================
# Secureline GRC — ElastiCache Redis Module
# =============================================================================
# Provisions a Redis cluster for:
#   - API response caching (TTL-based)
#   - BullMQ job queue broker
#   - Distributed locks (Redlock algorithm)
#   - Rate limiting counters
#   - Real-time notification pub/sub
#   - Session storage
#
# Security:
#   - In-transit encryption (TLS) always enabled in staging/prod
#   - At-rest encryption via KMS
#   - No public access — private subnet only
#   - Auth token optional (required in prod)
# =============================================================================

terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

locals {
  name_prefix = "${var.project}-${var.environment}"
}

# ---------------------------------------------------------------------------
# Subnet Group
# ---------------------------------------------------------------------------
resource "aws_elasticache_subnet_group" "this" {
  name        = "${local.name_prefix}-redis-subnet-group"
  description = "Subnet group for ${local.name_prefix} Redis"
  subnet_ids  = var.private_subnet_ids

  tags = {
    Name = "${local.name_prefix}-redis-subnet-group"
  }
}

# ---------------------------------------------------------------------------
# Parameter Group — tune Redis for GRC workloads
# ---------------------------------------------------------------------------
resource "aws_elasticache_parameter_group" "this" {
  name        = "${local.name_prefix}-redis7-params"
  family      = "redis7"
  description = "Custom parameters for ${local.name_prefix} Redis 7"

  # Disable slow log output to reduce noise; enable in prod for debugging
  parameter {
    name  = "slowlog-log-slower-than"
    value = "10000"  # microseconds; log commands taking > 10ms
  }

  parameter {
    name  = "slowlog-max-len"
    value = "128"
  }

  # Keyspace notifications for job queue events (BullMQ requires these)
  parameter {
    name  = "notify-keyspace-events"
    value = "Ex"  # E=keyevent, x=expired
  }

  tags = {
    Name = "${local.name_prefix}-redis7-params"
  }
}

# ---------------------------------------------------------------------------
# Security Group
# ---------------------------------------------------------------------------
resource "aws_security_group" "redis" {
  name        = "${local.name_prefix}-redis-sg"
  description = "Security group for ${local.name_prefix} ElastiCache Redis"
  vpc_id      = var.vpc_id

  dynamic "ingress" {
    for_each = var.allowed_security_group_ids
    content {
      description              = "Redis from ${ingress.value}"
      from_port                = 6379
      to_port                  = 6379
      protocol                 = "tcp"
      source_security_group_id = ingress.value
    }
  }

  dynamic "ingress" {
    for_each = var.allowed_cidr_blocks
    content {
      description = "Redis from CIDR"
      from_port   = 6379
      to_port     = 6379
      protocol    = "tcp"
      cidr_blocks = [ingress.value]
    }
  }

  egress {
    description = "Allow all outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "${local.name_prefix}-redis-sg"
  }
}

# ---------------------------------------------------------------------------
# ElastiCache Replication Group (supports both single-node and cluster mode)
# Using replication_group instead of cluster resource for more flexibility.
# ---------------------------------------------------------------------------
resource "aws_elasticache_replication_group" "this" {
  replication_group_id = "${local.name_prefix}-redis"
  description          = "Redis for ${local.name_prefix}"

  # Engine
  engine               = "redis"
  engine_version       = var.engine_version
  node_type            = var.node_type
  port                 = 6379

  # Topology — single shard with optional replicas
  num_cache_clusters = var.num_cache_nodes

  parameter_group_name = aws_elasticache_parameter_group.this.name
  subnet_group_name    = aws_elasticache_subnet_group.this.name
  security_group_ids   = [aws_security_group.redis.id]

  # Encryption
  at_rest_encryption_enabled  = var.at_rest_encryption
  transit_encryption_enabled  = var.in_transit_encryption
  kms_key_id                  = var.kms_key_arn

  # Auth token — required when in_transit_encryption=true in prod
  # auth_token = var.auth_token

  # Maintenance
  maintenance_window      = "Mon:04:00-Mon:05:00"
  snapshot_window         = "03:00-04:00"
  snapshot_retention_limit = var.snapshot_retention_days

  # Auto minor version upgrades for security patches
  auto_minor_version_upgrade = true
  apply_immediately          = false

  # Multi-AZ — requires num_cache_nodes >= 2
  automatic_failover_enabled = var.num_cache_nodes > 1 ? true : false
  multi_az_enabled           = var.num_cache_nodes > 1 ? true : false

  tags = {
    Name = "${local.name_prefix}-redis"
  }
}
