# AWS Teardown — Stop the Bleed

> Reference doc for taking the production AWS footprint to **$0/month**.
> Run-book style. Apply with your own AWS creds when you're ready.
> Repo is now local-development-only; nothing here is automated.

## Why this exists

The Terraform modules under `infrastructure/terraform/modules/` describe
infrastructure that costs ~$200-400/mo when running. We've gone
**local-only** on the dev side, so this doc is the checklist to pull the
plug on the AWS side. Order matters because of dependency chains.

## Cost ranking — kill these first

| Resource | Module | Approx $/mo | Why kill first |
|---|---|---|---|
| EKS control plane | `eks` | $73 + nodes | Largest fixed cost; nodes scale with pods |
| RDS Postgres + storage + backups | `rds` | $60-150 | Always on, even when idle |
| NAT Gateway(s) | `vpc` | $32 each + data | Silent bleeder; charges by hour AND data |
| OpenSearch domain | `opensearch` | $30-100 | Search is fronted by Postgres ILIKE locally; not needed |
| Elasticache Redis | `redis` | $15-50 | Local Redis container does the same job |
| ALB / NLB | implicit | $18 + data | Only needed for ECS/EKS ingress |
| CloudWatch Logs (long retention) | implicit | $5-20 | Set retention=1d before delete to drop archived volume |

Smaller stuff (S3, ECR, Route 53) is cheap; address last.

## Path A — Terraform destroy (preferred if state is intact)

```bash
# Requires:
#   - AWS CLI authenticated to the prod account
#   - Terraform ≥ 1.5
#   - Backend state intact (usually s3://grc-tfstate-prod or similar)

cd infrastructure/terraform/environments/dev   # or prod when that env exists
terraform init                                  # pull state
terraform plan -destroy -out=destroy.tfplan     # review
terraform apply destroy.tfplan                  # only after reviewing the plan
```

The plan will list every resource. Read it. Anything you want to keep
(e.g. Route 53 hosted zone for `secureline.in`), `terraform state rm`
it before applying.

**Common pitfalls:**

- **VPC fails to destroy** because something still has an ENI in it
  (Lambda, RDS, NAT). Solve dependencies first.
- **S3 bucket fails to destroy** because it has objects. Either set
  `force_destroy = true` in the bucket resource OR `aws s3 rm s3://bucket --recursive`
  first.
- **ECR repository fails** with images. Add `force_delete = true` or
  `aws ecr batch-delete-image --repository-name X --image-ids "$(aws ecr list-images --repository-name X --query 'imageIds' --output json)"` first.
- **RDS** prompts about final snapshot. If you don't need the data,
  set `skip_final_snapshot = true` in the RDS resource before destroy.

## Path B — Manual AWS Console (no Terraform state)

Hit these in order. Each step has a dependency on the previous.

### 1. Stop application traffic

```bash
# Update DNS to NOT point at the AWS load balancers anymore
# (or just delete the records). This prevents customer requests
# while you're tearing down.
```

### 2. EKS / ECS workloads

```bash
# EKS:
eksctl delete cluster --name <cluster-name> --region <region>
# OR via Console: EKS → Clusters → select → Delete (10-15 min)

# ECS (if used):
aws ecs update-service --cluster <c> --service <s> --desired-count 0
aws ecs delete-service --cluster <c> --service <s> --force
aws ecs delete-cluster --cluster <c>
```

### 3. RDS

```bash
# Optional snapshot first:
aws rds create-db-snapshot --db-instance-identifier <id> --db-snapshot-identifier final-pre-teardown

aws rds delete-db-instance \
  --db-instance-identifier <id> \
  --skip-final-snapshot \
  --delete-automated-backups
# 10-15 min
```

### 4. ElastiCache (Redis)

```bash
aws elasticache delete-replication-group --replication-group-id <id> 2>/dev/null \
  || aws elasticache delete-cache-cluster --cache-cluster-id <id>
```

### 5. OpenSearch

```bash
aws opensearch delete-domain --domain-name <name>
# 15-20 min
```

### 6. Load balancers

```bash
# List then delete each:
aws elbv2 describe-load-balancers --query 'LoadBalancers[].LoadBalancerArn' --output text \
  | xargs -n1 aws elbv2 delete-load-balancer --load-balancer-arn

# Then delete target groups:
aws elbv2 describe-target-groups --query 'TargetGroups[].TargetGroupArn' --output text \
  | xargs -n1 aws elbv2 delete-target-group --target-group-arn
```

### 7. NAT Gateways + EIPs

```bash
aws ec2 describe-nat-gateways --filter "Name=state,Values=available" \
  --query 'NatGateways[].NatGatewayId' --output text \
  | xargs -n1 aws ec2 delete-nat-gateway --nat-gateway-id

# Wait ~2 min for NATs to delete, then release EIPs:
aws ec2 describe-addresses --query 'Addresses[?AssociationId==null].AllocationId' --output text \
  | xargs -n1 aws ec2 release-address --allocation-id
```

### 8. VPC

```bash
# Will fail if anything (ENIs, IGWs, subnets) is still attached.
# Run `aws ec2 describe-vpcs` to find the VPC ID, then:
aws ec2 delete-vpc --vpc-id <vpc-id>
# If it errors, follow the error to find the offending dependency.
```

### 9. S3 buckets

```bash
# Empty + delete each bucket:
for B in $(aws s3 ls | awk '{print $3}' | grep -E 'grc-'); do
  aws s3 rm s3://$B --recursive
  aws s3api delete-bucket --bucket $B
done
```

### 10. ECR repositories

```bash
for R in $(aws ecr describe-repositories --query 'repositories[].repositoryName' --output text); do
  aws ecr delete-repository --repository-name $R --force
done
```

### 11. CloudWatch logs

```bash
# Set retention to 1 day on everything (cheaper than deleting + immediate cost drop):
for LG in $(aws logs describe-log-groups --query 'logGroups[].logGroupName' --output text); do
  aws logs put-retention-policy --log-group-name "$LG" --retention-in-days 1
done

# Or just delete:
for LG in $(aws logs describe-log-groups --query 'logGroups[].logGroupName' --output text); do
  aws logs delete-log-group --log-group-name "$LG"
done
```

### 12. Secrets Manager

```bash
aws secretsmanager list-secrets --query 'SecretList[].Name' --output text \
  | tr '\t' '\n' | grep -E 'grc/|secureline/' \
  | xargs -n1 -I {} aws secretsmanager delete-secret --secret-id {} --force-delete-without-recovery
```

### 13. IAM roles + policies

```bash
# List the roles created for the platform first; review before deleting:
aws iam list-roles --query 'Roles[?starts_with(RoleName, `grc-`)].RoleName' --output text
# Then for each:
#   1. detach policies   aws iam list-attached-role-policies → aws iam detach-role-policy
#   2. delete instance profile (if any)
#   3. aws iam delete-role --role-name <name>
```

### 14. Route 53 (optional — keep if you want the domain)

```bash
# Hosted zones cost $0.50/zone/month. Cheap; usually keep.
# If you really want to nuke:
aws route53 list-hosted-zones --query 'HostedZones[].Id' --output text \
  | xargs -n1 aws route53 delete-hosted-zone --id
```

### 15. Cost Explorer verification

After 24-48 hours:

```bash
aws ce get-cost-and-usage \
  --time-period Start=$(date -v-1d +%Y-%m-%d),End=$(date +%Y-%m-%d) \
  --granularity DAILY \
  --metrics BlendedCost \
  --query 'ResultsByTime[].Total.BlendedCost.Amount'
```

Should trend toward $0 across consecutive days. Some lag is expected
(NAT Gateway data charges, S3 get-object charges, etc.) — typically 24h
for charges to fully drain.

## What to keep (low/zero cost, useful later)

| Resource | Cost | Why keep |
|---|---|---|
| Route 53 hosted zone for `secureline.in` | $0.50/mo | You'll want the domain back when you re-launch |
| AWS account itself | $0 | Closing AWS accounts is irreversible for 90 days; just leave |
| IAM SSO config (if any) | $0 | Saves setup time later |

## After teardown — set spending guardrails

Even with everything deleted, accidental future costs happen. Set these
as a permanent guardrail:

```bash
# 1. Budget alarm at $5/month
aws budgets create-budget \
  --account-id $(aws sts get-caller-identity --query Account --output text) \
  --budget '{
    "BudgetName":"zero-cost-guardrail",
    "BudgetLimit":{"Amount":"5","Unit":"USD"},
    "TimeUnit":"MONTHLY",
    "BudgetType":"COST"
  }'

# 2. AWS account alternate contact for billing
aws account put-alternate-contact \
  --alternate-contact-type BILLING \
  --email-address founders@secureline.in \
  --name "Billing alerts" \
  --phone-number "+91xxxxxxxxxx" \
  --title "Founder"
```

## Re-deploying when you want prod back

The Terraform modules and the `deploy-*.yml` workflows are still in the
repo (workflows just renamed to `.disabled`). To bring prod back:

```bash
# 1. Re-enable workflows
mv .github/workflows/deploy-prod.yml.disabled .github/workflows/deploy-prod.yml
mv .github/workflows/deploy-staging.yml.disabled .github/workflows/deploy-staging.yml
mv .github/workflows/db-migrate.yml.disabled .github/workflows/db-migrate.yml

# 2. Provision infra
cd infrastructure/terraform/environments/dev
terraform init
terraform apply

# 3. Push to main → CI runs → deploy-prod.yml fires
```

That's all. You're not burning bridges — just unplugging until ready.
