import { err } from '@shared/result';
import type { Result } from '@shared/result';
import {
  CancelledError,
  InvalidResponseError,
  NetworkError,
  RateLimitError,
  ProviderError,
  TCGuardError,
} from '@shared/errors';
import { isCancelledError, sleepWithAbort } from '@shared/cancellation';
import type { LLMProvider, Summary, SummarizeOptions } from './types';
import { parseSummaryResponse } from './response-parser';
import { fetchBounded } from '@shared/network';
import { DEFAULT_MODELS, openAIAcceptsTemperature } from './models';
import { rateLimitSeconds, retryDelayMs } from './retry';

const API_URL = 'https://api.openai.com/v1/chat/completions';
const MODELS_URL = 'https://api.openai.com/v1/models';

export class OpenAIProvider implements LLMProvider {
  name = 'openai';

  constructor(
    private apiKey: string,
    private defaultModel: string = DEFAULT_MODELS.openai,
    private baseUrl: string = API_URL
  ) {}

  async summarize(text: string, options: SummarizeOptions): Promise<Result<Summary, TCGuardError>> {
    const model = options.model || this.defaultModel || DEFAULT_MODELS.openai;
    const body = {
      model,
      messages: [
        { role: 'system', content: options.systemPrompt },
        { role: 'user', content: text },
      ],
      max_completion_tokens: options.maxTokens, // max_tokens is deprecated and rejected by reasoning models
      ...(openAIAcceptsTemperature(model) ? { temperature: options.temperature } : {}),
      response_format: { type: 'json_object' },
    };

    return this.makeRequestWithRetry(body, 0, options.signal);
  }

  async validateApiKey(key: string): Promise<boolean> {
    try {
      const response = await fetchBounded(MODELS_URL, {
        headers: { Authorization: `Bearer ${key}` },
      });
      return response.ok;
    } catch (e) {
      console.warn('[Goodman] OpenAI API key validation failed:', e);
      return false;
    }
  }

  private async makeRequestWithRetry(
    body: Record<string, unknown>,
    attempt = 0,
    signal?: AbortSignal
  ): Promise<Result<Summary, TCGuardError>> {
    try {
      const response = await fetchBounded(this.baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        signal,
        body: JSON.stringify(body),
      });

      if (response.status === 429 || response.status >= 500) {
        const delay = retryDelayMs(response, attempt);
        if (delay !== null) {
          await sleepWithAbort(delay, signal);
          return this.makeRequestWithRetry(body, attempt + 1, signal);
        }
        if (response.status === 429) return err(new RateLimitError('OpenAI', rateLimitSeconds(response)));
        return err(new ProviderError('OpenAI', `Server error: ${response.status}`));
      }

      if (!response.ok) {
        return err(new ProviderError('OpenAI', `HTTP ${response.status}`));
      }

      const json = (await response.json()) as Record<string, unknown>;
      const content = extractOpenAIContent(json);
      if (!content) {
        return err(new InvalidResponseError('No content in OpenAI response'));
      }

      return parseSummaryResponse(content);
    } catch (e) {
      if (isCancelledError(e) || signal?.aborted) return err(new CancelledError());
      if (e instanceof TCGuardError) return err(e);
      return err(new NetworkError('OpenAI'));
    }
  }
}

function extractOpenAIContent(json: Record<string, unknown>): string | null {
  const choices = json['choices'] as Array<Record<string, unknown>> | undefined;
  if (!choices?.[0]) return null;
  const message = choices[0]['message'] as Record<string, unknown> | undefined;
  return (message?.['content'] as string) ?? null;
}
