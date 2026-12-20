// `pnpm eval`: runs a real provider over synthetic labelled agreements. Makes billed API calls; never run in CI.
import { mkdir, writeFile } from 'fs/promises';
import { ClaudeProvider } from '@providers/claude';
import { OpenAIProvider } from '@providers/openai';
import { GeminiProvider } from '@providers/gemini';
import { OllamaProvider } from '@providers/ollama';
import { CustomEndpointProvider } from '@providers/custom';
import type { LLMProvider } from '@providers/types';
import { buildSystemPrompt, buildUserPrompt } from '@providers/prompts';
import { groundSummary } from '@summarizer/evidence';
import { DEFAULT_MAX_TOKENS, DEFAULT_TEMPERATURE } from '@shared/constants';
import { EVAL_CASES } from './cases';
import { aggregate, scoreCase } from './score';

const env = process.env;
const provider = env['GOODMAN_EVAL_PROVIDER'] ?? '';
const apiKey = env['GOODMAN_EVAL_API_KEY'] ?? '';
const model = env['GOODMAN_EVAL_MODEL'] ?? '';
const baseUrl = env['GOODMAN_EVAL_BASE_URL'] ?? '';

function createProvider(): LLMProvider {
  switch (provider) {
    case 'claude':
      return new ClaudeProvider(apiKey, model || undefined);
    case 'openai':
      return new OpenAIProvider(apiKey, model || undefined);
    case 'gemini':
      return new GeminiProvider(apiKey, model || undefined);
    case 'ollama':
      return new OllamaProvider(baseUrl || undefined, model);
    case 'custom':
      return new CustomEndpointProvider(baseUrl, apiKey, model);
    default:
      throw new Error(
        'Set GOODMAN_EVAL_PROVIDER to claude|openai|gemini|ollama|custom (plus GOODMAN_EVAL_API_KEY, GOODMAN_EVAL_MODEL, GOODMAN_EVAL_BASE_URL as needed).'
      );
  }
}

const pct = (value: number | null): string => (value === null ? 'n/a' : `${(value * 100).toFixed(0)}%`);

async function main(): Promise<void> {
  const llm = createProvider();
  const results = [];
  for (const testCase of EVAL_CASES) {
    const response = await llm.summarize(buildUserPrompt(testCase.text), {
      model: '',
      systemPrompt: buildSystemPrompt(),
      maxTokens: DEFAULT_MAX_TOKENS,
      temperature: DEFAULT_TEMPERATURE,
      rawText: testCase.text,
    });
    const result = response.ok
      ? scoreCase(testCase, groundSummary(response.data, testCase.text))
      : scoreCase(testCase, null, response.error.message);
    results.push(result);
    const detail = result.ok
      ? `fp=${result.falsePositives.join(',') || '-'} fn=${result.falseNegatives.join(',') || '-'} severity=${result.severity}/${result.expectedSeverity}`
      : `error=${result.error}`;
    console.log(`${result.ok ? '✓' : '✗'} ${testCase.id.padEnd(26)} ${detail}`);
  }
  const report = aggregate(results);
  console.log(
    `\nprecision ${pct(report.precision)} · recall ${pct(report.recall)} · quotes verified ${pct(report.quoteVerificationRate)} · severity ${pct(report.severityAccuracy)} · failures ${report.failures}/${EVAL_CASES.length}`
  );
  await mkdir('eval-results', { recursive: true });
  const file = `eval-results/${provider}-${(model || 'default').replace(/[^\w.-]/g, '_')}-${Date.now()}.json`;
  await writeFile(file, JSON.stringify({ provider, model: model || 'default', ...report }, null, 2));
  console.log(`saved ${file}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
