// default model ids for new installs; users can override per provider in settings
export const DEFAULT_MODELS = {
  openai: 'gpt-6.2-sol', // balanced tier per OpenAI models page (2026-12)
  claude: 'claude-sonnet-5-5',
  gemini: 'gemini-3.8-flash', // stable per Gemini models page (2026-12)
} as const;

// shipped defaults that are retired or superseded; migrated only when the user never changed them
export const LEGACY_DEFAULT_MODELS: Record<keyof typeof DEFAULT_MODELS, string> = {
  openai: 'gpt-4o',
  claude: 'claude-sonnet-4-20250514',
  gemini: 'gemini-1.5-pro',
};

const CLAUDE_STRUCTURED_OUTPUT =
  /^claude-(fable|mythos|opus-5|sonnet-5|haiku-5|haiku-4-5|opus-4-[5-9]|sonnet-4-6)/;
const CLAUDE_ALWAYS_THINKING = /^claude-(fable|mythos|opus-5|sonnet-5|haiku-5)/;

export function claudeSupportsStructuredOutput(model: string): boolean {
  return CLAUDE_STRUCTURED_OUTPUT.test(model);
}

/** 5.x-family models think by default; `effort` bounds the spend. */
export function claudeSupportsEffort(model: string): boolean {
  return CLAUDE_ALWAYS_THINKING.test(model);
}

const OPENAI_LEGACY_SAMPLING = /^(gpt-3\.5|gpt-4)/;

/** Older chat models accept `temperature`; reasoning-era models may reject it. */
export function openAIAcceptsTemperature(model: string): boolean {
  return OPENAI_LEGACY_SAMPLING.test(model);
}
