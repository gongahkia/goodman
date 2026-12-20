import { err } from '@shared/result';
import type { Result } from '@shared/result';
import {
  CancelledError,
  NetworkError,
  RateLimitError,
  ProviderError,
  TCGuardError,
} from '@shared/errors';
import { isCancelledError, sleepWithAbort } from '@shared/cancellation';
import type { LLMProvider, Summary, SummarizeOptions } from './types';
import { parseSummaryResponse } from './response-parser';
import { fetchBounded } from '@shared/network';
import { rateLimitSeconds, retryDelayMs } from './retry';
import { DEFAULT_MODELS } from './models';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export class GeminiProvider implements LLMProvider {
  name = 'gemini';

  constructor(
    private apiKey: string,
    private defaultModel: string = DEFAULT_MODELS.gemini
  ) {}

  async summarize(text: string, options: SummarizeOptions): Promise<Result<Summary, TCGuardError>> {
    const model = options.model || this.defaultModel || DEFAULT_MODELS.gemini;
    const url = `${BASE_URL}/models/${encodeURIComponent(model)}:generateContent`; // key goes in a header, never the URL

    const body = {
      systemInstruction: { parts: [{ text: options.systemPrompt }] },
      contents: [{ parts: [{ text }] }],
      generationConfig: {
        temperature: options.temperature,
        maxOutputTokens: options.maxTokens,
        responseMimeType: 'application/json',
      },
    };

    return this.makeRequestWithRetry(url, body, 0, options.signal);
  }

  async validateApiKey(key: string): Promise<boolean> {
    try {
      const response = await fetchBounded(`${BASE_URL}/models`, { headers: { 'x-goog-api-key': key } });
      return response.ok;
    } catch (e) {
      console.warn('[Goodman] Gemini API key validation failed:', e);
      return false;
    }
  }

  private async makeRequestWithRetry(
    url: string,
    body: Record<string, unknown>,
    attempt = 0,
    signal?: AbortSignal
  ): Promise<Result<Summary, TCGuardError>> {
    try {
      const response = await fetchBounded(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
        signal,
        body: JSON.stringify(body),
      });

      if (response.status === 429 || response.status >= 500) {
        const delay = retryDelayMs(response, attempt);
        if (delay !== null) {
          await sleepWithAbort(delay, signal);
          return this.makeRequestWithRetry(url, body, attempt + 1, signal);
        }
        if (response.status === 429)
          return err(new RateLimitError('Gemini', rateLimitSeconds(response)));
        return err(new ProviderError('Gemini', `Server error: ${response.status}`));
      }

      if (!response.ok) {
        return err(new ProviderError('Gemini', `HTTP ${response.status}`));
      }

      const json = (await response.json()) as Record<string, unknown>;
      const content = extractGeminiContent(json);
      if (!content) {
        return err(new ProviderError('Gemini', 'No content in response'));
      }

      return parseSummaryResponse(content);
    } catch (e) {
      if (isCancelledError(e) || signal?.aborted) return err(new CancelledError());
      if (e instanceof TCGuardError) return err(e);
      return err(new NetworkError('Gemini'));
    }
  }
}

function extractGeminiContent(json: Record<string, unknown>): string | null {
  const candidates = json['candidates'] as Array<Record<string, unknown>> | undefined;
  if (!candidates?.[0]) return null;
  const content = candidates[0]['content'] as Record<string, unknown> | undefined;
  const parts = content?.['parts'] as Array<Record<string, unknown>> | undefined;
  if (!parts?.[0]) return null;
  return (parts[0]['text'] as string) ?? null;
}
