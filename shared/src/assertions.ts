import type { AssertionResult, AssertionRule, ToolCall } from './types.js';

export interface EvaluationTarget {
  statusCode: number;
  assistantText: string | null;
  toolCalls: ToolCall[];
  latencyMs: number;
  totalTokens: number;
  errorMessage: string | null;
}

export function evaluateAssertions(
  rules: AssertionRule[],
  target: EvaluationTarget
): AssertionResult[] {
  const text = target.assistantText ?? '';

  return rules.map((rule) => {
    switch (rule.type) {
      case 'status_ok': {
        const passed =
          target.statusCode >= 200 && target.statusCode < 300 && !target.errorMessage;
        return {
          ruleId: rule.id,
          type: rule.type,
          passed,
          message: passed
            ? `HTTP ${target.statusCode} with no error`
            : `Expected 2xx status with no error; got HTTP ${target.statusCode}${
                target.errorMessage ? ` (${target.errorMessage})` : ''
              }`,
        };
      }

      case 'json_valid': {
        if (!text.trim()) {
          return {
            ruleId: rule.id,
            type: rule.type,
            passed: false,
            message: 'Assistant output is empty; cannot parse JSON',
          };
        }
        try {
          JSON.parse(text);
          return {
            ruleId: rule.id,
            type: rule.type,
            passed: true,
            message: 'Output parses as valid JSON',
          };
        } catch (err) {
          return {
            ruleId: rule.id,
            type: rule.type,
            passed: false,
            message: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
          };
        }
      }

      case 'contains_text': {
        const needle = String(rule.value ?? '');
        const passed = text.toLowerCase().includes(needle.toLowerCase());
        return {
          ruleId: rule.id,
          type: rule.type,
          passed,
          message: passed
            ? `Output contains "${needle}"`
            : `Expected output to contain "${needle}"`,
        };
      }

      case 'not_contains_text': {
        const needle = String(rule.value ?? '');
        const passed = !text.toLowerCase().includes(needle.toLowerCase());
        return {
          ruleId: rule.id,
          type: rule.type,
          passed,
          message: passed
            ? `Output omits "${needle}"`
            : `Expected output not to contain "${needle}"`,
        };
      }

      case 'tool_called': {
        const expected = String(rule.value ?? '');
        const names = target.toolCalls.map((c) => c.function?.name).filter(Boolean);
        const passed = names.includes(expected);
        return {
          ruleId: rule.id,
          type: rule.type,
          passed,
          message: passed
            ? `Called expected tool "${expected}"`
            : `Expected tool "${expected}"; saw [${names.join(', ') || 'none'}]`,
        };
      }

      case 'max_latency_ms': {
        const limit = Number(rule.value ?? 5000);
        const passed = target.latencyMs <= limit;
        return {
          ruleId: rule.id,
          type: rule.type,
          passed,
          message: passed
            ? `Latency ${target.latencyMs}ms <= ${limit}ms`
            : `Latency ${target.latencyMs}ms exceeded limit of ${limit}ms`,
        };
      }

      case 'max_tokens': {
        const limit = Number(rule.value ?? 4096);
        const passed = target.totalTokens <= limit;
        return {
          ruleId: rule.id,
          type: rule.type,
          passed,
          message: passed
            ? `Token usage ${target.totalTokens} <= ${limit}`
            : `Token usage ${target.totalTokens} exceeded limit of ${limit}`,
        };
      }
    }
  });
}
