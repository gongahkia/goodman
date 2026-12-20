import { extractTextFromMarkup } from '@content/extractors/linked';

// Chrome-only DOM_PARSER document: turns monitored page markup into legal text for the worker
chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (!message || typeof message !== 'object' || (message as { type?: unknown }).type !== 'OFFSCREEN_EXTRACT_TEXT')
    return false;
  const payload = (message as { payload?: { markup?: unknown; mime?: unknown } }).payload;
  if (typeof payload?.markup !== 'string' || typeof payload.mime !== 'string') {
    sendResponse({ ok: false, error: 'Invalid extraction request' });
    return false;
  }
  try {
    sendResponse({ ok: true, data: extractTextFromMarkup(payload.markup, payload.mime) });
  } catch {
    sendResponse({ ok: false, error: 'Extraction failed' });
  }
  return false;
});
