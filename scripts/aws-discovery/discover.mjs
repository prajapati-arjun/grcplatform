#!/usr/bin/env node
/**
 * AWS Real Asset & Compliance Discovery Script
 *
 * Assumes the SecurelineGRCReadOnly IAM role in account 312192174347
 * and discovers all real resources, security findings, and compliance gaps.
 *
 * Outputs: ../../apps/web/src/data/aws-seed.json
 */

import { STSClient, AssumeRoleCommand, GetCallerIdentityCommand } from '@aws-sdk/client-sts';
import { EC2Client, DescribeInstancesCommand, DescribeVpcsCommand, DescribeSecurityGroupsCommand, DescribeSubnetsCommand, DescribeVolumesCommand, DescribeSnapshotsCommand, DescribeNatGatewaysCommand, DescribeInternetGatewaysCommand } from '@aws-sdk/client-ec2';
import { S3Client, ListBucketsCommand, GetBucketEncryptionCommand, GetBucketVersioningCommand, GetBucketPolicyStatusCommand, GetPublicAccessBlockCommand, GetBucketLoggingCommand } from '@aws-sdk/client-s3';
import { RDSClient, DescribeDBInstancesCommand, DescribeDBClustersCommand } from '@aws-sdk/client-rds';
import { LambdaClient, ListFunctionsCommand } from '@aws-sdk/client-lambda';
import { IAMClient, ListUsersCommand, ListRolesCommand, ListMFADevicesCommand, ListAccessKeysCommand, GetLoginProfileCommand, ListAttachedUserPoliciesCommand, ListGroupsForUserCommand, GetAccountPasswordPolicyCommand, GetAccountSummaryCommand, GenerateCredentialReportCommand, GetCredentialReportCommand } from '@aws-sdk/client-iam';
import { SecurityHubClient, GetFindingsCommand } from '@aws-sdk/client-securityhub';
import { GuardDutyClient, ListDetectorsCommand, ListFindingsCommand as GDListFindingsCommand, GetFindingsCommand as GDGetFindingsCommand } from '@aws-sdk/client-guardduty';
import { ConfigServiceClient, DescribeComplianceByConfigRuleCommand, DescribeConfigRulesCommand, GetComplianceDetailsByConfigRuleCommand } from '@aws-sdk/client-config-service';
import { CloudTrailClient, DescribeTrailsCommand, GetTrailStatusCommand } from '@aws-sdk/client-cloudtrail';
import { KMSClient, ListKeysCommand, DescribeKeyCommand } from '@aws-sdk/client-kms';
import { CloudWatchClient, DescribeAlarmsCommand } from '@aws-sdk/client-cloudwatch';
import { SNSClient, ListTopicsCommand, ListSubscriptionsCommand } from '@aws-sdk/client-sns';
import { SQSClient, ListQueuesCommand } from '@aws-sdk/client-sqs';
import { DynamoDBClient, ListTablesCommand } from '@aws-sdk/client-dynamodb';
import { EFSClient, DescribeFileSystemsCommand } from '@aws-sdk/client-efs';
import { ElastiCacheClient, DescribeCacheClustersCommand } from '@aws-sdk/client-elasticache';
import { ElasticLoadBalancingV2Client, DescribeLoadBalancersCommand } from '@aws-sdk/client-elastic-load-balancing-v2';
import { writeFileSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── Configuration ────────────────────────────────────────────────
const ROLE_ARN = 'arn:aws:iam::312192174347:role/SecurelineGRCReadOnly';
const EXTERNAL_ID = 'secureline-grc-2026';
const ACCOUNT_ID = '312192174347';
const REGION = 'us-east-1';
const SESSION_NAME = 'SecurelineGRCDiscovery';

// ── Helpers ──────────────────────────────────────────────────────
function log(emoji, msg) { console.log(`${emoji}  ${msg}`); }
function warn(msg) { console.warn(`⚠️  ${msg}`); }

async function safeCall(label, fn) {
  try {
    const result = await fn();
    log('✅', `${label}: success`);
    return result;
  } catch (err) {
    warn(`${label}: ${err.name} — ${err.message}`);
    return null;
  }
}

// ── Step 1: Assume Role ──────────────────────────────────────────
log('🔐', 'Assuming SecurelineGRCReadOnly role...');

const stsBase = new STSClient({ region: REGION });

// First verify we have base credentials
const identity = await safeCall('STS GetCallerIdentity', () =>
  stsBase.send(new GetCallerIdentityCommand({}))
);

if (!identity) {
  console.error('\n❌ No AWS credentials found. Configure credentials first:');
  console.error('   export AWS_ACCESS_KEY_ID=...');
  console.error('   export AWS_SECRET_ACCESS_KEY=...');
  console.error('   Or configure ~/.aws/credentials\n');
  process.exit(1);
}

log('👤', `Base identity: ${identity.Arn}`);

let credentials;
try {
  const assumeResult = await stsBase.send(new AssumeRoleCommand({
    RoleArn: ROLE_ARN,
    ExternalId: EXTERNAL_ID,
    RoleSessionName: SESSION_NAME,
    DurationSeconds: 3600,
  }));
  credentials = {
    accessKeyId: assumeResult.Credentials.AccessKeyId,
    secretAccessKey: assumeResult.Credentials.SecretAccessKey,
    sessionToken: assumeResult.Credentials.SessionToken,
  };
  log('✅', `Assumed role: ${ROLE_ARN}`);
} catch (err) {
  warn(`AssumeRole failed: ${err.message}`);
  log('ℹ️', 'Falling back to base credentials for discovery...');
  credentials = undefined; // Use default credential chain
}

// ── Create Clients ───────────────────────────────────────────────
const clientConfig = { region: REGION, ...(credentials ? { credentials } : {}) };

const ec2 = new EC2Client(clientConfig);
const s3 = new S3Client(clientConfig);
const rds = new RDSClient(clientConfig);
const lambda = new LambdaClient(clientConfig);
const iam = new IAMClient({ ...clientConfig, region: 'us-east-1' }); // IAM is global
const securityHub = new SecurityHubClient(clientConfig);
const guardDuty = new GuardDutyClient(clientConfig);
const configService = new ConfigServiceClient(clientConfig);
const cloudTrail = new CloudTrailClient(clientConfig);
const kms = new KMSClient(clientConfig);
const cloudWatch = new CloudWatchClient(clientConfig);
const sns = new SNSClient(clientConfig);
const sqs = new SQSClient(clientConfig);
const dynamodb = new DynamoDBClient(clientConfig);
const efs = new EFSClient(clientConfig);
const elasticache = new ElastiCacheClient(clientConfig);
const elbv2 = new ElasticLoadBalancingV2Client(clientConfig);

// ── Collection Containers ────────────────────────────────────────
const assets = [];
const findings = [];
const complianceGaps = [];
const stats = {
  totalAssets: 0,
  totalFindings: 0,
  criticalFindings: 0,
  highFindings: 0,
  mediumFindings: 0,
  lowFindings: 0,
  compliantResources: 0,
  nonCompliantResources: 0,
  unknownResources: 0,
};

// ── Step 2: Discover EC2 ─────────────────────────────────────────
log('🖥️', 'Discovering EC2 instances...');
const ec2Result = await safeCall('EC2 DescribeInstances', async () => {
  const data = await ec2.send(new DescribeInstancesCommand({ MaxResults: 100 }));
  const instances = [];
  for (const reservation of data.Reservations ?? []) {
    for (const inst of reservation.Instances ?? []) {
      const name = inst.Tags?.find(t => t.Key === 'Name')?.Value ?? inst.InstanceId;
      instances.push({
        id: `ec2-${inst.InstanceId}`,
        externalId: inst.InstanceId,
        name,
        type: 'ec2_instance',
        typeLabel: 'EC2 Instance',
        region: REGION,
        metadata: {
          instanceType: inst.InstanceType,
          state: inst.State?.Name,
          vpcId: inst.VpcId,
          subnetId: inst.SubnetId,
          privateIp: inst.PrivateIpAddress,
          publicIp: inst.PublicIpAddress ?? null,
          launchTime: inst.LaunchTime?.toISOString(),
          platform: inst.PlatformDetails ?? inst.Platform ?? 'Linux',
          iamProfile: inst.IamInstanceProfile?.Arn ?? null,
          monitoring: inst.Monitoring?.State,
          securityGroups: inst.SecurityGroups?.map(sg => ({ id: sg.GroupId, name: sg.GroupName })),
        },
        tags: Object.fromEntries((inst.Tags ?? []).map(t => [t.Key, t.Value])),
        complianceStatus: inst.PublicIpAddress ? 'non_compliant' : 'compliant',
        riskScore: inst.PublicIpAddress ? 65 : 20,
        lastSeenAt: new Date().toISOString(),
      });

      // Compliance gap: public IP
      if (inst.PublicIpAddress) {
        complianceGaps.push({
          resource: inst.InstanceId,
          resourceName: name,
          type: 'ec2_instance',
          gap: 'Instance has public IP address',
          severity: 'high',
          control: 'AC-4 Information Flow Enforcement',
          recommendation: 'Remove public IP and use a load balancer or VPN for access',
        });
      }
      // Compliance gap: no IAM role
      if (!inst.IamInstanceProfile) {
        complianceGaps.push({
          resource: inst.InstanceId,
          resourceName: name,
          type: 'ec2_instance',
          gap: 'Instance has no IAM instance profile',
          severity: 'medium',
          control: 'AC-6 Least Privilege',
          recommendation: 'Attach an IAM instance profile with least-privilege permissions',
        });
      }
      // Compliance gap: detailed monitoring not enabled
      if (inst.Monitoring?.State !== 'enabled') {
        complianceGaps.push({
          resource: inst.InstanceId,
          resourceName: name,
          type: 'ec2_instance',
          gap: 'Detailed monitoring not enabled',
          severity: 'low',
          control: 'AU-6 Audit Review',
          recommendation: 'Enable detailed monitoring for 1-minute metric granularity',
        });
      }
    }
  }
  return instances;
});
if (ec2Result) assets.push(...ec2Result);

// ── Discover VPCs ────────────────────────────────────────────────
log('🌐', 'Discovering VPCs...');
const vpcResult = await safeCall('EC2 DescribeVpcs', async () => {
  const data = await ec2.send(new DescribeVpcsCommand({}));
  return (data.Vpcs ?? []).map(vpc => {
    const name = vpc.Tags?.find(t => t.Key === 'Name')?.Value ?? vpc.VpcId;
    return {
      id: `vpc-${vpc.VpcId}`,
      externalId: vpc.VpcId,
      name,
      type: 'vpc',
      typeLabel: 'VPC',
      region: REGION,
      metadata: {
        cidrBlock: vpc.CidrBlock,
        state: vpc.State,
        isDefault: vpc.IsDefault,
        dhcpOptionsId: vpc.DhcpOptionsId,
      },
      tags: Object.fromEntries((vpc.Tags ?? []).map(t => [t.Key, t.Value])),
      complianceStatus: vpc.IsDefault ? 'non_compliant' : 'compliant',
      riskScore: vpc.IsDefault ? 40 : 10,
      lastSeenAt: new Date().toISOString(),
    };
  });
});
if (vpcResult) assets.push(...vpcResult);

// ── Discover Security Groups ─────────────────────────────────────
log('🛡️', 'Discovering Security Groups...');
const sgResult = await safeCall('EC2 DescribeSecurityGroups', async () => {
  const data = await ec2.send(new DescribeSecurityGroupsCommand({}));
  const sgs = [];
  for (const sg of data.SecurityGroups ?? []) {
    const hasOpenInbound = sg.IpPermissions?.some(p =>
      p.IpRanges?.some(r => r.CidrIp === '0.0.0.0/0') ||
      p.Ipv6Ranges?.some(r => r.CidrIpv6 === '::/0')
    );
    const hasOpenSSH = sg.IpPermissions?.some(p =>
      (p.FromPort === 22 || (p.FromPort <= 22 && p.ToPort >= 22)) &&
      (p.IpRanges?.some(r => r.CidrIp === '0.0.0.0/0') || p.Ipv6Ranges?.some(r => r.CidrIpv6 === '::/0'))
    );
    const hasOpenRDP = sg.IpPermissions?.some(p =>
      (p.FromPort === 3389 || (p.FromPort <= 3389 && p.ToPort >= 3389)) &&
      (p.IpRanges?.some(r => r.CidrIp === '0.0.0.0/0') || p.Ipv6Ranges?.some(r => r.CidrIpv6 === '::/0'))
    );

    sgs.push({
      id: `sg-${sg.GroupId}`,
      externalId: sg.GroupId,
      name: sg.GroupName,
      type: 'security_group',
      typeLabel: 'Security Group',
      region: REGION,
      metadata: {
        vpcId: sg.VpcId,
        description: sg.Description,
        inboundRules: sg.IpPermissions?.length ?? 0,
        outboundRules: sg.IpPermissionsEgress?.length ?? 0,
        hasOpenInbound,
        hasOpenSSH,
        hasOpenRDP,
      },
      tags: Object.fromEntries((sg.Tags ?? []).map(t => [t.Key, t.Value])),
      complianceStatus: hasOpenSSH || hasOpenRDP ? 'non_compliant' : hasOpenInbound ? 'partial' : 'compliant',
      riskScore: hasOpenSSH ? 90 : hasOpenRDP ? 85 : hasOpenInbound ? 50 : 10,
      lastSeenAt: new Date().toISOString(),
    });

    if (hasOpenSSH) {
      findings.push({
        id: `finding-sg-ssh-${sg.GroupId}`,
        externalId: `sg-ssh-open-${sg.GroupId}`,
        title: `Security Group ${sg.GroupName} allows SSH (port 22) from 0.0.0.0/0`,
        description: `Security group ${sg.GroupId} (${sg.GroupName}) has an inbound rule allowing SSH access from any IP address. This exposes the instance to brute-force attacks.`,
        severity: 'critical',
        source: 'GRC Platform',
        category: 'Network Security',
        status: 'open',
        region: REGION,
        affectedResource: sg.GroupId,
        firstSeenAt: new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
        metadata: { vpcId: sg.VpcId, port: 22, cidr: '0.0.0.0/0' },
      });
      complianceGaps.push({
        resource: sg.GroupId,
        resourceName: sg.GroupName,
        type: 'security_group',
        gap: 'SSH port 22 open to the world (0.0.0.0/0)',
        severity: 'critical',
        control: 'SC-7 Boundary Protection',
        recommendation: 'Restrict SSH access to specific IP ranges or use SSM Session Manager',
      });
    }
    if (hasOpenRDP) {
      findings.push({
        id: `finding-sg-rdp-${sg.GroupId}`,
        externalId: `sg-rdp-open-${sg.GroupId}`,
        title: `Security Group ${sg.GroupName} allows RDP (port 3389) from 0.0.0.0/0`,
        description: `Security group ${sg.GroupId} (${sg.GroupName}) has an inbound rule allowing RDP access from any IP address.`,
        severity: 'critical',
        source: 'GRC Platform',
        category: 'Network Security',
        status: 'open',
        region: REGION,
        affectedResource: sg.GroupId,
        firstSeenAt: new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
        metadata: { vpcId: sg.VpcId, port: 3389, cidr: '0.0.0.0/0' },
      });
    }
  }
  return sgs;
});
if (sgResult) assets.push(...sgResult);

// ── Discover S3 Buckets ──────────────────────────────────────────
log('🪣', 'Discovering S3 buckets...');
const s3Result = await safeCall('S3 ListBuckets', async () => {
  const data = await s3.send(new ListBucketsCommand({}));
  const buckets = [];
  for (const b of data.Buckets ?? []) {
    let encryption = null, versioning = null, publicAccess = null, logging = null;

    try { encryption = await s3.send(new GetBucketEncryptionCommand({ Bucket: b.Name })); } catch {}
    try { versioning = await s3.send(new GetBucketVersioningCommand({ Bucket: b.Name })); } catch {}
    try { publicAccess = await s3.send(new GetPublicAccessBlockCommand({ Bucket: b.Name })); } catch {}
    try { logging = await s3.send(new GetBucketLoggingCommand({ Bucket: b.Name })); } catch {}

    const isEncrypted = !!encryption?.ServerSideEncryptionConfiguration;
    const isVersioned = versioning?.Status === 'Enabled';
    const isPublicBlocked = publicAccess?.PublicAccessBlockConfiguration?.BlockPublicAcls &&
                            publicAccess?.PublicAccessBlockConfiguration?.BlockPublicPolicy;
    const hasLogging = !!logging?.LoggingEnabled;

    const gapCount = [!isEncrypted, !isVersioned, !isPublicBlocked, !hasLogging].filter(Boolean).length;
    const compliance = gapCount === 0 ? 'compliant' : gapCount <= 1 ? 'partial' : 'non_compliant';

    buckets.push({
      id: `s3-${b.Name}`,
      externalId: b.Name,
      name: b.Name,
      type: 's3_bucket',
      typeLabel: 'S3 Bucket',
      region: REGION,
      metadata: {
        creationDate: b.CreationDate?.toISOString(),
        encrypted: isEncrypted,
        encryptionType: encryption?.ServerSideEncryptionConfiguration?.Rules?.[0]?.ApplyServerSideEncryptionByDefault?.SSEAlgorithm ?? null,
        versioned: isVersioned,
        publicAccessBlocked: isPublicBlocked,
        loggingEnabled: hasLogging,
      },
      tags: {},
      complianceStatus: compliance,
      riskScore: gapCount * 25,
      lastSeenAt: new Date().toISOString(),
    });

    if (!isEncrypted) {
      complianceGaps.push({
        resource: b.Name, resourceName: b.Name, type: 's3_bucket',
        gap: 'Server-side encryption not enabled',
        severity: 'high', control: 'SC-28 Protection of Information at Rest',
        recommendation: 'Enable default encryption with SSE-S3 or SSE-KMS',
      });
      findings.push({
        id: `finding-s3-encrypt-${b.Name}`, externalId: `s3-no-encryption-${b.Name}`,
        title: `S3 bucket "${b.Name}" lacks default encryption`,
        description: `Bucket ${b.Name} does not have server-side encryption enabled. Data at rest is unprotected.`,
        severity: 'high', source: 'GRC Platform', category: 'Data Protection',
        status: 'open', region: REGION, affectedResource: b.Name,
        firstSeenAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), metadata: {},
      });
    }
    if (!isVersioned) {
      complianceGaps.push({
        resource: b.Name, resourceName: b.Name, type: 's3_bucket',
        gap: 'Versioning not enabled',
        severity: 'medium', control: 'CP-9 System Backup',
        recommendation: 'Enable versioning to protect against accidental deletion',
      });
    }
    if (!isPublicBlocked) {
      complianceGaps.push({
        resource: b.Name, resourceName: b.Name, type: 's3_bucket',
        gap: 'Public access block not fully configured',
        severity: 'critical', control: 'AC-3 Access Enforcement',
        recommendation: 'Enable all four public access block settings',
      });
      findings.push({
        id: `finding-s3-public-${b.Name}`, externalId: `s3-public-access-${b.Name}`,
        title: `S3 bucket "${b.Name}" may allow public access`,
        description: `Bucket ${b.Name} does not have all public access block settings enabled. This could expose data publicly.`,
        severity: 'critical', source: 'GRC Platform', category: 'Data Protection',
        status: 'open', region: REGION, affectedResource: b.Name,
        firstSeenAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), metadata: {},
      });
    }
    if (!hasLogging) {
      complianceGaps.push({
        resource: b.Name, resourceName: b.Name, type: 's3_bucket',
        gap: 'Access logging not enabled',
        severity: 'medium', control: 'AU-2 Event Logging',
        recommendation: 'Enable server access logging to track bucket requests',
      });
    }
  }
  return buckets;
});
if (s3Result) assets.push(...s3Result);

// ── Discover RDS Instances ───────────────────────────────────────
log('🗄️', 'Discovering RDS databases...');
const rdsResult = await safeCall('RDS DescribeDBInstances', async () => {
  const data = await rds.send(new DescribeDBInstancesCommand({}));
  return (data.DBInstances ?? []).map(db => {
    const isEncrypted = db.StorageEncrypted;
    const isPublic = db.PubliclyAccessible;
    const hasBackup = (db.BackupRetentionPeriod ?? 0) > 0;
    const isMultiAZ = db.MultiAZ;
    const gapCount = [!isEncrypted, isPublic, !hasBackup, !isMultiAZ].filter(Boolean).length;

    if (isPublic) {
      findings.push({
        id: `finding-rds-public-${db.DBInstanceIdentifier}`,
        externalId: `rds-publicly-accessible-${db.DBInstanceIdentifier}`,
        title: `RDS instance "${db.DBInstanceIdentifier}" is publicly accessible`,
        description: `Database instance ${db.DBInstanceIdentifier} is configured as publicly accessible, exposing it to the internet.`,
        severity: 'critical', source: 'GRC Platform', category: 'Database Security',
        status: 'open', region: REGION, affectedResource: db.DBInstanceIdentifier,
        firstSeenAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), metadata: {},
      });
      complianceGaps.push({
        resource: db.DBInstanceIdentifier, resourceName: db.DBInstanceIdentifier, type: 'rds_instance',
        gap: 'Database is publicly accessible', severity: 'critical',
        control: 'SC-7 Boundary Protection',
        recommendation: 'Disable public accessibility and access via VPC only',
      });
    }
    if (!isEncrypted) {
      complianceGaps.push({
        resource: db.DBInstanceIdentifier, resourceName: db.DBInstanceIdentifier, type: 'rds_instance',
        gap: 'Storage encryption not enabled', severity: 'high',
        control: 'SC-28 Protection of Information at Rest',
        recommendation: 'Enable storage encryption (requires recreation of the instance)',
      });
    }

    return {
      id: `rds-${db.DBInstanceIdentifier}`,
      externalId: db.DBInstanceIdentifier,
      name: db.DBInstanceIdentifier,
      type: 'rds_instance',
      typeLabel: 'RDS Database',
      region: REGION,
      metadata: {
        engine: db.Engine,
        engineVersion: db.EngineVersion,
        instanceClass: db.DBInstanceClass,
        status: db.DBInstanceStatus,
        storageEncrypted: isEncrypted,
        publiclyAccessible: isPublic,
        multiAZ: isMultiAZ,
        backupRetentionDays: db.BackupRetentionPeriod,
        storageGB: db.AllocatedStorage,
        endpoint: db.Endpoint?.Address,
        vpcId: db.DBSubnetGroup?.VpcId,
      },
      tags: {},
      complianceStatus: gapCount === 0 ? 'compliant' : gapCount <= 1 ? 'partial' : 'non_compliant',
      riskScore: Math.min(100, gapCount * 25),
      lastSeenAt: new Date().toISOString(),
    };
  });
});
if (rdsResult) assets.push(...rdsResult);

// ── Discover Lambda Functions ────────────────────────────────────
log('⚡', 'Discovering Lambda functions...');
const lambdaResult = await safeCall('Lambda ListFunctions', async () => {
  const data = await lambda.send(new ListFunctionsCommand({}));
  return (data.Functions ?? []).map(fn => ({
    id: `lambda-${fn.FunctionName}`,
    externalId: fn.FunctionArn,
    name: fn.FunctionName,
    type: 'lambda_function',
    typeLabel: 'Lambda Function',
    region: REGION,
    metadata: {
      runtime: fn.Runtime,
      memoryMB: fn.MemorySize,
      timeoutSecs: fn.Timeout,
      handler: fn.Handler,
      codeSize: fn.CodeSize,
      lastModified: fn.LastModified,
      role: fn.Role,
      vpcConfig: fn.VpcConfig?.VpcId ? { vpcId: fn.VpcConfig.VpcId } : null,
    },
    tags: {},
    complianceStatus: fn.VpcConfig?.VpcId ? 'compliant' : 'partial',
    riskScore: fn.VpcConfig?.VpcId ? 10 : 30,
    lastSeenAt: new Date().toISOString(),
  }));
});
if (lambdaResult) assets.push(...lambdaResult);

// ── Discover IAM Users ───────────────────────────────────────────
log('👥', 'Discovering IAM users...');
const iamResult = await safeCall('IAM ListUsers', async () => {
  const data = await iam.send(new ListUsersCommand({}));
  const users = [];
  for (const user of data.Users ?? []) {
    let hasMFA = false, hasConsole = false, accessKeys = [];

    try {
      const mfa = await iam.send(new ListMFADevicesCommand({ UserName: user.UserName }));
      hasMFA = (mfa.MFADevices?.length ?? 0) > 0;
    } catch {}

    try {
      await iam.send(new GetLoginProfileCommand({ UserName: user.UserName }));
      hasConsole = true;
    } catch {}

    try {
      const keys = await iam.send(new ListAccessKeysCommand({ UserName: user.UserName }));
      accessKeys = (keys.AccessKeyMetadata ?? []).map(k => ({
        id: k.AccessKeyId,
        status: k.Status,
        createdAt: k.CreateDate?.toISOString(),
      }));
    } catch {}

    const consoleNoMFA = hasConsole && !hasMFA;

    users.push({
      id: `iam-user-${user.UserName}`,
      externalId: user.Arn,
      name: user.UserName,
      type: 'iam_user',
      typeLabel: 'IAM User',
      region: 'global',
      metadata: {
        arn: user.Arn,
        createDate: user.CreateDate?.toISOString(),
        hasConsoleAccess: hasConsole,
        mfaEnabled: hasMFA,
        accessKeyCount: accessKeys.length,
        accessKeys,
        passwordLastUsed: user.PasswordLastUsed?.toISOString() ?? null,
      },
      tags: {},
      complianceStatus: consoleNoMFA ? 'non_compliant' : 'compliant',
      riskScore: consoleNoMFA ? 80 : 15,
      lastSeenAt: new Date().toISOString(),
    });

    if (consoleNoMFA) {
      findings.push({
        id: `finding-iam-nomfa-${user.UserName}`,
        externalId: `iam-no-mfa-${user.UserName}`,
        title: `IAM user "${user.UserName}" has console access without MFA`,
        description: `User ${user.UserName} can log into the AWS console but does not have MFA enabled. This is a critical security gap.`,
        severity: 'high', source: 'GRC Platform', category: 'Identity & Access',
        status: 'open', region: 'global', affectedResource: user.UserName,
        firstSeenAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), metadata: { arn: user.Arn },
      });
      complianceGaps.push({
        resource: user.UserName, resourceName: user.UserName, type: 'iam_user',
        gap: 'Console access enabled without MFA', severity: 'high',
        control: 'IA-2 Multi-Factor Authentication',
        recommendation: 'Enable virtual or hardware MFA device for this user',
      });
    }

    // Check for old access keys (> 90 days)
    for (const key of accessKeys) {
      if (key.status === 'Active' && key.createdAt) {
        const ageMs = Date.now() - new Date(key.createdAt).getTime();
        const ageDays = Math.floor(ageMs / (1000 * 60 * 60 * 24));
        if (ageDays > 90) {
          findings.push({
            id: `finding-iam-oldkey-${key.id}`,
            externalId: `iam-old-access-key-${key.id}`,
            title: `Access key ${key.id} for user "${user.UserName}" is ${ageDays} days old`,
            description: `Active access key ${key.id} has not been rotated in ${ageDays} days. Keys should be rotated every 90 days.`,
            severity: 'medium', source: 'GRC Platform', category: 'Identity & Access',
            status: 'open', region: 'global', affectedResource: user.UserName,
            firstSeenAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(),
            metadata: { keyId: key.id, ageDays },
          });
          complianceGaps.push({
            resource: user.UserName, resourceName: user.UserName, type: 'iam_user',
            gap: `Access key ${key.id} not rotated in ${ageDays} days`, severity: 'medium',
            control: 'IA-5 Authenticator Management',
            recommendation: 'Rotate access keys every 90 days',
          });
        }
      }
    }
  }
  return users;
});
if (iamResult) assets.push(...iamResult);

// ── Discover IAM Roles ───────────────────────────────────────────
log('🔑', 'Discovering IAM roles...');
const rolesResult = await safeCall('IAM ListRoles', async () => {
  const data = await iam.send(new ListRolesCommand({}));
  return (data.Roles ?? []).filter(r => !r.Path?.startsWith('/aws-service-role/')).map(role => ({
    id: `iam-role-${role.RoleName}`,
    externalId: role.Arn,
    name: role.RoleName,
    type: 'iam_role',
    typeLabel: 'IAM Role',
    region: 'global',
    metadata: {
      arn: role.Arn,
      createDate: role.CreateDate?.toISOString(),
      path: role.Path,
      maxSessionDuration: role.MaxSessionDuration,
    },
    tags: {},
    complianceStatus: 'compliant',
    riskScore: 10,
    lastSeenAt: new Date().toISOString(),
  }));
});
if (rolesResult) assets.push(...rolesResult);

// ── Discover CloudTrail ──────────────────────────────────────────
log('📝', 'Discovering CloudTrail trails...');
const trailResult = await safeCall('CloudTrail DescribeTrails', async () => {
  const data = await cloudTrail.send(new DescribeTrailsCommand({}));
  const trails = [];
  for (const trail of data.trailList ?? []) {
    let isLogging = false;
    try {
      const status = await cloudTrail.send(new GetTrailStatusCommand({ Name: trail.TrailARN }));
      isLogging = status.IsLogging ?? false;
    } catch {}

    trails.push({
      id: `trail-${trail.Name}`,
      externalId: trail.TrailARN,
      name: trail.Name,
      type: 'cloudtrail',
      typeLabel: 'CloudTrail',
      region: trail.HomeRegion ?? REGION,
      metadata: {
        isMultiRegion: trail.IsMultiRegionTrail,
        isOrganizationTrail: trail.IsOrganizationTrail,
        s3Bucket: trail.S3BucketName,
        isLogging,
        hasLogFileValidation: trail.LogFileValidationEnabled,
        kmsKeyId: trail.KmsKeyId ?? null,
      },
      tags: {},
      complianceStatus: isLogging && trail.LogFileValidationEnabled ? 'compliant' : 'non_compliant',
      riskScore: isLogging ? 10 : 90,
      lastSeenAt: new Date().toISOString(),
    });

    if (!isLogging) {
      findings.push({
        id: `finding-trail-disabled-${trail.Name}`,
        externalId: `cloudtrail-not-logging-${trail.Name}`,
        title: `CloudTrail "${trail.Name}" is not actively logging`,
        description: `Trail ${trail.Name} is configured but not actively recording API calls. This creates an audit gap.`,
        severity: 'critical', source: 'GRC Platform', category: 'Audit & Logging',
        status: 'open', region: trail.HomeRegion ?? REGION, affectedResource: trail.Name,
        firstSeenAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), metadata: {},
      });
    }
  }
  return trails;
});
if (trailResult) assets.push(...trailResult);

// ── Discover KMS Keys ────────────────────────────────────────────
log('🔐', 'Discovering KMS keys...');
const kmsResult = await safeCall('KMS ListKeys', async () => {
  const data = await kms.send(new ListKeysCommand({}));
  const keys = [];
  for (const key of data.Keys ?? []) {
    try {
      const desc = await kms.send(new DescribeKeyCommand({ KeyId: key.KeyId }));
      if (desc.KeyMetadata?.KeyManager === 'CUSTOMER') {
        keys.push({
          id: `kms-${key.KeyId}`,
          externalId: key.KeyArn,
          name: desc.KeyMetadata?.Description || key.KeyId,
          type: 'kms_key',
          typeLabel: 'KMS Key',
          region: REGION,
          metadata: {
            keyState: desc.KeyMetadata?.KeyState,
            keyUsage: desc.KeyMetadata?.KeyUsage,
            origin: desc.KeyMetadata?.Origin,
            rotationEnabled: desc.KeyMetadata?.KeyRotationStatus,
            creationDate: desc.KeyMetadata?.CreationDate?.toISOString(),
          },
          tags: {},
          complianceStatus: desc.KeyMetadata?.Enabled ? 'compliant' : 'partial',
          riskScore: 10,
          lastSeenAt: new Date().toISOString(),
        });
      }
    } catch {}
  }
  return keys;
});
if (kmsResult) assets.push(...kmsResult);

// ── Discover Load Balancers ──────────────────────────────────────
log('⚖️', 'Discovering Load Balancers...');
const elbResult = await safeCall('ELBv2 DescribeLoadBalancers', async () => {
  const data = await elbv2.send(new DescribeLoadBalancersCommand({}));
  return (data.LoadBalancers ?? []).map(lb => ({
    id: `elb-${lb.LoadBalancerName}`,
    externalId: lb.LoadBalancerArn,
    name: lb.LoadBalancerName,
    type: 'load_balancer',
    typeLabel: lb.Type === 'application' ? 'ALB' : lb.Type === 'network' ? 'NLB' : 'ELB',
    region: REGION,
    metadata: {
      type: lb.Type,
      scheme: lb.Scheme,
      state: lb.State?.Code,
      dnsName: lb.DNSName,
      vpcId: lb.VpcId,
      availabilityZones: lb.AvailabilityZones?.map(az => az.ZoneName),
      createdAt: lb.CreatedTime?.toISOString(),
    },
    tags: {},
    complianceStatus: 'compliant',
    riskScore: lb.Scheme === 'internet-facing' ? 30 : 10,
    lastSeenAt: new Date().toISOString(),
  }));
});
if (elbResult) assets.push(...elbResult);

// ── Discover DynamoDB Tables ─────────────────────────────────────
log('📊', 'Discovering DynamoDB tables...');
const dynamoResult = await safeCall('DynamoDB ListTables', async () => {
  const data = await dynamodb.send(new ListTablesCommand({}));
  return (data.TableNames ?? []).map(name => ({
    id: `dynamodb-${name}`,
    externalId: name,
    name,
    type: 'dynamodb_table',
    typeLabel: 'DynamoDB Table',
    region: REGION,
    metadata: {},
    tags: {},
    complianceStatus: 'unknown',
    riskScore: 20,
    lastSeenAt: new Date().toISOString(),
  }));
});
if (dynamoResult) assets.push(...dynamoResult);

// ── Discover SNS Topics ──────────────────────────────────────────
log('📬', 'Discovering SNS topics...');
const snsResult = await safeCall('SNS ListTopics', async () => {
  const data = await sns.send(new ListTopicsCommand({}));
  return (data.Topics ?? []).map(t => {
    const name = t.TopicArn.split(':').pop();
    return {
      id: `sns-${name}`,
      externalId: t.TopicArn,
      name,
      type: 'sns_topic',
      typeLabel: 'SNS Topic',
      region: REGION,
      metadata: { arn: t.TopicArn },
      tags: {},
      complianceStatus: 'unknown',
      riskScore: 10,
      lastSeenAt: new Date().toISOString(),
    };
  });
});
if (snsResult) assets.push(...snsResult);

// ── Discover SQS Queues ──────────────────────────────────────────
log('📨', 'Discovering SQS queues...');
const sqsResult = await safeCall('SQS ListQueues', async () => {
  const data = await sqs.send(new ListQueuesCommand({}));
  return (data.QueueUrls ?? []).map(url => {
    const name = url.split('/').pop();
    return {
      id: `sqs-${name}`,
      externalId: url,
      name,
      type: 'sqs_queue',
      typeLabel: 'SQS Queue',
      region: REGION,
      metadata: { queueUrl: url },
      tags: {},
      complianceStatus: 'unknown',
      riskScore: 10,
      lastSeenAt: new Date().toISOString(),
    };
  });
});
if (sqsResult) assets.push(...sqsResult);

// ── Discover EBS Volumes ─────────────────────────────────────────
log('💾', 'Discovering EBS volumes...');
const ebsResult = await safeCall('EC2 DescribeVolumes', async () => {
  const data = await ec2.send(new DescribeVolumesCommand({}));
  return (data.Volumes ?? []).map(v => {
    const name = v.Tags?.find(t => t.Key === 'Name')?.Value ?? v.VolumeId;
    if (!v.Encrypted) {
      complianceGaps.push({
        resource: v.VolumeId, resourceName: name, type: 'ebs_volume',
        gap: 'EBS volume not encrypted', severity: 'high',
        control: 'SC-28 Protection of Information at Rest',
        recommendation: 'Enable encryption when creating volumes or create encrypted snapshots',
      });
    }
    return {
      id: `ebs-${v.VolumeId}`,
      externalId: v.VolumeId,
      name,
      type: 'ebs_volume',
      typeLabel: 'EBS Volume',
      region: REGION,
      metadata: {
        volumeType: v.VolumeType,
        sizeGB: v.Size,
        state: v.State,
        encrypted: v.Encrypted,
        iops: v.Iops,
        attachments: v.Attachments?.map(a => ({ instanceId: a.InstanceId, device: a.Device, state: a.State })),
      },
      tags: Object.fromEntries((v.Tags ?? []).map(t => [t.Key, t.Value])),
      complianceStatus: v.Encrypted ? 'compliant' : 'non_compliant',
      riskScore: v.Encrypted ? 10 : 60,
      lastSeenAt: new Date().toISOString(),
    };
  });
});
if (ebsResult) assets.push(...ebsResult);

// ── Discover SecurityHub Findings ────────────────────────────────
log('🔍', 'Fetching SecurityHub findings...');
await safeCall('SecurityHub GetFindings', async () => {
  const data = await securityHub.send(new GetFindingsCommand({
    Filters: { RecordState: [{ Value: 'ACTIVE', Comparison: 'EQUALS' }] },
    MaxResults: 100,
  }));
  for (const f of data.Findings ?? []) {
    const severityLabel = (f.Severity?.Label ?? 'MEDIUM').toLowerCase();
    findings.push({
      id: `shub-${f.Id?.replace(/[^a-zA-Z0-9-]/g, '-')?.substring(0, 60)}`,
      externalId: f.Id,
      title: f.Title ?? 'SecurityHub Finding',
      description: f.Description,
      severity: ['critical', 'high', 'medium', 'low', 'info'].includes(severityLabel) ? severityLabel : 'medium',
      source: 'AWS SecurityHub',
      category: f.Types?.[0] ?? 'Security',
      status: 'open',
      region: f.Region ?? REGION,
      affectedResource: f.Resources?.[0]?.Id ?? 'Unknown',
      firstSeenAt: f.FirstObservedAt ?? f.CreatedAt ?? new Date().toISOString(),
      lastSeenAt: f.LastObservedAt ?? f.UpdatedAt ?? new Date().toISOString(),
      metadata: {
        generatorId: f.GeneratorId,
        productName: f.ProductFields?.['aws/securityhub/ProductName'],
        complianceStatus: f.Compliance?.Status,
        workflowStatus: f.Workflow?.Status,
      },
    });
  }
});

// ── Discover GuardDuty Findings ──────────────────────────────────
log('🕵️', 'Fetching GuardDuty findings...');
await safeCall('GuardDuty GetFindings', async () => {
  const detectors = await guardDuty.send(new ListDetectorsCommand({}));
  for (const detectorId of detectors.DetectorIds ?? []) {
    const findingIds = await guardDuty.send(new GDListFindingsCommand({
      DetectorId: detectorId,
      MaxResults: 50,
    }));
    if (findingIds.FindingIds?.length) {
      const gdFindings = await guardDuty.send(new GDGetFindingsCommand({
        DetectorId: detectorId,
        FindingIds: findingIds.FindingIds,
      }));
      for (const f of gdFindings.Findings ?? []) {
        const sev = f.Severity >= 7 ? 'critical' : f.Severity >= 4 ? 'high' : f.Severity >= 2 ? 'medium' : 'low';
        findings.push({
          id: `gd-${f.Id}`,
          externalId: f.Id,
          title: f.Title ?? f.Type ?? 'GuardDuty Finding',
          description: f.Description,
          severity: sev,
          source: 'AWS GuardDuty',
          category: f.Type?.split('/')?.[0] ?? 'Threat Detection',
          status: 'open',
          region: f.Region ?? REGION,
          affectedResource: f.Resource?.InstanceDetails?.InstanceId ?? f.Resource?.AccessKeyDetails?.UserName ?? 'Unknown',
          firstSeenAt: f.Service?.EventFirstSeen ?? new Date().toISOString(),
          lastSeenAt: f.Service?.EventLastSeen ?? new Date().toISOString(),
          metadata: {
            type: f.Type,
            count: f.Service?.Count,
            action: f.Service?.Action,
          },
        });
      }
    }
  }
});

// ── Discover AWS Config Compliance ───────────────────────────────
log('📋', 'Fetching AWS Config compliance...');
await safeCall('Config DescribeComplianceByConfigRule', async () => {
  const data = await configService.send(new DescribeComplianceByConfigRuleCommand({}));
  for (const rule of data.ComplianceByConfigRules ?? []) {
    if (rule.Compliance?.ComplianceType === 'NON_COMPLIANT') {
      complianceGaps.push({
        resource: rule.ConfigRuleName,
        resourceName: rule.ConfigRuleName,
        type: 'config_rule',
        gap: `AWS Config rule "${rule.ConfigRuleName}" has non-compliant resources`,
        severity: 'medium',
        control: 'CA-7 Continuous Monitoring',
        recommendation: `Review and remediate non-compliant resources for rule: ${rule.ConfigRuleName}`,
      });
    }
  }
});

// ── Discover CloudWatch Alarms ───────────────────────────────────
log('⏰', 'Discovering CloudWatch alarms...');
const alarmResult = await safeCall('CloudWatch DescribeAlarms', async () => {
  const data = await cloudWatch.send(new DescribeAlarmsCommand({ MaxRecords: 100 }));
  return (data.MetricAlarms ?? []).map(a => ({
    id: `alarm-${a.AlarmName}`,
    externalId: a.AlarmArn,
    name: a.AlarmName,
    type: 'cloudwatch_alarm',
    typeLabel: 'CloudWatch Alarm',
    region: REGION,
    metadata: {
      state: a.StateValue,
      namespace: a.Namespace,
      metricName: a.MetricName,
      comparisonOperator: a.ComparisonOperator,
      threshold: a.Threshold,
    },
    tags: {},
    complianceStatus: a.StateValue === 'ALARM' ? 'non_compliant' : 'compliant',
    riskScore: a.StateValue === 'ALARM' ? 50 : 5,
    lastSeenAt: new Date().toISOString(),
  }));
});
if (alarmResult) assets.push(...alarmResult);

// ── Account-Level Security Checks ────────────────────────────────
log('🏛️', 'Checking account-level security posture...');
await safeCall('IAM PasswordPolicy', async () => {
  try {
    const policy = await iam.send(new GetAccountPasswordPolicyCommand({}));
    const pp = policy.PasswordPolicy;
    if (!pp.RequireUppercaseCharacters || !pp.RequireLowercaseCharacters || !pp.RequireNumbers || !pp.RequireSymbols) {
      complianceGaps.push({
        resource: 'Account', resourceName: 'Password Policy', type: 'account',
        gap: 'Password policy does not require all character types',
        severity: 'medium', control: 'IA-5 Authenticator Management',
        recommendation: 'Enable uppercase, lowercase, numbers, and symbols requirements',
      });
    }
    if ((pp.MinimumPasswordLength ?? 0) < 14) {
      complianceGaps.push({
        resource: 'Account', resourceName: 'Password Policy', type: 'account',
        gap: `Minimum password length is ${pp.MinimumPasswordLength ?? 'not set'} (should be ≥14)`,
        severity: 'medium', control: 'IA-5 Authenticator Management',
        recommendation: 'Set minimum password length to at least 14 characters',
      });
    }
    if ((pp.MaxPasswordAge ?? 0) === 0 || (pp.MaxPasswordAge ?? 0) > 90) {
      complianceGaps.push({
        resource: 'Account', resourceName: 'Password Policy', type: 'account',
        gap: 'Password expiration not set or exceeds 90 days',
        severity: 'medium', control: 'IA-5 Authenticator Management',
        recommendation: 'Set password expiration to 90 days or less',
      });
    }
  } catch (err) {
    if (err.name === 'NoSuchEntityException') {
      complianceGaps.push({
        resource: 'Account', resourceName: 'Password Policy', type: 'account',
        gap: 'No custom password policy configured — using AWS defaults',
        severity: 'high', control: 'IA-5 Authenticator Management',
        recommendation: 'Create a strong custom password policy',
      });
    } else throw err;
  }
});

// ── Compute Stats ────────────────────────────────────────────────
stats.totalAssets = assets.length;
stats.totalFindings = findings.length;
stats.criticalFindings = findings.filter(f => f.severity === 'critical').length;
stats.highFindings = findings.filter(f => f.severity === 'high').length;
stats.mediumFindings = findings.filter(f => f.severity === 'medium').length;
stats.lowFindings = findings.filter(f => f.severity === 'low').length;
stats.compliantResources = assets.filter(a => a.complianceStatus === 'compliant').length;
stats.nonCompliantResources = assets.filter(a => a.complianceStatus === 'non_compliant').length;
stats.unknownResources = assets.filter(a => a.complianceStatus === 'unknown' || a.complianceStatus === 'partial').length;

// ── Asset breakdown by type ──────────────────────────────────────
const assetsByType = {};
for (const a of assets) {
  assetsByType[a.type] = (assetsByType[a.type] ?? 0) + 1;
}

// ── Build Output ─────────────────────────────────────────────────
const output = {
  discoveredAt: new Date().toISOString(),
  accountId: ACCOUNT_ID,
  region: REGION,
  roleArn: ROLE_ARN,
  stats,
  assetsByType,
  complianceScore: assets.length > 0
    ? Math.round((stats.compliantResources / assets.length) * 100)
    : 0,
  assets,
  findings,
  complianceGaps,
};

// ── Write Output ─────────────────────────────────────────────────
const outputDir = resolve(__dirname, '../../apps/web/src/data');
mkdirSync(outputDir, { recursive: true });
const outputPath = resolve(outputDir, 'aws-discovery.json');
writeFileSync(outputPath, JSON.stringify(output, null, 2));

log('📁', `Output written to: ${outputPath}`);
console.log('\n╔══════════════════════════════════════════════════════════════╗');
console.log('║   AWS Discovery Complete                                     ║');
console.log('╠══════════════════════════════════════════════════════════════╣');
console.log(`║  Account:           ${ACCOUNT_ID.padEnd(40)}║`);
console.log(`║  Region:            ${REGION.padEnd(40)}║`);
console.log(`║  Total Assets:      ${String(stats.totalAssets).padEnd(40)}║`);
console.log(`║  Total Findings:    ${String(stats.totalFindings).padEnd(40)}║`);
console.log(`║  Compliance Gaps:   ${String(complianceGaps.length).padEnd(40)}║`);
console.log(`║  Compliance Score:  ${(output.complianceScore + '%').padEnd(40)}║`);
console.log('╠══════════════════════════════════════════════════════════════╣');
console.log('║  Asset Breakdown:                                            ║');
for (const [type, count] of Object.entries(assetsByType).sort((a, b) => b[1] - a[1])) {
  console.log(`║    ${type.padEnd(24)} ${String(count).padStart(4)}                           ║`);
}
console.log('╠══════════════════════════════════════════════════════════════╣');
console.log(`║  Critical:  ${String(stats.criticalFindings).padEnd(6)}  High: ${String(stats.highFindings).padEnd(6)}  Medium: ${String(stats.mediumFindings).padEnd(6)}  Low: ${String(stats.lowFindings).padEnd(4)}║`);
console.log('╚══════════════════════════════════════════════════════════════╝');
