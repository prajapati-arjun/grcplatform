import Link from 'next/link';
import { Shield, ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Privacy Policy' };

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      {/* Header */}
      <header className="border-b border-slate-100 sticky top-0 bg-[#0a0a0a]/90 backdrop-blur-md z-10">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/login" className="flex items-center gap-2 text-slate-500 hover:text-slate-800 text-sm font-medium transition-colors">
            <ArrowLeft className="w-4 h-4" />
            Back to Sign In
          </Link>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#28cc00] to-[#28cc00] flex items-center justify-center">
              <Shield className="w-4 h-4 text-white" />
            </div>
            <span className="text-sm font-semibold text-slate-900">Secureline</span>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-3xl mx-auto px-6 py-12">
        <div className="mb-10">
          <p className="text-[#28cc00] text-xs font-bold uppercase tracking-widest mb-3">Legal</p>
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight" style={{ fontFamily: 'var(--font-heading)' }}>
            Privacy Policy
          </h1>
          <p className="text-slate-500 text-sm mt-2">Last updated: March 15, 2026</p>
        </div>

        <article className="prose prose-slate prose-sm max-w-none [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-slate-900 [&_h2]:mt-10 [&_h2]:mb-4 [&_p]:text-slate-600 [&_p]:leading-relaxed [&_li]:text-slate-600 [&_strong]:text-slate-800">
          <p>
            Secureline Technologies Private Limited (&quot;Secureline&quot;, &quot;we&quot;, &quot;us&quot;, or &quot;our&quot;) is committed to protecting your privacy. This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you use the Secureline GRC Platform.
          </p>

          <h2>1. Information We Collect</h2>

          <p><strong>Account Information:</strong> When you register, we collect your name, email address, organization name, role, and authentication credentials.</p>

          <p><strong>Usage Data:</strong> We automatically collect information about how you interact with the Platform, including pages visited, features used, timestamps, browser type, IP address, and device information.</p>

          <p><strong>Customer Data:</strong> Data you upload, create, or manage within the Platform, including risk assessments, control documentation, audit evidence, compliance records, vendor information, and policy documents.</p>

          <p><strong>Cloud Evidence Data:</strong> When you connect cloud accounts (AWS, Azure, GCP, OCI, Oracle DB) for automated compliance evidence collection, we collect configuration snapshots, audit logs, and related metadata necessary to produce that evidence.</p>

          <p><strong>Integration Data:</strong> When you connect third-party services (Jira, Slack, SSO providers), we collect only the data necessary to maintain the integration.</p>

          <h2>2. How We Use Your Information</h2>
          <p>We use collected information to:</p>
          <ul>
            <li>Provide, maintain, and improve the Platform and its features</li>
            <li>Authenticate users and enforce access controls</li>
            <li>Process and manage your GRC workflows, compliance programs, and security assessments</li>
            <li>Generate compliance reports, risk analytics, and security posture dashboards</li>
            <li>Send service notifications, security alerts, and product updates</li>
            <li>Detect, prevent, and respond to security threats and fraud</li>
            <li>Comply with legal obligations and regulatory requirements</li>
            <li>Generate anonymized, aggregated analytics to improve the Platform</li>
          </ul>

          <h2>3. Data Storage & Security</h2>
          <p>We implement industry-leading security measures to protect your data:</p>
          <ul>
            <li><strong>Encryption:</strong> AES-256 encryption at rest, TLS 1.3 for all data in transit</li>
            <li><strong>Tenant Isolation:</strong> Row-level security with dedicated encryption keys per tenant</li>
            <li><strong>Access Controls:</strong> Role-based access control (RBAC) with audit logging</li>
            <li><strong>Infrastructure:</strong> SOC 2 Type II certified cloud infrastructure</li>
            <li><strong>Monitoring:</strong> 24/7 security monitoring, intrusion detection, and anomaly alerting</li>
            <li><strong>Backup:</strong> Automated encrypted backups with point-in-time recovery (RPO &lt; 1hr)</li>
            <li><strong>Penetration Testing:</strong> Regular third-party security assessments</li>
          </ul>

          <h2>4. Data Sharing & Disclosure</h2>
          <p>We do <strong>not</strong> sell, rent, or trade your personal information. We may share data only in the following circumstances:</p>
          <ul>
            <li><strong>Service Providers:</strong> With trusted infrastructure and service providers who assist in operating the Platform, subject to strict data processing agreements</li>
            <li><strong>Legal Requirements:</strong> When required by law, court order, or regulatory authority</li>
            <li><strong>Business Transfers:</strong> In connection with a merger, acquisition, or sale of assets, with advance notice to affected users</li>
            <li><strong>With Your Consent:</strong> When you explicitly authorize sharing with specific third parties</li>
          </ul>

          <h2>5. Data Retention</h2>
          <p>
            We retain your data for the duration of your subscription plus a 30-day grace period. After account termination, you may request a full data export within 30 days. After the grace period, all Customer Data is permanently and securely deleted from our systems and backups.
          </p>
          <p>
            Usage logs and audit trails may be retained for up to 365 days (configurable per workspace) for compliance and security purposes.
          </p>

          <h2>6. Your Rights</h2>
          <p>Depending on your jurisdiction, you may have the following rights:</p>
          <ul>
            <li><strong>Access:</strong> Request a copy of the personal data we hold about you</li>
            <li><strong>Correction:</strong> Request correction of inaccurate or incomplete data</li>
            <li><strong>Deletion:</strong> Request deletion of your personal data (subject to legal retention requirements)</li>
            <li><strong>Portability:</strong> Request your data in a structured, machine-readable format</li>
            <li><strong>Restriction:</strong> Request restriction of processing in certain circumstances</li>
            <li><strong>Objection:</strong> Object to processing based on legitimate interests</li>
            <li><strong>Withdrawal:</strong> Withdraw consent where processing is based on consent</li>
          </ul>
          <p>To exercise any of these rights, contact us at <strong>privacy@secureline.in</strong>.</p>

          <h2>7. International Data Transfers</h2>
          <p>
            Your data may be processed in regions outside your country of residence. When we transfer data internationally, we ensure appropriate safeguards are in place, including Standard Contractual Clauses (SCCs) approved by relevant data protection authorities.
          </p>

          <h2>8. Cookies & Tracking</h2>
          <p>We use essential cookies to:</p>
          <ul>
            <li>Maintain your authenticated session</li>
            <li>Remember your preferences (theme, sidebar state, language)</li>
            <li>Ensure platform security and prevent fraud</li>
          </ul>
          <p>
            We do <strong>not</strong> use third-party advertising cookies or tracking pixels. Analytics cookies, if enabled, collect only aggregated, anonymized usage data.
          </p>

          <h2>9. Compliance Frameworks</h2>
          <p>Our privacy practices are aligned with:</p>
          <ul>
            <li><strong>GDPR</strong> (General Data Protection Regulation) — EU/EEA residents</li>
            <li><strong>DPDP Act 2023</strong> (Digital Personal Data Protection Act) — India</li>
            <li><strong>CCPA</strong> (California Consumer Privacy Act) — California residents</li>
            <li><strong>HIPAA</strong> — When processing protected health information under a BAA</li>
            <li><strong>SOC 2 Type II</strong> — Independently audited security controls</li>
            <li><strong>ISO 27001</strong> — Information security management system</li>
          </ul>

          <h2>10. Children&apos;s Privacy</h2>
          <p>
            The Platform is intended for business use and is not directed at individuals under the age of 18. We do not knowingly collect personal information from children.
          </p>

          <h2>11. Changes to This Policy</h2>
          <p>
            We may update this Privacy Policy from time to time. We will notify you of material changes via email or through the Platform at least 30 days before they take effect. The &quot;Last updated&quot; date at the top of this page indicates when this policy was last revised.
          </p>

          <h2>12. Data Protection Officer</h2>
          <p>For privacy-related inquiries, complaints, or to exercise your data rights:</p>
          <ul>
            <li>Email: <strong>privacy@secureline.in</strong></li>
            <li>DPO: <strong>dpo@secureline.in</strong></li>
            <li>Address: Secureline Technologies Pvt. Ltd., Bengaluru, Karnataka, India</li>
          </ul>
        </article>
      </main>
    </div>
  );
}
