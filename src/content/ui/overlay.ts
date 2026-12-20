import { sourceQuoteUrl, type AgreementDocument } from '@shared/documents';
import type { ScoredDetection } from '@content/detectors/scoring';
import type { RedFlag, Summary } from '@providers/types';
import { positionOverlay } from './positioning';
import { getChipStyles, getOverlayStyles } from './styles';
import { isVerifiedFlag } from '@summarizer/severity';
import { getTheme } from './theme';
import { highlightQuote } from './highlight';

let currentOverlay: HTMLElement | null = null;
let currentShadow: ShadowRoot | null = null;
let cachedSummary: Summary | null = null;
let positionCleanup: (() => void) | null = null;

export function createOverlay(
  detection: ScoredDetection,
  summary: Summary,
  themePreference: 'auto' | 'light' | 'dark',
  sourceDocument?: AgreementDocument
): HTMLElement {
  removeOverlay();
  cachedSummary = summary;
  const host = document.createElement('div');
  host.id = 'goodman-overlay-host';
  host.style.cssText = 'position:fixed;z-index:2147483647;top:0;left:0;pointer-events:none';
  // pointer-events:none on host so page remains clickable; overlay content re-enables it via CSS
  const shadow = host.attachShadow({ mode: 'closed' });
  currentShadow = shadow;
  const style = document.createElement('style');
  style.textContent = getOverlayStyles();
  shadow.appendChild(style);
  const container = el('div', `goodman-overlay tc-theme-${getTheme(themePreference)}`);
  container.setAttribute('role', 'dialog');
  container.setAttribute('aria-label', 'Goodman summary of these terms');
  container.append(
    createTopbar(),
    createVerdict(summary),
    el('p', 'goodman-summary-text', summary.summary)
  );
  if (summary.keyPoints.length > 0) container.appendChild(createKeyPoints(summary.keyPoints));
  if (summary.redFlags.length > 0)
    container.appendChild(createRedFlags(summary.redFlags, sourceDocument));
  container.appendChild(createOverlayFooter());
  shadow.appendChild(container);
  document.body.appendChild(host);
  positionCleanup = positionOverlay(host, detection.element, container);
  currentOverlay = host;
  document.addEventListener('keydown', handleEscape);
  container.querySelector<HTMLButtonElement>('.goodman-close')?.focus({ preventScroll: true });
  return host;
}

export function removeOverlay(): void {
  if (currentOverlay) {
    currentOverlay.remove();
    currentOverlay = null;
    currentShadow = null;
    positionCleanup?.();
    positionCleanup = null;
    document.removeEventListener('keydown', handleEscape);
  }
}

function handleEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape') handleDismiss();
}

export function getCachedSummaryData(): Summary | null {
  return cachedSummary;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function createTopbar(): HTMLElement {
  const bar = el('div', 'goodman-topbar');
  const close = el('button', 'goodman-close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close summary');
  close.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  close.addEventListener('click', handleDismiss);
  bar.append(el('span', 'goodman-brand', 'Goodman'), close);
  return bar;
}

function createVerdict(summary: Summary): HTMLElement {
  const total = summary.redFlags.length;
  const unquoted = total - summary.redFlags.filter(isVerifiedFlag).length;
  const verdict = el(
    'div',
    `goodman-verdict${total ? ` goodman-verdict--${normalizeSeverity(summary.severity)}` : ''}`
  );
  verdict.append(
    el(
      'h2',
      'goodman-verdict-title',
      total ? `${capitalize(summary.severity)} concern` : 'No red flags found'
    ),
    el(
      'p',
      'goodman-verdict-count',
      total
        ? `${total} red flag${total === 1 ? '' : 's'}${unquoted ? `, ${unquoted} without a matching quote` : ', each backed by a quote'}`
        : 'Nothing in the text matched a red-flag category.'
    )
  );
  return verdict;
}

function createKeyPoints(points: string[]): HTMLElement {
  const section = el('section', 'goodman-section');
  const list = el('ul', 'goodman-keypoints');
  for (const point of points) list.appendChild(el('li', undefined, point));
  section.append(el('h3', 'goodman-section-title', 'Key points'), list);
  return section;
}

function createRedFlags(flags: RedFlag[], sourceDocument?: AgreementDocument): HTMLElement {
  const section = el('section', 'goodman-section');
  section.appendChild(el('h3', 'goodman-section-title', `Red flags (${flags.length})`));
  const list = el('div', 'goodman-flags');
  const ordered = [...flags].sort(
    (a, b) =>
      Number(isVerifiedFlag(b)) - Number(isVerifiedFlag(a)) ||
      (RANK[b.severity] ?? 0) - (RANK[a.severity] ?? 0)
  ); // quoted, then most severe first
  for (const flag of ordered) {
    const verified = isVerifiedFlag(flag);
    const row = el(
      'div',
      `goodman-flag goodman-flag-${normalizeSeverity(flag.severity)}${verified ? '' : ' goodman-flag--unverified'}`
    );
    const head = el('div', 'goodman-flag-head');
    head.append(
      el('span', 'goodman-flag-name', capitalize(flag.category.replace(/_/g, ' '))),
      el('span', 'goodman-flag-severity', capitalize(flag.severity))
    );
    row.appendChild(head);
    if (verified) {
      const quote = el('blockquote', 'goodman-flag-quote');
      quote.appendChild(el('span', 'goodman-mark', flag.quote));
      row.appendChild(quote);
    }
    row.appendChild(el('p', 'goodman-flag-description', flag.description));
    if (!verified) {
      row.appendChild(
        el(
          'p',
          'goodman-flag-unverified',
          'No matching quote in the agreement text. Check the original.'
        )
      );
    } else {
      const link = el('a', 'goodman-flag-link', 'Show in the agreement');
      link.href = sourceDocument ? sourceQuoteUrl(sourceDocument, flag.quote) : '#';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.addEventListener('click', (event) => {
        if (highlightQuote(flag.quote) || !sourceDocument) event.preventDefault(); // same page: mark in place
      });
      row.appendChild(link);
    }
    list.appendChild(row);
  }
  section.appendChild(list);
  return section;
}

const RANK: Record<string, number> = { low: 1, medium: 2, high: 3 };

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function createOverlayFooter(): HTMLElement {
  const footer = el('div', 'goodman-footer');
  const copyBtn = el('button', 'goodman-copy-btn', 'Copy summary');
  copyBtn.type = 'button';
  copyBtn.addEventListener('click', handleCopy);
  footer.append(
    el(
      'p',
      'goodman-footer-note',
      'Not legal advice. History and settings are in the Goodman toolbar button.'
    ),
    copyBtn
  );
  return footer;
}

function handleCopy(): void {
  if (!cachedSummary) return;
  const lines = [cachedSummary.summary];
  if (cachedSummary.keyPoints.length > 0) {
    lines.push('', 'Key Points:', ...cachedSummary.keyPoints.map((p) => `- ${p}`));
  }
  if (cachedSummary.redFlags.length > 0) {
    lines.push('', 'Red Flags:');
    for (const f of cachedSummary.redFlags) {
      lines.push(
        `- [${f.severity.toUpperCase()}] ${f.category.replace(/_/g, ' ')}: ${f.description}`
      );
    }
  }
  const button = currentShadow?.querySelector<HTMLButtonElement>('.goodman-copy-btn');
  void navigator.clipboard
    .writeText(lines.join('\n'))
    .then(() => {
      if (button) button.textContent = 'Copied';
    })
    .catch(() => {
      if (button) button.textContent = 'Copy failed — try again';
    });
}

function normalizeSeverity(value: string): 'low' | 'medium' | 'high' | 'critical' {
  if (value === 'low' || value === 'medium' || value === 'high' || value === 'critical') {
    return value;
  }
  return 'medium';
}

function handleDismiss(): void {
  if (currentShadow) {
    const overlay = currentShadow.querySelector('.goodman-overlay');
    if (overlay) {
      (overlay as HTMLElement).classList.add('goodman-overlay--dismissing');
      setTimeout(removeOverlay, 150);
    }
  }
}

let chipHost: HTMLElement | null = null;
let chipCleanup: (() => void) | null = null;
export function removeSummaryChip(): void {
  chipCleanup?.();
  chipCleanup = null;
  chipHost?.remove();
  chipHost = null;
}
export interface SummaryChipOptions {
  action?: string;
  tone?: 'low' | 'medium' | 'high' | 'critical';
}

export function createSummaryChip(
  detection: ScoredDetection,
  label: string,
  open: () => void,
  options: SummaryChipOptions = {}
): void {
  removeSummaryChip();
  const host = document.createElement('div');
  host.id = 'goodman-summary-chip';
  host.style.cssText = 'position:fixed;z-index:2147483645;pointer-events:none';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = getChipStyles();
  const button = el(
    'button',
    `tc-theme-${getTheme('auto')}${options.tone ? ` tone-${options.tone}` : ''}`
  );
  button.type = 'button';
  button.append(el('span', 'brand', 'Goodman'), el('span', undefined, label));
  if (options.action) button.appendChild(el('span', 'action', options.action));
  button.setAttribute(
    'aria-label',
    `Goodman: ${label}${options.action ? `. ${options.action}` : ''}`
  );
  button.addEventListener('click', open);
  shadow.append(style, button);
  document.body.append(host);
  chipHost = host;
  chipCleanup = positionOverlay(host, detection.element, button);
}
