// Backend canonical statuses (9 lifecycle states) + frontend-only "Not Uploaded"
export type PolicyStatus =
  | 'Draft'
  | 'Under Review'
  | 'Pending Approval'
  | 'Approved'
  | 'Published'
  | 'Active'
  | 'Archived'
  | 'Expired'
  | 'Retired'
  | 'Needs Review'     // legacy mock alias — maps to "Under Review" in the UI
  | 'Not Uploaded';    // frontend-only: policy exists in mock set but has no document

export type EffortEstimate = 'Low' | 'Medium' | 'High' | 'N/A';

export type PolicyRecurrence = 'Annually' | 'Semi-Annually' | 'Quarterly' | 'Monthly';

export interface PolicyRow {
  id: string;
  name: string;
  status: PolicyStatus;
  gapsDetected: number | null;
  effortEstimate: EffortEstimate;
  assignee: string | null;
  department: string;
  frameworks: string[];
  addedOn: string;
  // Extended metadata (populated from API, absent on mock rows)
  description?: string;
  effectiveDate?: string | null;
  expiryDate?: string | null;
  reviewDate?: string | null;
  recurrence?: string;
  version?: number;
  tags?: string[];
}

export const ALL_POLICIES: PolicyRow[] = [
  { id: '1',  name: 'Cookie Policy',                                                                    status: 'Published',    gapsDetected: null, effortEstimate: 'Low',    assignee: 'Alexandra Chen',    department: 'GOV',   frameworks: ['GDPR'],                         addedOn: 'Feb 12, 2025' },
  { id: '2',  name: 'Data and Record Retention and Deletion Policy',                                    status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Alexandra Chen',    department: 'GOV',   frameworks: ['GDPR', 'ISO 27001'],            addedOn: 'Feb 12, 2025' },
  { id: '3',  name: 'ROPA (Record of Processing Activities) Guidance Note',                             status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Sarah Thompson',    department: 'GOV',   frameworks: ['GDPR'],                         addedOn: 'Feb 12, 2025' },
  { id: '4',  name: 'Threat Intelligence Policy',                                                       status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Marcus Williams',   department: 'IT',    frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 12, 2025' },
  { id: '5',  name: 'Physical Security Policy',                                                         status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Priya Patel',       department: 'ADMIN', frameworks: ['ISO 27001', 'SOC 2'],           addedOn: 'Feb 12, 2025' },
  { id: '6',  name: 'Information Security (IS) Policy',                                                 status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Alexandra Chen',    department: 'GOV',   frameworks: ['ISO 27001', 'SOC 2'],           addedOn: 'Feb 12, 2025' },
  { id: '7',  name: 'Secure Development and Maintenance Policy',                                        status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Priya Patel',       department: 'IT',    frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 12, 2025' },
  { id: '8',  name: 'Internal Audit, Continual Improvement And Non-Conformity and Corrective Action Policy', status: 'Published', gapsDetected: null, effortEstimate: 'Medium', assignee: 'Marcus Williams',  department: 'GOV',   frameworks: ['ISO 27001'],                    addedOn: 'Feb 12, 2025' },
  { id: '9',  name: 'Anonymization and Pseudonymization Policy',                                        status: 'Needs Review', gapsDetected: null, effortEstimate: 'Medium', assignee: 'Sarah Thompson',    department: 'GOV',   frameworks: ['GDPR'],                         addedOn: 'Feb 12, 2025' },
  { id: '10', name: 'Asset Management and Media Handling Procedure',                                    status: 'Published',    gapsDetected: null, effortEstimate: 'Low',    assignee: 'Priya Patel',       department: 'IT',    frameworks: ['ISO 27001', 'SOC 2'],           addedOn: 'Feb 12, 2025' },
  { id: '11', name: 'Access Control Policy',                                                            status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Alexandra Chen',    department: 'IT',    frameworks: ['SOC 2', 'ISO 27001', 'HIPAA'], addedOn: 'Feb 12, 2025' },
  { id: '12', name: 'Business Continuity Policy',                                                       status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Alexandra Chen',    department: 'GOV',   frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 12, 2025' },
  { id: '13', name: 'Change Management Policy',                                                         status: 'Needs Review', gapsDetected: null, effortEstimate: 'Low',    assignee: 'Priya Patel',       department: 'IT',    frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 12, 2025' },
  { id: '14', name: 'Cryptography and Encryption Policy',                                               status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Marcus Williams',   department: 'IT',    frameworks: ['ISO 27001', 'PCI DSS'],         addedOn: 'Feb 12, 2025' },
  { id: '15', name: 'Data Classification Policy',                                                       status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Alexandra Chen',    department: 'GOV',   frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 12, 2025' },
  { id: '16', name: 'Data Privacy Policy',                                                              status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Sarah Thompson',    department: 'LEGAL', frameworks: ['GDPR', 'HIPAA'],                addedOn: 'Feb 13, 2025' },
  { id: '17', name: 'Disaster Recovery Policy',                                                         status: 'Published',    gapsDetected: null, effortEstimate: 'High',   assignee: 'Priya Patel',       department: 'IT',    frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 13, 2025' },
  { id: '18', name: 'Email and Communication Policy',                                                   status: 'Needs Review', gapsDetected: null, effortEstimate: 'Low',    assignee: 'James O\'Brien',    department: 'HR',    frameworks: ['ISO 27001'],                    addedOn: 'Feb 13, 2025' },
  { id: '19', name: 'Endpoint Security Policy',                                                         status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Marcus Williams',   department: 'IT',    frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 13, 2025' },
  { id: '20', name: 'Human Resources Security Policy',                                                  status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'James O\'Brien',    department: 'HR',    frameworks: ['ISO 27001', 'HIPAA'],           addedOn: 'Feb 13, 2025' },
  { id: '21', name: 'Incident Response Policy',                                                         status: 'Published',    gapsDetected: null, effortEstimate: 'High',   assignee: 'Alexandra Chen',    department: 'IT',    frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 14, 2025' },
  { id: '22', name: 'Information Security Risk Management Policy',                                      status: 'Published',    gapsDetected: null, effortEstimate: 'High',   assignee: 'Alexandra Chen',    department: 'GOV',   frameworks: ['ISO 27001', 'SOC 2'],           addedOn: 'Feb 14, 2025' },
  { id: '23', name: 'Mobile Device Policy',                                                             status: 'Needs Review', gapsDetected: null, effortEstimate: 'Low',    assignee: 'Priya Patel',       department: 'IT',    frameworks: ['ISO 27001', 'SOC 2'],           addedOn: 'Feb 14, 2025' },
  { id: '24', name: 'Network Security Policy',                                                          status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Marcus Williams',   department: 'IT',    frameworks: ['SOC 2', 'PCI DSS', 'ISO 27001'], addedOn: 'Feb 14, 2025' },
  { id: '25', name: 'Password and Authentication Policy',                                               status: 'Published',    gapsDetected: null, effortEstimate: 'Low',    assignee: null,                department: 'IT',    frameworks: ['SOC 2', 'ISO 27001', 'PCI DSS'], addedOn: 'Feb 14, 2025' },
  { id: '26', name: 'Patch Management Policy',                                                          status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Priya Patel',       department: 'IT',    frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 15, 2025' },
  { id: '27', name: 'POSH Policy',                                                                      status: 'Needs Review', gapsDetected: null, effortEstimate: 'Medium', assignee: 'James O\'Brien',    department: 'HR',    frameworks: ['ISO 27001'],                    addedOn: 'Feb 15, 2025' },
  { id: '28', name: 'Remote Work Policy',                                                               status: 'Published',    gapsDetected: null, effortEstimate: 'Low',    assignee: 'James O\'Brien',    department: 'HR',    frameworks: ['ISO 27001', 'SOC 2'],           addedOn: 'Feb 15, 2025' },
  { id: '29', name: 'Risk Assessment and Treatment Policy',                                             status: 'Published',    gapsDetected: null, effortEstimate: 'High',   assignee: 'Alexandra Chen',    department: 'GOV',   frameworks: ['ISO 27001', 'SOC 2'],           addedOn: 'Feb 15, 2025' },
  { id: '30', name: 'Social Media Policy',                                                              status: 'Needs Review', gapsDetected: null, effortEstimate: 'Low',    assignee: 'Sarah Thompson',    department: 'HR',    frameworks: ['ISO 27001'],                    addedOn: 'Feb 15, 2025' },
  { id: '31', name: 'Software Development Life Cycle Policy',                                           status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Priya Patel',       department: 'IT',    frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 16, 2025' },
  { id: '32', name: 'Supplier and Third-Party Security Policy',                                         status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Sarah Thompson',    department: 'LEGAL', frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 16, 2025' },
  { id: '33', name: 'System Acquisition Policy',                                                        status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: null,                department: 'IT',    frameworks: ['ISO 27001'],                    addedOn: 'Feb 16, 2025' },
  { id: '34', name: 'Vulnerability Management Policy',                                                  status: 'Published',    gapsDetected: null, effortEstimate: 'High',   assignee: 'Marcus Williams',   department: 'IT',    frameworks: ['SOC 2', 'ISO 27001', 'PCI DSS'], addedOn: 'Feb 16, 2025' },
  { id: '35', name: 'Whistleblower Policy',                                                             status: 'Needs Review', gapsDetected: null, effortEstimate: 'Low',    assignee: 'James O\'Brien',    department: 'HR',    frameworks: ['ISO 27001'],                    addedOn: 'Feb 17, 2025' },
  { id: '36', name: 'Acceptable Use Policy',                                                            status: 'Published',    gapsDetected: null, effortEstimate: 'Low',    assignee: 'Alexandra Chen',    department: 'IT',    frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 17, 2025' },
  { id: '37', name: 'Anti-Bribery and Corruption Policy',                                               status: 'Published',    gapsDetected: null, effortEstimate: 'Low',    assignee: 'Sarah Thompson',    department: 'LEGAL', frameworks: ['ISO 27001'],                    addedOn: 'Feb 17, 2025' },
  { id: '38', name: 'Backup and Recovery Policy',                                                       status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Marcus Williams',   department: 'IT',    frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 17, 2025' },
  { id: '39', name: 'Clean Desk and Screen Policy',                                                     status: 'Needs Review', gapsDetected: null, effortEstimate: 'Low',    assignee: null,                department: 'ADMIN', frameworks: ['ISO 27001'],                    addedOn: 'Feb 18, 2025' },
  { id: '40', name: 'Cloud Security Policy',                                                            status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Priya Patel',       department: 'IT',    frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 18, 2025' },
  { id: '41', name: 'Code of Conduct',                                                                  status: 'Published',    gapsDetected: null, effortEstimate: 'Low',    assignee: 'James O\'Brien',    department: 'HR',    frameworks: ['ISO 27001'],                    addedOn: 'Feb 18, 2025' },
  { id: '42', name: 'Configuration Management Policy',                                                  status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Marcus Williams',   department: 'IT',    frameworks: ['SOC 2', 'ISO 27001'],           addedOn: 'Feb 18, 2025' },
  { id: '43', name: 'Conflict of Interest Policy',                                                      status: 'Needs Review', gapsDetected: null, effortEstimate: 'Low',    assignee: 'Sarah Thompson',    department: 'LEGAL', frameworks: ['ISO 27001'],                    addedOn: 'Feb 19, 2025' },
  { id: '44', name: 'Container Security Policy',                                                        status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Priya Patel',       department: 'IT',    frameworks: ['SOC 2'],                        addedOn: 'Feb 19, 2025' },
  { id: '45', name: 'Customer Data Protection Policy',                                                  status: 'Published',    gapsDetected: null, effortEstimate: 'High',   assignee: 'Sarah Thompson',    department: 'LEGAL', frameworks: ['GDPR', 'HIPAA'],                addedOn: 'Feb 19, 2025' },
  { id: '46', name: 'Data Breach Response Policy',                                                      status: 'Published',    gapsDetected: null, effortEstimate: 'High',   assignee: 'Alexandra Chen',    department: 'LEGAL', frameworks: ['GDPR', 'HIPAA', 'SOC 2'],      addedOn: 'Feb 19, 2025' },
  { id: '47', name: 'Data Transfer Policy',                                                             status: 'Needs Review', gapsDetected: null, effortEstimate: 'Medium', assignee: 'Sarah Thompson',    department: 'GOV',   frameworks: ['GDPR'],                         addedOn: 'Feb 20, 2025' },
  { id: '48', name: 'DNS Security Policy',                                                              status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: 'Marcus Williams',   department: 'IT',    frameworks: ['PCI DSS', 'ISO 27001'],         addedOn: 'Feb 20, 2025' },
  { id: '49', name: 'E-Commerce Security Policy',                                                       status: 'Published',    gapsDetected: null, effortEstimate: 'Medium', assignee: null,                department: 'IT',    frameworks: ['PCI DSS'],                      addedOn: 'Feb 20, 2025' },
  { id: '50', name: 'Employee Termination Policy',                                                      status: 'Published',    gapsDetected: null, effortEstimate: 'Low',    assignee: 'James O\'Brien',    department: 'HR',    frameworks: ['ISO 27001', 'HIPAA'],           addedOn: 'Feb 20, 2025' },
  { id: '51', name: 'Firewall Policy',                                                                  status: 'Needs Review', gapsDetected: null, effortEstimate: 'Medium', assignee: 'Marcus Williams',   department: 'IT',    frameworks: ['PCI DSS', 'SOC 2'],             addedOn: 'Feb 21, 2025' },
  { id: '52', name: 'GDPR Compliance Policy',                                                           status: 'Published',    gapsDetected: null, effortEstimate: 'High',   assignee: 'Sarah Thompson',    department: 'LEGAL', frameworks: ['GDPR'],                         addedOn: 'Feb 21, 2025' },
];
