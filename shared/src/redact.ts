const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'x-api-key',
  'api-key',
  'x-openai-api-key',
  'x-anthropic-api-key',
  'x-goog-api-key',
  'x-replaylab-upstream-key',
  'x-rewind-upstream-key',
  'x-replaylab-access-token',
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
    // Stripe secret, restricted, and webhook signing keys
    pattern: /\b(?:(?:sk|rk)_(?:live|test)|whsec)_[A-Za-z0-9]{10,}\b/g,
    replacement: (m) => `[REDACTED:${maskTail(m)}]`,
  },
  {
    pattern: /\bxox[abeoprs]-[A-Za-z0-9-]{10,}/g,
    replacement: (m) => `[REDACTED:${maskTail(m)}]`,
  },
  {
    // Hugging Face, Groq, GitLab, npm, and SendGrid tokens
    pattern:
      /\b(?:hf_[A-Za-z0-9]{20,}|gsk_[A-Za-z0-9]{20,}|glpat-[A-Za-z0-9_-]{16,}|npm_[A-Za-z0-9]{30,}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,})/g,
    replacement: (m) => `[REDACTED:${maskTail(m)}]`,
  },
  {
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    replacement: () => '[REDACTED:PRIVATE_KEY]',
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
  // Short secrets are hidden completely: showing 7 characters would reveal most of them.
  if (clean.length < 16) return '***';
  return `${clean.slice(0, 3)}...${clean.slice(-4)}`;
}

const SENSITIVE_FIELD =
  '[A-Za-z0-9_-]*(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?key|private[_-]?key|secret[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|session[_-]?token|api[_-]?token|bot[_-]?token|client[_-]?secret|authorization|credentials?)';

const SENSITIVE_FIELD_NAME = new RegExp(`^(?:${SENSITIVE_FIELD}|token)$`, 'i');

// Secrets inside JSON that is stored as text, such as tool call arguments.
const JSON_TEXT_FIELD = new RegExp(
  `("(?:${SENSITIVE_FIELD}|token)"\\s*:\\s*")((?:[^"\\\\]|\\\\.)+)(")`,
  'gi'
);
const ESCAPED_JSON_TEXT_FIELD = new RegExp(
  `(\\\\"(?:${SENSITIVE_FIELD}|token)\\\\"\\s*:\\s*\\\\")((?:(?!\\\\").)+)(\\\\")`,
  'gi'
);
// Shell and .env style assignments: AWS_SECRET_ACCESS_KEY=...
const ENV_ASSIGNMENT =
  /\b((?:[A-Z0-9]+_)*(?:PASSWORD|SECRET|TOKEN|API_KEY|ACCESS_KEY|PRIVATE_KEY|SECRET_KEY)\s*=\s*["']?)([^\s"'[][^\s"']{5,})/g;

const CARD_CANDIDATE = /\b(?:4\d{3}|5[1-5]\d{2}|6011|3[47]\d{2})(?:[ -]?\d){9,12}\b/g;

function isCardNumber(candidate: string): boolean {
  const digits = candidate.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 16) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const maskField = (_m: string, before: string, value: string, after = ''): string =>
  value.startsWith('[REDACTED') ? `${before}${value}${after}` : `${before}[REDACTED]${after}`;

export function redactString(input: string): string {
  let out = input;
  for (const { pattern, replacement } of TOKEN_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  out = out.replace(JSON_TEXT_FIELD, maskField);
  out = out.replace(ESCAPED_JSON_TEXT_FIELD, maskField);
  out = out.replace(ENV_ASSIGNMENT, (_m, before: string) => `${before}[REDACTED]`);
  return out.replace(CARD_CANDIDATE, (m) => (isCardNumber(m) ? '[REDACTED:CARD]' : m));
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
      if (joined.startsWith('[REDACTED')) {
        clean[key] = joined;
        continue;
      }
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
    const entries = Object.entries(value as Record<string, unknown>);
    // Model logprobs use { token: "word", logprob: -0.1 }: that is output text, not a secret.
    const isLogprob = 'logprob' in (value as Record<string, unknown>);
    for (const [k, v] of entries) {
      const sensitive = SENSITIVE_FIELD_NAME.test(k) && !(isLogprob && k === 'token');
      if (sensitive && typeof v === 'string' && v.length > 0) {
        out[k] = v.startsWith('[REDACTED') ? v : `[REDACTED:${maskTail(v)}]`;
      } else {
        out[k] = redactPayload(v);
      }
    }
    return out as T;
  }
  return value;
}
