# Tasks

## Quick Links
- [ ] **Production URL** - https://grc.secureline.in
- [ ] **Staging URL** - https://staging-grc.secureline.in
- [ ] **API Docs (Swagger)** - /api/docs
- [ ] **GitHub Repo** - github.com/secureline/grc-platform
- [ ] **Vercel Dashboard** - Frontend deployment
- [ ] **Supabase Dashboard** - Database & auth
- [ ] **AWS Console** - Cloud security scanning
- [ ] **Figma Designs** - UI/UX design file
- [ ] **Linear Board** - Issue tracking & sprints

## Tech Stack
- [ ] **Frontend** - Next.js 14+, TypeScript, Tailwind CSS, Radix UI, Zustand, ECharts
- [ ] **Backend** - NestJS, Prisma ORM, PostgreSQL, Redis, BullMQ
- [ ] **Auth** - JWT + Refresh Tokens, RBAC, Multi-tenant RLS
- [ ] **Cloud Infra** - AWS (Lambda, S3, SecurityHub, GuardDuty), Vercel, Docker
- [ ] **CI/CD** - GitHub Actions, Turbo monorepo, ESLint, Husky
- [ ] **Monitoring** - Sentry (errors), Datadog/Grafana (APM), CloudWatch
- [ ] **Security** - OPA policy engine, OWASP headers, rate limiting
- [ ] **Testing** - Vitest (unit), Playwright (e2e), Supertest (API)
- [ ] **Graph DB** - Neo4j for attack paths & identity graphs
- [ ] **Search** - Elasticsearch for full-text asset/finding search
- [ ] **Time-Series** - ClickHouse/TimescaleDB for metrics & audit logs

## Directory Structure
- [ ] **apps/web/** - Next.js frontend (pages, components, hooks, stores)
- [ ] **apps/api/** - NestJS backend (modules, guards, Prisma)
- [ ] **apps/scanner/** - Go/Python cloud scanning workers
- [ ] **apps/graph-engine/** - Neo4j attack path computation
- [ ] **packages/shared/** - Shared types & utils
- [ ] **packages/ui/** - Shared UI component library
- [ ] **packages/policy-engine/** - OPA/Rego rule evaluation
- [ ] **infrastructure/terraform/** - IaC for AWS resources
- [ ] **.github/workflows/** - CI/CD pipelines

## GRC Modules
- [x] **Dashboard** - KPIs, posture trend, risk heatmap, activity feed
- [x] **Risk Register** - Risk scoring (inherent/residual), treatment plans, heatmap
- [x] **Controls Library** - Control catalog, effectiveness testing, health scores
- [x] **Control Validation** - Automated + manual testing, evidence linking
- [x] **Compliance** - Framework mapping, gap analysis, requirement tracking
- [x] **Findings** - Severity/SLA tracking, remediation workflow, auto-import
- [x] **Evidence** - Upload/collect, freshness tracking, control mapping
- [x] **Audits** - Audit planning, fieldwork, observations, reports
- [x] **Vendors** - Third-party risk management, questionnaires, scoring
- [x] **Exceptions** - Risk acceptance workflow, approval chain, expiry
- [x] **Reports** - Scheduled/on-demand, PDF/XLSX export, executive dashboards
- [x] **My Work** - Personal task queue, action items, due dates
- [x] **Settings** - Org config, integrations, SSO, API keys, notifications

## CSPM Modules
- [x] **CSPM Dashboard** - Unified posture score, multi-cloud overview
- [x] **Cloud Inventory** - Auto-discovered AWS/Azure/GCP assets
- [x] **Security Alerts** - Real-time misconfiguration alerts
- [x] **Vulnerabilities** - CVE tracking, EPSS scoring, exploit intelligence
- [x] **Attack Paths** - Graph-based attack path visualization
- [x] **Identity Security** - IAM analysis, over-privileged detection
- [x] **Data Security** - Sensitive data discovery, encryption status
- [x] **Code to Cloud** - IaC scanning, drift detection, CI/CD integration
- [x] **Investigate** - Threat hunting, query-based exploration

## Cloud Connectors
- [ ] **AWS Connector** - AssumeRole, cross-account IAM, Organizations
  - [ ] AWS Config continuous monitoring
  - [ ] CloudTrail event ingestion
  - [ ] SecurityHub findings import
  - [ ] GuardDuty threat detection
  - [ ] Inspector vulnerability scanning
  - [ ] Macie sensitive data discovery
  - [ ] IAM Access Analyzer
- [ ] **Azure Connector** - Service Principal, Azure AD App Registration
  - [ ] Azure Policy compliance
  - [ ] Defender for Cloud alerts
  - [ ] Activity Log ingestion
- [ ] **GCP Connector** - Service Account, Workload Identity Federation
  - [ ] Security Command Center
  - [ ] Cloud Asset Inventory
  - [ ] IAM Policy Analyzer

## Asset Inventory Engine
- [ ] **Auto-Discovery** - Periodic + event-driven scanning
- [ ] **Asset Database** - Every cloud resource with metadata, tags, region
- [ ] **Asset Relationships** - Graph model (EC2→SG→VPC→Subnet→IGW)
- [ ] **Asset Timeline** - Configuration change history
- [ ] **Asset Grouping** - By account, region, service, tag, business unit
- [ ] **Full-Text Search** - Faceted search across all assets
- [ ] **Stale Asset Detection** - Unused resources, orphaned volumes
- [ ] **Custom Tagging** - Business context overlay (owner, team, env)

## Misconfiguration Rules Engine
- [ ] **Policy Engine** - OPA/Rego rule evaluation
- [ ] **700+ Built-in Rules** - S3, SG, IAM, encryption, logging, networking
  - [ ] Public S3 buckets, open security groups
  - [ ] Root account usage, MFA not enabled
  - [ ] Unencrypted volumes/databases
  - [ ] Logging disabled, default VPCs
  - [ ] Access keys not rotated
  - [ ] Overly permissive IAM policies
- [ ] **Custom Rule Builder** - UI + code editor for custom policies
- [ ] **Rule Severity** - Critical, High, Medium, Low, Informational
- [ ] **Auto-Remediation** - Lambda-triggered fixes with approval workflow
- [ ] **Suppression/Exceptions** - Mute rules per resource with expiry
- [ ] **Compliance Mapping** - Map rules to CIS, NIST, SOC 2, PCI, HIPAA, ISO

## Vulnerability Management
- [ ] **Agentless Host Scanning** - Snapshot-based disk analysis
- [ ] **Agent-Based Scanning** - Lightweight agent on EC2/VMs
- [ ] **CVE Database** - NVD, MITRE, vendor advisories
- [ ] **EPSS Scoring** - Exploit Prediction Scoring System
- [ ] **CVSS v3.1 + v4.0** - Severity scoring
- [ ] **Container Image Scanning** - Base image, app deps, OS packages
- [ ] **Registry Scanning** - ECR, ACR, GCR, DockerHub, Harbor
- [ ] **CI/CD Pipeline Scanning** - Pre-deploy image checks
- [ ] **SBOM Generation** - CycloneDX / SPDX format
- [ ] **IaC Scanning** - Terraform, CloudFormation, Kubernetes manifests
- [ ] **Dockerfile Scanning** - Best practice violations
- [ ] **Fixable vs Unfixable** - Patch availability tracking

## Identity Security (CIEM)
- [ ] **IAM Inventory** - All users, roles, groups, policies, service accounts
- [ ] **Effective Permissions** - Resolved policy evaluation
- [ ] **Over-Privileged Detection** - Unused permissions over 90 days
- [ ] **Least Privilege Recommendations** - Auto-generated right-sized policies
- [ ] **Cross-Account Access** - Trust relationships, AssumeRole chains
- [ ] **Identity Graph** - Visual map of who/what can access what
- [ ] **Access Key Audit** - Rotation enforcement, last-used tracking
- [ ] **MFA Enforcement** - Users without MFA, root account checks
- [ ] **Toxic Combinations** - Dangerous permission pairs detection

## Network Security & Exposure
- [ ] **Network Topology Map** - VPCs, subnets, peering, transit gateways
- [ ] **Internet Exposure Analysis** - Public IPs, open ports, load balancers
- [ ] **Security Group Analysis** - Overly permissive rules (0.0.0.0/0)
- [ ] **Network Path Analysis** - Can traffic reach resource X from internet?
- [ ] **VPC Flow Log Analysis** - Traffic pattern anomalies
- [ ] **TLS/SSL Audit** - Certificate expiry, weak ciphers
- [ ] **DNS Exposure** - Public DNS pointing to internal resources

## Attack Path Analysis
- [ ] **Attack Graph Engine** - Neo4j-based graph computation
- [ ] **Pre-built Scenarios** - Internet→EC2→IAM→S3 data exfil paths
- [ ] **Blast Radius** - Impact if resource X is compromised
- [ ] **Crown Jewel Protection** - Define critical assets, show all paths
- [ ] **Risk Scoring** - Combined probability × impact per path
- [ ] **Interactive Visualization** - Zoomable graph with drill-down

## Data Security (DSPM)
- [ ] **Sensitive Data Discovery** - PII, PHI, PCI, secrets in S3/Blobs/GCS
- [ ] **Data Classification** - Auto-classify by content (regex + ML)
- [ ] **Encryption Status** - At-rest, in-transit, key management audit
- [ ] **Data Flow Mapping** - Where does sensitive data flow?
- [ ] **Public Data Exposure** - Public buckets with sensitive data
- [ ] **Data Residency** - Geographic location compliance (GDPR, DPDP)

## Runtime & Threat Detection
- [ ] **CloudTrail Analysis** - Anomalous API call detection
- [ ] **Impossible Travel** - Login from impossible locations
- [ ] **Crypto Mining Detection** - Unusual compute patterns
- [ ] **Data Exfiltration Detection** - Large outbound transfers
- [ ] **Privilege Escalation** - New admin permissions, role chaining
- [ ] **Resource Hijacking** - Unexpected instance launches/regions
- [ ] **MITRE ATT&CK Mapping** - Cloud matrix alignment
- [ ] **Real-Time Alerting** - Webhook, Slack, PagerDuty, email

## Kubernetes Security
- [ ] **Cluster Discovery** - EKS, AKS, GKE, self-managed
- [ ] **Workload Inventory** - Pods, deployments, services, ingress
- [ ] **RBAC Analysis** - ClusterRoles, ServiceAccounts, bindings
- [ ] **Network Policy Audit** - Missing or overly permissive policies
- [ ] **Pod Security** - Privileged containers, host mounts, root users
- [ ] **Secrets Management** - Exposed secrets in env vars/configmaps
- [ ] **CIS Kubernetes Benchmark** - Automated compliance checks
- [ ] **Runtime Protection** - Anomalous process execution

## Supported Frameworks
- [x] **ISO 27001:2022** - 93 controls across 4 themes
- [x] **SOC 2 Type II** - Trust Service Criteria (CC, A, PI, C, P)
- [x] **NIST CSF 2.0** - Govern, Identify, Protect, Detect, Respond, Recover
- [x] **HIPAA** - Privacy, Security, Breach Notification rules
- [x] **PCI DSS v4.0** - 12 requirements, 64 sub-requirements
- [x] **GDPR** - Articles 5-49, data subject rights
- [x] **DPDP Act 2023** - India's data protection (11 chapters)
- [x] **CIS Controls v8** - 18 controls, 153 safeguards
- [ ] **CIS AWS Benchmark v3.0** - 47 controls for AWS
- [ ] **CIS Azure Benchmark** - Azure-specific controls
- [ ] **CIS GCP Benchmark** - GCP-specific controls
- [ ] **NIST 800-53 Rev 5** - Federal security controls
- [ ] **CSA CCM v4** - Cloud Controls Matrix
- [ ] **Custom Frameworks** - User-defined requirement sets

## Integrations
- [ ] **Jira** - Auto-create tickets from findings
- [ ] **ServiceNow** - ITSM integration
- [ ] **Slack** - Alert notifications, bot commands
- [ ] **MS Teams** - Alert notifications
- [ ] **PagerDuty** - Incident escalation
- [ ] **OpsGenie** - On-call rotation
- [ ] **Splunk** - SIEM log forwarding
- [ ] **Elastic SIEM** - Finding export
- [ ] **GitHub Actions** - CI/CD scanning
- [ ] **GitLab CI** - Pipeline integration
- [ ] **Terraform Cloud** - IaC drift detection
- [ ] **Okta/Azure AD** - SSO (SAML/OIDC) + SCIM provisioning
- [ ] **Webhook** - Generic inbound/outbound
- [ ] **REST API** - Full platform API with OpenAPI docs

## Alerting Engine
- [ ] **Alert Rules** - Severity-based, resource-based, rule-based
- [ ] **Alert Channels** - Email, Slack, Teams, PagerDuty, OpsGenie, Webhook, Jira
- [ ] **Alert Grouping** - Deduplicate, aggregate related alerts
- [ ] **Alert Lifecycle** - Open→Acknowledged→Resolved→Closed
- [ ] **Escalation Policies** - Time-based auto-escalation
- [ ] **Alert Fatigue Reduction** - Smart suppression, priority scoring

## Reporting & Analytics
- [ ] **Executive Dashboard** - C-level posture overview
- [ ] **Compliance Reports** - Per framework, PDF/XLSX export
- [ ] **Trend Analysis** - Posture score over time, MTTR, finding age
- [ ] **Benchmark Comparison** - Your org vs industry average
- [ ] **Custom Dashboards** - Drag-and-drop widget builder
- [ ] **Scheduled Reports** - Auto-delivered to stakeholders
- [ ] **SLA Tracking** - Finding remediation SLA compliance
- [ ] **Audit Trail** - Immutable activity log

## Platform Security
- [ ] **SOC 2 Type II** - Platform's own compliance
- [ ] **Encryption** - AES-256 at rest, TLS 1.3 in transit
- [ ] **Tenant Isolation** - Row-level security, separate encryption keys
- [ ] **Audit Logging** - Immutable, tamper-proof activity log
- [ ] **Penetration Testing** - Regular third-party pentests
- [ ] **Backup & DR** - RPO < 1hr, RTO < 4hrs
- [ ] **GDPR Compliance** - Data export, deletion, consent

## Development Phases
- [x] **Phase 1 (Done)** - GRC frontend, dashboard, 8 frameworks, 438 requirements, mobile UX
- [ ] **Phase 2 (Current)** - AWS connector, asset inventory, 200+ misconfiguration rules
- [ ] **Phase 3** - Vulnerability scanning, CIEM, attack path analysis
- [ ] **Phase 4** - Multi-cloud (Azure + GCP), Kubernetes security
- [ ] **Phase 5** - DSPM, runtime protection, code-to-cloud
- [ ] **Phase 6** - ML-based anomaly detection, marketplace, custom integrations
