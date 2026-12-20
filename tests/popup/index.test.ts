import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@shared/storage';
import { chrome, mockStorage } from '../mocks/chrome';

vi.mock('@popup/history', () => ({
  renderHistoryPanel: vi.fn(async (container: HTMLElement, domain: string) => {
    container.textContent = `History for ${domain}`;
  }),
}));

import { renderHistoryPanel } from '@popup/history';

function readyAnalysis() {
  return {
    tabId: 7,
    url: 'https://example.com/checkout',
    domain: 'example.com',
    status: 'ready',
    sourceType: 'inline',
    detectionType: 'checkbox',
    confidence: 0.91,
    textHash: 'hash-1',
    summary: {
      summary: 'This page asks you to agree to terms.',
      keyPoints: ['Point one'],
      redFlags: [],
      severity: 'low',
    },
    error: null,
    updatedAt: Date.now(),
  };
}

function readyAnalysisWithRedFlags() {
  return {
    ...readyAnalysis(),
    summary: {
      summary: 'This page asks you to agree to terms.',
      keyPoints: ['Point one'],
      redFlags: [
        {
          category: 'arbitration_clause',
          description: 'Mandatory arbitration applies.',
          severity: 'high',
          quote: 'All disputes are resolved by arbitration.',
        },
      ],
      severity: 'high',
    },
  };
}

async function loadPopupModule(): Promise<void> {
  vi.resetModules();
  await import('@popup/index');
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('popup index', () => {
  it('keeps the history DOM stable for notification-only changes and refreshes changed versions', async () => {
    const onChanged = { addListener: vi.fn() };
    Object.defineProperty(chrome.storage, 'onChanged', { value: onChanged, configurable: true });
    try {
      window.history.replaceState({}, '', '/?workspace=1&route=history&domain=example.com');
      await loadPopupModule();
      document.dispatchEvent(new Event('DOMContentLoaded'));
      await flush();
      const initialRenders = vi.mocked(renderHistoryPanel).mock.calls.length;
      expect(initialRenders).toBeGreaterThan(0);
      const listener = onChanged.addListener.mock.calls.at(-1)![0];
      vi.useFakeTimers();
      listener({ pendingNotifications: {} }, 'local');
      await vi.advanceTimersByTimeAsync(400);
      expect(vi.mocked(renderHistoryPanel).mock.calls.length).toBe(initialRenders);
      listener({ versionHistory: {} }, 'local');
      await vi.advanceTimersByTimeAsync(400);
      expect(vi.mocked(renderHistoryPanel).mock.calls.length).toBeGreaterThan(initialRenders);
    } finally {
      vi.useRealTimers();
      Reflect.deleteProperty(chrome.storage, 'onChanged');
    }
  });
  beforeEach(() => {
    window.history.replaceState({}, '', '/');
    document.body.innerHTML = '<div id="app"></div>';
    Object.keys(mockStorage).forEach((key) => delete mockStorage[key]);
    mockStorage.onboardingCompleted = true;
    vi.clearAllMocks();
    chrome.tabs.query.mockResolvedValue([{ id: 7, url: 'https://example.com/checkout' }]);
  });

  it('renders persisted ready analysis on load', async () => {
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': readyAnalysis(),
    };

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    expect(document.body.textContent).toContain('This page asks you to agree to terms.');
    expect(document.body.textContent).toContain('inline');
    expect(document.body.textContent).toContain('Open full review');
  });

  it('groups red flags by clause taxonomy label', async () => {
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': readyAnalysisWithRedFlags(),
    };

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    expect(document.body.textContent).toContain('these flags are not legal advice');
    expect(document.body.textContent).toContain('Arbitration');
    expect(document.querySelector('.tc-flag-preview-row')?.getAttribute('title')).toContain(
      'arbitration'
    );
  });

  it('opens a persistent workspace from the action bar', async () => {
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': readyAnalysis(),
    };
    chrome.runtime.sendMessage.mockResolvedValue({ ok: true, data: null });

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    const viewDetailsButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent === 'Open full review'
    );

    viewDetailsButton?.click();
    await flush();

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'OPEN_WORKSPACE_SURFACE',
      payload: {
        tabId: 7,
        windowId: undefined,
        route: 'current',
        domain: undefined,
      },
    });
  });

  it('renders the routed workspace with active sidebar navigation', async () => {
    window.history.replaceState({}, '', '/?workspace=1&route=history&domain=example.com');
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': readyAnalysis(),
    };

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    expect(document.querySelector('.tc-workspace-sidebar')).not.toBeNull();
    expect(document.querySelector('button[aria-current="page"]')?.textContent).toContain('History');
    expect(renderHistoryPanel).toHaveBeenCalledWith(expect.any(HTMLElement), 'example.com');
  });

  it('renders provider setup state from persisted analysis', async () => {
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': {
        ...readyAnalysis(),
        status: 'needs_provider',
        summary: null,
        error: 'OpenAI encountered an error. Try again or switch providers.',
      },
    };

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    expect(document.body.textContent).toContain('Provider setup required');
    expect(document.body.textContent).toContain('Open settings');
  });

  it('renders legacy consent state as provider setup', async () => {
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': {
        ...readyAnalysis(),
        status: 'needs_consent',
        summary: null,
        error: 'Configure a provider in Settings.',
      },
    };

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    expect(document.body.textContent).toContain('Provider setup required');
    expect(document.body.textContent).toContain('Open settings');
  });

  it('renders a provider unavailable state from persisted analysis', async () => {
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': {
        ...readyAnalysis(),
        status: 'service_unavailable',
        summary: null,
        error: 'Provider is temporarily unavailable. Please try again shortly.',
      },
    };

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    expect(document.body.textContent).toContain('Provider unavailable');
    expect(document.querySelector('button[aria-label="Retry"]')).not.toBeNull();
  });

  it('renders progress details and live logs while analysis is running', async () => {
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': {
        ...readyAnalysis(),
        status: 'analyzing',
        summary: null,
        progressPercent: 72,
        progressLabel: 'Checking cache',
        progressLogs: [
          {
            timestamp: Date.now() - 2000,
            message: 'Detected a likely Terms or Conditions surface on the page.',
            progress: 18,
            level: 'info',
          },
          {
            timestamp: Date.now() - 1000,
            message: 'Computed a text fingerprint and started checking the local summary cache.',
            progress: 72,
            level: 'info',
          },
        ],
      },
    };

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    expect(document.body.textContent).toContain('Checking cache');
    expect(document.body.textContent).toContain('72%');
    const progress = document.querySelector('[role="progressbar"]');
    expect(progress?.getAttribute('aria-valuenow')).toBe('72');
    expect(progress?.getAttribute('aria-label')).toBe('Analysis progress');
    const log = document.querySelector('[role="log"]');
    expect(log?.getAttribute('aria-live')).toBe('polite');
  });

  it('opens provider settings in the persistent workspace', async () => {
    mockStorage.settings = structuredClone(DEFAULT_SETTINGS);
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': readyAnalysis(),
    };

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    const settingsButton = document.querySelector(
      'button[aria-label="Open provider settings"]'
    ) as HTMLButtonElement;
    settingsButton.click();
    await flush();

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'OPEN_WORKSPACE_SURFACE',
      payload: { tabId: 7, windowId: undefined, route: 'providers', domain: undefined },
    });
  });

  it('cancels an in-flight analysis from the popup', async () => {
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': {
        ...readyAnalysis(),
        status: 'analyzing',
        summary: null,
        progressPercent: 65,
        progressLabel: 'Sending to background worker',
        progressLogs: [
          {
            timestamp: Date.now() - 1000,
            message: 'Handing off the prepared text to the background worker for summarization.',
            progress: 65,
            level: 'info',
          },
        ],
      },
    };
    chrome.runtime.sendMessage.mockResolvedValue({ ok: true, data: { cancelled: true } });
    chrome.tabs.sendMessage.mockImplementation(async (_tabId, message) => {
      if (message.type === 'CANCEL_TC') {
        mockStorage.pageAnalysis = {
          'https://example.com/checkout': {
            ...readyAnalysis(),
            status: 'cancelled',
            summary: null,
            progressPercent: 65,
            progressLabel: 'Cancelled',
            progressLogs: [
              {
                timestamp: Date.now(),
                message: 'Analysis was cancelled before completion.',
                progress: 65,
                level: 'warning',
              },
            ],
          },
        };
      }
      return { ok: true };
    });

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    const cancelButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent === 'Cancel Analysis'
    );

    cancelButton?.click();
    await flush();

    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      7,
      {
        type: 'CANCEL_TC',
        payload: { tabId: 7, expectedUrl: 'https://example.com/checkout' },
      },
      { frameId: 0 }
    );
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'CANCEL_PAGE_ANALYSIS',
      payload: { tabId: 7, expectedUrl: 'https://example.com/checkout' },
    });
    expect(document.body.textContent).toContain('Analysis cancelled');
  });

  it('refreshes persisted analysis after a manual analyze', async () => {
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': {
        ...readyAnalysis(),
        status: 'no_detection',
        summary: null,
      },
    };
    chrome.tabs.sendMessage.mockImplementation(async () => {
      mockStorage.pageAnalysis = {
        'https://example.com/checkout': readyAnalysis(),
      };
      return { ok: true };
    });

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    const analyzeButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent === 'Analyze this page'
    );

    analyzeButton?.click();
    await flush();

    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      7,
      {
        type: 'DETECT_TC',
        payload: { tabId: 7 },
      },
      { frameId: 0 }
    );
    expect(document.body.textContent).toContain('This page asks you to agree to terms.');
  });

  it('renders a current-domain notification banner', async () => {
    mockStorage.pendingNotifications = [
      {
        domain: 'example.com',
        addedRedFlags: 2,
        timestamp: Date.now(),
        viewed: false,
      },
    ];
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': readyAnalysis(),
    };

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    expect(document.body.textContent).toContain('Terms changed on example.com');
  });

  it('renders a generic banner for changes on other domains', async () => {
    mockStorage.pendingNotifications = [
      {
        domain: 'other.com',
        addedRedFlags: 1,
        timestamp: Date.now(),
        viewed: false,
      },
      {
        domain: 'tracked.test',
        addedRedFlags: 0,
        timestamp: Date.now(),
        viewed: false,
      },
    ];
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': readyAnalysis(),
    };

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    expect(document.body.textContent).toContain('2 domains with T&C changes');
  });

  it('refreshes the panel when the active tab changes', async () => {
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': readyAnalysis(),
      'https://second.test/legal': {
        ...readyAnalysis(),
        tabId: 8,
        url: 'https://second.test/legal',
        domain: 'second.test',
        summary: {
          summary: 'Second tab terms summary.',
          keyPoints: ['Different point'],
          redFlags: [],
          severity: 'medium',
        },
      },
    };

    chrome.tabs.query
      .mockResolvedValueOnce([{ id: 7, url: 'https://example.com/checkout' }])
      .mockResolvedValue([{ id: 8, url: 'https://second.test/legal' }]);

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await flush();

    const onActivated = chrome.tabs.onActivated.addListener.mock.calls[0]?.[0] as
      | (() => void)
      | undefined;
    onActivated?.();
    await flush();

    expect(document.body.textContent).toContain('Second tab terms summary.'); // popup no longer shows the domain header
  });

  it('opens history for the first pending domain when the banner CTA is clicked', async () => {
    mockStorage.pendingNotifications = [
      {
        domain: 'other.com',
        addedRedFlags: 1,
        timestamp: Date.now(),
        viewed: false,
      },
      {
        domain: 'tracked.test',
        addedRedFlags: 0,
        timestamp: Date.now(),
        viewed: false,
      },
    ];
    mockStorage.pageAnalysis = {
      'https://example.com/checkout': readyAnalysis(),
    };

    await loadPopupModule();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    const historyButton = await vi.waitFor(() => {
      const button = document.querySelector<HTMLButtonElement>('button[aria-label="Review changes"]');
      if (!button) throw new Error('Review changes button not rendered yet'); // render depends on async storage reads
      return button;
    });

    historyButton.click();

    await vi.waitFor(() =>
      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
        type: 'OPEN_WORKSPACE_SURFACE',
        payload: { tabId: 7, windowId: undefined, route: 'history', domain: 'other.com' },
      })
    );
  });
});
