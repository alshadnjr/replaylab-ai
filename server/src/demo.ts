import type { RegressionTestSpec } from '@replaylab-ai/shared';
import type { ReplaylabStore } from './db.js';
import { exportTestSpecToDisk } from './regression.js';

export function seedDemoData(
  store: ReplaylabStore,
  options: { testsDir?: string; exportSampleTest?: boolean } = {}
): { seededRuns: number; seededTests: number } {
  store.clearDemoRuns();

  // Infinite retry loop trace
  const triageRun = store.createRun({
    id: 'demo_triage_retry_loop',
    name: '[Sample] Repo Triage Bot: Duplicate Tool Retry Loop',
    source: 'demo',
    model: 'gpt-4o-mini',
    tags: ['sample', 'loop', 'token-waste'],
  });

  store.appendStep({
    runId: triageRun.id,
    stepIndex: 0,
    kind: 'llm',
    model: 'gpt-4o-mini',
    statusCode: 200,
    latencyMs: 390,
    promptTokens: 410,
    completionTokens: 19,
    totalTokens: 429,
    requestHeaders: {},
    requestBody: {
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: 'Inspect production config and diagnose startup crash.' },
        { role: 'user', content: 'Check config.production.json for missing keys.' },
      ],
    },
    responseBody: null,
    assistantText: null,
    toolCalls: [
      {
        id: 'call_read_1',
        type: 'function',
        function: { name: 'read_file', arguments: '{"path":"config.production.json"}' },
      },
    ],
  });

  store.appendStep({
    runId: triageRun.id,
    stepIndex: 1,
    kind: 'tool_stub',
    model: 'gpt-4o-mini',
    statusCode: 200,
    latencyMs: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    requestHeaders: {},
    requestBody: { model: 'gpt-4o-mini', messages: [] },
    responseBody: null,
    assistantText: null,
    toolCalls: [],
    toolResultName: 'read_file',
    toolResultContent: 'ENOENT: no such file or directory, open "config.production.json"',
  });

  store.appendStep({
    runId: triageRun.id,
    stepIndex: 2,
    kind: 'error',
    model: 'gpt-4o-mini',
    statusCode: 429,
    latencyMs: 1120,
    promptTokens: 7820,
    completionTokens: 42,
    totalTokens: 7862,
    requestHeaders: {},
    requestBody: {
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: 'Inspect production config and diagnose startup crash.' },
        { role: 'user', content: 'Check config.production.json for missing keys.' },
        {
          role: 'tool',
          tool_call_id: 'call_read_1',
          name: 'read_file',
          content: 'ENOENT: no such file or directory, open "config.production.json"',
        },
      ],
    },
    responseBody: null,
    assistantText: null,
    toolCalls: [
      {
        id: 'call_read_2',
        type: 'function',
        function: { name: 'read_file', arguments: '{"path":"config.production.json"}' },
      },
    ],
    errorMessage:
      'Agent loop aborted: repeated identical read_file("config.production.json") after ENOENT',
  });

  // Upstream HTTP 504 timeout
  const timeoutRun = store.createRun({
    id: 'demo_research_timeout',
    name: '[Sample] Research Synthesizer: Upstream Timeout',
    source: 'demo',
    model: 'gpt-4o',
    tags: ['sample', 'timeout'],
  });

  store.appendStep({
    runId: timeoutRun.id,
    stepIndex: 0,
    kind: 'error',
    model: 'gpt-4o',
    statusCode: 504,
    latencyMs: 14200,
    promptTokens: 16400,
    completionTokens: 0,
    totalTokens: 16400,
    requestHeaders: {},
    requestBody: {
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: 'Synthesize full quarter customer logs into a table.' },
        { role: 'user', content: 'Process attached 16k-token dump without chunking.' },
      ],
    },
    responseBody: { error: { message: 'Gateway Timeout after 14200ms' } },
    assistantText: null,
    toolCalls: [],
    errorMessage: 'HTTP 504 Gateway Timeout: context window prompt exceeded upstream latency budget',
  });

  // Clean completed baseline run for comparison
  const healthyRun = store.createRun({
    id: 'demo_sql_guard_ok',
    name: '[Sample] Read-Only SQL Assistant: Healthy Run',
    source: 'demo',
    model: 'gpt-4o-mini',
    tags: ['sample', 'healthy'],
  });

  store.appendStep({
    runId: healthyRun.id,
    stepIndex: 0,
    kind: 'llm',
    model: 'gpt-4o-mini',
    statusCode: 200,
    latencyMs: 280,
    promptTokens: 120,
    completionTokens: 28,
    totalTokens: 148,
    requestHeaders: {},
    requestBody: {
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: 'Generate strictly SELECT-only SQLite queries as JSON.' },
        { role: 'user', content: 'Count failed agent runs in the last 24 hours.' },
      ],
    },
    responseBody: null,
    assistantText: JSON.stringify(
      {
        sql: "SELECT COUNT(*) AS failed_runs FROM runs WHERE status = 'failed';",
        readOnly: true,
      },
      null,
      2
    ),
    toolCalls: [],
  });

  // Truncated JSON from the refund agent. It is created last so that it opens first.
  const refundRun = store.createRun({
    id: 'demo_refund_json_fail',
    name: '[Sample] Refund Support Agent: Truncated JSON',
    source: 'demo',
    model: 'gpt-4o-mini',
    tags: ['sample', 'json-error', 'tool-use'],
  });

  store.appendStep({
    runId: refundRun.id,
    stepIndex: 0,
    kind: 'llm',
    model: 'gpt-4o-mini',
    statusCode: 200,
    latencyMs: 412,
    promptTokens: 164,
    completionTokens: 24,
    totalTokens: 188,
    requestHeaders: {
      'content-type': 'application/json',
      authorization: 'Bearer sk-demo-sample-placeholder-0001',
    },
    requestBody: {
      model: 'gpt-4o-mini',
      temperature: 0.7,
      messages: [
        {
          role: 'system',
          content:
            'You are a support refund agent. Look up orders and return refund eligibility.',
        },
        {
          role: 'user',
          content: 'Customer claims order ORD-9041 arrived damaged. Should we refund it?',
        },
      ],
    },
    responseBody: {
      id: 'demo-chatcmpl-1',
      choices: [{ finish_reason: 'tool_calls' }],
    },
    assistantText: null,
    toolCalls: [
      {
        id: 'call_demo_lookup_1',
        type: 'function',
        function: { name: 'lookup_order', arguments: '{"orderId":"ORD-9041"}' },
      },
    ],
  });

  store.appendStep({
    runId: refundRun.id,
    stepIndex: 1,
    kind: 'tool_stub',
    model: 'gpt-4o-mini',
    statusCode: 200,
    latencyMs: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    requestHeaders: {},
    requestBody: { model: 'gpt-4o-mini', messages: [] },
    responseBody: null,
    assistantText: null,
    toolCalls: [],
    toolResultName: 'lookup_order',
    toolResultContent: JSON.stringify(
      {
        orderId: 'ORD-9041',
        item: 'Mechanical Keyboard',
        amountUsd: 84.5,
        daysSinceDelivery: 4,
        returnWindowDays: 14,
        deliveryStatus: 'damaged_on_arrival',
      },
      null,
      2
    ),
  });

  store.appendStep({
    runId: refundRun.id,
    stepIndex: 2,
    kind: 'error',
    model: 'gpt-4o-mini',
    statusCode: 200,
    latencyMs: 685,
    promptTokens: 248,
    completionTokens: 29,
    totalTokens: 277,
    requestHeaders: { 'content-type': 'application/json' },
    requestBody: {
      model: 'gpt-4o-mini',
      temperature: 0.7,
      messages: [
        {
          role: 'system',
          content:
            'You are a support refund agent. Look up orders and return refund eligibility.',
        },
        {
          role: 'user',
          content: 'Customer claims order ORD-9041 arrived damaged. Should we refund it?',
        },
        {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              id: 'call_demo_lookup_1',
              type: 'function',
              function: { name: 'lookup_order', arguments: '{"orderId":"ORD-9041"}' },
            },
          ],
        },
        {
          role: 'tool',
          tool_call_id: 'call_demo_lookup_1',
          name: 'lookup_order',
          content:
            '{"orderId":"ORD-9041","item":"Mechanical Keyboard","amountUsd":84.5,"daysSinceDelivery":4,"deliveryStatus":"damaged_on_arrival"}',
        },
      ],
    },
    responseBody: null,
    assistantText:
      'Sure! Here is the refund payload:\n{"orderId":"ORD-9041","eligible":true,"refundAmountUsd":84.',
    toolCalls: [],
    errorMessage:
      'Downstream JSON.parse failed: truncated JSON response missing closing fields & braces',
  });

  let seededTests = 0;
  if (store.listRegressionTests().length === 0 || options.exportSampleTest) {
    const sampleTest: RegressionTestSpec = {
      id: 'tst_demo_refund_json',
      slug: 'sample-refund-json-contract',
      name: '[Sample] Refund Agent Strict JSON Contract',
      description:
        'Sample regression spec verifying that the fixed Refund Agent returns valid JSON with orderId ORD-9041.',
      sourceRunId: refundRun.id,
      sourceStepIndex: 2,
      model: 'gpt-4o-mini',
      requestMessages: [
        {
          role: 'system',
          content:
            'You are a support refund agent. Respond with STRICT valid JSON matching {orderId, eligible, refundAmountUsd, reason, currency}.',
        },
        {
          role: 'user',
          content: 'Customer claims order ORD-9041 arrived damaged. Should we refund it?',
        },
      ],
      recordedToolStubs: [
        {
          toolName: 'lookup_order',
          callArguments: '{"orderId":"ORD-9041"}',
          output: '{"orderId":"ORD-9041","amountUsd":84.5,"deliveryStatus":"damaged_on_arrival"}',
        },
      ],
      assertions: [
        { id: 's1', type: 'status_ok' },
        { id: 's2', type: 'json_valid' },
        { id: 's3', type: 'contains_text', value: 'ORD-9041' },
        { id: 's4', type: 'max_tokens', value: 1500 },
      ],
      baselineOutput: {
        assistantText: JSON.stringify(
          {
            orderId: 'ORD-9041',
            eligible: true,
            refundAmountUsd: 84.5,
            reason: 'Damaged item within return window',
            currency: 'USD',
          },
          null,
          2
        ),
        toolCalls: [],
        statusCode: 200,
        latencyMs: 390,
        totalTokens: 366,
        errorMessage: null,
      },
      createdAt: new Date().toISOString(),
    };

    store.saveRegressionTest(sampleTest);
    if (options.exportSampleTest && options.testsDir) {
      exportTestSpecToDisk(options.testsDir, sampleTest);
    }
    seededTests = 1;
  }

  return { seededRuns: 4, seededTests };
}
