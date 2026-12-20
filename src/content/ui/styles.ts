import { FONT_SANS, FONT_SERIF, getTokenStyles } from './tokens';

export function getOverlayStyles(): string {
  return `
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
    :host { all: initial; }
    ${getTokenStyles()}
    .goodman-overlay {
      pointer-events: auto; box-sizing: border-box; position: absolute; top: 0; left: 0;
      width: min(400px, calc(100vw - 24px)); max-height: min(580px, calc(100vh - 24px)); overflow-y: auto;
      padding: 14px 16px 16px; border-radius: 12px; border: 1px solid var(--g-rule);
      background: var(--g-paper); color: var(--g-ink); box-shadow: var(--g-shadow);
      font-family: ${FONT_SANS}; font-size: 13.5px; line-height: 1.5; z-index: 2147483647;
      animation: g-open 160ms ease-out; scrollbar-width: thin; scrollbar-color: var(--g-rule-strong) transparent;
    }
    .goodman-overlay *, .goodman-overlay *::before { box-sizing: border-box; }
    .goodman-overlay p, .goodman-overlay h2, .goodman-overlay h3, .goodman-overlay blockquote, .goodman-overlay ul { margin: 0; padding: 0; }
    @keyframes g-open { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
    @keyframes g-close { to { opacity: 0; transform: translateY(4px); } }
    .goodman-overlay--dismissing { animation: g-close 120ms ease-in forwards; }
    .goodman-overlay :focus-visible { outline: 2px solid var(--g-focus); outline-offset: 2px; }

    .goodman-topbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
    .goodman-brand { font-size: 12.5px; font-weight: 650; color: var(--g-ink-2); }
    .goodman-close {
      display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin: -6px -8px -6px 0;
      border: 0; border-radius: 8px; background: transparent; color: var(--g-ink-2); cursor: pointer;
    }
    .goodman-close:hover { background: var(--g-paper-2); color: var(--g-ink); }
    .goodman-close svg { display: block; }

    .goodman-verdict-title { font-size: 20px; line-height: 1.2; font-weight: 700; letter-spacing: -0.015em; }
    .goodman-verdict--low .goodman-verdict-title { color: var(--g-low); }
    .goodman-verdict--medium .goodman-verdict-title { color: var(--g-medium); }
    .goodman-verdict--high .goodman-verdict-title { color: var(--g-high); }
    .goodman-verdict--critical .goodman-verdict-title { color: var(--g-critical); }
    .goodman-verdict-count { margin-top: 2px !important; color: var(--g-ink-2); font-size: 12.5px; }

    .goodman-summary-text { margin-top: 12px !important; line-height: 1.6; text-wrap: pretty; }
    .goodman-section { margin-top: 16px; }
    .goodman-section-title { margin-bottom: 6px !important; font-size: 13px; font-weight: 650; color: var(--g-ink); }

    .goodman-keypoints { list-style: none; display: flex; flex-direction: column; gap: 4px; }
    .goodman-keypoints li { position: relative; padding-left: 14px; color: var(--g-ink-2); line-height: 1.55; }
    .goodman-keypoints li::before { content: "–"; position: absolute; left: 0; color: var(--g-ink-3); }

    .goodman-flags { border-top: 1px solid var(--g-rule); }
    .goodman-flag { padding: 10px 0; border-bottom: 1px solid var(--g-rule); }
    .goodman-flag-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
    .goodman-flag-name { font-weight: 600; }
    .goodman-flag-severity { font-size: 12px; font-weight: 600; }
    .goodman-flag-low .goodman-flag-severity { color: var(--g-low); }
    .goodman-flag-medium .goodman-flag-severity { color: var(--g-medium); }
    .goodman-flag-high .goodman-flag-severity { color: var(--g-high); }
    .goodman-flag-critical .goodman-flag-severity { color: var(--g-critical); }
    .goodman-flag-quote { margin-top: 6px !important; font-family: ${FONT_SERIF}; font-size: 14px; line-height: 1.6; }
    .goodman-mark {
      color: var(--g-mark-ink); padding: 0 2px; -webkit-box-decoration-break: clone; box-decoration-break: clone;
      background: linear-gradient(transparent 12%, var(--g-mark) 12%, var(--g-mark) 88%, transparent 88%);
    }
    .goodman-flag-description { margin-top: 6px !important; color: var(--g-ink-2); font-size: 12.5px; line-height: 1.5; }
    .goodman-flag-unverified { margin-top: 6px !important; color: var(--g-ink-3); font-size: 12.5px; font-style: italic; }
    .goodman-flag-link { display: inline-block; margin-top: 4px; color: var(--g-focus); font-size: 12.5px; text-underline-offset: 2px; }

    .goodman-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 14px; }
    .goodman-footer-note { color: var(--g-ink-3); font-size: 12px; line-height: 1.45; }
    .goodman-copy-btn {
      flex-shrink: 0; min-height: 32px; padding: 5px 12px; border-radius: 8px; border: 1px solid var(--g-rule-strong);
      background: var(--g-paper); color: var(--g-ink); font: 600 12.5px ${FONT_SANS}; cursor: pointer;
    }
    .goodman-copy-btn:hover { background: var(--g-paper-2); }
  `;
}

export function getChipStyles(): string {
  return `
    :host { all: initial; }
    ${getTokenStyles()}
    button {
      display: inline-flex; align-items: center; gap: 8px; min-height: 36px; padding: 6px 12px 6px 10px; white-space: nowrap;
      max-width: calc(100vw - 24px); overflow: hidden; text-overflow: ellipsis; cursor: pointer; pointer-events: auto;
      font: 500 13px/1.3 ${FONT_SANS}; color: var(--g-ink); background: var(--g-paper);
      border: 1px solid var(--g-rule-strong); border-radius: 8px; box-shadow: var(--g-shadow);
    }
    button:hover { background: var(--g-paper-2); }
    button:focus-visible { outline: 2px solid var(--g-focus); outline-offset: 2px; }
    .brand { font-weight: 650; }
    .action { color: var(--g-focus); font-weight: 600; }
  `;
}
