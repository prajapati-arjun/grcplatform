# =============================================================================
# Secureline GRC — VPC Module
# =============================================================================
# Creates a production-grade VPC with:
#   - Public subnets  → Load balancers, NAT gateways, bastion hosts
#   - Private subnets → EKS nodes, RDS, ElastiCache, OpenSearch
#   - NAT Gateways    → Outbound internet for private subnets (one per AZ
#                       for HA; single NAT acceptable for dev cost savings)
#   - VPC Flow Logs   → Captured to CloudWatch for security + compliance audits
#   - DNS settings    → enableDnsHostnames + enableDnsSupport required by EKS
#
# Tagging convention:
#   kubernetes.io/role/elb=1           → AWS LB controller places public ALBs
#   kubernetes.io/role/internal-elb=1  → AWS LB controller places internal NLBs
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

  # Build subnet → AZ mapping for consistent tagging
  public_subnet_map  = zipmap(var.availability_zones, var.public_subnet_cidrs)
  private_subnet_map = zipmap(var.availability_zones, var.private_subnet_cidrs)
}

# ---------------------------------------------------------------------------
# VPC
# ---------------------------------------------------------------------------
resource "aws_vpc" "this" {
  cidr_block = var.vpc_cidr

  # Both required for EKS control plane DNS resolution
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name = "${local.name_prefix}-vpc"
    # Required tag for AWS Load Balancer Controller to discover the VPC
    "kubernetes.io/cluster/${local.name_prefix}" = "shared"
  }
}

# ---------------------------------------------------------------------------
# Internet Gateway — public subnet egress
# ---------------------------------------------------------------------------
resource "aws_internet_gateway" "this" {
  vpc_id = aws_vpc.this.id

  tags = {
    Name = "${local.name_prefix}-igw"
  }
}

# ---------------------------------------------------------------------------
# Public Subnets
# ---------------------------------------------------------------------------
resource "aws_subnet" "public" {
  for_each = local.public_subnet_map

  vpc_id                  = aws_vpc.this.id
  cidr_block              = each.value
  availability_zone       = each.key
  # Auto-assign public IP so EC2 instances/NAT GW ENIs get a public IP
  map_public_ip_on_launch = true

  tags = {
    Name = "${local.name_prefix}-public-${each.key}"
    Tier = "public"
    # AWS LB controller tag for internet-facing load balancers
    "kubernetes.io/role/elb" = "1"
    "kubernetes.io/cluster/${local.name_prefix}" = "shared"
  }
}

# ---------------------------------------------------------------------------
# Private Subnets
# ---------------------------------------------------------------------------
resource "aws_subnet" "private" {
  for_each = local.private_subnet_map

  vpc_id            = aws_vpc.this.id
  cidr_block        = each.value
  availability_zone = each.key

  tags = {
    Name = "${local.name_prefix}-private-${each.key}"
    Tier = "private"
    # AWS LB controller tag for internal load balancers
    "kubernetes.io/role/internal-elb" = "1"
    "kubernetes.io/cluster/${local.name_prefix}" = "owned"
  }
}

# ---------------------------------------------------------------------------
# Elastic IPs for NAT Gateways
# One EIP per AZ (matching the number of NAT gateways).
# ---------------------------------------------------------------------------
resource "aws_eip" "nat" {
  for_each = var.single_nat_gateway ? { (var.availability_zones[0]) = var.public_subnet_cidrs[0] } : local.public_subnet_map

  domain = "vpc"

  tags = {
    Name = "${local.name_prefix}-nat-eip-${each.key}"
  }

  depends_on = [aws_internet_gateway.this]
}

# ---------------------------------------------------------------------------
# NAT Gateways
# In dev (single_nat_gateway=true) we use one NAT GW to cut costs.
# In prod set single_nat_gateway=false for AZ-independent outbound access.
# ---------------------------------------------------------------------------
resource "aws_nat_gateway" "this" {
  for_each = var.single_nat_gateway ? { (var.availability_zones[0]) = aws_subnet.public[var.availability_zones[0]].id } : { for az, subnet in aws_subnet.public : az => subnet.id }

  allocation_id = aws_eip.nat[each.key].id
  subnet_id     = each.value

  tags = {
    Name = "${local.name_prefix}-nat-${each.key}"
  }

  depends_on = [aws_internet_gateway.this]
}

# ---------------------------------------------------------------------------
# Route Tables
# ---------------------------------------------------------------------------

# Public route table — all 0.0.0.0/0 traffic via IGW
resource "aws_route_table" "public" {
  vpc_id = aws_vpc.this.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.this.id
  }

  tags = {
    Name = "${local.name_prefix}-rt-public"
  }
}

resource "aws_route_table_association" "public" {
  for_each = aws_subnet.public

  subnet_id      = each.value.id
  route_table_id = aws_route_table.public.id
}

# Private route tables — one per AZ, each pointing to its local NAT GW
resource "aws_route_table" "private" {
  for_each = aws_subnet.private

  vpc_id = aws_vpc.this.id

  route {
    cidr_block     = "0.0.0.0/0"
    # If single NAT, always route to the one NAT in the first AZ
    nat_gateway_id = var.single_nat_gateway ? aws_nat_gateway.this[var.availability_zones[0]].id : aws_nat_gateway.this[each.key].id
  }

  tags = {
    Name = "${local.name_prefix}-rt-private-${each.key}"
  }
}

resource "aws_route_table_association" "private" {
  for_each = aws_subnet.private

  subnet_id      = each.value.id
  route_table_id = aws_route_table.private[each.key].id
}

# ---------------------------------------------------------------------------
# VPC Flow Logs → CloudWatch
# Captures metadata for all accepted/rejected traffic in the VPC.
# Required for SOC 2, ISO 27001, and PCI-DSS compliance.
# ---------------------------------------------------------------------------
resource "aws_cloudwatch_log_group" "flow_logs" {
  count = var.enable_flow_logs ? 1 : 0

  name              = "/aws/vpc/flow-logs/${local.name_prefix}"
  retention_in_days = var.flow_logs_retention

  tags = {
    Name = "${local.name_prefix}-flow-logs"
  }
}

resource "aws_iam_role" "flow_logs" {
  count = var.enable_flow_logs ? 1 : 0

  name = "${local.name_prefix}-flow-logs-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "vpc-flow-logs.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "flow_logs" {
  count = var.enable_flow_logs ? 1 : 0

  name = "${local.name_prefix}-flow-logs-policy"
  role = aws_iam_role.flow_logs[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = [
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents",
        "logs:DescribeLogGroups",
        "logs:DescribeLogStreams"
      ]
      Resource = "*"
    }]
  })
}

resource "aws_flow_log" "this" {
  count = var.enable_flow_logs ? 1 : 0

  iam_role_arn    = aws_iam_role.flow_logs[0].arn
  log_destination = aws_cloudwatch_log_group.flow_logs[0].arn
  traffic_type    = "ALL"
  vpc_id          = aws_vpc.this.id

  tags = {
    Name = "${local.name_prefix}-flow-log"
  }
}
