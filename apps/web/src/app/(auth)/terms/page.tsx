import Link from 'next/link';
import { Shield, ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Terms of Service' };

export default function TermsPage() {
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
            Terms of Service
          </h1>
          <p className="text-slate-500 text-sm mt-2">Last updated: March 15, 2026</p>
        </div>

        <article className="prose prose-slate prose-sm max-w-none [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-slate-900 [&_h2]:mt-10 [&_h2]:mb-4 [&_p]:text-slate-600 [&_p]:leading-relaxed [&_li]:text-slate-600 [&_strong]:text-slate-800">
          <p>
            These Terms of Service (&quot;Terms&quot;) govern your access to and use of the Secureline GRC Platform (&quot;Platform&quot;), provided by Secureline Technologies Private Limited (&quot;Company&quot;, &quot;we&quot;, &quot;us&quot;, or &quot;our&quot;). By accessing or using the Platform, you agree to be bound by these Terms.
          </p>

          <h2>1. Acceptance of Terms</h2>
          <p>
            By creating an account, accessing, or using the Platform, you acknowledge that you have read, understood, and agree to be bound by these Terms and our Privacy Policy. If you are using the Platform on behalf of an organization, you represent and warrant that you have authority to bind that organization to these Terms.
          </p>

          <h2>2. Description of Service</h2>
          <p>The Secureline GRC Platform is a cloud-based enterprise software solution that provides:</p>
          <ul>
            <li>Governance, Risk, and Compliance (GRC) management</li>
            <li>Audit workflow orchestration and evidence management</li>
            <li>Compliance framework mapping and gap analysis</li>
            <li>Risk register, assessment, and treatment planning</li>
            <li>Control testing, monitoring, and validation</li>
            <li>Third-party vendor risk management</li>
            <li>Reporting and analytics dashboards</li>
          </ul>

          <h2>3. Account Registration & Security</h2>
          <p>
            You must provide accurate, complete, and current information during registration. You are responsible for safeguarding your account credentials and for all activities that occur under your account. You must immediately notify us of any unauthorized use of your account.
          </p>
          <p>We implement enterprise-grade security measures including:</p>
          <ul>
            <li>AES-256 encryption at rest and TLS 1.3 in transit</li>
            <li>Multi-factor authentication (MFA) support</li>
            <li>Role-based access control (RBAC) with least-privilege enforcement</li>
            <li>Row-level tenant isolation in multi-tenant deployments</li>
            <li>SOC 2 Type II audited infrastructure</li>
          </ul>

          <h2>4. Acceptable Use</h2>
          <p>You agree not to:</p>
          <ul>
            <li>Use the Platform for any unlawful purpose or in violation of any applicable law</li>
            <li>Attempt to gain unauthorized access to any part of the Platform or its infrastructure</li>
            <li>Interfere with or disrupt the integrity or performance of the Platform</li>
            <li>Reverse engineer, decompile, or disassemble any part of the Platform</li>
            <li>Use the Platform to store or transmit malicious code</li>
            <li>Share account credentials or allow unauthorized third parties to access your account</li>
            <li>Resell, sublicense, or redistribute the Platform without prior written consent</li>
          </ul>

          <h2>5. Data Ownership & Processing</h2>
          <p>
            You retain all ownership rights to data you submit to the Platform (&quot;Customer Data&quot;). We process Customer Data solely to provide and improve the Platform in accordance with our Data Processing Agreement (DPA). We do not sell, share, or use Customer Data for advertising purposes.
          </p>
          <p>
            We may generate anonymized, aggregated analytics from usage patterns to improve the Platform. Such aggregated data cannot be used to identify you or your organization.
          </p>

          <h2>6. Service Level Agreement</h2>
          <p>
            We commit to 99.9% uptime for the Platform, measured on a monthly basis. Scheduled maintenance windows will be communicated at least 72 hours in advance. In the event of extended downtime exceeding our SLA commitments, eligible customers may request service credits as outlined in the applicable subscription agreement.
          </p>

          <h2>7. Subscription & Payment</h2>
          <p>
            Access to the Platform requires a paid subscription. Subscription fees are billed in advance on a monthly or annual basis as specified in your Order Form. All fees are non-refundable except as required by applicable law or as otherwise stated in your subscription agreement.
          </p>

          <h2>8. Intellectual Property</h2>
          <p>
            The Platform, including all software, algorithms, interfaces, documentation, and underlying technology, is the exclusive property of Secureline Technologies Private Limited and is protected by intellectual property laws. Your subscription grants you a limited, non-exclusive, non-transferable license to use the Platform during the subscription term.
          </p>

          <h2>9. Confidentiality</h2>
          <p>
            Both parties agree to maintain the confidentiality of all non-public information exchanged in connection with these Terms. This obligation survives termination for a period of three (3) years.
          </p>

          <h2>10. Limitation of Liability</h2>
          <p>
            To the maximum extent permitted by applicable law, the Company shall not be liable for any indirect, incidental, special, consequential, or punitive damages, including loss of profits, data, or business opportunities, arising out of or related to your use of the Platform.
          </p>
          <p>
            Our total aggregate liability for all claims arising under these Terms shall not exceed the amount paid by you to us in the twelve (12) months preceding the claim.
          </p>

          <h2>11. Indemnification</h2>
          <p>
            You agree to indemnify and hold harmless the Company from any claims, losses, or damages arising from your violation of these Terms, your use of the Platform, or your violation of any applicable law or regulation.
          </p>

          <h2>12. Termination</h2>
          <p>
            Either party may terminate the subscription upon 30 days written notice. We may suspend or terminate your access immediately if you breach these Terms. Upon termination, you may request an export of your Customer Data within 30 days, after which we will securely delete it.
          </p>

          <h2>13. Changes to Terms</h2>
          <p>
            We may update these Terms from time to time. We will notify you of material changes via email or through the Platform at least 30 days before they take effect. Continued use of the Platform after changes become effective constitutes acceptance of the updated Terms.
          </p>

          <h2>14. Governing Law</h2>
          <p>
            These Terms shall be governed by and construed in accordance with the laws of India, without regard to conflict of law principles. Any disputes arising under these Terms shall be subject to the exclusive jurisdiction of the courts in Bengaluru, Karnataka.
          </p>

          <h2>15. Contact</h2>
          <p>For questions about these Terms, contact us at:</p>
          <ul>
            <li>Email: <strong>legal@secureline.in</strong></li>
            <li>Address: Secureline Technologies Pvt. Ltd., Bengaluru, Karnataka, India</li>
          </ul>
        </article>
      </main>
    </div>
  );
}
