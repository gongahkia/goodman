// use chrome.storage directly — webextension-polyfill crashes in MV3 service workers
import { ok, err } from './result';
import type { Result } from './result';
import type { Settings, ProviderConfig } from './messages';
import { STORAGE_VERSION } from './constants';
import { DEFAULT_MODELS, LEGACY_DEFAULT_MODELS } from '@providers/models';
import type { PageAnalysisRecord } from './page-analysis';
import type { AgreementDocument } from './documents';
import {
  DEFAULT_DOMAIN_PREFERENCES,
  normalizeDomainPreferences,
  type DomainPreferences,
} from './domain-preferences';
import { DEFAULT_CLAUSE_TAXONOMY_WEIGHTS, normalizeClauseTaxonomyWeights } from './clause-taxonomy';
import { normalizeTextRetention, normalizeVersionHistory } from '@versioning/history-data';
import { isHistoryDomain } from '@versioning/history-data';
import {
  normalizePageAnalysis,
  normalizePageAnalysisTabs,
  normalizePendingNotifications,
  normalizeTermsMonitors,
} from './page-state-validation';

export interface CachedSummary {
  summary: StoredSummary;
  domain: string;
  textHash: string;
  timestamp: number;
  contextHash?: string;
}

export interface StoredSummary {
  summary: string;
  keyPoints: string[];
  redFlags: StoredRedFlag[];
  severity: 'low' | 'medium' | 'high' | 'critical';
  tldr?: string;
}

export interface StoredRedFlag {
  category: string;
  description: string;
  severity: 'low' | 'medium' | 'high';
  quote: string;
}

export interface VersionEntry {
  document?: AgreementDocument;
  lastCheckedAt?: number;
  domain: string;
  textHash: string;
  summary: StoredSummary;
  timestamp: number;
  version: number;
  sourceText?: string;
}

/** Opt-in background check of one domain's legal page; text fingerprints only, no provider calls. */
export interface TermsMonitor {
  url: string;
  baselineHash: string | null;
  lastCheckedAt: number;
  lastChangedAt: number | null;
  failures: number;
}

export interface PendingNotification {
  domain: string;
  addedRedFlags: number;
  timestamp: number;
  viewed: boolean;
}

export interface StorageSchema {
  settings: Settings;
  cache: Record<string, CachedSummary>;
  pageAnalysis: Record<string, PageAnalysisRecord>;
  pageAnalysisTabs: Record<string, string>;
  versionHistory: Record<string, VersionEntry[]>;
  textRetention: Record<string, boolean>;
  termsMonitors: Record<string, TermsMonitor>;
  domainNotificationPreferences: Record<string, boolean>;
  domainPreferences: Record<string, DomainPreferences>;
  domainBlacklist: string[];
  dismissedConsentWarnings: Record<string, number>;
  pendingNotifications: PendingNotification[];
  onboardingCompleted: boolean;
  storageVersion: number;
}

export const DEFAULT_PROVIDER_CONFIG: ProviderConfig = {
  apiKey: '',
  model: '',
};

export const DEFAULT_SETTINGS: Settings = {
  analysisMode: 'ask',
  activeProvider: 'openai',
  providers: {
    openai: { apiKey: '', model: DEFAULT_MODELS.openai },
    claude: { apiKey: '', model: DEFAULT_MODELS.claude },
    gemini: { apiKey: '', model: DEFAULT_MODELS.gemini },
    ollama: { apiKey: '', model: '', baseUrl: 'http://localhost:11434' },
    custom: { apiKey: '', model: '', baseUrl: '' },
    fixture: { apiKey: '', model: 'fixture-v1' },
  },
  detectionSensitivity: 'conservative',
  darkMode: 'auto',
  notifyOnChange: true,
  corpusContribution: {
    enabled: false,
  },
  clauseTaxonomyWeights: DEFAULT_CLAUSE_TAXONOMY_WEIGHTS,
};

const STORAGE_DEFAULTS: StorageSchema = {
  settings: DEFAULT_SETTINGS,
  cache: {},
  pageAnalysis: {},
  pageAnalysisTabs: {},
  versionHistory: {},
  textRetention: {},
  termsMonitors: {},
  domainNotificationPreferences: {},
  domainPreferences: {},
  domainBlacklist: [],
  dismissedConsentWarnings: {},
  pendingNotifications: [],
  onboardingCompleted: false,
  storageVersion: STORAGE_VERSION,
};

type MigrationFn = () => Promise<void>;

const MIGRATIONS: Record<number, MigrationFn> = {
  // 4 -> 5: replace retired shipped default models, only where the user kept the old default
  4: async () => {
    const result = await chrome.storage.local.get('settings');
    const settings = result['settings'] as Record<string, unknown> | undefined;
    const providers = settings?.['providers'] as Record<string, ProviderConfig> | undefined;
    if (!settings || !providers) return;
    let changed = false;
    for (const name of Object.keys(LEGACY_DEFAULT_MODELS) as Array<keyof typeof LEGACY_DEFAULT_MODELS>) {
      const config = providers[name];
      if (config && config.model === LEGACY_DEFAULT_MODELS[name]) {
        providers[name] = { ...config, model: DEFAULT_MODELS[name] };
        changed = true;
      }
    }
    if (changed) await chrome.storage.local.set({ settings: { ...settings, providers } });
  },
  // 3 -> 4: text retention is local and opt-in; discard unknown/legacy text fields.
  3: () =>
    withStorageLock('versionHistory', async () => {
      const raw = await chrome.storage.local.get(['versionHistory', 'textRetention']);
      const textRetention = normalizeTextRetention(raw.textRetention);
      await chrome.storage.local.set({
        textRetention,
        versionHistory: normalizeVersionHistory(raw.versionHistory, textRetention),
      });
    }),
  // 1 → 2: strip fullText from versionHistory entries
  1: async () => {
    const result = await chrome.storage.local.get('versionHistory');
    const history = (result['versionHistory'] ?? {}) as Record<
      string,
      Array<Record<string, unknown>>
    >;
    let changed = false;
    for (const entries of Object.values(history)) {
      if (!Array.isArray(entries)) continue;
      for (const entry of entries) {
        if (entry && typeof entry === 'object' && 'fullText' in entry) {
          delete entry['fullText'];
          changed = true;
        }
      }
    }
    if (changed) {
      await chrome.storage.local.set({ versionHistory: history });
    }
  },
  // 2 -> 3: remove legacy hosted-provider settings
  2: async () => {
    const result = await chrome.storage.local.get('settings');
    const settings = result['settings'] as Record<string, unknown> | undefined;
    if (!settings) return;

    const providers = {
      ...((settings['providers'] as Record<string, ProviderConfig> | undefined) ?? {}),
    };
    delete providers['hosted'];
    const activeProvider = parseActiveProvider(settings['activeProvider']);

    await chrome.storage.local.set({
      settings: {
        activeProvider,
        providers: {
          ...DEFAULT_SETTINGS.providers,
          ...providers,
        },
        detectionSensitivity:
          settings['detectionSensitivity'] ?? DEFAULT_SETTINGS.detectionSensitivity,
        darkMode: settings['darkMode'] ?? DEFAULT_SETTINGS.darkMode,
        notifyOnChange: settings['notifyOnChange'] ?? DEFAULT_SETTINGS.notifyOnChange,
        corpusContribution: parseCorpusContributionSettings(settings['corpusContribution']),
        clauseTaxonomyWeights: normalizeClauseTaxonomyWeights(settings['clauseTaxonomyWeights']),
      },
    });
  },
};

export async function runMigrations(): Promise<void> {
  const raw = await chrome.storage.local.get('storageVersion');
  let current = (typeof raw['storageVersion'] === 'number' ? raw['storageVersion'] : 0) as number;
  while (current < STORAGE_VERSION) {
    const migrate = MIGRATIONS[current];
    if (migrate) await migrate();
    current++;
    await chrome.storage.local.set({ storageVersion: current });
  }
}

const PAGE_ANALYSIS_TTL_MS = 1000 * 60 * 60 * 24 * 14;
const MAX_PAGE_ANALYSIS_RECORDS = 100;
const MAX_PAGE_ANALYSIS_RECORDS_PER_DOMAIN = 10;

export async function getStorage<K extends keyof StorageSchema>(
  key: K
): Promise<Result<StorageSchema[K], Error>> {
  try {
    const result = await chrome.storage.local.get(key);
    const value = result[key] as StorageSchema[K] | undefined;
    if (key === 'settings') {
      return ok(normalizeSettings(value as Settings | undefined) as StorageSchema[K]);
    }
    if (key === 'pageAnalysis') return ok(normalizePageAnalysis(value) as StorageSchema[K]);
    if (key === 'pageAnalysisTabs') return ok(normalizePageAnalysisTabs(value) as StorageSchema[K]);
    if (key === 'pendingNotifications')
      return ok(normalizePendingNotifications(value) as StorageSchema[K]);
    if (key === 'termsMonitors') return ok(normalizeTermsMonitors(value) as StorageSchema[K]);
    if (key === 'domainBlacklist')
      return ok((Array.isArray(value) ? value.filter(isHistoryDomain) : []) as StorageSchema[K]);
    return ok(value ?? STORAGE_DEFAULTS[key]);
  } catch (e) {
    return err(e instanceof Error ? e : new Error(String(e)));
  }
}

function normalizeSettings(settings: Settings | undefined): Settings {
  if (!settings) return DEFAULT_SETTINGS;

  const activeProvider = parseActiveProvider(settings.activeProvider);
  const providers = {
    ...DEFAULT_SETTINGS.providers,
    ...(settings.providers ?? {}),
  };
  delete providers['hosted'];

  return {
    activeProvider,
    analysisMode: ['detect_only', 'ask', 'automatic'].includes(settings.analysisMode)
      ? settings.analysisMode
      : 'ask',
    providers,
    detectionSensitivity: settings.detectionSensitivity ?? DEFAULT_SETTINGS.detectionSensitivity,
    darkMode: settings.darkMode ?? DEFAULT_SETTINGS.darkMode,
    notifyOnChange: settings.notifyOnChange ?? DEFAULT_SETTINGS.notifyOnChange,
    corpusContribution: parseCorpusContributionSettings(settings.corpusContribution),
    clauseTaxonomyWeights: normalizeClauseTaxonomyWeights(settings.clauseTaxonomyWeights),
  };
}

function parseCorpusContributionSettings(value: unknown): Settings['corpusContribution'] {
  if (!value || typeof value !== 'object') return DEFAULT_SETTINGS.corpusContribution;
  const enabled = (value as { enabled?: unknown }).enabled === true;
  return { enabled };
}

function parseActiveProvider(value: unknown): Settings['activeProvider'] {
  switch (value) {
    case 'openai':
    case 'claude':
    case 'gemini':
    case 'ollama':
    case 'custom':
    case 'fixture':
      return value;
    default:
      return DEFAULT_SETTINGS.activeProvider;
  }
}

export async function setStorage<K extends keyof StorageSchema>(
  key: K,
  value: StorageSchema[K]
): Promise<Result<void, Error>> {
  try {
    await chrome.storage.local.set({ [key]: value });
    return ok(undefined);
  } catch (e) {
    return err(e instanceof Error ? e : new Error(String(e)));
  }
}

const writeLocks = new Map<string, Promise<void>>();
export async function withStorageLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = writeLocks.get(key) ?? Promise.resolve();
  let resolve: () => void;
  const next = new Promise<void>((r) => {
    resolve = r;
  });
  writeLocks.set(key, next);
  await prev;
  try {
    return await fn();
  } finally {
    resolve!();
    if (writeLocks.get(key) === next) writeLocks.delete(key);
  }
}

export async function getPageAnalysis(tabId: number): Promise<PageAnalysisRecord | null> {
  const [pageAnalysisResult, pageAnalysisTabsResult] = await Promise.all([
    getStorage('pageAnalysis'),
    getStorage('pageAnalysisTabs'),
  ]);
  if (!pageAnalysisResult.ok || !pageAnalysisTabsResult.ok) return null;

  const pageKey = pageAnalysisTabsResult.data[String(tabId)];
  if (!pageKey) return null;

  return pageAnalysisResult.data[pageKey] ?? null;
}

export function setPageAnalysisRecord(
  record: PageAnalysisRecord,
  isCurrent?: () => boolean
): Promise<Result<void, Error>> {
  return withStorageLock('pageAnalysis', async () => {
    const [pageAnalysisResult, pageAnalysisTabsResult] = await Promise.all([
      getStorage('pageAnalysis'),
      getStorage('pageAnalysisTabs'),
    ]);
    if (!pageAnalysisResult.ok) return pageAnalysisResult;
    if (!pageAnalysisTabsResult.ok) return pageAnalysisTabsResult;

    const pageKey = getPageAnalysisKey(record.url);
    const nextPageAnalysis = {
      ...pageAnalysisResult.data,
      [pageKey]: record,
    };
    const nextPageAnalysisTabs =
      record.tabId >= 0
        ? {
            ...pageAnalysisTabsResult.data,
            [String(record.tabId)]: pageKey,
          }
        : pageAnalysisTabsResult.data;
    const { pageAnalysis, pageAnalysisTabs } = prunePageAnalysisMaps(
      nextPageAnalysis,
      nextPageAnalysisTabs
    );

    try {
      if (isCurrent && !isCurrent()) return err(new Error('Page analysis was superseded'));
      await chrome.storage.local.set({
        pageAnalysis,
        pageAnalysisTabs,
      });
      return ok(undefined);
    } catch (e) {
      return err(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

export function removePageAnalysis(tabId: number): Promise<Result<void, Error>> {
  return withStorageLock('pageAnalysis', async () => {
    const [pageAnalysisResult, pageAnalysisTabsResult] = await Promise.all([
      getStorage('pageAnalysis'),
      getStorage('pageAnalysisTabs'),
    ]);
    if (!pageAnalysisResult.ok) return pageAnalysisResult;
    if (!pageAnalysisTabsResult.ok) return pageAnalysisTabsResult;

    const pageAnalysis = { ...pageAnalysisResult.data };
    const pageAnalysisTabs = { ...pageAnalysisTabsResult.data };
    const tabKey = String(tabId);
    const pageKey = pageAnalysisTabs[tabKey];

    delete pageAnalysisTabs[tabKey];
    if (
      pageKey &&
      !Object.values(pageAnalysisTabs).some((mappedPageKey) => mappedPageKey === pageKey)
    ) {
      delete pageAnalysis[pageKey];
    }
    const prunedState = prunePageAnalysisMaps(pageAnalysis, pageAnalysisTabs);

    try {
      await chrome.storage.local.set({
        pageAnalysis: prunedState.pageAnalysis,
        pageAnalysisTabs: prunedState.pageAnalysisTabs,
      });
      return ok(undefined);
    } catch (e) {
      return err(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

export async function getPageAnalysisByUrl(url: string): Promise<PageAnalysisRecord | null> {
  const result = await getStorage('pageAnalysis');
  if (!result.ok) return null;

  return result.data[getPageAnalysisKey(url)] ?? null;
}

export async function setPageAnalysisByUrl(
  url: string,
  record: PageAnalysisRecord
): Promise<Result<void, Error>> {
  return setPageAnalysisRecord({
    ...record,
    url,
  });
}

export function prunePageAnalysisState(): Promise<Result<void, Error>> {
  return withStorageLock('pageAnalysis', async () => {
    try {
      const raw = await chrome.storage.local.get(['pageAnalysis', 'pageAnalysisTabs']);
      const prunedState = prunePageAnalysisMaps(
        normalizePageAnalysis(raw.pageAnalysis),
        normalizePageAnalysisTabs(raw.pageAnalysisTabs)
      );
      if (
        JSON.stringify(prunedState.pageAnalysis) === JSON.stringify(raw.pageAnalysis ?? {}) &&
        JSON.stringify(prunedState.pageAnalysisTabs) === JSON.stringify(raw.pageAnalysisTabs ?? {})
      )
        return ok(undefined);
      await chrome.storage.local.set(prunedState);
      return ok(undefined);
    } catch (e) {
      return err(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

export async function getDomainNotificationPreference(domain: string): Promise<boolean> {
  const result = await getStorage('domainNotificationPreferences');
  if (!result.ok) return true;

  return result.data[domain] ?? true;
}

export function setDomainNotificationPreference(
  domain: string,
  enabled: boolean
): Promise<Result<void, Error>> {
  return withStorageLock('domainNotificationPreferences', async () => {
    const result = await getStorage('domainNotificationPreferences');
    if (!result.ok) return result;

    const preferences = {
      ...result.data,
      [domain]: enabled,
    };

    return setStorage('domainNotificationPreferences', preferences);
  });
}

export async function getAllDomainPreferences(): Promise<Record<string, DomainPreferences>> {
  try {
    const area = getDomainPreferenceStorageArea();
    const result = await area.get('domainPreferences');
    return normalizeDomainPreferencesMap(result['domainPreferences']);
  } catch {
    return {};
  }
}

export async function getDomainPreferences(domain: string): Promise<DomainPreferences> {
  const preferences = await getAllDomainPreferences();
  return preferences[domain] ?? { ...DEFAULT_DOMAIN_PREFERENCES };
}

export function setDomainPreferences(
  domain: string,
  preferences: DomainPreferences
): Promise<Result<void, Error>> {
  return withStorageLock('domainPreferences', async () => {
    try {
      const area = getDomainPreferenceStorageArea();
      const current = await getAllDomainPreferences();
      await area.set({
        domainPreferences: {
          ...current,
          [domain]: normalizeDomainPreferences(preferences),
        },
      });
      return ok(undefined);
    } catch (e) {
      return err(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

function normalizeDomainPreferencesMap(value: unknown): Record<string, DomainPreferences> {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([domain, preferences]) => [
      domain,
      normalizeDomainPreferences(preferences),
    ])
  );
}

type DomainPreferenceStorageArea = Pick<typeof chrome.storage.local, 'get' | 'set'>;

function getDomainPreferenceStorageArea(): DomainPreferenceStorageArea {
  return chrome.storage.sync ?? chrome.storage.local;
}

function getPageAnalysisKey(url: string): string {
  return url;
}

function prunePageAnalysisMaps(
  pageAnalysis: Record<string, PageAnalysisRecord>,
  pageAnalysisTabs: Record<string, string>,
  now = Date.now()
): {
  pageAnalysis: Record<string, PageAnalysisRecord>;
  pageAnalysisTabs: Record<string, string>;
} {
  const referencedKeys = new Set(Object.values(pageAnalysisTabs));
  const entries = Object.entries(pageAnalysis).filter(([, record]) => {
    return referencedKeys.has(getPageAnalysisKey(record.url)) || !isPageAnalysisStale(record, now);
  });

  const keptEntries = enforcePageAnalysisLimits(entries, referencedKeys);
  const keptKeys = new Set(keptEntries.map(([key]) => key));
  const prunedTabs = Object.fromEntries(
    Object.entries(pageAnalysisTabs).filter(([, pageKey]) => keptKeys.has(pageKey))
  );

  return {
    pageAnalysis: Object.fromEntries(keptEntries),
    pageAnalysisTabs: prunedTabs,
  };
}

function enforcePageAnalysisLimits(
  entries: Array<[string, PageAnalysisRecord]>,
  referencedKeys: Set<string>
): Array<[string, PageAnalysisRecord]> {
  const referencedEntries = entries.filter(([key]) => referencedKeys.has(key));
  const unreferencedEntries = entries
    .filter(([key]) => !referencedKeys.has(key))
    .sort((left, right) => right[1].updatedAt - left[1].updatedAt);

  const keptUnreferencedEntries: Array<[string, PageAnalysisRecord]> = [];
  const perDomainCounts = new Map<string, number>();

  for (const entry of unreferencedEntries) {
    const domainCount = perDomainCounts.get(entry[1].domain) ?? 0;
    if (domainCount >= MAX_PAGE_ANALYSIS_RECORDS_PER_DOMAIN) {
      continue;
    }

    keptUnreferencedEntries.push(entry);
    perDomainCounts.set(entry[1].domain, domainCount + 1);

    if (keptUnreferencedEntries.length >= MAX_PAGE_ANALYSIS_RECORDS) {
      break;
    }
  }

  return [...referencedEntries, ...keptUnreferencedEntries];
}

function isPageAnalysisStale(record: PageAnalysisRecord, now = Date.now()): boolean {
  return now - record.updatedAt > PAGE_ANALYSIS_TTL_MS;
}
