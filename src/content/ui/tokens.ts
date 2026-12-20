// shared in-page tokens; mirrors the popup palette (contract markup: paper, ink, highlighter)
export const FONT_SANS =
  'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
export const FONT_SERIF =
  '"Iowan Old Style", Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif';

export function getTokenStyles(): string {
  return `
    .tc-theme-light {
      --g-paper: #ffffff; --g-paper-2: #f4f6f9; --g-ink: #1a2b48; --g-ink-2: #4a5a74; --g-ink-3: #66738a;
      --g-rule: #dde2e9; --g-rule-strong: #b9c2cf; --g-mark: #ffe45c; --g-mark-ink: #1a2b48; --g-focus: #2f55c4;
      --g-low: #2e7d5b; --g-medium: #9a6200; --g-high: #c03d17; --g-critical: #a3172e;
      --g-shadow: 0 10px 30px rgba(26, 43, 72, 0.14), 0 1px 3px rgba(26, 43, 72, 0.1);
    }
    .tc-theme-dark {
      --g-paper: #191f29; --g-paper-2: #202734; --g-ink: #e5e9f0; --g-ink-2: #b0b9c8; --g-ink-3: #8d98aa;
      --g-rule: #2b3341; --g-rule-strong: #3d4757; --g-mark: rgba(255, 214, 10, 0.3); --g-mark-ink: #fff6cc; --g-focus: #8fb0ff;
      --g-low: #63c194; --g-medium: #e2ad4a; --g-high: #f2875f; --g-critical: #f2788b;
      --g-shadow: 0 10px 30px rgba(0, 0, 0, 0.45), 0 1px 3px rgba(0, 0, 0, 0.3);
    }
  `;
}
