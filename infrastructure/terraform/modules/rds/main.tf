# =============================================================================
# Secureline GRC — RDS PostgreSQL Module
# =============================================================================
# Provisions a production-grade PostgreSQL 16 RDS instance with:
#   - Encryption at rest via KMS (required for SOC 2 / ISO 27001)
#   - Automated backups with configurable retention
#   - Performance Insights for query-level monitoring
#   - Enhanced Monitoring (OS metrics at 60s interval)
#   - Custom parameter group to tune PostgreSQL settings
#   - Security group that only allows access from application tier
#   - Multi-AZ optional (always enable in staging/prod)
#   - Deletion protection toggle (always true in prod)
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
# Subnet Group — RDS must be in private subnets only
# ---------------------------------------------------------------------------
resource "aws_db_subnet_group" "this" {
  name        = "${local.name_prefix}-rds-subnet-group"
  description = "Subnet group for ${local.name_prefix} RDS PostgreSQL"
  subnet_ids  = var.private_subnet_ids

  tags = {
    Name = "${local.name_prefix}-rds-subnet-group"
  }
}

# ---------------------------------------------------------------------------
# Parameter Group — Custom PostgreSQL parameters for GRC workloads
# ---------------------------------------------------------------------------
resource "aws_db_parameter_group" "this" {
  name        = "${local.name_prefix}-pg16-params"
  family      = "postgres16"
  description = "Custom parameters for ${local.name_prefix} PostgreSQL 16"

  # Log slow queries for compliance audit trail and query optimisation
  parameter {
    name  = "log_min_duration_statement"
    value = "1000"  # Log queries taking > 1s
  }

  # Log all DDL changes (CREATE/ALTER/DROP) for audit trail
  parameter {
    name  = "log_statement"
    value = "ddl"
  }

  # Enable pg_stat_statements for query performance analysis
  parameter {
    name         = "shared_preload_libraries"
    value        = "pg_stat_statements"
    apply_method = "pending-reboot"
  }

  parameter {
    name  = "pg_stat_statements.track"
    value = "all"
  }

  # Connection timeout — fail fast rather than pile up
  parameter {
    name  = "tcp_keepalives_idle"
    value = "300"
  }

  tags = {
    Name = "${local.name_prefix}-pg16-params"
  }
}

# ---------------------------------------------------------------------------
# Security Group — restrict DB access to the application security group only
# ---------------------------------------------------------------------------
resource "aws_security_group" "rds" {
  name        = "${local.name_prefix}-rds-sg"
  description = "Security group for ${local.name_prefix} RDS PostgreSQL"
  vpc_id      = var.vpc_id

  # Allow PostgreSQL from application layer security groups only
  dynamic "ingress" {
    for_each = var.allowed_security_group_ids
    content {
      description              = "PostgreSQL from ${ingress.value}"
      from_port                = 5432
      to_port                  = 5432
      protocol                 = "tcp"
      source_security_group_id = ingress.value
    }
  }

  # Allow PostgreSQL from specific CIDR blocks (bastion host, VPN)
  dynamic "ingress" {
    for_each = var.allowed_cidr_blocks
    content {
      description = "PostgreSQL from CIDR"
      from_port   = 5432
      to_port     = 5432
      protocol    = "tcp"
      cidr_blocks = [ingress.value]
    }
  }

  # No egress restriction needed for RDS (responses use established connections)
  egress {
    description = "Allow all outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "${local.name_prefix}-rds-sg"
  }
}

# ---------------------------------------------------------------------------
# IAM Role for Enhanced Monitoring
# ---------------------------------------------------------------------------
resource "aws_iam_role" "rds_monitoring" {
  name = "${local.name_prefix}-rds-monitoring-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "monitoring.rds.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "rds_monitoring" {
  role       = aws_iam_role.rds_monitoring.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonRDSEnhancedMonitoringRole"
}

# ---------------------------------------------------------------------------
# RDS PostgreSQL Instance
# ---------------------------------------------------------------------------
resource "aws_db_instance" "this" {
  identifier = "${local.name_prefix}-postgres"

  # Engine
  engine         = "postgres"
  engine_version = var.engine_version
  instance_class = var.instance_class

  # Storage — auto-scaling from allocated up to max_allocated
  allocated_storage     = var.allocated_storage
  max_allocated_storage = var.max_allocated_storage
  storage_type          = "gp3"      # gp3 > gp2: better IOPS baseline at lower cost
  storage_encrypted     = true
  kms_key_id            = var.kms_key_arn

  # Database credentials
  db_name  = var.db_name
  username = var.db_username
  password = var.db_password

  # Network
  db_subnet_group_name   = aws_db_subnet_group.this.name
  vpc_security_group_ids = [aws_security_group.rds.id]
  publicly_accessible    = false   # Never expose RDS directly to the internet

  # High Availability
  multi_az = var.multi_az

  # Backups
  backup_retention_period   = var.backup_retention_days
  backup_window             = "03:00-04:00"    # UTC — low traffic window
  maintenance_window        = "Mon:04:00-Mon:05:00"
  copy_tags_to_snapshot     = true
  delete_automated_backups  = false

  # Parameter & option groups
  parameter_group_name = aws_db_parameter_group.this.name

  # Monitoring
  monitoring_interval             = 60    # Enhanced Monitoring every 60 seconds
  monitoring_role_arn             = aws_iam_role.rds_monitoring.arn
  performance_insights_enabled    = true
  performance_insights_kms_key_id = var.kms_key_arn
  performance_insights_retention_period = 7   # days (31+ requires paid tier)

  # Logging — export to CloudWatch for centralised log management
  enabled_cloudwatch_logs_exports = ["postgresql", "upgrade"]

  # Safety
  deletion_protection       = var.deletion_protection
  skip_final_snapshot       = !var.deletion_protection
  final_snapshot_identifier = var.deletion_protection ? "${local.name_prefix}-postgres-final-snapshot" : null

  # Auto minor version upgrades — enabled for security patches
  auto_minor_version_upgrade = true
  apply_immediately          = false  # false = changes apply during maintenance window

  tags = {
    Name = "${local.name_prefix}-postgres"
  }
}
