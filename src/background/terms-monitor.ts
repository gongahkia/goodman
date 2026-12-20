import { getStorage, setStorage, withStorageLock, type TermsMonitor } from '@shared/storage';
import { fetchBounded } from '@shared/network';
import { computeTextHash } from '@summarizer/cache';
import { getVersionHistory } from '@versioning/schema';
import { notifyTextChange } from '@versioning/notifications';
import { parsePdfBytes, MAX_PDF_BYTES } from '@shared/pdf-parser';

export const TERMS_MONITOR_ALARM = 'terms-monitor';
const CHECK_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000; // every 3 days per domain
const MAX_CHECKS_PER_RUN = 5;
const MAX_FAILURES = 5; // stop retrying a dead URL; user can re-enable
const OFFSCREEN_PATH = 'src/offscreen/index.html';

export type MarkupExtractor = (markup: string, mime: string) => Promise<string>;

/** Turn monitoring on (baseline captured immediately) or off for a domain. */
export async function setTermsMonitor(
  domain: string,
  enabled: boolean,
  extract: MarkupExtractor = extractMarkupText
): Promise<{ ok: true; url: string | null } | { ok: false; error: string }> {
  if (!enabled) {
    await updateMonitors((monitors) => {
      delete monitors[domain];
    });
    return { ok: true, url: null };
  }
  const url = await monitoredUrlFor(domain);
  if (!url) return { ok: false, error: 'Analyze an agreement on this site first.' };
  await updateMonitors((monitors) => {
    monitors[domain] = { url, baselineHash: null, lastCheckedAt: 0, lastChangedAt: null, failures: 0 };
  });
  await checkMonitor(domain, extract);
  return { ok: true, url };
}

/** Check monitors that are due; called from the alarm. */
export async function runTermsMonitors(
  now = Date.now(),
  extract: MarkupExtractor = extractMarkupText
): Promise<number> {
  const result = await getStorage('termsMonitors');
  if (!result.ok) return 0;
  const due = Object.entries(result.data)
    .filter(([, m]) => m.failures < MAX_FAILURES && now - m.lastCheckedAt >= CHECK_INTERVAL_MS)
    .sort(([, a], [, b]) => a.lastCheckedAt - b.lastCheckedAt)
    .slice(0, MAX_CHECKS_PER_RUN);
  for (const [domain] of due) await checkMonitor(domain, extract);
  return due.length;
}

export function registerTermsMonitorAlarm(): void {
  if (!chrome.alarms) return;
  chrome.alarms.create(TERMS_MONITOR_ALARM, { periodInMinutes: 6 * 60 });
}

async function checkMonitor(domain: string, extract: MarkupExtractor): Promise<void> {
  const monitors = await getStorage('termsMonitors');
  const monitor = monitors.ok ? monitors.data[domain] : undefined;
  if (!monitor) return;
  let hash: string;
  try {
    hash = await computeTextHash(await fetchLegalText(monitor.url, extract));
  } catch (e) {
    console.warn('[Goodman] terms monitor check failed:', e);
    await patchMonitor(domain, (m) => ({ ...m, lastCheckedAt: Date.now(), failures: m.failures + 1 }));
    return;
  }
  const changed = monitor.baselineHash !== null && monitor.baselineHash !== hash;
  await patchMonitor(domain, (m) => ({
    ...m,
    baselineHash: hash,
    lastCheckedAt: Date.now(),
    failures: 0,
    ...(changed ? { lastChangedAt: Date.now() } : {}),
  }));
  if (changed) await notifyTextChange(domain);
}

async function fetchLegalText(url: string, extract: MarkupExtractor): Promise<string> {
  const response = await fetchBounded(
    url,
    { credentials: 'omit', redirect: 'follow' },
    { maxBytes: MAX_PDF_BYTES }
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const mime = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  const bytes = new Uint8Array(await response.arrayBuffer());
  const text =
    mime === 'application/pdf'
      ? await parsePdfBytes(bytes)
      : await extract(new TextDecoder().decode(bytes), mime || 'text/html');
  if (!text.trim()) throw new Error('No legal text extracted');
  return text;
}

/** Firefox background pages have DOMParser; Chrome's service worker parses in an offscreen document. */
async function extractMarkupText(markup: string, mime: string): Promise<string> {
  if (typeof DOMParser !== 'undefined') {
    const { extractTextFromMarkup } = await import('@content/extractors/linked');
    return extractTextFromMarkup(markup, mime);
  }
  if (!chrome.offscreen) throw new Error('No HTML parser available in this browser');
  if (!(await chrome.offscreen.hasDocument()))
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_PATH,
      reasons: [chrome.offscreen.Reason.DOM_PARSER],
      justification: 'Extract legal text from monitored agreement pages',
    });
  const response = (await chrome.runtime.sendMessage({
    type: 'OFFSCREEN_EXTRACT_TEXT',
    payload: { markup, mime },
  })) as { ok?: boolean; data?: unknown } | undefined;
  if (!response?.ok || typeof response.data !== 'string') throw new Error('Offscreen extraction failed');
  return response.data;
}

async function monitoredUrlFor(domain: string): Promise<string | null> {
  const entries = (await getVersionHistory(domain)).filter((entry) => {
    const doc = entry.document;
    return doc && doc.kind !== 'selection' && /^https?:\/\//.test(doc.url);
  });
  const preferred = entries.filter((e) => ['terms', 'privacy'].includes(e.document!.kind));
  return (preferred.at(-1) ?? entries.at(-1))?.document?.url ?? null;
}

async function patchMonitor(domain: string, update: (m: TermsMonitor) => TermsMonitor): Promise<void> {
  await updateMonitors((monitors) => {
    const current = monitors[domain];
    if (current) monitors[domain] = update(current); // skip if disabled mid-check
  });
}

async function updateMonitors(mutate: (monitors: Record<string, TermsMonitor>) => void): Promise<void> {
  await withStorageLock('termsMonitors', async () => {
    const result = await getStorage('termsMonitors');
    const monitors = result.ok ? { ...result.data } : {};
    mutate(monitors);
    const saved = await setStorage('termsMonitors', monitors);
    if (!saved.ok) throw saved.error;
  });
}
