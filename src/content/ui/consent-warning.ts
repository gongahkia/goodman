import { FONT_SANS, getTokenStyles } from './tokens';
import type { ScoredDetection } from '@content/detectors/scoring';
import type { Summary } from '@providers/types';
import type { DarkPatternFinding, DarkPatternSeverity } from '@shared/dark-patterns';
import { getStorage, setStorage } from '@shared/storage';
import { positionOverlay } from './positioning';
import { getTheme } from './theme';

let currentBadge: HTMLElement | null = null;
let currentCleanup: (() => void) | null = null;

export async function renderConsentWarningBadge(
  detection: ScoredDetection,
  summary: Summary | null,
  domain: string,
  themePreference: 'auto' | 'light' | 'dark',
  signal?: AbortSignal
): Promise<void> {
  const findings = detection.darkPatterns ?? [];
  if (signal?.aborted) return;
  const dismissed = await isDismissed(domain);
  if (signal?.aborted) return;
  if (findings.length === 0 || dismissed) {
    removeConsentWarningBadge();
    return;
  }

  removeConsentWarningBadge();

  const topFinding = getHighestSeverityFinding(findings);
  const severity = topFinding.severity;
  const host = document.createElement('div');
  host.id = 'goodman-consent-warning-host';
  host.style.cssText = 'position:fixed;z-index:2147483646;top:0;left:0;pointer-events:none';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = getConsentWarningStyles();
  shadow.appendChild(style);

  const badge = document.createElement('aside');
  badge.className = `goodman-consent-warning tc-theme-${getTheme(themePreference)} goodman-consent-warning--${severity}`;
  badge.style.pointerEvents = 'none';
  badge.setAttribute('role', 'status');
  badge.setAttribute('aria-label', `Goodman consent pattern warning: ${severity}`);

  const label = document.createElement('div');
  label.className = 'goodman-consent-warning-label';
  label.textContent = `${severity.charAt(0).toUpperCase()}${severity.slice(1)}-risk consent pattern`;

  const body = document.createElement('p');
  body.className = 'goodman-consent-warning-copy';
  body.textContent = getBadgeCopy(topFinding, summary);

  const dismiss = document.createElement('button');
  dismiss.className = 'goodman-consent-warning-dismiss';
  dismiss.type = 'button';
  dismiss.style.pointerEvents = 'auto';
  dismiss.textContent = 'Dismiss for this site';
  dismiss.addEventListener('click', () => {
    removeConsentWarningBadge();
    void dismissForSite(domain).catch((e) =>
      console.warn('[Goodman] dismiss consent warning failed:', e)
    );
  });

  badge.appendChild(label);
  badge.appendChild(body);
  badge.appendChild(dismiss);
  shadow.appendChild(badge);
  document.body.appendChild(host);
  currentCleanup = positionOverlay(host, detection.element);
  currentBadge = host;
}

export function removeConsentWarningBadge(): void {
  currentBadge?.remove();
  currentBadge = null;
  currentCleanup?.();
  currentCleanup = null;
}

async function isDismissed(domain: string): Promise<boolean> {
  const result = await getStorage('dismissedConsentWarnings');
  return result.ok && Boolean(result.data[domain]);
}

async function dismissForSite(domain: string): Promise<void> {
  const result = await getStorage('dismissedConsentWarnings');
  const dismissed = result.ok ? result.data : {};
  await setStorage('dismissedConsentWarnings', {
    ...dismissed,
    [domain]: Date.now(),
  });
}

function getHighestSeverityFinding(findings: DarkPatternFinding[]): DarkPatternFinding {
  return [...findings].sort((a, b) => severityRank(b.severity) - severityRank(a.severity))[0]!;
}

function severityRank(severity: DarkPatternSeverity): number {
  if (severity === 'high') return 3;
  if (severity === 'medium') return 2;
  return 1;
}

function getBadgeCopy(finding: DarkPatternFinding, summary: Summary | null): string {
  const summaryLine = summary?.summary ? toSingleLine(summary.summary) : '';
  if (summaryLine) return `Summary: ${summaryLine}`;
  return `Evidence: ${toSingleLine(finding.evidence)}`;
}

function toSingleLine(text: string): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  return normalized.length > 140 ? `${normalized.slice(0, 137)}...` : normalized;
}

function getConsentWarningStyles(): string {
  return `
    :host { all: initial; }
    ${getTokenStyles()}
    .goodman-consent-warning {
      box-sizing: border-box; width: min(320px, calc(100vw - 24px)); padding: 10px 12px 10px 14px;
      border-radius: 8px; border: 1px solid var(--g-rule);
      background: var(--g-paper); color: var(--g-ink); box-shadow: var(--g-shadow);
      font-family: ${FONT_SANS}; font-size: 12.5px; line-height: 1.45; pointer-events: none;
    }
    .goodman-consent-warning-label { margin-bottom: 3px; font-weight: 650; }
    .goodman-consent-warning--low .goodman-consent-warning-label { color: var(--g-low); }
    .goodman-consent-warning--medium .goodman-consent-warning-label { color: var(--g-medium); }
    .goodman-consent-warning--high .goodman-consent-warning-label { color: var(--g-high); }
    .goodman-consent-warning-copy { margin: 0; color: var(--g-ink-2); }
    .goodman-consent-warning-dismiss {
      margin-top: 8px; padding: 0; border: 0; background: transparent; color: var(--g-ink); font: inherit; font-weight: 600;
      text-decoration: underline; text-underline-offset: 2px; cursor: pointer; pointer-events: auto;
    }
    .goodman-consent-warning-dismiss:focus-visible { outline: 2px solid var(--g-focus); outline-offset: 2px; border-radius: 2px; }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
  `;
}
