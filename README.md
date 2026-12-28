# Replaylab AI

[![CI](https://github.com/alshadnjr/replaylab-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/alshadnjr/replaylab-ai/actions/workflows/ci.yml)

**Turn a failed AI agent run into a CI test.**

[**Try the live demo**](https://replaylab-ai.vercel.app) (sample data only, no sign-up, no API key)

Replaylab sits between your agent and any OpenAI-compatible API. You change one line, the `baseURL`, and it:

1. **Records** every model call and tool result on your own computer.
2. **Replays** any step with a different prompt or model, without running real tools.
3. **Tests** your real agent in CI by playing back the recorded model replies. No API key, no cost, same result every time.

![Replaylab showing the steps of a failed agent run](docs/screenshot-timeline.png)

## Quickstart

You need **Node.js 22.5 or newer**. There is no Docker and no external database.

```bash
git clone https://github.com/alshadnjr/replaylab-ai.git
cd replaylab-ai
npm install
npm run build
npm start
```

Open **http://127.0.0.1:4100**. It starts with four labelled sample runs, so you can try replay before connecting anything.

Then point your agent at it:

```ts
import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: 'http://127.0.0.1:4100/v1',
  apiKey: process.env.OPENAI_API_KEY,
  defaultHeaders: { 'x-replaylab-run-name': 'refund-agent' }, // optional
});
```

```python
client = OpenAI(
    base_url="http://127.0.0.1:4100/v1",
    api_key=os.environ["OPENAI_API_KEY"],
)
```

Both `/v1/chat/completions` and `/v1/responses` work, with or without streaming. New runs appear in the app by themselves.

> Replaylab is not on npm yet, so the commands below use `npm run replaylab --` from this folder.

## Test your real agent in CI

Open a run, click **Turn into CI Test**, and choose what the answer must satisfy. Replaylab saves a JSON file in `.replaylab/tests/`. Then start your agent through Replaylab:

```bash
npm run replaylab -- test --agent "node my-agent.js"
```

Replaylab starts your agent with `OPENAI_BASE_URL` pointing at the recording. The test **fails** when your agent:

- sends a different prompt, model, or tool list
- passes a different tool result back to the model
- crashes, hangs, stops early, or makes extra model calls

Try it on the [example agent](examples/refund-agent/agent.mjs) in this repository:

```bash
npm run test:example
```

Change a word in its system prompt, run it again, and the test fails and shows you which words changed.

| Command | What it checks | Needs an API key |
| :--- | :--- | :--- |
| `test --agent "<command>"` | Your real agent, with recorded model replies | No |
| `test --agent "<command>" --live` | Your real agent, with the real model | Yes |
| `test --live` | The saved prompt, with the real model | Yes |
| `test --offline` | Only the saved answer. It cannot notice changes in your agent | No |

Useful options: `--filter <name>`, `--dir <folder>`, `--timeout <seconds>`, and `--allow-prompt-changes` when you changed a prompt on purpose. A broken test file, a misspelled option, or no tests at all makes the command fail, so CI never passes by accident.

**Your agent's own tools do run during `--agent` tests.** To use recorded results instead, send tool calls to `$REPLAYLAB_TOOLS_URL/<tool name>` when that variable is set, as the example agent does. Your agent also gets `REPLAYLAB_TEST_INPUT`, the first user message of the recording.

## Security and privacy

- Recordings stay in `./data/replaylab.db` on your computer. Replaylab sends no telemetry.
- API keys, tokens, card numbers, and fields named like passwords are masked before saving. **This cannot catch everything.** Names, emails, and unusual secrets stay in the recording, so read a test file before you commit it.
- The server listens on `127.0.0.1` only. It rejects requests that other websites try to send, and it never sends its own API key to a model server that a request chose.
- To share it with a team, set `REPLAYLAB_ACCESS_TOKEN`. Replaylab refuses to listen on a network address without one. Everybody uses the same token and sees every run: there are no separate accounts. Put HTTPS in front of it.
- The public demo has the proxy turned off and refuses API keys.

To report a security problem, see [SECURITY.md](SECURITY.md).

## Good to know

- **Costs are estimates.** They use standard prices and ignore caching and batch discounts. Models without a known price show "cost unknown".
- **Replay follows up to 4 model turns** and uses recorded tool results. A tool that was never recorded gets a clearly marked placeholder.
- **Runs are grouped automatically** by conversation. If your agent rewrites its history between calls, send the same `x-replaylab-run-id` header with each call.
- Share a run with **Export**, which saves a masked `.replaylab-bundle.json` file that others can import.
- Keyboard: `/` search, `j` and `k` move between steps, `r` replay, `t` theme.

## Honest Comparison With Existing Tools

Replaylab's architecture and workflow choices were informed by studying public documentation and repositories for **ReplayOS**, **agentrr**, **Langfuse**, **promptfoo**, and **Helicone** (see [the research notes](docs/history/RESEARCH.md)). Projects change, so check their own sites before you decide.

| Tool | Capture Approach | Persistence | Replay Isolation | CI / Evals Workflow | Runtime Footprint |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Replaylab AI** (MIT) | OpenAI `baseURL` HTTP proxy | Local SQLite (`node:sqlite`) + JSON specs | Step-k replay injecting recorded tool stubs | Runs your real agent against recorded model replies | Single Node CLI (no Docker) |
| **ReplayOS** (Apache-2.0) | Python SDK wrappers (`track()` / `capture_langgraph`) | SQLite via Python FastAPI collector (`127.0.0.1:8742`) | LCS step diff and model comparisons | Manual Python script checks | Python collector + Next.js UI |
| **agentrr** (Open Source) | Python decorator / CLI wrapper | Local JSON trace files | Deterministic cache & counterfactual intervention | Python pytest / script checks | Python library and CLI |
| **Langfuse** (MIT + EE) | SDK callbacks & OpenTelemetry spans | ClickHouse + PostgreSQL + Redis + S3/MinIO | Single-generation prompt playground | Dataset experiment runners | Multi-container Docker stack or cloud |
| **promptfoo** (MIT) | Declarative CLI eval runs | Local SQLite via Drizzle ORM | Matrix runs across prompts and models | Author YAML evaluation matrices | Node CLI + Express/React UI |

Replaylab is for debugging and testing on one machine or in a small team. It does not replace production monitoring.

## Backwards Compatibility (Rewind)

Upgrading from the earlier `Rewind` version preserves existing local state automatically:

- **SQLite Database:** Automatically reads `./data/rewind.db` if `./data/replaylab.db` does not yet exist (unless overridden by `REPLAYLAB_DB_PATH` or `REWIND_DB_PATH`).
- **Regression Specs:** Loads both `.replaylab/tests/*.replaylab-test.json` and legacy `.rewind/tests/*.rewind-test.json`.
- **Headers & Environment Variables:** Accepts `x-rewind-run-id`, `x-rewind-run-name`, `x-rewind-step-index`, `x-rewind-upstream-key`, `x-rewind-upstream-url` alongside `x-replaylab-*`, plus `REWIND_*` environment variables and `rewind-theme` in browser `localStorage`.

## Roadmap

- [ ] Publish to npm
- [ ] Support the Anthropic Messages API (`/v1/messages`)
- [ ] JSON schema checks in CI tests

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Design rules are in [DESIGN.md](DESIGN.md), and older planning notes are in [docs/history](docs/history).

MIT License. See [LICENSE](LICENSE).
