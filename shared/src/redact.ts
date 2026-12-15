const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'x-api-key',
  'api-key',
  'x-openai-api-key',
  'x-anthropic-api-key',
  'x-goog-api-key',
  'x-replaylab-upstream-key',
  'x-rewind-upstream-key',
  'cookie',
  'set-cookie',
  'proxy-authorization',
]);

const TOKEN_PATTERNS: Array<{ pattern: RegExp; replacement: (match: string) => string }> = [
  {
    pattern: /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
    replacement: (m) => `Bearer [REDACTED:${maskTail(m.replace(/^Bearer\s+/i, ''))}]`,
  },
  {
    pattern: /\bsk-(?:proj-|live-|test-|ant-api\d+-)?[A-Za-z0-9\-_]{16,}\b/g,
    replacement: (m) => `[REDACTED:${maskTail(m)}]`,
  },
  {
    pattern: /\bAIza[0-9A-Za-z\-_]{30,}\b/g,
    replacement: (m) => `[REDACTED:${maskTail(m)}]`,
  },
  {
    pattern: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b/g,
    replacement: (m) => `[REDACTED:${maskTail(m)}]`,
  },
  {
    pattern: /\bgithub_pat_[A-Za-z0-9_]{24,}\b/g,
    replacement: (m) => `[REDACTED:${maskTail(m)}]`,
  },
  {
    pattern: /\bAKIA[0-9A-Z]{16}\b/g,
    replacement: (m) => `[REDACTED:${maskTail(m)}]`,
  },
  {
    pattern: /\beyJ[A-Za-z0-9\-_]{12,}\.[A-Za-z0-9\-_]{12,}\.[A-Za-z0-9\-_]{12,}\b/g,
    replacement: () => '[REDACTED:JWT]',
  },
  {
    pattern: /((?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis):\/\/[^/\s:@]+:)([^/\s@]+)(@)/gi,
    replacement: (_m) => '[REDACTED_CONNECTION_URI]',
  },
];

function maskTail(secret: string): string {
  const clean = secret.trim();
  if (clean.length <= 6) return '***';
  return `${clean.slice(0, 3)}...${clean.slice(-4)}`;
}

export function redactString(input: string): string {
  let out = input;
  for (const { pattern, replacement } of TOKEN_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function redactHeaders(
  headers: Record<string, string | string[] | undefined>
): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(headers)) {
    if (rawVal === undefined) continue;
    const key = rawKey.toLowerCase();
    const joined = Array.isArray(rawVal) ? rawVal.join(', ') : String(rawVal);
    if (SENSITIVE_HEADER_KEYS.has(key)) {
      const stripped = joined.replace(/^Bearer\s+/i, '');
      clean[key] = `[REDACTED:${maskTail(stripped)}]`;
    } else {
      clean[key] = redactString(joined);
    }
  }
  return clean;
}

export function redactPayload<T>(value: T): T {
  if (typeof value === 'string') {
    return redactString(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactPayload(item)) as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const lower = k.toLowerCase();
      if (
        (lower === 'apikey' ||
          lower === 'api_key' ||
          lower === 'secret' ||
          lower === 'password' ||
          lower === 'access_token' ||
          lower === 'authorization') &&
        typeof v === 'string' &&
        v.length > 0
      ) {
        out[k] = `[REDACTED:${maskTail(v)}]`;
      } else {
        out[k] = redactPayload(v);
      }
    }
    return out as T;
  }
  return value;
}
