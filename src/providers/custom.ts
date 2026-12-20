import { err } from '@shared/result';
import type { Result } from '@shared/result';
import {
  CancelledError,
  NetworkError,
  ProviderError,
  RateLimitError,
  TCGuardError,
} from '@shared/errors';
import { isCancelledError, sleepWithAbort } from '@shared/cancellation';
import type { LLMProvider, Summary, SummarizeOptions } from './types';
import { parseSummaryResponse } from './response-parser';
import { fetchBounded } from '@shared/network';
import { rateLimitSeconds, retryDelayMs } from './retry';


export class CustomEndpointProvider implements LLMProvider {
  name = 'custom';

  constructor(
    private baseUrl: string,
    private apiKey: string = '',
    private model: string = ''
  ) {}

  async summarize(text: string, options: SummarizeOptions): Promise<Result<Summary, TCGuardError>> {
    const url = `${this.baseUrl}/v1/chat/completions`;
    const body = {
      model: options.model || this.model || 'default',
      messages: [
        { role: 'system', content: options.systemPrompt },
        { role: 'user', content: text },
      ],
      max_tokens: options.maxTokens,
      temperature: options.temperature,
      response_format: { type: 'json_object' },
    };

    return this.makeRequestWithRetry(url, body, 0, options.signal);
  }

  async validateApiKey(key: string): Promise<boolean> {
    try {
      const modelsUrl = `${this.baseUrl}/v1/models`;
      const headers: Record<string, string> = {};
      if (key) headers['Authorization'] = `Bearer ${key}`;

      const response = await fetchBounded(modelsUrl, { headers });
      if (response.ok) return true;

      // Fallback: try a minimal chat completion
      const chatUrl = `${this.baseUrl}/v1/chat/completions`;
      const chatResponse = await fetchBounded(chatUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          model: this.model || 'default',
          messages: [{ role: 'user', content: 'test' }],
          max_tokens: 5,
        }),
      });
      return chatResponse.ok;
    } catch (e) {
      console.warn('[Goodman] custom endpoint validation failed:', e);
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
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (this.apiKey) {
        headers['Authorization'] = `Bearer ${this.apiKey}`;
      }

      const response = await fetchBounded(url, {
        method: 'POST',
        headers,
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
          return err(new RateLimitError('Custom endpoint', rateLimitSeconds(response)));
        return err(new ProviderError('Custom endpoint', `Server error: ${response.status}`));
      }

      if (!response.ok) {
        return err(new ProviderError('Custom endpoint', `HTTP ${response.status}`));
      }

      const json = (await response.json()) as Record<string, unknown>;
      const choices = json['choices'] as Array<Record<string, unknown>> | undefined;
      const message = choices?.[0]?.['message'] as Record<string, unknown> | undefined;
      const content = (message?.['content'] as string) ?? null;

      if (!content) {
        return err(new ProviderError('Custom endpoint', 'No content in response'));
      }

      return parseSummaryResponse(content);
    } catch (e) {
      if (isCancelledError(e) || signal?.aborted) return err(new CancelledError());
      if (e instanceof TCGuardError) return err(e);
      return err(new NetworkError('Custom endpoint'));
    }
  }
}
