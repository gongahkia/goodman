import { ok, err } from '@shared/result';
import type { Result } from '@shared/result';
import { InvalidResponseError } from '@shared/errors';
import type { TCGuardError } from '@shared/errors';
import type { Summary, RedFlag, RedFlagCategory, Severity, RedFlagSeverity } from './types';

const VALID_CATEGORIES: RedFlagCategory[] = [
  'data_selling',
  'arbitration_clause',
  'class_action_waiver',
  'automatic_renewal',
  'biometric_data',
  'third_party_sharing',
  'jurisdiction_change',
  'liability_limitation',
  'content_ownership_transfer',
  'unilateral_changes',
  'no_deletion_right',
  'location_tracking',
  'data_retention',
  'ai_training',
  'government_disclosure',
];

const VALID_SEVERITIES: Severity[] = ['low', 'medium', 'high', 'critical'];
const VALID_FLAG_SEVERITIES: RedFlagSeverity[] = ['low', 'medium', 'high'];

/** JSON schema for provider structured-output modes; mirrors SYSTEM_PROMPT's shape. */
export const SUMMARY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    tldr: { type: 'string' },
    summary: { type: 'string' },
    keyPoints: { type: 'array', items: { type: 'string' } },
    redFlags: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: VALID_CATEGORIES },
          description: { type: 'string' },
          severity: { type: 'string', enum: VALID_FLAG_SEVERITIES },
          quote: { type: 'string' },
        },
        required: ['category', 'description', 'severity', 'quote'],
        additionalProperties: false,
      },
    },
    severity: { type: 'string', enum: VALID_SEVERITIES },
  },
  required: ['tldr', 'summary', 'keyPoints', 'redFlags', 'severity'],
  additionalProperties: false,
} as const;

export function parseSummaryResponse(raw: string): Result<Summary, TCGuardError> {
  try {
    const cleaned = extractJsonObject(raw);
    const parsed = JSON.parse(cleaned) as unknown;

    if (!parsed || typeof parsed !== 'object') {
      return err(new InvalidResponseError('Response is not an object'));
    }

    const obj = parsed as Record<string, unknown>;
    const summary = parseSummaryObject(obj);
    return ok(summary);
  } catch (e) {
    if (e instanceof InvalidResponseError) return err(e);
    return err(new InvalidResponseError('Failed to parse JSON response'));
  }
}

export function parseSummaryObject(raw: unknown): Summary {
  if (!raw || typeof raw !== 'object') {
    throw new InvalidResponseError('Response is not an object');
  }

  return validateSummary(raw as Record<string, unknown>);
}

function validateSummary(obj: Record<string, unknown>): Summary {
  if (typeof obj['summary'] !== 'string' || !obj['summary'].trim()) {
    throw new InvalidResponseError('Response has no usable summary');
  }
  const summary = obj['summary'];

  const keyPoints = Array.isArray(obj['keyPoints'])
    ? (obj['keyPoints'] as unknown[]).filter((p): p is string => typeof p === 'string')
    : [];

  const redFlags = Array.isArray(obj['redFlags'])
    ? (obj['redFlags'] as unknown[]).map(validateRedFlag).filter((f): f is RedFlag => f !== null)
    : [];

  const severity = VALID_SEVERITIES.includes(obj['severity'] as Severity)
    ? (obj['severity'] as Severity)
    : 'medium';

  const tldr = typeof obj['tldr'] === 'string' ? obj['tldr'] : undefined;

  return { summary, keyPoints, redFlags, severity, ...(tldr ? { tldr } : {}) };
}

function validateRedFlag(raw: unknown): RedFlag | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const category = VALID_CATEGORIES.includes(obj['category'] as RedFlagCategory)
    ? (obj['category'] as RedFlagCategory)
    : null;

  if (!category) return null;

  const description = typeof obj['description'] === 'string' ? obj['description'] : '';
  const severity = VALID_FLAG_SEVERITIES.includes(obj['severity'] as RedFlagSeverity)
    ? (obj['severity'] as RedFlagSeverity)
    : 'medium';
  const quote = typeof obj['quote'] === 'string' ? obj['quote'] : '';

  return { category, description, severity, quote };
}

function extractJsonObject(raw: string): string {
  const first = raw.indexOf('{');
  const last = raw.lastIndexOf('}');
  if (first === -1 || last === -1 || last <= first) {
    return raw.trim(); // let JSON.parse surface the error
  }
  return raw.slice(first, last + 1);
}
