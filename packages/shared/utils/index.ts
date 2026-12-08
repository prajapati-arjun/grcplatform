// ============================================================
// Secureline GRC — Shared Utilities
// Pure, framework-agnostic helper functions used across
// frontend and backend packages.
// ============================================================

import { randomUUID } from 'crypto';

// ============================================================
// RISK SCORING
// ============================================================

/**
 * Calculates a normalised risk score from 1–25 using a
 * 5×5 impact/likelihood matrix.
 *
 * @param impact     Integer 1–5 (1 = negligible, 5 = catastrophic)
 * @param likelihood Integer 1–5 (1 = rare, 5 = almost certain)
 * @returns          Product score (1–25)
 */
export function calculateRiskScore(impact: number, likelihood: number): number {
  if (impact < 1 || impact > 5 || likelihood < 1 || likelihood > 5) {
    throw new RangeError(
      `Impact and likelihood must each be between 1 and 5. Received: impact=${impact}, likelihood=${likelihood}`,
    );
  }
  return Math.round(impact * likelihood * 100) / 100;
}

/**
 * Maps a raw risk score to a human-readable severity level.
 *
 * Thresholds (5×5 matrix):
 *   LOW      1–5
 *   MEDIUM   6–12
 *   HIGH     13–19
 *   CRITICAL 20–25
 */
export function getRiskLevel(
  score: number,
): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
  if (score >= 20) return 'CRITICAL';
  if (score >= 13) return 'HIGH';
  if (score >= 6) return 'MEDIUM';
  return 'LOW';
}

// ============================================================
// COMPLIANCE SCORING
// ============================================================

/**
 * Calculates a weighted compliance score (0–100).
 *
 * Partial controls contribute 50 % of a fully compliant control.
 *
 * @param total     Total number of requirements
 * @param compliant Number of fully compliant requirements
 * @param partial   Number of partially compliant requirements
 * @returns         Score as a percentage rounded to two decimal places
 */
export function calculateComplianceScore(
  total: number,
  compliant: number,
  partial: number,
): number {
  if (total <= 0) return 0;
  if (compliant + partial > total) {
    throw new RangeError(
      'compliant + partial cannot exceed total requirements',
    );
  }
  const weightedCompliant = compliant + partial * 0.5;
  return Math.round((weightedCompliant / total) * 100 * 100) / 100;
}

// ============================================================
// CONTROL FORMATTING
// ============================================================

/**
 * Formats a control code with zero-padded number.
 *
 * @example formatControlCode('AC', 5) → 'AC-005'
 * @example formatControlCode('SOC2-CC', 12) → 'SOC2-CC-012'
 */
export function formatControlCode(prefix: string, number: number): string {
  if (!prefix || prefix.trim().length === 0) {
    throw new Error('Control code prefix must not be empty');
  }
  if (number < 1) {
    throw new RangeError('Control number must be a positive integer');
  }
  const paddedNumber = String(number).padStart(3, '0');
  return `${prefix.trim()}-${paddedNumber}`;
}

// ============================================================
// DATE UTILITIES
// ============================================================

/**
 * Returns true when the provided date is strictly in the past
 * (i.e. before the current moment).
 */
export function isOverdue(date: Date | string): boolean {
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) {
    throw new TypeError(`Invalid date supplied to isOverdue: ${String(date)}`);
  }
  return d < new Date();
}

/**
 * Returns the number of whole days between now and the
 * supplied future date. Negative values indicate past dates.
 */
export function daysUntil(date: Date | string): number {
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) {
    throw new TypeError(`Invalid date supplied to daysUntil: ${String(date)}`);
  }
  const MS_PER_DAY = 1_000 * 60 * 60 * 24;
  return Math.floor((d.getTime() - Date.now()) / MS_PER_DAY);
}

// ============================================================
// STRING UTILITIES
// ============================================================

/**
 * Converts arbitrary text into a URL-safe slug.
 *
 * @example slugify('Hello World!') → 'hello-world'
 * @example slugify('SOC 2 Type II') → 'soc-2-type-ii'
 */
export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')   // remove non-word chars (except hyphens)
    .replace(/[\s_]+/g, '-')    // replace spaces/underscores with hyphens
    .replace(/-+/g, '-')        // collapse consecutive hyphens
    .replace(/^-+|-+$/g, '');   // strip leading/trailing hyphens
}

/**
 * Masks an email address for display, preserving the first
 * two characters of the local part and the full domain.
 *
 * @example maskEmail('alice@example.com') → 'al***@example.com'
 * @example maskEmail('a@b.io')            → 'a***@b.io'
 */
export function maskEmail(email: string): string {
  const atIndex = email.lastIndexOf('@');
  if (atIndex < 1) {
    throw new Error(`Invalid email address: ${email}`);
  }
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  const visibleChars = Math.min(2, local.length);
  const masked = local.slice(0, visibleChars) + '***';
  return `${masked}@${domain}`;
}

// ============================================================
// ID GENERATION
// ============================================================

/**
 * Generates a URL-safe, 16-character request correlation ID
 * derived from a random UUID (base-64url, no padding).
 *
 * Suitable for use as X-Request-Id header values and audit
 * log correlation keys.
 */
export function generateRequestId(): string {
  const uuid = randomUUID();
  // Strip hyphens and encode the first 12 bytes as base64url
  const hex = uuid.replace(/-/g, '');
  const bytes = Buffer.from(hex.slice(0, 24), 'hex');
  return bytes.toString('base64url');
}
