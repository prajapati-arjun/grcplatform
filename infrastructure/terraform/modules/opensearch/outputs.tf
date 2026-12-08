output "domain_id" {
  description = "OpenSearch domain ID"
  value       = aws_opensearch_domain.this.domain_id
}

output "domain_arn" {
  description = "OpenSearch domain ARN"
  value       = aws_opensearch_domain.this.arn
}

output "domain_endpoint" {
  description = "OpenSearch domain endpoint (HTTPS)"
  value       = "https://${aws_opensearch_domain.this.endpoint}"
}

output "kibana_endpoint" {
  description = "OpenSearch Dashboards (Kibana) endpoint"
  value       = "https://${aws_opensearch_domain.this.dashboard_endpoint}"
}

output "security_group_id" {
  description = "OpenSearch security group ID"
  value       = aws_security_group.opensearch.id
}
