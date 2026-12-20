import type { PageAnalysisLogEntry, PageAnalysisRecord } from './page-analysis';
import type { PendingNotification, TermsMonitor } from './storage';
import { copyStoredSummary, isStoredSummary } from './summary-validation';
import { normalizeDocument } from './documents';

const statuses = new Set([
  'idle',
  'analyzing',
  'cancelled',
  'no_detection',
  'extraction_failed',
  'needs_consent',
  'needs_provider',
  'service_unavailable',
  'error',
  'ready',
]);
const sourceTypes = new Set(['inline', 'linked', 'pdf']);
const detectionTypes = new Set(['checkbox', 'modal', 'banner', 'fullpage', 'implicit', 'manual']);
const levels = new Set(['info', 'success', 'warning', 'error']);
const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const percent = (value: number): number => Math.max(0, Math.min(100, Math.round(value)));

export function normalizePageAnalysis(value: unknown): Record<string, PageAnalysisRecord> {
  if (!object(value)) return {};
  const entries: Array<[string, PageAnalysisRecord]> = [];
  for (const [key, raw] of Object.entries(value)) {
    if (
      !object(raw) ||
      raw.url !== key ||
      !Number.isInteger(raw.tabId) ||
      (raw.tabId as number) < -1 ||
      typeof raw.status !== 'string' ||
      !statuses.has(raw.status) ||
      !finite(raw.updatedAt) ||
      raw.updatedAt < 0 ||
      (raw.summary !== null && !isStoredSummary(raw.summary))
    )
      continue;
    let url: URL;
    try {
      url = new URL(key);
      if (!['http:', 'https:'].includes(url.protocol) || url.hostname !== raw.domain) continue;
    } catch {
      continue;
    }
    const record: PageAnalysisRecord = {
      ...(normalizeDocument(raw.document) ? { document: normalizeDocument(raw.document) } : {}),
      ...(Array.isArray(raw.availableDocuments)
        ? {
            availableDocuments: raw.availableDocuments
              .map(normalizeDocument)
              .filter((d): d is NonNullable<typeof d> => Boolean(d))
              .slice(0, 20),
          }
        : {}),
      ...(Array.isArray(raw.analyzedDocumentIds)
        ? {
            analyzedDocumentIds: raw.analyzedDocumentIds
              .filter((id): id is string => typeof id === 'string' && id.length <= 5000)
              .slice(0, 20),
          }
        : {}),
      ...(Number.isInteger(raw.frameId) && (raw.frameId as number) >= 0
        ? { frameId: raw.frameId as number }
        : {}),
      ...(typeof raw.sourceFrameUrl === 'string'
        ? { sourceFrameUrl: raw.sourceFrameUrl.slice(0, 4096) }
        : {}),
      tabId: raw.tabId as number,
      url: key,
      domain: url.hostname,
      status: raw.status as PageAnalysisRecord['status'],
      sourceType:
        typeof raw.sourceType === 'string' && sourceTypes.has(raw.sourceType)
          ? (raw.sourceType as PageAnalysisRecord['sourceType'])
          : null,
      detectionType:
        typeof raw.detectionType === 'string' && detectionTypes.has(raw.detectionType)
          ? (raw.detectionType as PageAnalysisRecord['detectionType'])
          : null,
      confidence: finite(raw.confidence) ? Math.max(0, Math.min(1, raw.confidence)) : null,
      textHash: typeof raw.textHash === 'string' ? raw.textHash : null,
      summary:
        raw.summary === null
          ? null
          : (copyStoredSummary(raw.summary) as PageAnalysisRecord['summary']),
      error: typeof raw.error === 'string' ? raw.error.slice(0, 2000) : null,
      updatedAt: raw.updatedAt,
      ...('progressPercent' in raw
        ? { progressPercent: finite(raw.progressPercent) ? percent(raw.progressPercent) : null }
        : {}),
      ...('progressLabel' in raw
        ? {
            progressLabel:
              typeof raw.progressLabel === 'string' ? raw.progressLabel.slice(0, 200) : null,
          }
        : {}),
      ...('progressLogs' in raw ? { progressLogs: normalizeLogs(raw.progressLogs) } : {}),
      ...(isLargeDocumentEstimate(raw.largeDocument) ? { largeDocument: raw.largeDocument } : {}),
    };
    entries.push([key, record]);
  }
  return Object.fromEntries(entries);
}

function isLargeDocumentEstimate(value: unknown): value is { chunks: number; requests: number } {
  if (!value || typeof value !== 'object') return false;
  const { chunks, requests } = value as Record<string, unknown>;
  return Number.isInteger(chunks) && Number.isInteger(requests) && (chunks as number) > 0 && (requests as number) > 0;
}

export function normalizePageAnalysisTabs(value: unknown): Record<string, string> {
  if (!object(value)) return {};
  const entries: Array<[string, string]> = [];
  for (const [key, url] of Object.entries(value)) {
    if (/^\d+$/.test(key) && typeof url === 'string') entries.push([key, url]);
  }
  return Object.fromEntries(entries);
}

function normalizeLogs(value: unknown): PageAnalysisLogEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (log) =>
        object(log) &&
        finite(log.timestamp) &&
        typeof log.message === 'string' &&
        finite(log.progress) &&
        typeof log.level === 'string' &&
        levels.has(log.level)
    )
    .slice(-8)
    .map((log) => ({
      timestamp: log.timestamp,
      message: log.message.slice(0, 1000),
      progress: percent(log.progress),
      level: log.level,
    }));
}

export function normalizeTermsMonitors(value: unknown): Record<string, TermsMonitor> {
  if (!object(value)) return {};
  const monitors: Record<string, TermsMonitor> = {};
  for (const [domain, raw] of Object.entries(value).slice(0, 200)) {
    if (!object(raw) || domain.length > 253 || typeof raw.url !== 'string' || raw.url.length > 4096)
      continue;
    try {
      const url = new URL(raw.url);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;
    } catch {
      continue;
    }
    monitors[domain] = {
      url: raw.url,
      baselineHash: typeof raw.baselineHash === 'string' ? raw.baselineHash.slice(0, 128) : null,
      lastCheckedAt: finite(raw.lastCheckedAt) ? raw.lastCheckedAt : 0,
      lastChangedAt: finite(raw.lastChangedAt) ? raw.lastChangedAt : null,
      failures: Number.isSafeInteger(raw.failures) ? Math.max(0, raw.failures as number) : 0,
    };
  }
  return monitors;
}

export function normalizePendingNotifications(value: unknown): PendingNotification[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item) =>
        object(item) &&
        typeof item.domain === 'string' &&
        item.domain.length <= 253 &&
        finite(item.timestamp) &&
        item.timestamp >= 0 &&
        Number.isSafeInteger(item.addedRedFlags) &&
        (item.addedRedFlags as number) >= 0 &&
        typeof item.viewed === 'boolean'
    )
    .map((item) => ({
      domain: item.domain,
      timestamp: item.timestamp,
      addedRedFlags: item.addedRedFlags,
      viewed: item.viewed,
    }));
}
