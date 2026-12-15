export function normalizeSearchQuery(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw.trim().replace(/\s+/g, ' ');
}

export function normalizeApiKeyInput(raw: string | undefined | null): string {
  if (!raw) return '';
  let value = raw.trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  value = value.replace(/^authorization\s*:\s*/i, '').trim();
  value = value.replace(/^bearer\s+/i, '').trim();
  return value;
}

export function normalizeModelName(raw: string | undefined | null, fallback = ''): string {
  const cleaned = (raw || '').trim();
  return cleaned || fallback;
}

export function normalizeBoundedNumber(
  raw: string | number | undefined | null,
  options: { min?: number; max?: number; integer?: boolean } = {}
): number | undefined {
  if (raw === undefined || raw === null) return undefined;
  const text = typeof raw === 'number' ? String(raw) : raw.trim().replace(/,/g, '');
  if (!text) return undefined;
  const parsed = Number(text);
  if (!Number.isFinite(parsed)) return undefined;
  let value = options.integer ? Math.round(parsed) : parsed;
  if (options.min !== undefined) value = Math.max(options.min, value);
  if (options.max !== undefined) value = Math.min(options.max, value);
  return value;
}
