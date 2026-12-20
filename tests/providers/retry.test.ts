import { describe, expect, it } from 'vitest';
import { parseRetryAfterSeconds, rateLimitSeconds, retryDelayMs } from '@providers/retry';

const res = (headers: Record<string, string> = {}): Response => new Response(null, { status: 429, headers });

describe('retry-after handling', () => {
  it('uses default backoff without a header', () => {
    expect(retryDelayMs(res(), 0)).toBe(1000);
    expect(retryDelayMs(res(), 1)).toBe(3000);
    expect(retryDelayMs(res(), 2)).toBeNull();
  });
  it('honors delta-seconds and HTTP-date values', () => {
    expect(retryDelayMs(res({ 'retry-after': '5' }), 0)).toBe(5000);
    const date = new Date(Date.now() + 10_000).toUTCString();
    expect(parseRetryAfterSeconds(res({ 'retry-after': date }))).toBeGreaterThan(5);
  });
  it('stops retrying when the server asks for a long wait', () => {
    expect(retryDelayMs(res({ 'retry-after': '120' }), 0)).toBeNull();
    expect(rateLimitSeconds(res({ 'retry-after': '120' }))).toBe(120);
  });
  it('falls back on unparseable headers', () => {
    expect(retryDelayMs(res({ 'retry-after': 'soon' }), 0)).toBe(1000);
    expect(rateLimitSeconds(res())).toBe(60);
  });
});
