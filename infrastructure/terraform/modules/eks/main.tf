# =============================================================================
# Secureline GRC — EKS Cluster Module
# =============================================================================
# Provisions a production-grade EKS cluster with:
#   - Managed node groups (AWS manages the EC2 instances)
#   - IRSA (IAM Roles for Service Accounts) for workload identity — no node IAM
#   - Envelope encryption of Kubernetes secrets via KMS
#   - Control plane logging to CloudWatch (audit, api, authenticator)
#   - AWS VPC CNI for pod networking (native VPC IPs, no overlay)
#   - Add-ons: CoreDNS, kube-proxy, vpc-cni, EBS CSI driver
#   - Private API endpoint (no public endpoint in prod)
#   - Node group IAM policies: AmazonEKSWorkerNodePolicy, ECR read, CNI
# =============================================================================

terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    tls = {
      source  = "hashicorp/tls"
      version = "~> 4.0"
    }
  }
}

locals {
  name_prefix = "${var.project}-${var.environment}"
  cluster_name = local.name_prefix
}

# ---------------------------------------------------------------------------
# IAM Role — EKS Control Plane
# ---------------------------------------------------------------------------
resource "aws_iam_role" "cluster" {
  name = "${local.name_prefix}-eks-cluster-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "eks.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "cluster_policy" {
  role       = aws_iam_role.cluster.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKSClusterPolicy"
}

resource "aws_iam_role_policy_attachment" "cluster_vpc_resource_controller" {
  role       = aws_iam_role.cluster.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKSVPCResourceController"
}

# ---------------------------------------------------------------------------
# IAM Role — EKS Worker Nodes
# ---------------------------------------------------------------------------
resource "aws_iam_role" "node_group" {
  name = "${local.name_prefix}-eks-node-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "node_worker" {
  role       = aws_iam_role.node_group.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKSWorkerNodePolicy"
}

resource "aws_iam_role_policy_attachment" "node_cni" {
  role       = aws_iam_role.node_group.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKS_CNI_Policy"
}

resource "aws_iam_role_policy_attachment" "node_ecr" {
  role       = aws_iam_role.node_group.name
  # Read-only ECR — nodes pull images but should never push
  policy_arn = "arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly"
}

resource "aws_iam_role_policy_attachment" "node_ssm" {
  role       = aws_iam_role.node_group.name
  # Allows SSM Session Manager access to nodes — avoids opening SSH port
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

# ---------------------------------------------------------------------------
# Security Group — EKS node-to-node and control plane communication
# ---------------------------------------------------------------------------
resource "aws_security_group" "nodes" {
  name        = "${local.name_prefix}-eks-nodes-sg"
  description = "Security group for EKS worker nodes"
  vpc_id      = var.vpc_id

  # Node-to-node: allow all traffic within the node security group
  ingress {
    description = "Node-to-node communication"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    self        = true
  }

  egress {
    description = "Allow all outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "${local.name_prefix}-eks-nodes-sg"
    # Required tag for EKS to discover and manage this security group
    "kubernetes.io/cluster/${local.cluster_name}" = "owned"
  }
}

# ---------------------------------------------------------------------------
# EKS Cluster
# ---------------------------------------------------------------------------
resource "aws_eks_cluster" "this" {
  name     = local.cluster_name
  version  = var.cluster_version
  role_arn = aws_iam_role.cluster.arn

  vpc_config {
    subnet_ids              = var.private_subnet_ids
    security_group_ids      = [aws_security_group.nodes.id]
    endpoint_private_access = true
    # Public endpoint: keep true for dev convenience; false for prod
    endpoint_public_access  = var.endpoint_public_access
    # Restrict public API access to specific CIDRs (office + CI/CD IPs)
    public_access_cidrs     = var.public_access_cidrs
  }

  # Encrypt Kubernetes secrets at rest via KMS
  dynamic "encryption_config" {
    for_each = var.enable_secrets_encryption ? [1] : []
    content {
      provider {
        key_arn = var.kms_key_arn
      }
      resources = ["secrets"]
    }
  }

  # Control plane log types — essential for security incident response
  enabled_cluster_log_types = ["api", "audit", "authenticator", "controllerManager", "scheduler"]

  tags = {
    Name = local.cluster_name
  }

  # Cluster must exist before add-ons
  depends_on = [
    aws_iam_role_policy_attachment.cluster_policy,
    aws_iam_role_policy_attachment.cluster_vpc_resource_controller
  ]
}

# ---------------------------------------------------------------------------
# OIDC Provider for IRSA (IAM Roles for Service Accounts)
# Allows pods to assume IAM roles without long-lived node credentials.
# This is the recommended approach for workload identity in EKS.
# ---------------------------------------------------------------------------
data "tls_certificate" "cluster" {
  url = aws_eks_cluster.this.identity[0].oidc[0].issuer
}

resource "aws_iam_openid_connect_provider" "cluster" {
  count = var.enable_irsa ? 1 : 0

  client_id_list  = ["sts.amazonaws.com"]
  thumbprint_list = [data.tls_certificate.cluster.certificates[0].sha1_fingerprint]
  url             = aws_eks_cluster.this.identity[0].oidc[0].issuer

  tags = {
    Name = "${local.cluster_name}-oidc"
  }
}

# ---------------------------------------------------------------------------
# EKS Managed Node Group
# AWS manages the EC2 instances, AMIs, and node bootstrapping.
# ---------------------------------------------------------------------------
resource "aws_eks_node_group" "this" {
  cluster_name    = aws_eks_cluster.this.name
  node_group_name = "${local.name_prefix}-ng-general"
  node_role_arn   = aws_iam_role.node_group.arn

  # Private subnets only — nodes should never be publicly reachable
  subnet_ids = var.private_subnet_ids

  instance_types = var.node_group_instance_types
  capacity_type  = var.node_group_capacity_type  # ON_DEMAND or SPOT

  scaling_config {
    desired_size = var.node_group_desired_size
    min_size     = var.node_group_min_size
    max_size     = var.node_group_max_size
  }

  # Disk size — bump for workloads that pull large container images
  disk_size = var.node_group_disk_size

  # Update strategy — surge 1 at a time for safe rolling upgrades
  update_config {
    max_unavailable = 1
  }

  labels = {
    role        = "general"
    environment = var.environment
  }

  # Ensure IAM policies are attached before creating the node group
  depends_on = [
    aws_iam_role_policy_attachment.node_worker,
    aws_iam_role_policy_attachment.node_cni,
    aws_iam_role_policy_attachment.node_ecr,
    aws_iam_role_policy_attachment.node_ssm
  ]

  tags = {
    Name = "${local.name_prefix}-ng-general"
  }

  lifecycle {
    # Ignore desired_size changes after creation — managed by Cluster Autoscaler
    ignore_changes = [scaling_config[0].desired_size]
  }
}

# ---------------------------------------------------------------------------
# EKS Add-ons
# Managed add-ons receive automatic security updates from AWS.
# ---------------------------------------------------------------------------

# VPC CNI — pod networking (native VPC IPs)
resource "aws_eks_addon" "vpc_cni" {
  cluster_name             = aws_eks_cluster.this.name
  addon_name               = "vpc-cni"
  resolve_conflicts_on_update = "OVERWRITE"

  tags = { Name = "${local.cluster_name}-vpc-cni" }
}

# CoreDNS — cluster DNS resolution
resource "aws_eks_addon" "coredns" {
  cluster_name             = aws_eks_cluster.this.name
  addon_name               = "coredns"
  resolve_conflicts_on_update = "OVERWRITE"

  depends_on = [aws_eks_node_group.this]

  tags = { Name = "${local.cluster_name}-coredns" }
}

# kube-proxy — Kubernetes service networking
resource "aws_eks_addon" "kube_proxy" {
  cluster_name             = aws_eks_cluster.this.name
  addon_name               = "kube-proxy"
  resolve_conflicts_on_update = "OVERWRITE"

  tags = { Name = "${local.cluster_name}-kube-proxy" }
}

# EBS CSI Driver — allows PersistentVolumeClaims to use EBS volumes
resource "aws_eks_addon" "ebs_csi_driver" {
  cluster_name             = aws_eks_cluster.this.name
  addon_name               = "aws-ebs-csi-driver"
  resolve_conflicts_on_update = "OVERWRITE"

  depends_on = [aws_eks_node_group.this]

  tags = { Name = "${local.cluster_name}-ebs-csi-driver" }
}
