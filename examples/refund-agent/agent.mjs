// A small real agent: it asks a model what to do, runs the tool the model picks, and
// prints the final answer. It has no dependencies, so you can read it top to bottom.
const baseUrl = process.env.OPENAI_BASE_URL ?? 'http://127.0.0.1:4100/v1';
const input =
  process.env.REPLAYLAB_TEST_INPUT || 'Order ORD-9041 arrived damaged. Should we refund it?';

const tools = [
  {
    type: 'function',
    function: {
      name: 'lookup_order',
      description: 'Find an order by its id',
      parameters: {
        type: 'object',
        properties: { orderId: { type: 'string' } },
        required: ['orderId'],
      },
    },
  },
];

async function lookupOrder(args) {
  // During a Replaylab test, use the recorded result instead of a real system.
  if (process.env.REPLAYLAB_TOOLS_URL) {
    const res = await fetch(`${process.env.REPLAYLAB_TOOLS_URL}/lookup_order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    return res.text();
  }
  return JSON.stringify({ orderId: args.orderId, amountUsd: 84.5, status: 'damaged_on_arrival' });
}

const messages = [
  {
    role: 'system',
    content:
      'You decide refunds. Look up the order first. Reply only with JSON: {"orderId", "refund", "amountUsd"}. Do not use a code block.',
  },
  { role: 'user', content: input },
];

for (let turn = 0; turn < 5; turn += 1) {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPENAI_API_KEY ?? ''}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL ?? 'gpt-6-luna',
      messages,
      tools,
      seed: 7,
    }),
  });
  if (!res.ok) throw new Error(`The model server answered ${res.status}: ${await res.text()}`);

  const { message } = (await res.json()).choices[0];
  if (!message.tool_calls?.length) {
    const decision = JSON.parse(message.content);
    console.log(`Refund ${decision.orderId}: ${decision.refund ? `yes, $${decision.amountUsd}` : 'no'}`);
    process.exit(0);
  }

  messages.push({ role: 'assistant', content: message.content, tool_calls: message.tool_calls });
  for (const call of message.tool_calls) {
    messages.push({
      role: 'tool',
      tool_call_id: call.id,
      content: await lookupOrder(JSON.parse(call.function.arguments)),
    });
  }
}
throw new Error('The agent did not reach a decision in 5 turns');
