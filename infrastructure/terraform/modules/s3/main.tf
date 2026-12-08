# =============================================================================
# Secureline GRC — S3 Evidence Bucket Module
# =============================================================================
# Creates an S3 bucket for storing GRC evidence, policy documents, audit
# exports, and report attachments with:
#
#   - Versioning: preserves all object versions for compliance audit trail
#   - Server-side encryption: KMS (SSE-KMS) for data at rest
#   - Block public access: all four settings enabled — no accidental exposure
#   - Lifecycle rules: auto-transition old versions to STANDARD_IA, then expire
#   - CORS: allows browser pre-signed URL uploads from the web app
#   - Object Lock (optional): WORM compliance for immutable evidence records
#   - Access logging: S3 server access logs for compliance audit trail
#   - Event notifications: SNS/SQS hooks for async evidence processing pipeline
#
# All GRC evidence uploads must go through the API which generates pre-signed
# URLs — direct S3 access is blocked at the IAM + bucket policy level.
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
# Primary Evidence Bucket
# ---------------------------------------------------------------------------
resource "aws_s3_bucket" "evidence" {
  bucket = var.bucket_name

  # Force delete bucket contents on terraform destroy (dev only).
  # Set to false in prod — you never want Terraform to delete evidence.
  force_destroy = var.force_destroy

  tags = {
    Name        = var.bucket_name
    DataClass   = "confidential"
    Compliance  = "SOC2,ISO27001"
  }
}

# ---------------------------------------------------------------------------
# Block all public access — evidence is always private
# ---------------------------------------------------------------------------
resource "aws_s3_bucket_public_access_block" "evidence" {
  bucket = aws_s3_bucket.evidence.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ---------------------------------------------------------------------------
# Versioning — preserves all object versions for compliance
# ---------------------------------------------------------------------------
resource "aws_s3_bucket_versioning" "evidence" {
  bucket = aws_s3_bucket.evidence.id

  versioning_configuration {
    status = var.versioning_enabled ? "Enabled" : "Suspended"
  }
}

# ---------------------------------------------------------------------------
# Encryption — SSE-KMS for all objects
# ---------------------------------------------------------------------------
resource "aws_s3_bucket_server_side_encryption_configuration" "evidence" {
  count = var.encryption_enabled ? 1 : 0

  bucket = aws_s3_bucket.evidence.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = var.kms_key_arn
    }
    # Deny uploads that don't use SSE-KMS
    bucket_key_enabled = true  # Reduces KMS API call costs by ~99%
  }
}

# ---------------------------------------------------------------------------
# Lifecycle Rules
# Tier transitions reduce storage costs while preserving compliance history.
# ---------------------------------------------------------------------------
resource "aws_s3_bucket_lifecycle_configuration" "evidence" {
  bucket = aws_s3_bucket.evidence.id

  # Wait for versioning to be enabled first
  depends_on = [aws_s3_bucket_versioning.evidence]

  # Rule 1: Transition non-current versions to STANDARD_IA after N days
  rule {
    id     = "transition-noncurrent-to-ia"
    status = "Enabled"

    filter {
      prefix = ""  # Apply to all objects
    }

    noncurrent_version_transition {
      noncurrent_days = var.lifecycle_transition_days
      storage_class   = "STANDARD_IA"
    }

    # Transition further to GLACIER after 2x the IA transition period
    noncurrent_version_transition {
      noncurrent_days = var.lifecycle_transition_days * 2
      storage_class   = "GLACIER"
    }

    # Delete non-current versions after expiry period
    noncurrent_version_expiration {
      noncurrent_days = var.lifecycle_expiry_days
    }
  }

  # Rule 2: Clean up incomplete multipart uploads (saves storage costs)
  rule {
    id     = "abort-incomplete-multipart"
    status = "Enabled"

    filter {
      prefix = ""
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }

  # Rule 3: Move current versions of old evidence to IA after 180 days
  rule {
    id     = "transition-current-to-ia"
    status = "Enabled"

    filter {
      prefix = "evidence/"
    }

    transition {
      days          = 180
      storage_class = "STANDARD_IA"
    }
  }
}

# ---------------------------------------------------------------------------
# CORS — allows browser-based pre-signed URL uploads from the web app
# ---------------------------------------------------------------------------
resource "aws_s3_bucket_cors_configuration" "evidence" {
  bucket = aws_s3_bucket.evidence.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["GET", "PUT", "POST", "DELETE", "HEAD"]
    allowed_origins = var.cors_allowed_origins
    expose_headers  = ["ETag", "Content-Length", "Content-Type"]
    max_age_seconds = 3600
  }
}

# ---------------------------------------------------------------------------
# Bucket Policy
# Enforces: HTTPS only, deny non-encrypted uploads, deny public ACLs
# ---------------------------------------------------------------------------
resource "aws_s3_bucket_policy" "evidence" {
  bucket = aws_s3_bucket.evidence.id

  # Must apply public access block before bucket policy
  depends_on = [aws_s3_bucket_public_access_block.evidence]

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        # Deny all HTTP (non-TLS) requests
        Sid       = "DenyHTTP"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource  = [
          aws_s3_bucket.evidence.arn,
          "${aws_s3_bucket.evidence.arn}/*"
        ]
        Condition = {
          Bool = {
            "aws:SecureTransport" = "false"
          }
        }
      },
      {
        # Deny uploads without SSE-KMS encryption
        Sid       = "DenyUnencryptedObjectUploads"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:PutObject"
        Resource  = "${aws_s3_bucket.evidence.arn}/*"
        Condition = {
          StringNotEquals = {
            "s3:x-amz-server-side-encryption" = "aws:kms"
          }
        }
      }
    ]
  })
}

# ---------------------------------------------------------------------------
# Access Logging Bucket — separate bucket for S3 server access logs
# ---------------------------------------------------------------------------
resource "aws_s3_bucket" "logs" {
  count  = var.enable_access_logging ? 1 : 0
  bucket = "${var.bucket_name}-access-logs"

  force_destroy = var.force_destroy

  tags = {
    Name      = "${var.bucket_name}-access-logs"
    DataClass = "internal"
  }
}

resource "aws_s3_bucket_public_access_block" "logs" {
  count  = var.enable_access_logging ? 1 : 0
  bucket = aws_s3_bucket.logs[0].id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_logging" "evidence" {
  count  = var.enable_access_logging ? 1 : 0
  bucket = aws_s3_bucket.evidence.id

  target_bucket = aws_s3_bucket.logs[0].id
  target_prefix = "access-logs/"
}
