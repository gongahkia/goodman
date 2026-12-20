import type { RedFlag, RedFlagSeverity } from '@providers/types';
import { isVerifiedFlag } from './severity';

const SEVERITY_RANK: Record<RedFlagSeverity, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

export function deduplicateRedFlagsBySeverity(flags: RedFlag[]): RedFlag[] {
  const seen = new Map<string, RedFlag>();

  for (const flag of flags) {
    const existing = seen.get(flag.category);
    if (!existing || isPreferred(flag, existing)) {
      seen.set(flag.category, flag);
    }
  }

  return [...seen.values()];
}

function isPreferred(candidate: RedFlag, current: RedFlag): boolean {
  const verified = isVerifiedFlag(candidate);
  if (verified !== isVerifiedFlag(current)) return verified; // a quoted flag beats an unquoted one
  return SEVERITY_RANK[candidate.severity] > SEVERITY_RANK[current.severity];
}
