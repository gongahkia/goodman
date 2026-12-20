import type { RedFlag, RedFlagSeverity, Severity } from '@providers/types';

const SEVERITY_RANK: Record<RedFlagSeverity, number> = { low: 1, medium: 2, high: 3 };
const HIGH_RISK_CATEGORIES = new Set(['data_selling', 'biometric_data', 'ai_training']);

/** A flag counts toward severity only when grounding kept its source quotation. */
export function isVerifiedFlag(flag: RedFlag): boolean {
  return flag.quote.trim().length > 0;
}

/**
 * Tiered severity from verified flags, deduplicated by category (worst severity wins):
 * none/low-only → low, medium-only → medium, any high → high,
 * 2+ high categories incl. a high-risk category → critical.
 */
export function computeSeverity(redFlags: RedFlag[]): Severity {
  const worstByCategory = new Map<string, RedFlagSeverity>();
  for (const flag of redFlags) {
    if (!isVerifiedFlag(flag) || !(flag.severity in SEVERITY_RANK)) continue;
    const current = worstByCategory.get(flag.category);
    if (!current || SEVERITY_RANK[flag.severity] > SEVERITY_RANK[current])
      worstByCategory.set(flag.category, flag.severity);
  }
  const highCategories = [...worstByCategory].filter(([, s]) => s === 'high').map(([c]) => c);
  if (highCategories.length >= 2 && highCategories.some((c) => HIGH_RISK_CATEGORIES.has(c)))
    return 'critical';
  if (highCategories.length > 0) return 'high';
  if ([...worstByCategory.values()].includes('medium')) return 'medium';
  return 'low';
}
