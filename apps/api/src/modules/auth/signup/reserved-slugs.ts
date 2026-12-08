/**
 * Reserved tenant slugs — names a customer can never claim.
 *
 * Three buckets:
 *  1. **Routing collisions** — slugs that would shadow real routes on
 *     `app.secureline.in/<slug>` (e.g. `api`, `auth`, `admin`).
 *  2. **Brand-protection** — names we want to keep for ourselves
 *     (`secureline`, `support`, `legal`).
 *  3. **Sensitive / abuse vectors** — generic phishing-bait words a bad
 *     actor would use to impersonate the platform (`security`, `login`).
 *
 * Maintain alphabetically per bucket so duplicates are easy to spot.
 * Keep this file dependency-free — it's imported by the slug-availability
 * endpoint which runs pre-auth.
 */

const RESERVED_ROUTING = new Set<string>([
  'admin',
  'api',
  'app',
  'apps',
  'assets',
  'auth',
  'cdn',
  'console',
  'dashboard',
  'docs',
  'health',
  'health-check',
  'help',
  'metrics',
  'oauth',
  'public',
  'static',
  'status',
  'webhooks',
  'www',
]);

const RESERVED_BRAND = new Set<string>([
  'about',
  'billing',
  'careers',
  'contact',
  'enterprise',
  'legal',
  'press',
  'pricing',
  'privacy',
  'sales',
  'secureline',
  'secureline-grc',
  'support',
  'terms',
]);

const RESERVED_SENSITIVE = new Set<string>([
  'account',
  'accounts',
  'login',
  'logout',
  'password',
  'register',
  'root',
  'security',
  'signin',
  'signup',
  'sso',
  'verify',
]);

const RESERVED_SLUGS = new Set<string>([
  ...RESERVED_ROUTING,
  ...RESERVED_BRAND,
  ...RESERVED_SENSITIVE,
]);

/**
 * Returns true when the slug is on any blocklist. Case-insensitive —
 * the caller is expected to lowercase first, but we re-lowercase
 * defensively because the cost of a `.toLowerCase()` is nothing.
 */
export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug.toLowerCase().trim());
}

/**
 * Exported for tests only. Don't iterate this in business logic —
 * use `isReservedSlug` so future buckets are picked up automatically.
 */
export const __RESERVED_SLUGS_FOR_TEST = RESERVED_SLUGS;
