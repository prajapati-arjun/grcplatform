/**
 * Splits a comma-separated filter string, applies an alias map for renamed
 * enum values, and drops anything not in the valid set.
 *
 * Returns undefined when nothing valid remains (caller should omit the filter
 * entirely), a plain string when exactly one value survives, or a Prisma
 * { in: string[] } object for multiple values.
 */
export function normalizeEnumFilter(
  raw: string | undefined,
  aliases: Record<string, string>,
  validValues: ReadonlySet<string>,
): string | { in: string[] } | undefined {
  if (!raw) return undefined;

  const vals = raw
    .split(',')
    .map((s) => {
      const upper = s.trim().toUpperCase();
      return aliases[upper] ?? upper;
    })
    .filter((v) => validValues.has(v));

  if (vals.length === 0) return undefined;
  if (vals.length === 1) return vals[0];
  return { in: vals };
}
