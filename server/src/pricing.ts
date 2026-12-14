interface ModelRate {
  inputPerMillion: number;
  outputPerMillion: number;
}

// Public reference rates in USD per 1M tokens for rough local estimation only.
const MODEL_RATES: Array<{ match: RegExp; rate: ModelRate }> = [
  { match: /^gpt-4o-mini/i, rate: { inputPerMillion: 0.15, outputPerMillion: 0.6 } },
  { match: /^gpt-4o/i, rate: { inputPerMillion: 2.5, outputPerMillion: 10.0 } },
  { match: /^gpt-4\.1-mini/i, rate: { inputPerMillion: 0.4, outputPerMillion: 1.6 } },
  { match: /^gpt-4\.1/i, rate: { inputPerMillion: 2.0, outputPerMillion: 8.0 } },
  { match: /^o4-mini/i, rate: { inputPerMillion: 1.1, outputPerMillion: 4.4 } },
  { match: /^gpt-3\.5-turbo/i, rate: { inputPerMillion: 0.5, outputPerMillion: 1.5 } },
  { match: /^gemini-2\.5-flash/i, rate: { inputPerMillion: 0.15, outputPerMillion: 0.6 } },
  { match: /^claude-sonnet-4/i, rate: { inputPerMillion: 3.0, outputPerMillion: 15.0 } },
];

export function estimateCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number
): number {
  const entry = MODEL_RATES.find((item) => item.match.test(model));
  if (!entry) return 0;
  const cost =
    (promptTokens / 1_000_000) * entry.rate.inputPerMillion +
    (completionTokens / 1_000_000) * entry.rate.outputPerMillion;
  return Number(cost.toFixed(6));
}

export function approximateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}
