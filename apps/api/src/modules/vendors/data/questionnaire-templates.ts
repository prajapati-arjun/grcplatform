/**
 * Built-in questionnaire templates for vendor risk assessments.
 * Each template contains a set of questions organized by domain,
 * with weights for scoring and expected response types.
 */

export enum QuestionResponseType {
  YES_NO = 'YES_NO',
  YES_NO_NA = 'YES_NO_NA',
  RATING_1_5 = 'RATING_1_5',
  TEXT = 'TEXT',
  MULTIPLE_CHOICE = 'MULTIPLE_CHOICE',
}

export enum QuestionDomain {
  ACCESS_CONTROL = 'ACCESS_CONTROL',
  ASSET_MANAGEMENT = 'ASSET_MANAGEMENT',
  BUSINESS_CONTINUITY = 'BUSINESS_CONTINUITY',
  COMPLIANCE = 'COMPLIANCE',
  DATA_PRIVACY = 'DATA_PRIVACY',
  ENCRYPTION = 'ENCRYPTION',
  INCIDENT_MANAGEMENT = 'INCIDENT_MANAGEMENT',
  NETWORK_SECURITY = 'NETWORK_SECURITY',
  APPLICATION_SECURITY = 'APPLICATION_SECURITY',
  AUDIT = 'AUDIT',
  CHANGE_MANAGEMENT = 'CHANGE_MANAGEMENT',
  DATA_SECURITY = 'DATA_SECURITY',
  GOVERNANCE = 'GOVERNANCE',
  IDENTITY = 'IDENTITY',
  INFRASTRUCTURE = 'INFRASTRUCTURE',
  LOGGING = 'LOGGING',
  MOBILE = 'MOBILE',
  OPERATIONS = 'OPERATIONS',
  RISK_MANAGEMENT = 'RISK_MANAGEMENT',
  SUPPLY_CHAIN = 'SUPPLY_CHAIN',
  THREAT_MANAGEMENT = 'THREAT_MANAGEMENT',
  VULNERABILITY_MANAGEMENT = 'VULNERABILITY_MANAGEMENT',
}

export interface TemplateQuestion {
  code: string;
  domain: QuestionDomain;
  question: string;
  responseType: QuestionResponseType;
  weight: number;
  guidance?: string;
}

export interface QuestionnaireTemplate {
  name: string;
  description: string;
  version: string;
  questions: TemplateQuestion[];
}

export const SIG_LITE_TEMPLATE: QuestionnaireTemplate = {
  name: 'SIG Lite',
  description:
    'Standardized Information Gathering (SIG) Lite questionnaire for third-party risk assessment. A streamlined version covering essential security domains.',
  version: '1.0',
  questions: [
    // Access Control
    {
      code: 'SIG-AC-01',
      domain: QuestionDomain.ACCESS_CONTROL,
      question: 'Do you enforce multi-factor authentication (MFA) for all user accounts?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
      guidance: 'MFA should be enforced for all interactive accounts, including admin and privileged accounts.',
    },
    {
      code: 'SIG-AC-02',
      domain: QuestionDomain.ACCESS_CONTROL,
      question: 'Do you have a formal access provisioning and de-provisioning process?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'SIG-AC-03',
      domain: QuestionDomain.ACCESS_CONTROL,
      question: 'Do you perform periodic access reviews (at least quarterly)?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'SIG-AC-04',
      domain: QuestionDomain.ACCESS_CONTROL,
      question: 'Is the principle of least privilege enforced across systems?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    // Asset Management
    {
      code: 'SIG-AM-01',
      domain: QuestionDomain.ASSET_MANAGEMENT,
      question: 'Do you maintain an up-to-date inventory of all IT assets?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'SIG-AM-02',
      domain: QuestionDomain.ASSET_MANAGEMENT,
      question: 'Are all assets classified according to data sensitivity?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    // Business Continuity
    {
      code: 'SIG-BC-01',
      domain: QuestionDomain.BUSINESS_CONTINUITY,
      question: 'Do you have a documented Business Continuity Plan (BCP)?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'SIG-BC-02',
      domain: QuestionDomain.BUSINESS_CONTINUITY,
      question: 'Is the BCP tested at least annually?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'SIG-BC-03',
      domain: QuestionDomain.BUSINESS_CONTINUITY,
      question: 'Do you have a documented Disaster Recovery Plan with defined RTO and RPO?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    // Compliance
    {
      code: 'SIG-CO-01',
      domain: QuestionDomain.COMPLIANCE,
      question: 'Do you hold any current security certifications (SOC 2, ISO 27001, etc.)?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'SIG-CO-02',
      domain: QuestionDomain.COMPLIANCE,
      question: 'Do you conduct annual compliance audits by an independent third party?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'SIG-CO-03',
      domain: QuestionDomain.COMPLIANCE,
      question: 'Do you have a formal regulatory compliance monitoring program?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    // Data Privacy
    {
      code: 'SIG-DP-01',
      domain: QuestionDomain.DATA_PRIVACY,
      question: 'Do you have a documented data privacy policy aligned with GDPR/CCPA?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'SIG-DP-02',
      domain: QuestionDomain.DATA_PRIVACY,
      question: 'Do you conduct Data Protection Impact Assessments (DPIAs) for high-risk processing?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'SIG-DP-03',
      domain: QuestionDomain.DATA_PRIVACY,
      question: 'Do you have processes for handling data subject access requests (DSARs)?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'SIG-DP-04',
      domain: QuestionDomain.DATA_PRIVACY,
      question: 'Is personal data retained only for the minimum period necessary?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    // Encryption
    {
      code: 'SIG-EN-01',
      domain: QuestionDomain.ENCRYPTION,
      question: 'Is data encrypted at rest using AES-256 or equivalent?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'SIG-EN-02',
      domain: QuestionDomain.ENCRYPTION,
      question: 'Is data encrypted in transit using TLS 1.2 or higher?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'SIG-EN-03',
      domain: QuestionDomain.ENCRYPTION,
      question: 'Do you have a formal cryptographic key management process?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    // Incident Management
    {
      code: 'SIG-IM-01',
      domain: QuestionDomain.INCIDENT_MANAGEMENT,
      question: 'Do you have a documented incident response plan?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'SIG-IM-02',
      domain: QuestionDomain.INCIDENT_MANAGEMENT,
      question: 'Do you commit to notifying customers of security breaches within 72 hours?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'SIG-IM-03',
      domain: QuestionDomain.INCIDENT_MANAGEMENT,
      question: 'Do you conduct post-incident reviews and root cause analysis?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    // Network Security
    {
      code: 'SIG-NS-01',
      domain: QuestionDomain.NETWORK_SECURITY,
      question: 'Do you use firewalls and intrusion detection/prevention systems?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'SIG-NS-02',
      domain: QuestionDomain.NETWORK_SECURITY,
      question: 'Are production networks segmented from corporate and development networks?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'SIG-NS-03',
      domain: QuestionDomain.NETWORK_SECURITY,
      question: 'Do you perform regular penetration testing (at least annually)?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'SIG-NS-04',
      domain: QuestionDomain.NETWORK_SECURITY,
      question: 'Do you have a vulnerability management program with defined SLAs for remediation?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    // Risk Management
    {
      code: 'SIG-RM-01',
      domain: QuestionDomain.RISK_MANAGEMENT,
      question: 'Do you have a formal information security risk management program?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'SIG-RM-02',
      domain: QuestionDomain.RISK_MANAGEMENT,
      question: 'Are risk assessments conducted at least annually?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'SIG-RM-03',
      domain: QuestionDomain.RISK_MANAGEMENT,
      question: 'Do you maintain a risk register with assigned owners and remediation plans?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'SIG-RM-04',
      domain: QuestionDomain.RISK_MANAGEMENT,
      question: 'Do you carry cyber insurance?',
      responseType: QuestionResponseType.YES_NO,
      weight: 1,
    },
  ],
};

export const CAIQ_V4_TEMPLATE: QuestionnaireTemplate = {
  name: 'CAIQ v4',
  description:
    'Cloud Security Alliance Consensus Assessments Initiative Questionnaire v4. Evaluates cloud service provider security controls.',
  version: '4.0',
  questions: [
    // Application Security
    {
      code: 'CAIQ-AIS-01',
      domain: QuestionDomain.APPLICATION_SECURITY,
      question: 'Do you use a secure software development lifecycle (SSDLC) methodology?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'CAIQ-AIS-02',
      domain: QuestionDomain.APPLICATION_SECURITY,
      question: 'Are application security testing (SAST/DAST) tools integrated into the CI/CD pipeline?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    // Audit
    {
      code: 'CAIQ-AUD-01',
      domain: QuestionDomain.AUDIT,
      question: 'Do you undergo independent security audits at least annually?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'CAIQ-AUD-02',
      domain: QuestionDomain.AUDIT,
      question: 'Are audit findings tracked through formal remediation processes?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    // Business Continuity
    {
      code: 'CAIQ-BCR-01',
      domain: QuestionDomain.BUSINESS_CONTINUITY,
      question: 'Do you have business continuity plans for critical cloud services?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    // Change Management
    {
      code: 'CAIQ-CCC-01',
      domain: QuestionDomain.CHANGE_MANAGEMENT,
      question: 'Do you have a formal change management process for production systems?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'CAIQ-CCC-02',
      domain: QuestionDomain.CHANGE_MANAGEMENT,
      question: 'Are all changes to production environments logged and auditable?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    // Data Security
    {
      code: 'CAIQ-DSP-01',
      domain: QuestionDomain.DATA_SECURITY,
      question: 'Do you classify data according to sensitivity and regulatory requirements?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'CAIQ-DSP-02',
      domain: QuestionDomain.DATA_SECURITY,
      question: 'Do you provide data isolation between tenants in multi-tenant environments?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    // Encryption
    {
      code: 'CAIQ-EKM-01',
      domain: QuestionDomain.ENCRYPTION,
      question: 'Do you support customer-managed encryption keys (CMEK/BYOK)?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'CAIQ-EKM-02',
      domain: QuestionDomain.ENCRYPTION,
      question: 'Are encryption keys rotated according to a defined schedule?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    // Governance
    {
      code: 'CAIQ-GRC-01',
      domain: QuestionDomain.GOVERNANCE,
      question: 'Do you have a dedicated Chief Information Security Officer (CISO) or equivalent?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'CAIQ-GRC-02',
      domain: QuestionDomain.GOVERNANCE,
      question: 'Is there a formal information security governance framework in place?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    // Identity
    {
      code: 'CAIQ-IAM-01',
      domain: QuestionDomain.IDENTITY,
      question: 'Do you support federated identity and SSO (SAML/OIDC) for customer access?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'CAIQ-IAM-02',
      domain: QuestionDomain.IDENTITY,
      question: 'Do you enforce role-based access control (RBAC) with separation of duties?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    // Infrastructure
    {
      code: 'CAIQ-IVS-01',
      domain: QuestionDomain.INFRASTRUCTURE,
      question: 'Are infrastructure configurations managed using Infrastructure as Code (IaC)?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    {
      code: 'CAIQ-IVS-02',
      domain: QuestionDomain.INFRASTRUCTURE,
      question: 'Do you perform regular vulnerability scanning of cloud infrastructure?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    // Logging
    {
      code: 'CAIQ-LOG-01',
      domain: QuestionDomain.LOGGING,
      question: 'Do you provide comprehensive audit logging for customer environments?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    {
      code: 'CAIQ-LOG-02',
      domain: QuestionDomain.LOGGING,
      question: 'Are logs retained for a minimum of 12 months?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    // Mobile
    {
      code: 'CAIQ-MOB-01',
      domain: QuestionDomain.MOBILE,
      question: 'Do you have policies for secure mobile device management (MDM)?',
      responseType: QuestionResponseType.YES_NO,
      weight: 1,
    },
    // Operations
    {
      code: 'CAIQ-OPS-01',
      domain: QuestionDomain.OPERATIONS,
      question: 'Do you have documented operational procedures and runbooks?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    // Risk
    {
      code: 'CAIQ-RSK-01',
      domain: QuestionDomain.RISK_MANAGEMENT,
      question: 'Do you perform risk assessments that include cloud-specific threat scenarios?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    // Supply Chain
    {
      code: 'CAIQ-STA-01',
      domain: QuestionDomain.SUPPLY_CHAIN,
      question: 'Do you assess the security posture of your own third-party suppliers?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
    // Threat Management
    {
      code: 'CAIQ-TVM-01',
      domain: QuestionDomain.THREAT_MANAGEMENT,
      question: 'Do you have a dedicated security operations center (SOC) or managed detection and response (MDR)?',
      responseType: QuestionResponseType.YES_NO,
      weight: 3,
    },
    // Vulnerability Management
    {
      code: 'CAIQ-VUL-01',
      domain: QuestionDomain.VULNERABILITY_MANAGEMENT,
      question: 'Do you have a vulnerability disclosure program or bug bounty?',
      responseType: QuestionResponseType.YES_NO,
      weight: 2,
    },
  ],
};

export const QUESTIONNAIRE_TEMPLATES: Record<string, QuestionnaireTemplate> = {
  'SIG Lite': SIG_LITE_TEMPLATE,
  'CAIQ v4': CAIQ_V4_TEMPLATE,
};

export function getTemplate(templateName: string): QuestionnaireTemplate | undefined {
  return QUESTIONNAIRE_TEMPLATES[templateName];
}

export function getAvailableTemplates(): string[] {
  return Object.keys(QUESTIONNAIRE_TEMPLATES);
}
