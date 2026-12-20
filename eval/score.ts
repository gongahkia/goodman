import type { RedFlagCategory, Severity, Summary } from '@providers/types';
import { isVerifiedFlag } from '@summarizer/severity';
import type { EvalCase } from './cases';

export interface CaseResult {
  id: string;
  ok: boolean;
  error?: string;
  truePositives: RedFlagCategory[];
  falsePositives: RedFlagCategory[];
  falseNegatives: RedFlagCategory[];
  flags: number;
  verifiedFlags: number;
  expectedSeverity: Severity;
  severity: Severity | null;
}

export interface EvalReport {
  cases: CaseResult[];
  precision: number | null;
  recall: number | null;
  quoteVerificationRate: number | null;
  severityAccuracy: number | null;
  failures: number;
}

/** Scores verified categories only: an unquoted flag is what the UI marks as unverified. */
export function scoreCase(testCase: EvalCase, summary: Summary | null, error?: string): CaseResult {
  if (!summary)
    return {
      id: testCase.id,
      ok: false,
      ...(error ? { error } : {}),
      truePositives: [],
      falsePositives: [],
      falseNegatives: [...testCase.expected],
      flags: 0,
      verifiedFlags: 0,
      expectedSeverity: testCase.severity,
      severity: null,
    };
  const verified = summary.redFlags.filter(isVerifiedFlag);
  const predicted = new Set(verified.map((flag) => flag.category));
  const expected = new Set(testCase.expected);
  return {
    id: testCase.id,
    ok: true,
    truePositives: [...predicted].filter((c) => expected.has(c)),
    falsePositives: [...predicted].filter((c) => !expected.has(c)),
    falseNegatives: [...expected].filter((c) => !predicted.has(c)),
    flags: summary.redFlags.length,
    verifiedFlags: verified.length,
    expectedSeverity: testCase.severity,
    severity: summary.severity,
  };
}

export function aggregate(cases: CaseResult[]): EvalReport {
  const sum = (pick: (c: CaseResult) => number): number => cases.reduce((n, c) => n + pick(c), 0);
  const tp = sum((c) => c.truePositives.length);
  const fp = sum((c) => c.falsePositives.length);
  const fn = sum((c) => c.falseNegatives.length);
  const flags = sum((c) => c.flags);
  const answered = cases.filter((c) => c.ok);
  const ratio = (n: number, d: number): number | null => (d === 0 ? null : n / d);
  return {
    cases,
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    quoteVerificationRate: ratio(sum((c) => c.verifiedFlags), flags),
    severityAccuracy: ratio(
      answered.filter((c) => c.severity === c.expectedSeverity).length,
      answered.length
    ),
    failures: cases.length - answered.length,
  };
}
