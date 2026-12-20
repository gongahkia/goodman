// finds a quoted clause in the live page, scrolls to it and paints a temporary highlighter mark over it
const HOST_ID = 'goodman-quote-highlight';
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'INPUT', 'SELECT']);
const HOLD_MS = 4000;
let clearTimer: ReturnType<typeof setTimeout> | undefined;

const norm = (value: string): string => value.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

export function findQuoteRange(quote: string, root: Node = document.body): Range | null { // whitespace/case-insensitive match over rendered text
  const target = norm(quote);
  if (!target || !root) return null;
  const nodes: Text[] = [];
  const map: Array<{ node: Text; offset: number }> = []; // index in `flat` -> source position
  let flat = '';
  let lastSpace = true;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || SKIP.has(parent.tagName) || parent.closest('[id^="goodman-"]'))
        return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n as Text;
    nodes.push(text);
    const raw = text.data.normalize('NFC');
    for (let i = 0; i < raw.length; i += 1) {
      const ch = raw[i] ?? '';
      if (/\s/.test(ch)) {
        if (lastSpace) continue; // collapse runs, like the extractor
        flat += ' ';
        lastSpace = true;
      } else {
        flat += ch.toLowerCase();
        lastSpace = false;
      }
      map.push({ node: text, offset: i });
    }
  }
  const start = flat.indexOf(target);
  if (start < 0) return null;
  const first = map[start];
  const last = map[start + target.length - 1];
  if (!first || !last) return null;
  const range = document.createRange();
  range.setStart(first.node, first.offset);
  range.setEnd(last.node, last.offset + 1);
  return range;
}

export function clearQuoteHighlight(): void {
  if (clearTimer) clearTimeout(clearTimer);
  clearTimer = undefined;
  document.getElementById(HOST_ID)?.remove();
}

export function highlightQuote(quote: string): boolean { // false when the quote is not on this page
  const range = findQuoteRange(quote);
  if (!range) return false;
  clearQuoteHighlight();
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const anchor = range.startContainer.parentElement;
  anchor?.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  const paint = (): void => {
    document.getElementById(HOST_ID)?.remove();
    const host = document.createElement('div');
    host.id = HOST_ID;
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;z-index:2147483646;pointer-events:none;mix-blend-mode:multiply'; // blend with page text, not over it
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `.m{position:absolute;background:#ffe45c;border-radius:2px;box-shadow:0 0 0 2px #ffe45c;transition:opacity .6s}.out{opacity:0}@media (prefers-reduced-motion:reduce){.m{transition:none}}`;
    shadow.appendChild(style);
    const marks: HTMLElement[] = [];
    for (const rect of Array.from(range.getClientRects?.() ?? [])) {
      if (rect.width < 1 || rect.height < 1) continue;
      const m = document.createElement('div');
      m.className = 'm';
      m.style.cssText = `left:${rect.left + window.scrollX}px;top:${rect.top + window.scrollY}px;width:${rect.width}px;height:${rect.height}px`;
      marks.push(m);
      shadow.appendChild(m);
    }
    document.documentElement.appendChild(host);
    clearTimer = setTimeout(() => {
      marks.forEach((m) => m.classList.add('out'));
      clearTimer = setTimeout(clearQuoteHighlight, reduce ? 0 : 600);
    }, HOLD_MS);
  };
  // paint after the smooth scroll settles so rects are measured once in place (document coords anyway)
  clearTimer = setTimeout(paint, reduce ? 0 : 350); // cancelled by clearQuoteHighlight
  return true;
}
