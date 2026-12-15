# Replaylab AI (`replaylab-ai`)

[![Replaylab AI CI](https://github.com/alshadnjr/replaylab-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/alshadnjr/replaylab-ai/actions/workflows/ci.yml)

![Replaylab AI Demo](docs/demo.gif)

**Turn a failed agent run into a CI test.**

Replaylab sits between your AI agent and OpenAI-compatible endpoints on `127.0.0.1` via a one-line `baseURL` swap. It records every LLM turn, SSE chunk, tool call, latency metric, token breakdown, and stream error in local SQLite, lets you fork from any step to test fixes using **recorded tool outputs** (never executing live tools during replay), and exports failing trajectories into deterministic CLI and CI regression specs.

Notice on naming: `github.com/ReplayLab` already exists on GitHub, so this project uses `replaylab-ai` across package names (`@replaylab-ai/shared`, `@replaylab-ai/server`, `@replaylab-ai/web`), CLI binaries (`replaylab`, `replaylab-ai`), and documentation, while displaying **Replaylab** in the product UI.

![Replaylab Overview (Off-White Light Theme)](docs/screenshot-overview-light.png)

![Replaylab Agent Timeline (Charcoal Theme)](docs/screenshot-timeline.png)

<details>
<summary>Time-travel replay and side-by-side diff screenshot</summary>

![Replaylab Replay Diff](docs/screenshot-replay-diff.png)

</details>

---

## 60-Second Quickstart

Requires **Node.js `>= 22.5.0`** (uses built-in `node:sqlite`, so no Docker, Postgres, ClickHouse, or native C++ compiler is needed).

```bash
git clone https://github.com/alshadnjr/replaylab-ai.git replaylab-ai
cd replaylab-ai
npm install
npm run dev
```

Open **`http://127.0.0.1:4101`** (dev UI) or run production mode (`npm run build && npm start` on `http://127.0.0.1:4100`).

- **No API key required to explore:** Replaylab boots with labelled **Sample** failure traces (4 realistic agent failure/guardrail runs) and 1 baseline regression spec, including optional offline simulated replay so you can inspect timelines, side-by-side diffs, and CI export immediately.
- **Connect any OpenAI-compatible agent:** Point `baseURL` to `http://127.0.0.1:4100/v1`:

```ts
import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: 'http://127.0.0.1:4100/v1',
  apiKey: process.env.OPENAI_API_KEY,
  defaultHeaders: {
    'x-replaylab-run-name': 'refund-triage-agent',
  },
});
```

```python
import os
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:4100/v1",
    api_key=os.environ["OPENAI_API_KEY"],
    default_headers={"x-replaylab-run-name": "refund-triage-agent"},
)
```

---

## How It Works

```text
Agent (OpenAI SDK / Python / curl)
   |  POST /v1/chat/completions | POST /v1/responses (baseURL -> 127.0.0.1:4100/v1)
   v
Replaylab Proxy (Express, bound to 127.0.0.1)
   |-- Correlates multi-turn runs via x-replaylab-run-id (or legacy x-rewind-run-id) + message prefixes
   |-- Tees SSE streams chunk-by-chunk while preserving errors and partial output on stream abort
   |-- Redacts Authorization, x-api-key, Cookie, Bearer, sk-, AIza, ghp_ secrets before SQLite writes
   |-- Persists runs and steps in local SQLite (WAL mode)
           |
           |--> Step-K Replay Engine (injects recorded tool stubs; never invokes real external tools)
           |      `-- Forked Run + LCS Side-by-Side Diff + Token and Latency Deltas
           |
           `--> Turn into CI Test -> .replaylab/tests/*.replaylab-test.json
                  `-- CLI (npx replaylab-ai test --offline | --live) & GitHub Actions CI
```

### Core Capabilities

1. **Zero-SDK OpenAI Proxy (`POST /v1/chat/completions`, `POST /v1/responses`, `GET /v1/models`)**: Captures JSON and SSE `stream: true` turns, multi-turn `tool_calls`, `function_call` / `function_call_output` loops, HTTP errors, upstream timeouts, and mid-stream drops.
2. **Pre-Storage Secret Redaction & Loopback Binding**: Binds to `127.0.0.1` by default and masks API keys, cookies, and authorization headers before saving SQLite records or exported test specs.
3. **Dense Run Timeline & Keyboard Navigation**: Filter runs by status or source, inspect raw redacted headers and tool stubs, switch between Off-White and Charcoal themes (`t`), step through turns (`j` / `k`), search (`/`), and open Replay (`r`).
4. **Safe Step-K Time-Travel Replay & Diff**: Fork any run at Step `k`, modify messages, model, temperature, or override recorded tool stub outputs (with built-in timeout, rate-limit, and malformed-payload presets) without executing live tools, and verify fixes side-by-side while preserving the original run unchanged.
5. **1-Click Save as CI Test**: Export portable JSON assertions (`status_ok`, `json_valid`, `contains_text`, `not_contains_text`, `tool_called`, `max_latency_ms`, `max_tokens`) and run offline baselines or live checks in CI.
6. **Sanitized Trace Bundle Export & Import (`.replaylab-bundle.json`)**: Export any run via `GET /api/runs/:id/export` or `npx replaylab-ai export <runId>` (double-redacted at export time, written strictly inside `./data`), and import shared bundles with `POST /api/runs/import`, `npx replaylab-ai import <bundlePath>`, or the Web UI Import button.

---

## Backwards Compatibility (Existing Local Rewind Data)

Upgrading from the earlier `Rewind` version preserves existing local state automatically:

- **SQLite Database:** Automatically reads `./data/rewind.db` if `./data/replaylab.db` does not yet exist (unless overridden by `REPLAYLAB_DB_PATH` or `REWIND_DB_PATH`).
- **Regression Specs:** Loads both `.replaylab/tests/*.replaylab-test.json` and legacy `.rewind/tests/*.rewind-test.json`.
- **Headers & Environment Variables:** Accepts `x-rewind-run-id`, `x-rewind-run-name`, `x-rewind-step-index`, `x-rewind-upstream-key`, `x-rewind-upstream-url` alongside `x-replaylab-*`, plus `REWIND_*` environment variables and `rewind-theme` in browser `localStorage`.

---

## Honest Comparison With Existing Tools

Replaylab's architecture and workflow choices were informed by studying public documentation and repositories for **ReplayOS**, **agentrr**, **Langfuse**, **promptfoo**, and **Helicone** (see [RESEARCH.md](RESEARCH.md)).

| Tool | Capture Approach | Persistence | Replay Isolation | CI / Evals Workflow | Runtime Footprint |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Replaylab AI** (MIT) | OpenAI `baseURL` HTTP proxy | Local SQLite (`node:sqlite`) + JSON specs | Step-k replay injecting recorded tool stubs | 1-click export to offline/live CLI test | Single Node CLI (no Docker) |
| **ReplayOS** (Apache-2.0) | Python SDK wrappers (`track()` / `capture_langgraph`) | SQLite via Python FastAPI collector (`127.0.0.1:8742`) | LCS step diff and model comparisons | Manual Python script checks | Python collector + Next.js UI |
| **agentrr** (Open Source) | Python decorator / CLI wrapper | Local JSON trace files | Deterministic cache & counterfactual intervention | Python pytest / script checks | Python library and CLI |
| **Langfuse** (MIT + EE) | SDK callbacks & OpenTelemetry spans | ClickHouse + PostgreSQL + Redis + S3/MinIO | Single-generation prompt playground | Dataset experiment runners | Multi-container Docker stack or cloud |
| **promptfoo** (MIT) | Declarative CLI eval runs | Local SQLite via Drizzle ORM | Matrix runs across prompts and models | Author YAML evaluation matrices | Node CLI + Express/React UI |

**What Replaylab intentionally avoids:** Replaylab focuses strictly on local agent trace debugging and converting real failing trajectories into CI tests, rather than multi-tenant production data warehousing or distributed OpenTelemetry cluster ingestion.

---

## Privacy & Terms

Replaylab includes built-in draft **Privacy** and **Terms** views inside the Web UI header describing exact local storage (`./data/replaylab.db`, `.replaylab/tests/`), pre-write credential redaction, and outbound requests to `OPENAI_BASE_URL` when running live proxy turns, non-simulated replays, or `--live` tests. Sample failure runs and `--offline` checks transmit no data externally.

---

## Running Tests, Linting & Regressions

```bash
# Run offline baseline & contract tests (.replaylab/tests/*.replaylab-test.json)
npm run test:regressions

# Run live against an OpenAI-compatible endpoint
OPENAI_API_KEY=sk-... npm run replaylab -- test --live

# Full suite
npm run lint
npm run typecheck
npm test
npm run build
```

---

## Roadmap

- [x] Support OpenAI Responses API (`/v1/responses`) passthrough
- [ ] Support Anthropic Messages API (`/v1/messages`) passthrough
- [x] Editable custom tool stub overrides directly inside the Replay modal
- [x] Sanitized trace bundle export/import (`.replaylab-bundle.json`) for issue attachments
- [ ] JSON schema preset builder inside the CI Test modal

---

## Documentation & Contributing

- [RESEARCH.md](RESEARCH.md): Findings across ReplayOS, agentrr, Langfuse, promptfoo, and Helicone
- [DESIGN.md](DESIGN.md): Editorial off-white / charcoal theme tokens, typography, and component constraints
- [DECISIONS.md](DECISIONS.md): Architecture, security, and redesign decisions log
- [PLAN.md](PLAN.md): Milestone checklist
- [CONTRIBUTING.md](CONTRIBUTING.md): Local setup and contributor workflow
- [REPORT.md](REPORT.md): Verification results, skill audit, and push summary for `redesign`

MIT License. See [LICENSE](LICENSE).
