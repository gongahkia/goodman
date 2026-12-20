import { describe, it, expect } from 'vitest';
import { computeSeverity } from '@summarizer/severity';
import { deduplicateRedFlagsBySeverity } from '@summarizer/red-flags';
import type { RedFlag, RedFlagCategory } from '@providers/types';

function makeFlag(
  severity: 'low' | 'medium' | 'high',
  category: RedFlagCategory = 'liability_limitation',
  quote = 'test'
): RedFlag {
  return { category, description: 'test', severity, quote };
}

describe('computeSeverity', () => {
  it('returns low for zero red flags', () => {
    expect(computeSeverity([])).toBe('low');
  });
  it('returns low for low-only flags', () => {
    expect(computeSeverity([makeFlag('low'), makeFlag('low', 'automatic_renewal')])).toBe('low');
  });
  it('returns medium when the worst verified flag is medium', () => {
    expect(computeSeverity([makeFlag('medium'), makeFlag('low', 'automatic_renewal')])).toBe('medium');
  });
  it('returns high for any verified high flag', () => {
    expect(computeSeverity([makeFlag('high', 'arbitration_clause')])).toBe('high');
  });
  it('returns high for several high flags without a high-risk category', () => {
    expect(
      computeSeverity([
        makeFlag('high', 'arbitration_clause'),
        makeFlag('high', 'class_action_waiver'),
        makeFlag('high', 'no_deletion_right'),
      ])
    ).toBe('high');
  });
  it('returns critical for 2+ high categories including a high-risk one', () => {
    for (const risky of ['data_selling', 'biometric_data', 'ai_training'] as const)
      expect(computeSeverity([makeFlag('high', risky), makeFlag('high', 'arbitration_clause')])).toBe(
        'critical'
      );
  });
  it('does not inflate when the same category repeats across chunks', () => {
    const repeated = Array.from({ length: 10 }, () => makeFlag('high', 'data_selling'));
    expect(computeSeverity(repeated)).toBe('high');
  });
  it('ignores flags without a verified quotation', () => {
    expect(computeSeverity([makeFlag('high', 'data_selling', ''), makeFlag('low')])).toBe('low');
    expect(
      computeSeverity([makeFlag('high', 'data_selling', '  '), makeFlag('high', 'arbitration_clause')])
    ).toBe('high');
  });
});

describe('deduplicateRedFlagsBySeverity with verification', () => {
  it('prefers a verified flag over a higher-severity unverified one', () => {
    const [flag] = deduplicateRedFlagsBySeverity([
      makeFlag('high', 'data_selling', ''),
      makeFlag('medium', 'data_selling', 'We share data with partners.'),
    ]);
    expect(flag).toMatchObject({ severity: 'medium', quote: 'We share data with partners.' });
  });
});
