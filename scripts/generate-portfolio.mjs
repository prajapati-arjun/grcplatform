import { createRequire } from "module";
const require = createRequire(import.meta.url);
const PptxGenJS = require("/opt/homebrew/lib/node_modules/pptxgenjs");

const pptx = new PptxGenJS();

// ── Brand Tokens ──────────────────────────────────────────
const C = {
  navy:    "0F172A",
  darkNav: "1E293B",
  blue:    "3B82F6",
  cyan:    "06B6D4",
  green:   "10B981",
  amber:   "F59E0B",
  red:     "EF4444",
  purple:  "8B5CF6",
  white:   "FFFFFF",
  gray50:  "F8FAFC",
  gray100: "F1F5F9",
  gray200: "E2E8F0",
  gray300: "CBD5E1",
  gray400: "94A3B8",
  gray500: "64748B",
  gray600: "475569",
  gray700: "334155",
  gray800: "1E293B",
};

pptx.author = "Secureline Technologies";
pptx.company = "Secureline Technologies Pvt. Ltd.";
pptx.subject = "GRC Platform — Product Portfolio";
pptx.title = "Secureline GRC — Product Portfolio 2026";

// ── Helper functions ──────────────────────────────────────
function addDarkSlide() {
  const s = pptx.addSlide();
  s.background = { fill: C.navy };
  return s;
}
function addLightSlide() {
  const s = pptx.addSlide();
  s.background = { fill: C.gray50 };
  return s;
}
function addGradientSlide() {
  const s = pptx.addSlide();
  s.background = { fill: C.navy };
  // Accent bar at top
  s.addShape(pptx.shapes.RECTANGLE, {
    x: 0, y: 0, w: "100%", h: 0.06,
    fill: { color: C.blue },
  });
  return s;
}

function sectionDivider(title, subtitle, icon) {
  const s = addDarkSlide();
  // Top accent line
  s.addShape(pptx.shapes.RECTANGLE, {
    x: 0, y: 0, w: "100%", h: 0.06, fill: { color: C.blue },
  });
  // Decorative circle
  s.addShape(pptx.shapes.OVAL, {
    x: 3.9, y: 1.4, w: 2.2, h: 2.2,
    fill: { type: "solid", color: C.blue },
    shadow: { type: "outer", blur: 20, color: C.blue, opacity: 0.4 },
  });
  s.addText(icon, {
    x: 3.9, y: 1.55, w: 2.2, h: 2.0,
    fontSize: 48, color: C.white, align: "center", valign: "middle",
  });
  s.addText(title, {
    x: 0.8, y: 3.9, w: 8.4, h: 0.7,
    fontSize: 32, bold: true, color: C.white, align: "center",
    fontFace: "Arial",
  });
  s.addText(subtitle, {
    x: 1.5, y: 4.6, w: 7.0, h: 0.5,
    fontSize: 14, color: C.gray400, align: "center",
    fontFace: "Arial",
  });
  return s;
}

function addFooter(s, dark = true) {
  s.addText("Secureline Technologies Pvt. Ltd.  |  Confidential", {
    x: 0.5, y: 5.2, w: 6.0, h: 0.3,
    fontSize: 8, color: dark ? C.gray500 : C.gray400,
    fontFace: "Arial",
  });
  s.addText("grc.secureline.in", {
    x: 7.0, y: 5.2, w: 2.5, h: 0.3,
    fontSize: 8, color: C.blue, align: "right",
    fontFace: "Arial",
  });
}

function card(s, x, y, w, h, opts = {}) {
  s.addShape(pptx.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h,
    rectRadius: 0.1,
    fill: { color: opts.fill || C.darkNav },
    shadow: opts.shadow !== false ? { type: "outer", blur: 6, offset: 2, color: "000000", opacity: 0.15 } : undefined,
    line: opts.border ? { color: opts.border, width: 1 } : undefined,
  });
}

function iconCircle(s, x, y, icon, color) {
  s.addShape(pptx.shapes.OVAL, {
    x, y, w: 0.55, h: 0.55,
    fill: { color },
    shadow: { type: "outer", blur: 4, color, opacity: 0.3 },
  });
  s.addText(icon, {
    x, y: y + 0.02, w: 0.55, h: 0.52,
    fontSize: 18, color: C.white, align: "center", valign: "middle",
  });
}

// ══════════════════════════════════════════════════════════
// SLIDE 1 — Title / Cover
// ══════════════════════════════════════════════════════════
{
  const s = addDarkSlide();
  // Top accent bar
  s.addShape(pptx.shapes.RECTANGLE, {
    x: 0, y: 0, w: "100%", h: 0.08, fill: { color: C.blue },
  });
  // Company name
  s.addText("SECURELINE", {
    x: 0.8, y: 0.6, w: 8.4, h: 0.6,
    fontSize: 16, bold: true, color: C.blue, letterSpacing: 8,
    fontFace: "Arial", align: "center",
  });
  // Main title
  s.addText("Security GRC Platform", {
    x: 0.5, y: 1.5, w: 9.0, h: 1.0,
    fontSize: 42, bold: true, color: C.white,
    fontFace: "Arial", align: "center",
  });
  // Tagline
  s.addText("Governance, Risk & Compliance — Made Simple", {
    x: 1.5, y: 2.5, w: 7.0, h: 0.5,
    fontSize: 18, color: C.cyan, align: "center",
    fontFace: "Arial",
  });
  // Divider line
  s.addShape(pptx.shapes.RECTANGLE, {
    x: 3.5, y: 3.2, w: 3.0, h: 0.03, fill: { color: C.blue },
  });
  // 3 Key badges
  const badges = [
    { label: "Multi-Tenant", icon: "🏢" },
    { label: "AI-Powered", icon: "🤖" },
    { label: "Cloud-Native", icon: "☁️" },
  ];
  badges.forEach((b, i) => {
    const bx = 1.8 + i * 2.3;
    card(s, bx, 3.5, 2.0, 0.7, { fill: C.darkNav, border: C.gray700 });
    s.addText(`${b.icon}  ${b.label}`, {
      x: bx, y: 3.5, w: 2.0, h: 0.7,
      fontSize: 13, color: C.gray200, align: "center", valign: "middle",
      fontFace: "Arial",
    });
  });
  // Bottom info
  s.addText("Product Portfolio  |  2026", {
    x: 0.5, y: 4.6, w: 9.0, h: 0.4,
    fontSize: 12, color: C.gray500, align: "center", fontFace: "Arial",
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 2 — The Problem
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("The Challenge", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 28, bold: true, color: C.white, fontFace: "Arial",
  });
  s.addText("Why Traditional GRC Fails Modern Enterprises", {
    x: 0.8, y: 0.9, w: 8.4, h: 0.4,
    fontSize: 14, color: C.gray400, fontFace: "Arial",
  });

  const problems = [
    { icon: "📋", title: "Spreadsheet Chaos", desc: "Teams track compliance in 50+ disconnected spreadsheets, losing visibility and creating version conflicts", color: C.red },
    { icon: "⏳", title: "Audit Fire Drills", desc: "Evidence collection takes 3-6 months per audit cycle — teams scramble at the last minute every time", color: C.amber },
    { icon: "🔓", title: "Security Blind Spots", desc: "Cloud infrastructure grows 10x faster than security teams can monitor — misconfigurations go unnoticed", color: C.purple },
    { icon: "💸", title: "Tool Sprawl & Cost", desc: "Organizations pay for 5-8 separate tools that don't talk to each other — $200K+ annually wasted", color: C.cyan },
  ];

  problems.forEach((p, i) => {
    const py = 1.55 + i * 0.9;
    card(s, 0.8, py, 8.4, 0.78, { fill: C.darkNav, border: C.gray700 });
    iconCircle(s, 1.05, py + 0.12, p.icon, p.color);
    s.addText(p.title, {
      x: 1.8, y: py + 0.05, w: 3.0, h: 0.35,
      fontSize: 14, bold: true, color: C.white, fontFace: "Arial",
    });
    s.addText(p.desc, {
      x: 1.8, y: py + 0.38, w: 7.2, h: 0.35,
      fontSize: 10.5, color: C.gray400, fontFace: "Arial",
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 3 — Our Solution
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("The Secureline Solution", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 28, bold: true, color: C.white, fontFace: "Arial",
  });
  s.addText("One Unified Platform — Everything Your Security Team Needs", {
    x: 0.8, y: 0.9, w: 8.4, h: 0.4,
    fontSize: 14, color: C.cyan, fontFace: "Arial",
  });

  // Center large card
  card(s, 1.5, 1.5, 7.0, 3.5, { fill: C.darkNav, border: C.blue });

  const features = [
    "✅  Unified GRC + CSPM in a single pane of glass",
    "✅  Continuous compliance monitoring across 8+ frameworks",
    "✅  Automated evidence collection — reduce audit prep by 80%",
    "✅  Real-time cloud security posture with attack path analysis",
    "✅  AI-powered risk scoring and remediation suggestions",
    "✅  Multi-tenant architecture for MSPs and enterprises",
    "✅  Role-based access with policy-as-code (OPA)",
    "✅  Workflow automation with Temporal orchestration engine",
  ];

  features.forEach((f, i) => {
    s.addText(f, {
      x: 2.0, y: 1.7 + i * 0.4, w: 6.2, h: 0.38,
      fontSize: 12.5, color: i < 3 ? C.green : C.gray200, fontFace: "Arial",
      bold: i < 3,
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 4 — Platform Overview (Architecture)
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("Platform Architecture", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 28, bold: true, color: C.white, fontFace: "Arial",
  });
  s.addText("Enterprise-Grade, Cloud-Native, Infinitely Scalable", {
    x: 0.8, y: 0.9, w: 8.4, h: 0.4,
    fontSize: 14, color: C.gray400, fontFace: "Arial",
  });

  // 3 tier cards
  const tiers = [
    {
      title: "Frontend", subtitle: "Next.js 15 + React",
      items: ["App Router & RSC", "Zustand State", "TanStack Query", "Tailwind CSS"],
      color: C.blue, x: 0.5,
    },
    {
      title: "Backend", subtitle: "NestJS 10 + Prisma",
      items: ["19 Feature Modules", "JWT + Keycloak", "OPA Authorization", "Temporal Workflows"],
      color: C.green, x: 3.5,
    },
    {
      title: "Infrastructure", subtitle: "Docker + K8s",
      items: ["PostgreSQL 16 (RLS)", "Redis + OpenSearch", "MinIO Storage", "11 Services"],
      color: C.purple, x: 6.5,
    },
  ];

  tiers.forEach(t => {
    card(s, t.x, 1.5, 2.8, 3.3, { fill: C.darkNav, border: C.gray700 });
    // Colored top bar
    s.addShape(pptx.shapes.RECTANGLE, {
      x: t.x, y: 1.5, w: 2.8, h: 0.06, fill: { color: t.color },
    });
    s.addText(t.title, {
      x: t.x + 0.2, y: 1.7, w: 2.4, h: 0.4,
      fontSize: 16, bold: true, color: C.white, fontFace: "Arial",
    });
    s.addText(t.subtitle, {
      x: t.x + 0.2, y: 2.05, w: 2.4, h: 0.3,
      fontSize: 10, color: t.color, fontFace: "Arial",
    });
    t.items.forEach((item, i) => {
      s.addText(`▸ ${item}`, {
        x: t.x + 0.3, y: 2.5 + i * 0.45, w: 2.2, h: 0.4,
        fontSize: 11, color: C.gray300, fontFace: "Arial",
      });
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 5 — Section: Cloud Security
// ══════════════════════════════════════════════════════════
sectionDivider("Cloud Security & CSPM", "Comprehensive visibility across your entire cloud estate", "🛡️");

// ══════════════════════════════════════════════════════════
// SLIDE 6 — CSPM Features
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("Cloud Security Posture Management", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 26, bold: true, color: C.white, fontFace: "Arial",
  });

  const modules = [
    { icon: "🌐", title: "Cloud Inventory", desc: "Auto-discover AWS, Azure, GCP assets with real-time sync", color: C.blue },
    { icon: "🚨", title: "Security Alerts", desc: "Real-time alerts with severity scoring and SLA tracking", color: C.red },
    { icon: "🐛", title: "Vulnerability Mgmt", desc: "CVE tracking, CVSS scoring, and remediation workflows", color: C.amber },
    { icon: "🔗", title: "Attack Paths", desc: "Visualize exploitable paths from internet to crown jewels", color: C.purple },
    { icon: "🔑", title: "Identity Security", desc: "IAM policy audit, over-privileged access detection", color: C.green },
    { icon: "📊", title: "Data Security", desc: "Data classification, DLP policies, encryption status", color: C.cyan },
    { icon: "🔄", title: "Code to Cloud", desc: "CI/CD pipeline security — scan before deploy", color: C.blue },
    { icon: "🔍", title: "Investigation", desc: "Threat investigation console with timeline analysis", color: C.amber },
  ];

  modules.forEach((m, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const mx = 0.5 + col * 4.8;
    const my = 1.2 + row * 0.95;
    card(s, mx, my, 4.5, 0.82, { fill: C.darkNav, border: C.gray700 });
    iconCircle(s, mx + 0.15, my + 0.14, m.icon, m.color);
    s.addText(m.title, {
      x: mx + 0.85, y: my + 0.05, w: 3.5, h: 0.32,
      fontSize: 12, bold: true, color: C.white, fontFace: "Arial",
    });
    s.addText(m.desc, {
      x: mx + 0.85, y: my + 0.38, w: 3.5, h: 0.35,
      fontSize: 9.5, color: C.gray400, fontFace: "Arial",
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 7 — Section: Risk & Compliance
// ══════════════════════════════════════════════════════════
sectionDivider("Risk & Compliance", "Continuous compliance with automated evidence and controls", "📋");

// ══════════════════════════════════════════════════════════
// SLIDE 8 — Risk & Compliance Features
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("Risk & Compliance Engine", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 26, bold: true, color: C.white, fontFace: "Arial",
  });

  const items = [
    { icon: "🎯", title: "Control Library", desc: "500+ pre-mapped controls with health scoring and ownership tracking", color: C.blue },
    { icon: "✅", title: "Control Validation", desc: "Automated testing of controls — evidence-based compliance proof", color: C.green },
    { icon: "📈", title: "Risk Register", desc: "5×5 heatmap, risk scoring, treatment plans, and residual tracking", color: C.red },
    { icon: "📊", title: "Compliance Posture", desc: "Real-time compliance % across all frameworks with gap analysis", color: C.cyan },
    { icon: "🔍", title: "Findings Management", desc: "Finding lifecycle — open, investigate, remediate, verify, close", color: C.amber },
    { icon: "⚖️", title: "Exceptions", desc: "Policy exception workflows with approvals and expiry tracking", color: C.purple },
  ];

  items.forEach((m, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const mx = 0.5 + col * 4.8;
    const my = 1.2 + row * 1.1;
    card(s, mx, my, 4.5, 0.95, { fill: C.darkNav, border: C.gray700 });
    iconCircle(s, mx + 0.15, my + 0.2, m.icon, m.color);
    s.addText(m.title, {
      x: mx + 0.85, y: my + 0.08, w: 3.5, h: 0.35,
      fontSize: 13, bold: true, color: C.white, fontFace: "Arial",
    });
    s.addText(m.desc, {
      x: mx + 0.85, y: my + 0.45, w: 3.5, h: 0.4,
      fontSize: 10, color: C.gray400, fontFace: "Arial",
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 9 — Supported Frameworks
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("Supported Compliance Frameworks", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 26, bold: true, color: C.white, fontFace: "Arial",
  });
  s.addText("Pre-built templates — audit-ready from day one", {
    x: 0.8, y: 0.9, w: 8.4, h: 0.4,
    fontSize: 13, color: C.gray400, fontFace: "Arial",
  });

  const frameworks = [
    { name: "ISO 27001:2022", desc: "Information Security Management System", color: C.blue },
    { name: "SOC 2 Type II", desc: "Service Organization Controls", color: C.green },
    { name: "HIPAA", desc: "Health Insurance Portability & Accountability", color: C.red },
    { name: "PCI DSS 4.0", desc: "Payment Card Industry Data Security", color: C.amber },
    { name: "NIST CSF 2.0", desc: "Cybersecurity Framework", color: C.purple },
    { name: "DPDP Act", desc: "India Digital Personal Data Protection", color: C.cyan },
    { name: "CIS Benchmarks", desc: "Center for Internet Security — AWS/Azure/GCP", color: C.blue },
    { name: "GDPR", desc: "EU General Data Protection Regulation", color: C.green },
  ];

  frameworks.forEach((f, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const fx = 0.4 + col * 2.4;
    const fy = 1.55 + row * 1.8;
    card(s, fx, fy, 2.15, 1.5, { fill: C.darkNav, border: C.gray700 });
    // Colored dot
    s.addShape(pptx.shapes.OVAL, {
      x: fx + 0.85, y: fy + 0.2, w: 0.45, h: 0.45,
      fill: { color: f.color },
      shadow: { type: "outer", blur: 6, color: f.color, opacity: 0.3 },
    });
    s.addText(f.name, {
      x: fx + 0.1, y: fy + 0.75, w: 1.95, h: 0.35,
      fontSize: 11, bold: true, color: C.white, align: "center", fontFace: "Arial",
    });
    s.addText(f.desc, {
      x: fx + 0.1, y: fy + 1.05, w: 1.95, h: 0.4,
      fontSize: 8, color: C.gray400, align: "center", fontFace: "Arial",
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 10 — Section: Evidence & Audits
// ══════════════════════════════════════════════════════════
sectionDivider("Evidence & Audit Management", "Automated collection, version control, and audit workflows", "📁");

// ══════════════════════════════════════════════════════════
// SLIDE 11 — Evidence & Audit Features
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("Evidence Vault & Audit Orchestration", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 26, bold: true, color: C.white, fontFace: "Arial",
  });

  // Left card - Evidence
  card(s, 0.5, 1.2, 4.3, 3.6, { fill: C.darkNav, border: C.gray700 });
  s.addShape(pptx.shapes.RECTANGLE, {
    x: 0.5, y: 1.2, w: 4.3, h: 0.06, fill: { color: C.green },
  });
  s.addText("📦  Evidence Vault", {
    x: 0.8, y: 1.4, w: 3.8, h: 0.4,
    fontSize: 16, bold: true, color: C.white, fontFace: "Arial",
  });
  const evFeatures = [
    "Automated evidence collection from cloud APIs",
    "Version control — full history of every artifact",
    "S3-compatible storage (MinIO) with encryption",
    "Map evidence to controls and frameworks",
    "Bulk upload with drag-and-drop interface",
    "Evidence review & approval workflows",
    "Auto-expire stale evidence with notifications",
  ];
  evFeatures.forEach((f, i) => {
    s.addText(`▸ ${f}`, {
      x: 0.9, y: 1.95 + i * 0.38, w: 3.7, h: 0.35,
      fontSize: 10.5, color: C.gray300, fontFace: "Arial",
    });
  });

  // Right card - Audits
  card(s, 5.2, 1.2, 4.3, 3.6, { fill: C.darkNav, border: C.gray700 });
  s.addShape(pptx.shapes.RECTANGLE, {
    x: 5.2, y: 1.2, w: 4.3, h: 0.06, fill: { color: C.blue },
  });
  s.addText("📝  Audit Management", {
    x: 5.5, y: 1.4, w: 3.8, h: 0.4,
    fontSize: 16, bold: true, color: C.white, fontFace: "Arial",
  });
  const auFeatures = [
    "Internal & external audit workflows",
    "Audit planning with scope & schedule",
    "Finding tracking with remediation SLAs",
    "Auditor portal with read-only evidence access",
    "Control testing linked to audit findings",
    "Management response and sign-off flows",
    "Compliance report generation (PDF/XLSX)",
  ];
  auFeatures.forEach((f, i) => {
    s.addText(`▸ ${f}`, {
      x: 5.6, y: 1.95 + i * 0.38, w: 3.7, h: 0.35,
      fontSize: 10.5, color: C.gray300, fontFace: "Arial",
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 12 — Section: Vendor Risk
// ══════════════════════════════════════════════════════════
sectionDivider("Vendor Risk Management", "Assess, monitor, and mitigate third-party risks", "🏪");

// ══════════════════════════════════════════════════════════
// SLIDE 13 — Vendor Risk Features
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("Third-Party Risk Management", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 26, bold: true, color: C.white, fontFace: "Arial",
  });

  const vendorFeatures = [
    { icon: "📊", title: "Vendor Risk Scoring", desc: "Automated risk assessment with inherent and residual risk scoring across security, privacy, and business continuity dimensions", color: C.blue },
    { icon: "📝", title: "Questionnaire Engine", desc: "Customizable assessment questionnaires (SIG, CAIQ, custom) with automated distribution and follow-up reminders", color: C.green },
    { icon: "📈", title: "Continuous Monitoring", desc: "Ongoing vendor risk monitoring with alerts on status changes, certificate expirations, and compliance lapses", color: C.amber },
    { icon: "📋", title: "Contract Tracking", desc: "Track vendor contracts, SLAs, renewal dates, and data processing agreements with automated notifications", color: C.purple },
  ];

  vendorFeatures.forEach((f, i) => {
    const fy = 1.15 + i * 1.0;
    card(s, 0.8, fy, 8.4, 0.88, { fill: C.darkNav, border: C.gray700 });
    iconCircle(s, 1.05, fy + 0.17, f.icon, f.color);
    s.addText(f.title, {
      x: 1.8, y: fy + 0.05, w: 3.0, h: 0.35,
      fontSize: 13, bold: true, color: C.white, fontFace: "Arial",
    });
    s.addText(f.desc, {
      x: 1.8, y: fy + 0.4, w: 7.2, h: 0.42,
      fontSize: 10, color: C.gray400, fontFace: "Arial",
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 14 — Security & Multi-Tenancy
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("Enterprise Security & Multi-Tenancy", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 26, bold: true, color: C.white, fontFace: "Arial",
  });

  // 2x3 grid of security features
  const security = [
    { icon: "🔐", title: "JWT + OIDC Auth", desc: "4hr access tokens, refresh rotation, Keycloak SSO", color: C.blue },
    { icon: "🏢", title: "Multi-Tenant RLS", desc: "PostgreSQL row-level security — zero data leakage", color: C.green },
    { icon: "📜", title: "Policy-as-Code", desc: "OPA Rego policies for RBAC + ABAC authorization", color: C.purple },
    { icon: "🔒", title: "Encryption", desc: "AES-256 at rest, TLS 1.3 in transit, vault for secrets", color: C.red },
    { icon: "📝", title: "Audit Logging", desc: "Full activity trail — who did what, when, from where", color: C.amber },
    { icon: "🛡️", title: "OWASP Hardened", desc: "CSP, HSTS, input validation, parameterized queries", color: C.cyan },
  ];

  security.forEach((f, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const fx = 0.4 + col * 3.15;
    const fy = 1.2 + row * 1.95;
    card(s, fx, fy, 2.9, 1.7, { fill: C.darkNav, border: C.gray700 });
    iconCircle(s, fx + 1.17, fy + 0.2, f.icon, f.color);
    s.addText(f.title, {
      x: fx + 0.1, y: fy + 0.85, w: 2.7, h: 0.35,
      fontSize: 12, bold: true, color: C.white, align: "center", fontFace: "Arial",
    });
    s.addText(f.desc, {
      x: fx + 0.15, y: fy + 1.2, w: 2.6, h: 0.4,
      fontSize: 9, color: C.gray400, align: "center", fontFace: "Arial",
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 15 — Dashboard & Analytics
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("Security Command Center", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 26, bold: true, color: C.white, fontFace: "Arial",
  });
  s.addText("Real-time visibility into your entire security posture", {
    x: 0.8, y: 0.9, w: 8.4, h: 0.4,
    fontSize: 13, color: C.gray400, fontFace: "Arial",
  });

  // KPI cards row
  const kpis = [
    { label: "Compliance Score", value: "87%", color: C.green },
    { label: "Open Risks", value: "23", color: C.amber },
    { label: "Controls Active", value: "342", color: C.blue },
    { label: "Cloud Assets", value: "1,247", color: C.purple },
  ];
  kpis.forEach((k, i) => {
    const kx = 0.4 + i * 2.45;
    card(s, kx, 1.45, 2.2, 1.1, { fill: C.darkNav, border: C.gray700 });
    s.addText(k.value, {
      x: kx, y: 1.5, w: 2.2, h: 0.65,
      fontSize: 28, bold: true, color: k.color, align: "center", fontFace: "Arial",
    });
    s.addText(k.label, {
      x: kx, y: 2.15, w: 2.2, h: 0.3,
      fontSize: 10, color: C.gray400, align: "center", fontFace: "Arial",
    });
  });

  // Bottom features
  const dashFeatures = [
    "📊  Apache ECharts — interactive charts, heatmaps, and gauges",
    "🔔  Real-time notifications via email, Slack, and webhooks",
    "📱  Responsive design — works on desktop, tablet, and mobile",
    "⌨️  Command Palette (⌘K) — instant navigation to any module",
    "🌙  Dark mode support throughout the platform",
  ];
  card(s, 0.5, 2.85, 9.0, 2.1, { fill: C.darkNav, border: C.gray700 });
  dashFeatures.forEach((f, i) => {
    s.addText(f, {
      x: 0.9, y: 2.95 + i * 0.38, w: 8.2, h: 0.35,
      fontSize: 11.5, color: C.gray300, fontFace: "Arial",
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 16 — Integration Ecosystem
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("Integration Ecosystem", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 26, bold: true, color: C.white, fontFace: "Arial",
  });
  s.addText("Connect your existing tools — no data silos", {
    x: 0.8, y: 0.9, w: 8.4, h: 0.4,
    fontSize: 13, color: C.gray400, fontFace: "Arial",
  });

  const integrations = [
    { category: "Cloud Providers", items: ["AWS", "Azure", "GCP", "OCI"], color: C.blue },
    { category: "Identity", items: ["Keycloak", "Okta", "Azure AD", "Google"], color: C.green },
    { category: "DevOps", items: ["GitHub", "GitLab", "Jenkins", "Jira"], color: C.purple },
    { category: "Communication", items: ["Slack", "Teams", "Email", "Webhooks"], color: C.cyan },
    { category: "Security Tools", items: ["Qualys", "Tenable", "CrowdStrike", "Wiz"], color: C.red },
    { category: "Ticketing", items: ["ServiceNow", "Jira", "PagerDuty", "Zendesk"], color: C.amber },
  ];

  integrations.forEach((ig, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const ix = 0.4 + col * 3.15;
    const iy = 1.5 + row * 1.8;
    card(s, ix, iy, 2.9, 1.55, { fill: C.darkNav, border: C.gray700 });
    s.addShape(pptx.shapes.RECTANGLE, {
      x: ix, y: iy, w: 2.9, h: 0.05, fill: { color: ig.color },
    });
    s.addText(ig.category, {
      x: ix + 0.15, y: iy + 0.15, w: 2.6, h: 0.35,
      fontSize: 12, bold: true, color: C.white, fontFace: "Arial",
    });
    ig.items.forEach((item, j) => {
      s.addText(`▸ ${item}`, {
        x: ix + 0.25, y: iy + 0.55 + j * 0.24, w: 2.4, h: 0.22,
        fontSize: 10, color: C.gray400, fontFace: "Arial",
      });
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 17 — User Roles & Access
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("Role-Based Access Control", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 26, bold: true, color: C.white, fontFace: "Arial",
  });
  s.addText("Granular permissions powered by OPA Policy Engine", {
    x: 0.8, y: 0.9, w: 8.4, h: 0.4,
    fontSize: 13, color: C.gray400, fontFace: "Arial",
  });

  const roles = [
    { role: "Super Admin", access: "Full platform access + tenant management", icon: "👑", color: C.amber },
    { role: "Tenant Admin", access: "Full access within tenant scope", icon: "🏢", color: C.blue },
    { role: "Compliance Manager", access: "Controls, frameworks, evidence, audits", icon: "📋", color: C.green },
    { role: "Auditor", access: "Audits, read-only controls & risks", icon: "🔍", color: C.purple },
    { role: "Control Owner", access: "Assigned controls and evidence", icon: "🎯", color: C.cyan },
    { role: "Viewer", access: "Read-only dashboards and reports", icon: "👁️", color: C.gray400 },
  ];

  roles.forEach((r, i) => {
    const ry = 1.35 + i * 0.62;
    card(s, 0.8, ry, 8.4, 0.52, { fill: C.darkNav, border: C.gray700 });
    iconCircle(s, 1.0, ry + 0.0, r.icon, r.color);
    s.addText(r.role, {
      x: 1.7, y: ry + 0.02, w: 2.5, h: 0.48,
      fontSize: 13, bold: true, color: C.white, valign: "middle", fontFace: "Arial",
    });
    s.addText(r.access, {
      x: 4.2, y: ry + 0.02, w: 4.8, h: 0.48,
      fontSize: 11, color: C.gray400, valign: "middle", fontFace: "Arial",
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 18 — Deployment Options
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("Deployment Options", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 26, bold: true, color: C.white, fontFace: "Arial",
  });

  const options = [
    {
      title: "SaaS (Managed)", desc: "We host, manage, and scale everything.\nZero ops burden — just sign in and go.",
      highlights: ["99.9% SLA", "Auto-scaling", "Daily backups"],
      color: C.blue,
    },
    {
      title: "Self-Hosted", desc: "Deploy in your VPC / private cloud.\nFull control, your compliance perimeter.",
      highlights: ["Docker Compose", "Kubernetes", "Air-gapped support"],
      color: C.green,
    },
    {
      title: "Hybrid", desc: "Frontend on Vercel Edge, backend in your cloud.\nBest of both worlds.",
      highlights: ["Edge CDN", "Private backend", "Custom DNS"],
      color: C.purple,
    },
  ];

  options.forEach((o, i) => {
    const ox = 0.35 + i * 3.2;
    card(s, ox, 1.2, 3.0, 3.6, { fill: C.darkNav, border: C.gray700 });
    s.addShape(pptx.shapes.RECTANGLE, {
      x: ox, y: 1.2, w: 3.0, h: 0.06, fill: { color: o.color },
    });
    s.addText(o.title, {
      x: ox + 0.15, y: 1.4, w: 2.7, h: 0.4,
      fontSize: 16, bold: true, color: C.white, fontFace: "Arial",
    });
    s.addText(o.desc, {
      x: ox + 0.15, y: 1.85, w: 2.7, h: 0.9,
      fontSize: 10, color: C.gray400, fontFace: "Arial", lineSpacingMultiple: 1.3,
    });
    o.highlights.forEach((h, j) => {
      s.addText(`✓  ${h}`, {
        x: ox + 0.25, y: 2.9 + j * 0.38, w: 2.5, h: 0.35,
        fontSize: 11, color: o.color, fontFace: "Arial", bold: true,
      });
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 19 — Why Secureline
// ══════════════════════════════════════════════════════════
{
  const s = addGradientSlide();
  s.addText("Why Secureline?", {
    x: 0.8, y: 0.3, w: 8.4, h: 0.7,
    fontSize: 28, bold: true, color: C.white, fontFace: "Arial",
  });

  const whys = [
    { stat: "80%", label: "Faster Audit Prep", desc: "Automated evidence collection vs. manual spreadsheets", color: C.green },
    { stat: "1", label: "Unified Platform", desc: "Replace 5-8 tools with a single pane of glass", color: C.blue },
    { stat: "24/7", label: "Continuous Monitoring", desc: "Real-time compliance — not point-in-time snapshots", color: C.cyan },
    { stat: "100%", label: "India-Built", desc: "Designed for Indian regulatory requirements (DPDP, SEBI, RBI)", color: C.amber },
  ];

  whys.forEach((w, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const wx = 0.5 + col * 4.8;
    const wy = 1.2 + row * 1.7;
    card(s, wx, wy, 4.5, 1.45, { fill: C.darkNav, border: C.gray700 });
    s.addText(w.stat, {
      x: wx + 0.2, y: wy + 0.15, w: 1.3, h: 0.7,
      fontSize: 30, bold: true, color: w.color, fontFace: "Arial",
    });
    s.addText(w.label, {
      x: wx + 1.5, y: wy + 0.15, w: 2.8, h: 0.4,
      fontSize: 14, bold: true, color: C.white, fontFace: "Arial",
    });
    s.addText(w.desc, {
      x: wx + 1.5, y: wy + 0.55, w: 2.8, h: 0.7,
      fontSize: 10.5, color: C.gray400, fontFace: "Arial",
    });
  });
  addFooter(s);
}

// ══════════════════════════════════════════════════════════
// SLIDE 20 — Contact / CTA
// ══════════════════════════════════════════════════════════
{
  const s = addDarkSlide();
  s.addShape(pptx.shapes.RECTANGLE, {
    x: 0, y: 0, w: "100%", h: 0.08, fill: { color: C.blue },
  });

  s.addText("SECURELINE", {
    x: 0.8, y: 0.6, w: 8.4, h: 0.5,
    fontSize: 16, bold: true, color: C.blue, letterSpacing: 8,
    fontFace: "Arial", align: "center",
  });

  s.addText("Ready to Simplify\nYour GRC Journey?", {
    x: 1.0, y: 1.3, w: 8.0, h: 1.2,
    fontSize: 36, bold: true, color: C.white, align: "center",
    fontFace: "Arial", lineSpacingMultiple: 1.2,
  });

  // CTA button
  card(s, 3.2, 2.8, 3.6, 0.65, { fill: C.blue });
  s.addText("Schedule a Demo →", {
    x: 3.2, y: 2.8, w: 3.6, h: 0.65,
    fontSize: 16, bold: true, color: C.white, align: "center", valign: "middle",
    fontFace: "Arial",
  });

  // Contact info
  const contacts = [
    "🌐  grc.secureline.in",
    "🏢  secureline.in",
    "📧  hello@secureline.in",
    "📍  India  |  Remote-First",
  ];
  contacts.forEach((c, i) => {
    s.addText(c, {
      x: 2.5, y: 3.7 + i * 0.35, w: 5.0, h: 0.33,
      fontSize: 13, color: C.gray300, align: "center", fontFace: "Arial",
    });
  });

  s.addShape(pptx.shapes.RECTANGLE, {
    x: 3.5, y: 5.0, w: 3.0, h: 0.03, fill: { color: C.blue },
  });
  s.addText("© 2026 Secureline Technologies Pvt. Ltd.", {
    x: 1.5, y: 5.1, w: 7.0, h: 0.3,
    fontSize: 9, color: C.gray500, align: "center", fontFace: "Arial",
  });
}

// ── Write file ────────────────────────────────────────────
const outPath = "/Users/secureline/Desktop/GRC_Scratch/NEWGRC/Secureline-GRC-Portfolio.pptx";
await pptx.writeFile({ fileName: outPath });
console.log(`✅ Portfolio generated: ${outPath}`);
console.log(`📊 Total slides: ${pptx.slides.length}`);
