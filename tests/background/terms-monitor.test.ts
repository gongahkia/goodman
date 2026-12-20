import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockStorage } from '../mocks/chrome';

vi.mock('@versioning/schema', () => ({ getVersionHistory: vi.fn() }));
vi.mock('@versioning/notifications', () => ({ notifyTextChange: vi.fn().mockResolvedValue(true) }));

import { getVersionHistory } from '@versioning/schema';
import { notifyTextChange } from '@versioning/notifications';
import { runTermsMonitors, setTermsMonitor } from '@background/terms-monitor';

const DAY = 24 * 60 * 60 * 1000;
const extract = vi.fn(async (markup: string) => markup.replace(/<[^>]+>/g, ' ').trim());
let page = '<main>Terms v1</main>';

describe('terms monitor', () => {
  beforeEach(() => {
    vi.mocked(notifyTextChange).mockClear();
    mockStorage.termsMonitors = {};
    page = '<main>Terms v1</main>';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(page, { headers: { 'content-type': 'text/html' } }))
    );
    vi.mocked(getVersionHistory).mockResolvedValue([
      {
        domain: 'example.com',
        textHash: 'h',
        timestamp: 1,
        version: 1,
        summary: { summary: 's', keyPoints: [], redFlags: [], severity: 'low' },
        document: { id: 'd', url: 'https://example.com/terms', title: 'Terms', kind: 'terms', language: 'en' },
      },
    ]);
  });

  it('refuses to monitor a domain with no analyzed agreement', async () => {
    vi.mocked(getVersionHistory).mockResolvedValue([]);
    expect(await setTermsMonitor('example.com', true, extract)).toMatchObject({ ok: false });
  });

  it('captures a baseline, then notifies only when the text changes', async () => {
    expect(await setTermsMonitor('example.com', true, extract)).toEqual({
      ok: true,
      url: 'https://example.com/terms',
    });
    const monitors = mockStorage.termsMonitors as Record<string, { baselineHash: string | null }>;
    expect(monitors['example.com']?.baselineHash).toMatch(/\w+/);

    expect(await runTermsMonitors(Date.now() + DAY, extract)).toBe(0); // not due yet
    expect(await runTermsMonitors(Date.now() + 4 * DAY, extract)).toBe(1);
    expect(notifyTextChange).not.toHaveBeenCalled();

    page = '<main>Terms v2 with arbitration</main>';
    await runTermsMonitors(Date.now() + 8 * DAY, extract);
    expect(notifyTextChange).toHaveBeenCalledWith('example.com');
  });

  it('counts failures without moving the baseline, and turns off cleanly', async () => {
    await setTermsMonitor('example.com', true, extract);
    const before = (mockStorage.termsMonitors as Record<string, { baselineHash: string }>)['example.com']
      ?.baselineHash;
    vi.stubGlobal('fetch', vi.fn(async () => new Response('gone', { status: 404 })));
    await runTermsMonitors(Date.now() + 4 * DAY, extract);
    const after = (mockStorage.termsMonitors as Record<string, { baselineHash: string; failures: number }>)[
      'example.com'
    ];
    expect(after).toMatchObject({ baselineHash: before, failures: 1 });
    expect(notifyTextChange).not.toHaveBeenCalled();

    await setTermsMonitor('example.com', false, extract);
    expect(mockStorage.termsMonitors).toEqual({});
  });
});
