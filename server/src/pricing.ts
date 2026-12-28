type ModelRate = [match: RegExp, inputPerMillion: number, outputPerMillion: number];

// A dated snapshot suffix ("-2025-04-14", "-20250929") bills like its base model. Any other
// suffix is a different model, so "gpt-4.1-nano" must never be priced as "gpt-4.1".
const model = (name: string): RegExp =>
  new RegExp(`^(?:[a-z0-9-]+/)?${name}(?:-\\d{4}-\\d{2}-\\d{2}|-\\d{8}|-latest)?$`, 'i');

// Standard rates in USD per 1M tokens, checked 2026-12-28 against
// https://developers.openai.com/api/docs/pricing and
// https://platform.claude.com/docs/en/about-claude/pricing.
// Caching, batch, and long-context rates are not modelled, so totals are estimates.
const MODEL_RATES: ModelRate[] = [
  [model('gpt-6\\.3-astra'), 8, 40],
  [model('gpt-6\\.2-sol'), 2, 10],
  [model('gpt-6\\.1-terra'), 1, 5],
  [model('gpt-6-luna'), 0.1, 0.5],
  // Older OpenAI and Gemini models, at their last published rates.
  [model('gpt-4o-mini'), 0.15, 0.6],
  [model('gpt-4o'), 2.5, 10],
  [model('gpt-4\\.1-nano'), 0.1, 0.4],
  [model('gpt-4\\.1-mini'), 0.4, 1.6],
  [model('gpt-4\\.1'), 2, 8],
  [model('o4-mini'), 1.1, 4.4],
  [model('gpt-3\\.5-turbo'), 0.5, 1.5],
  [model('gemini-2\\.5-flash'), 0.3, 2.5],
  [model('claude-fable-5-2'), 8, 40],
  [model('claude-fable-5(?:-1)?'), 10, 50],
  [model('claude-opus-5-[56]'), 4, 20],
  [model('claude-opus-(?:5|4-[5-8])'), 5, 25],
  [model('claude-sonnet-5(?:-[56])?'), 2, 10],
  [model('claude-sonnet-4(?:-[56])?'), 3, 15],
  [model('claude-haiku-4-5'), 1, 5],
];

/** Returns null when the price is not known, so callers never show a made-up cost. */
export function lookupCostUsd(
  modelName: string,
  promptTokens: number,
  completionTokens: number
): number | null {
  // Claude Haiku 5.5 charges more once a prompt passes 100,000 tokens.
  const haiku55: ModelRate =
    promptTokens > 100_000
      ? [model('claude-haiku-5-5'), 0.5, 2.5]
      : [model('claude-haiku-5-5'), 0.1, 0.5];
  const rate = [...MODEL_RATES, haiku55].find(([match]) => match.test(modelName.trim()));
  if (!rate) return null;
  const cost = (promptTokens * rate[1] + completionTokens * rate[2]) / 1_000_000;
  return Number(cost.toFixed(6));
}

export function estimateCostUsd(
  modelName: string,
  promptTokens: number,
  completionTokens: number
): number {
  return lookupCostUsd(modelName, promptTokens, completionTokens) ?? 0;
}

export function approximateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}
