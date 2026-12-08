# =============================================================================
# Secureline GRC — OpenSearch Domain Module
# =============================================================================
# Provisions an AWS OpenSearch Service domain for:
#   - Full-text search across controls, risks, evidence, frameworks
#   - Audit log indexing and retention
#   - Compliance dashboard data (via OpenSearch Dashboards)
#
# Security configuration:
#   - VPC-only access (no public endpoint)
#   - Node-to-node TLS encryption
#   - Encryption at rest via KMS
#   - HTTPS enforced (TLS policy ≥ TLSv1.2)
#   - Fine-grained access control (IAM + internal user database)
#   - Resource-based access policy limiting access to VPC
#
# Sizing note:
#   dev  → t3.small.search, 1 node, 20GB EBS
#   prod → r6g.large.search, 3+ nodes, 100GB+ EBS, dedicated masters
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

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

# ---------------------------------------------------------------------------
# Security Group
# ---------------------------------------------------------------------------
resource "aws_security_group" "opensearch" {
  name        = "${local.name_prefix}-opensearch-sg"
  description = "Security group for ${local.name_prefix} OpenSearch"
  vpc_id      = var.vpc_id

  dynamic "ingress" {
    for_each = var.allowed_security_group_ids
    content {
      description              = "OpenSearch HTTPS from ${ingress.value}"
      from_port                = 443
      to_port                  = 443
      protocol                 = "tcp"
      source_security_group_id = ingress.value
    }
  }

  dynamic "ingress" {
    for_each = var.allowed_cidr_blocks
    content {
      description = "OpenSearch HTTPS from CIDR"
      from_port   = 443
      to_port     = 443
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
    Name = "${local.name_prefix}-opensearch-sg"
  }
}

# ---------------------------------------------------------------------------
# IAM Service-linked Role for VPC access
# Required for OpenSearch domains deployed inside a VPC.
# Created once per account; use ignore_errors or check existence first.
# ---------------------------------------------------------------------------
resource "aws_iam_service_linked_role" "opensearch" {
  count            = var.create_service_linked_role ? 1 : 0
  aws_service_name = "opensearchservice.amazonaws.com"
}

# ---------------------------------------------------------------------------
# OpenSearch Domain
# ---------------------------------------------------------------------------
resource "aws_opensearch_domain" "this" {
  domain_name    = var.domain_name
  engine_version = var.engine_version

  # ---------------------------------------------------------------------------
  # Cluster configuration
  # ---------------------------------------------------------------------------
  cluster_config {
    instance_type  = var.instance_type
    instance_count = var.instance_count

    # Dedicated master nodes recommended for production (3+ data nodes)
    dedicated_master_enabled = var.dedicated_master_enabled
    dedicated_master_type    = var.dedicated_master_type
    dedicated_master_count   = var.dedicated_master_count

    # Zone awareness — spread across AZs for HA
    zone_awareness_enabled = var.instance_count > 1 ? true : false

    dynamic "zone_awareness_config" {
      for_each = var.instance_count > 1 ? [1] : []
      content {
        availability_zone_count = min(var.instance_count, 3)
      }
    }
  }

  # ---------------------------------------------------------------------------
  # Storage
  # ---------------------------------------------------------------------------
  ebs_options {
    ebs_enabled = true
    volume_type = "gp3"
    volume_size = var.ebs_volume_size
    # Throughput and IOPS — gp3 allows independent tuning
    throughput  = 125
    iops        = 3000
  }

  # ---------------------------------------------------------------------------
  # VPC access — private subnets, no public endpoint
  # ---------------------------------------------------------------------------
  vpc_options {
    subnet_ids         = var.instance_count > 1 ? var.private_subnet_ids : [var.private_subnet_ids[0]]
    security_group_ids = [aws_security_group.opensearch.id]
  }

  # ---------------------------------------------------------------------------
  # Encryption
  # ---------------------------------------------------------------------------
  encrypt_at_rest {
    enabled    = var.encrypt_at_rest
    kms_key_id = var.kms_key_arn
  }

  node_to_node_encryption {
    enabled = var.node_to_node_encryption
  }

  domain_endpoint_options {
    enforce_https       = var.enforce_https
    tls_security_policy = "Policy-Min-TLS-1-2-2019-07"
  }

  # ---------------------------------------------------------------------------
  # Advanced security (fine-grained access control)
  # ---------------------------------------------------------------------------
  advanced_security_options {
    enabled                        = var.enable_fine_grained_access_control
    anonymous_auth_enabled         = false
    internal_user_database_enabled = var.enable_fine_grained_access_control

    dynamic "master_user_options" {
      for_each = var.enable_fine_grained_access_control ? [1] : []
      content {
        master_user_name     = var.master_user_name
        master_user_password = var.master_user_password
      }
    }
  }

  # ---------------------------------------------------------------------------
  # Logging
  # ---------------------------------------------------------------------------
  dynamic "log_publishing_options" {
    for_each = var.enable_audit_logs ? [1] : []
    content {
      cloudwatch_log_group_arn = aws_cloudwatch_log_group.opensearch_audit[0].arn
      log_type                 = "AUDIT_LOGS"
    }
  }

  dynamic "log_publishing_options" {
    for_each = [1]  # Always enable application logs
    content {
      cloudwatch_log_group_arn = aws_cloudwatch_log_group.opensearch_app.arn
      log_type                 = "ES_APPLICATION_LOGS"
    }
  }

  # Snapshot schedule — daily automated snapshots
  snapshot_options {
    automated_snapshot_start_hour = 3  # 3 AM UTC
  }

  tags = {
    Name = "${local.name_prefix}-opensearch"
  }

  depends_on = [aws_iam_service_linked_role.opensearch]
}

# ---------------------------------------------------------------------------
# Access Policy — VPC-restricted, IAM-authenticated
# ---------------------------------------------------------------------------
resource "aws_opensearch_domain_policy" "this" {
  domain_name = aws_opensearch_domain.this.domain_name

  access_policies = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        # Allow full access from the AWS account (IAM controls what's allowed)
        Effect    = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "es:*"
        Resource = "${aws_opensearch_domain.this.arn}/*"
      }
    ]
  })
}

# ---------------------------------------------------------------------------
# CloudWatch Log Groups for OpenSearch logs
# ---------------------------------------------------------------------------
resource "aws_cloudwatch_log_group" "opensearch_app" {
  name              = "/aws/opensearch/${var.domain_name}/application"
  retention_in_days = 30

  tags = { Name = "${local.name_prefix}-opensearch-app-logs" }
}

resource "aws_cloudwatch_log_group" "opensearch_audit" {
  count             = var.enable_audit_logs ? 1 : 0
  name              = "/aws/opensearch/${var.domain_name}/audit"
  retention_in_days = 90   # Longer retention for audit logs

  tags = { Name = "${local.name_prefix}-opensearch-audit-logs" }
}

resource "aws_cloudwatch_log_resource_policy" "opensearch" {
  policy_name = "${local.name_prefix}-opensearch-log-policy"

  policy_document = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = {
        Service = "es.amazonaws.com"
      }
      Action = [
        "logs:PutLogEvents",
        "logs:CreateLogStream"
      ]
      Resource = "arn:aws:logs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:log-group:/aws/opensearch/*"
    }]
  })
}
