output "bucket_name" {
  description = "S3 bucket name"
  value       = aws_s3_bucket.evidence.id
}

output "bucket_arn" {
  description = "S3 bucket ARN"
  value       = aws_s3_bucket.evidence.arn
}

output "bucket_domain_name" {
  description = "S3 bucket regional domain name"
  value       = aws_s3_bucket.evidence.bucket_regional_domain_name
}

output "bucket_region" {
  description = "AWS region where the bucket is hosted"
  value       = aws_s3_bucket.evidence.region
}

output "versioning_status" {
  description = "Bucket versioning status"
  value       = aws_s3_bucket_versioning.evidence.versioning_configuration[0].status
}
