# Rewind

**Local-first time-travel debugger, OpenAI-compatible trace proxy, and regression test harness for AI agents.**

Rewind sits between your agent and OpenAI-compatible APIs on `127.0.0.1` with a one-line `baseURL` swap. It records every LLM turn, streamed chunk, tool call, latency, token count, and error into local SQLite, lets you fork from any step to test fixes using **recorded tool outputs** (never running live external tools), and turns failures into repeatable CLI & CI regression tests.

![Rewind Agent Timeline](docs/screenshot-timeline.png)

<details>
<summary>Time-travel replay &amp; side-by-side diff screenshot</summary>

![Rewind Replay Diff](docs/screenshot-replay-diff.png)

</details>

---

## 60-Second Quickstart

Requires **Node.js `>= 22.5.0`** (uses built-in `node:sqlite` — no Docker, Postgres, ClickHouse, or native C++ build step needed).

```bash
git clone https://github.com/alshadnjr/rewind-agent.git
cd rewind-agent
npm install
npm run dev
```

Open **`http://127.0.0.1:4101`** (dev UI) or run production mode (`npm run build && npm start` on `http://127.0.0.1:4100`).

- **No API key yet?** Rewind boots with **Demo Mode** pre-loaded with 4 clearly labelled `[SAMPLE]` agent failures and 1 regression test, including offline simulated replay so you can inspect timelines and side-by-side diffs immediately.
- **Connect any live agent:** Point `baseURL` to `http://127.0.0.1:4100/v1`:

```ts
import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: 'http://127.0.0.1:4100/v1',
  apiKey: process.env.OPENAI_API_KEY,
});
```

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:4100/v1",
    api_key=os.environ["OPENAI_API_KEY"],
)
```

---

## How It Works

```text
Agent (OpenAI SDK / LangChain / curl)
   │  POST /v1/chat/completions (baseURL -> 127.0.0.1:4100/v1)
   ▼
Rewind Proxy (Express, localhost only)
   ├── Auto-correlates multi-turn runs via x-rewind-run-id or message prefix continuity
   ├── Tees SSE streams live while buffering tokens/tool_calls/errors on abort
   ├── Redacts Authorization headers, Bearer/sk-/AIza/ghp_/URI secrets before disk
   └── Persists runs + steps into local SQLite (WAL mode)
           │
           ├──► Step-K Replay Engine (NEVER runs live tools; injects recorded tool outputs)
           │      └── Forked Run + LCS Side-by-Side Diff + Token/Latency Deltas
           │
           └──► Save as Test -> .rewind/tests/*.rewind-test.json
                  └── CLI (`npm run test:regressions` / `rewind test --live`) & GitHub Actions
```

### Key Features

1. **Zero-SDK OpenAI Proxy (`POST /v1/chat/completions`, `GET /v1/models`)** — Handles both JSON and SSE `stream: true` responses, multi-turn `tool_calls`, HTTP errors, and mid-stream drops.
2. **Pre-Storage Secret Redaction & Loopback Safety** — Binds to `127.0.0.1` by default and scrubs API keys, authorization headers, and token strings before writing SQLite rows or exported test specs.
3. **Interactive Run Timeline & Keyboard Shortcuts** — Search/filter runs, inspect system/user/tool/assistant payloads, switch dark/light mode (`t`), navigate steps (`j` / `k`), or jump straight to replay (`r`).
4. **Safe Time-Travel Replay & Diff** — Fork any run at Step `k`, edit messages, model, or temperature, inject previously recorded tool results automatically without executing external side-effect tools, and inspect side-by-side diffs.
5. **Save as Test + CI Gate** — Export assertions (`status_ok`, `json_valid`, `contains_text`, `not_contains_text`, `tool_called`, `max_latency_ms`, `max_tokens`) to git-tracked JSON files runnable offline or live via `rewind test`.

---

## Honest Comparison With Existing Tools

Rewind's design was informed by studying open-source observability and eval tools ([RESEARCH.md](RESEARCH.md)): **Langfuse**, **Promptfoo**, **Helicone**, **Opik**, and **OpenLLMetry**. All code, UI, and architecture in Rewind are original.

| Tool | Primary Strength | Setup Footprint | Safe Step-K Tool-Stubbed Replay | Captured Live Failures → CI Test |
| :--- | :--- | :--- | :--- | :--- |
| **Langfuse** (MIT + EE) | Rich production traces, prompt management & cost analytics | Docker Compose (ClickHouse, Postgres, Redis, MinIO, Worker) | Isolated prompt playground | Manual dataset creation |
| **Helicone** (Apache-2.0) | One-line AI gateway proxy, routing & fallback | Cloud or self-hosted Postgres/Supabase + ClickHouse + MinIO | Single-request playground | Dataset export |
| **Promptfoo** (MIT) | Declarative CLI eval matrices & red-teaming | Local Node.js + SQLite | Static prompt/eval runner | Author YAML configs manually |
| **Opik** (Apache-2.0) | Agent trace trees & LLM-as-a-judge optimization | Docker Compose (Java/Python + ClickHouse + OTel) | Playground / SDK | Experiment datasets |
| **OpenLLMetry** (Apache-2.0) | Standardized OpenTelemetry (`gen_ai.*`) SDK emission | SDK packages + external OTel collector/UI | None (emitter only) | None |
| **Rewind** (MIT) | **Local step-k agent debugging & test capture** | **Single Node process (`node:sqlite`, zero Docker)** | **Built-in recorded tool stub injection** | **1-click Save as Test → CLI & CI** |

**What Rewind intentionally does not replace:** Rewind is built for **local debugging and regression testing**, not high-volume multi-tenant production telemetry warehousing or distributed OpenTelemetry cluster ingestion.

---

## Running Regression Tests

```bash
# Run offline baseline & contract tests (.rewind/tests/*.rewind-test.json)
npm run test:regressions

# Run live against an OpenAI-compatible endpoint
OPENAI_API_KEY=sk-... npm run rewind -- test --live
```

Full test, lint, and build suite:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

---

## Roadmap

- [ ] Support Anthropic Messages API (`/v1/messages`) and OpenAI Responses API (`/v1/responses`) translation
- [ ] Editable custom tool stub overrides directly inside the Replay drawer (test edge-case tool failures without altering live code)
- [ ] Trace export/import bundle (`.rewind-bundle.json`) so engineers can attach sanitized failed runs directly to GitHub bug reports
- [ ] Semantic diff & JSON schema assertion presets in Save as Test

---

## Documentation & Contributing

- [RESEARCH.md](RESEARCH.md) — Findings across Langfuse, Promptfoo, Helicone, Opik, and OpenLLMetry
- [DECISIONS.md](DECISIONS.md) — Architecture & security decisions log
- [PLAN.md](PLAN.md) — Milestone checklist
- [CONTRIBUTING.md](CONTRIBUTING.md) — Local workflow & good-first-issue guide

MIT License — see [LICENSE](LICENSE).
