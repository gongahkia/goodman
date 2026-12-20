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
import { parseSummaryResponse, SUMMARY_JSON_SCHEMA } from './response-parser';
import { fetchBounded } from '@shared/network';
import { claudeSupportsEffort, claudeSupportsStructuredOutput, DEFAULT_MODELS } from './models';
import { rateLimitSeconds, retryDelayMs } from './retry';

const API_URL = 'https://api.anthropic.com/v1/messages';
const MODELS_URL = 'https://api.anthropic.com/v1/models';
const THINKING_MODEL_MIN_MAX_TOKENS = 16_000; // thinking shares max_tokens; low caps truncate the JSON

export class ClaudeProvider implements LLMProvider {
  name = 'claude';

  constructor(
    private apiKey: string,
    private defaultModel: string = DEFAULT_MODELS.claude
  ) {}

  async summarize(text: string, options: SummarizeOptions): Promise<Result<Summary, TCGuardError>> {
    const model = options.model || this.defaultModel || DEFAULT_MODELS.claude;
    const thinks = claudeSupportsEffort(model);
    const outputConfig: Record<string, unknown> = {};
    if (thinks) outputConfig['effort'] = 'low'; // extraction task; keep thinking spend small
    if (claudeSupportsStructuredOutput(model))
      outputConfig['format'] = { type: 'json_schema', schema: SUMMARY_JSON_SCHEMA };
    const body: Record<string, unknown> = {
      model,
      max_tokens: thinks
        ? Math.max(options.maxTokens, THINKING_MODEL_MIN_MAX_TOKENS)
        : options.maxTokens,
      system: options.systemPrompt,
      messages: [{ role: 'user', content: text }],
      ...(Object.keys(outputConfig).length ? { output_config: outputConfig } : {}),
    };

    return this.makeRequestWithRetry(body, 0, options.signal);
  }

  async validateApiKey(key: string): Promise<boolean> {
    try {
      const response = await fetchBounded(MODELS_URL, { headers: claudeHeaders(key) }); // free, model-independent
      return response.ok;
    } catch (e) {
      console.warn('[Goodman] Claude API key validation failed:', e);
      return false;
    }
  }

  private async makeRequestWithRetry(
    body: Record<string, unknown>,
    attempt = 0,
    signal?: AbortSignal
  ): Promise<Result<Summary, TCGuardError>> {
    try {
      const response = await fetchBounded(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...claudeHeaders(this.apiKey) },
        signal,
        body: JSON.stringify(body),
      });

      if (response.status === 429 || response.status >= 500) {
        const delay = retryDelayMs(response, attempt);
        if (delay !== null) {
          await sleepWithAbort(delay, signal);
          return this.makeRequestWithRetry(body, attempt + 1, signal);
        }
        if (response.status === 429) return err(new RateLimitError('Claude', rateLimitSeconds(response)));
        return err(new ProviderError('Claude', `Server error: ${response.status}`));
      }

      if (!response.ok) {
        return err(new ProviderError('Claude', `HTTP ${response.status}`));
      }

      const json = (await response.json()) as Record<string, unknown>;
      if (json['stop_reason'] === 'refusal')
        return err(new ProviderError('Claude', 'The model declined to analyze this text'));
      if (json['stop_reason'] === 'max_tokens')
        return err(new InvalidResponseError('Claude response was cut off before completing'));
      const content = extractClaudeContent(json);
      if (!content) {
        return err(new ProviderError('Claude', 'No content in response'));
      }

      return parseSummaryResponse(content);
    } catch (e) {
      if (isCancelledError(e) || signal?.aborted) return err(new CancelledError());
      if (e instanceof TCGuardError) return err(e);
      return err(new NetworkError('Claude'));
    }
  }
}

function claudeHeaders(key: string): Record<string, string> {
  return {
    'x-api-key': key,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true', // required for requests carrying a browser/extension Origin
  };
}

/** First text block; thinking blocks precede it on thinking models. */
function extractClaudeContent(json: Record<string, unknown>): string | null {
  const content = json['content'];
  if (!Array.isArray(content)) return null;
  for (const block of content as Array<Record<string, unknown>>) {
    if (block?.['type'] === 'text' && typeof block['text'] === 'string') return block['text'];
  }
  return null;
}
