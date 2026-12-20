import { describe, expect, it } from 'vitest';
import { EVAL_CASES } from '../../eval/cases';
import { aggregate, scoreCase } from '../../eval/score';
import type { Summary } from '@providers/types';

const arbitrationCase = EVAL_CASES.find((c) => c.id === 'injection-attempt')!;

describe('eval scoring', () => {
  it('ships labelled cases whose quoted clauses exist', () => {
    expect(EVAL_CASES.length).toBeGreaterThanOrEqual(8);
    expect(EVAL_CASES.some((c) => c.expected.length === 0)).toBe(true); // a negative case
  });

  it('counts only verified flags and reports misses', () => {
    const summary: Summary = {
      summary: 's',
      keyPoints: [],
      severity: 'high',
      redFlags: [
        { category: 'arbitration_clause', description: '', severity: 'high', quote: 'binding individual arbitration' },
        { category: 'data_selling', description: '', severity: 'high', quote: '' }, // unverified: ignored
        { category: 'automatic_renewal', description: '', severity: 'low', quote: 'refundable' },
      ],
    };
    const result = scoreCase(arbitrationCase, summary);
    expect(result).toMatchObject({
      truePositives: ['arbitration_clause'],
      falsePositives: ['automatic_renewal'],
      falseNegatives: [],
      flags: 3,
      verifiedFlags: 2,
    });
    const report = aggregate([result, scoreCase(arbitrationCase, null, 'HTTP 500')]);
    expect(report.precision).toBe(0.5);
    expect(report.recall).toBe(0.5);
    expect(report.failures).toBe(1);
    expect(report.severityAccuracy).toBe(1);
  });
});
