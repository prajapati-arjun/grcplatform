/**
 * Catalogue of template categories.
 *
 * The `templates.category` column is a free-form string so we don't
 * have to migrate the DB to introduce new starter packs. This file
 * is the canonical list — the controller validates submitted
 * categories against it so a typo doesn't end up in the row.
 *
 * Adding a category: append to TEMPLATE_CATEGORIES below and ship.
 * The frontend Templates page reads the list via
 * `GET /templates/categories` and uses it for the picker.
 */

export interface TemplateCategory {
  /** Stable machine key stored in `templates.category`. */
  readonly key: string;
  /** Human label for the picker. */
  readonly label: string;
  /** One-line description shown under the label. */
  readonly description: string;
  /**
   * Loose JSON shape hint for the `content` column. Purely advisory —
   * the application reads `content` based on category at the call
   * site, e.g. policy templates pull markdown out of `content.body`.
   */
  readonly contentShape: 'markdown' | 'json' | 'plain' | 'questionnaire';
}

export const TEMPLATE_CATEGORIES: readonly TemplateCategory[] = [
  {
    key: 'policy',
    label: 'Policy starter',
    description:
      'Acceptable Use, Access Control, Data Classification, etc. Markdown body with replaceable variables.',
    contentShape: 'markdown',
  },
  {
    key: 'evidence_request',
    label: 'Evidence request',
    description:
      'Standard evidence ask — what to upload, how to label it, who reviews. Used by audits + compliance.',
    contentShape: 'markdown',
  },
  {
    key: 'control_test_procedure',
    label: 'Control test procedure',
    description:
      'Test steps + expected results for a control type (logical access review, vuln scan review, etc.).',
    contentShape: 'markdown',
  },
  {
    key: 'audit_request',
    label: 'Audit request',
    description:
      'Pre-canned audit RFI bundles auditors send to control owners.',
    contentShape: 'markdown',
  },
  {
    key: 'finding_response',
    label: 'Finding response',
    description:
      'CAPA boilerplate — root cause, immediate action, long-term fix, retest plan.',
    contentShape: 'markdown',
  },
  {
    key: 'questionnaire',
    label: 'Vendor questionnaire',
    description:
      'Reusable VRA questionnaire — sections, questions, scoring weights.',
    contentShape: 'questionnaire',
  },
  {
    key: 'email',
    label: 'Notification email',
    description:
      'Email body used by workflow notification steps. Mustache-style {{variables}}.',
    contentShape: 'markdown',
  },
  {
    key: 'general',
    label: 'General',
    description: 'Catch-all for anything that doesn\'t fit the other buckets.',
    contentShape: 'plain',
  },
] as const;

const CATEGORY_KEYS = new Set(TEMPLATE_CATEGORIES.map((c) => c.key));

export function isValidTemplateCategory(key: string): boolean {
  return CATEGORY_KEYS.has(key);
}
