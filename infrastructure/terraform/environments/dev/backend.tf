# =============================================================================
# Secureline GRC — Terraform Remote State Backend (Dev)
# =============================================================================
# State is stored in S3 with DynamoDB locking so multiple engineers can run
# Terraform without stomping on each other's state.
#
# Pre-requisites (bootstrap once per AWS account, outside Terraform):
#   aws s3 mb s3://secureline-grc-terraform-state --region us-east-1
#   aws s3api put-bucket-versioning \
#     --bucket secureline-grc-terraform-state \
#     --versioning-configuration Status=Enabled
#   aws s3api put-bucket-encryption \
#     --bucket secureline-grc-terraform-state \
#     --server-side-encryption-configuration \
#       '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"aws:kms"}}]}'
#   aws dynamodb create-table \
#     --table-name secureline-grc-terraform-locks \
#     --attribute-definitions AttributeName=LockID,AttributeType=S \
#     --key-schema AttributeName=LockID,KeyType=HASH \
#     --billing-mode PAY_PER_REQUEST \
#     --region us-east-1
# =============================================================================

terraform {
  backend "s3" {
    bucket         = "secureline-grc-terraform-state"
    key            = "dev/terraform.tfstate"
    region         = "us-east-1"
    encrypt        = true
    kms_key_id     = "alias/secureline-grc-terraform"   # KMS key for state encryption
    dynamodb_table = "secureline-grc-terraform-locks"   # Prevents concurrent applies

    # Assume this role when accessing the state bucket — avoids storing long-lived
    # credentials; works with OIDC-based CI/CD (GitHub Actions, CircleCI)
    # role_arn = "arn:aws:iam::ACCOUNT_ID:role/SecurelineGRCTerraformStateRole"
  }
}
