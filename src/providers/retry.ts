export const MAX_RETRIES = 2;
const RETRY_DELAYS = [1000, 3000];
const MAX_RETRY_AFTER_MS = 30_000; // longer waits surface as RateLimitError instead of stalling analysis

/** Seconds from a `retry-after` header (delta-seconds or HTTP date), or null. */
export function parseRetryAfterSeconds(response: Response): number | null {
  const raw = response.headers.get('retry-after');
  if (!raw) return null;
  const seconds = Number(raw.trim());
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const date = Date.parse(raw);
  if (Number.isNaN(date)) return null;
  return Math.max(0, (date - Date.now()) / 1000);
}

/** Delay before retry `attempt`, honoring `retry-after`; null means don't retry. */
export function retryDelayMs(response: Response, attempt: number): number | null {
  if (attempt >= MAX_RETRIES) return null;
  const retryAfter = parseRetryAfterSeconds(response);
  if (retryAfter === null) return RETRY_DELAYS[attempt] ?? 3000;
  const ms = Math.ceil(retryAfter * 1000);
  return ms > MAX_RETRY_AFTER_MS ? null : ms;
}

export function rateLimitSeconds(response: Response): number {
  return Math.ceil(parseRetryAfterSeconds(response) ?? 60);
}
