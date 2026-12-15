# Research: AI Agent Debugging, Replay & Evaluation Tools

Notes gathered from studying public repositories and documentation before designing and renaming **Replaylab AI** (`replaylab-ai`). Every observation below reflects repository structure, READMEs, and tracked issues directly inspected without invented metrics, user counts, or benchmarks.

---

## 1. Tools Studied

| Project | License | Core Stack | Primary Focus |
| :--- | :--- | :--- | :--- |
| [Parthwebde12/ReplayOS](https://github.com/Parthwebde12/ReplayOS) | Apache-2.0 | Python FastAPI collector, SQLite, Next.js UI, Python SDK | SDK-based trace capture (`127.0.0.1:8742`) and LCS run comparison |
| [agentrr](https://github.com/prhks/agentrr) | Open Source | Python library and CLI | Deterministic tool/LLM caching and counterfactual run replay |
| [langfuse/langfuse](https://github.com/langfuse/langfuse) | MIT (core) + EE | Next.js, Worker, ClickHouse, PostgreSQL, Redis, S3/MinIO | Production LLM observability, OTel traces/spans, prompt versioning, dataset evals |
| [promptfoo/promptfoo](https://github.com/promptfoo/promptfoo) | MIT | Node.js, TypeScript, Express, Drizzle ORM, SQLite, React + Vite | Declarative CLI YAML eval matrices, prompt testing, red-teaming, CI gates |
| [Helicone/helicone](https://github.com/Helicone/helicone) | Apache-2.0 | AI Gateway / Proxy, Postgres/Supabase, ClickHouse, MinIO | One-line `baseURL` gateway logging, routing, fallback, and cost telemetry |

---

## 2. Detailed Documentation Findings

### ReplayOS
- **Strengths:** Clean separation between local trace collection (Python FastAPI on `127.0.0.1:8742` writing SQLite) and web inspection UI (Next.js) with longest-common-subsequence (LCS) step diffing.
- **Workflow difference:** Relies on Python instrumentation helpers (`track()`, `capture_langgraph`) embedded inside user code rather than acting as a language-agnostic OpenAI HTTP proxy, and leaves CI regression test authoring separate from UI trace diffing.

### agentrr
- **Strengths:** Focuses cleanly on deterministic record/replay of agent tool and model responses in Python scripts plus counterfactual step intervention without re-calling real external APIs.
- **Workflow difference:** Operates primarily at the Python script/decorator layer rather than bundling a zero-SDK HTTP trace proxy, side-by-side visual timeline diff UI, and portable CI regression JSON export out of the box.

### Langfuse (`langfuse/langfuse`)
- **Strengths:** Mature nested hierarchy (`Trace -> Span / Generation / Tool`), native OpenTelemetry ingestion, prompt management, and dataset experiment runners.
- **Architecture & Setup:** Self-hosting requires orchestrating multi-service containers (`docker-compose.yml` running web, worker, ClickHouse, PostgreSQL, Redis, and S3/MinIO).
- **Observed open issues:**
  - `#22099`: Python SDK dropping `cost_details` / `usage_details` on non-generation observations (`span`, `tool`, `agent`).
  - `#16077`: Unified tracing table showing `$0.00` total cost on root `SPAN` rows.
  - `#21996`: Trace graph search highlighting dims matched nodes unexpectedly.

### promptfoo (`promptfoo/promptfoo`)
- **Strengths:** Demonstrates that **Node.js + TypeScript + SQLite (Drizzle ORM) + React/Vite** works well as a single-command developer CLI (`npx promptfoo`) with crisp CI pass/fail exit codes.
- **Architecture & Setup:** Local SQLite persistence paired with declarative YAML configuration files and an Express + React viewer.
- **Observed open issues:**
  - `#13282`: Agent SDK instrumentation silently drops in-flight tool spans when a stream aborts or errors, hiding data at failure time.
  - `#13129`: Community requests for hard-fail `critical: true` assertions independent of aggregate score thresholds.

### Helicone (`Helicone/helicone`)
- **Strengths:** Proven onboarding pattern via swapping `baseURL` in standard OpenAI SDKs without custom wrapper SDKs, plus session grouping and latency tracking.
- **Observed open issues:**
  - `#5725`: `LoggingHandler.uploadToS3` silently swallowing individual logging upload errors.
  - `#5805` & `#5788`: Subtle token accounting mismatches (`accepted_prediction_tokens` and pricing tier edge cases).

---

## 3. The Specific Gap Replaylab AI Solves

Engineers debugging multi-step agents locally still hit three workflow frictions across those tools:

1. **Infrastructure overhead vs language lock-in:** Production observability platforms (Langfuse, Helicone) require ClickHouse/Postgres/Redis Docker stacks or external accounts, while lightweight local debuggers (ReplayOS, agentrr) tie instrumentation to Python decorators rather than a universal HTTP proxy.
2. **Manual eval authoring vs real failures:** CI eval harnesses (promptfoo) excel at assertion matrices written upfront in YAML, whereas engineers also need to capture live failing trajectories directly into repeatable CI checks.
3. **Side-effect safety during step-k iteration:** Re-running a failed multi-step agent risks firing destructive external tools (refund APIs, database mutations, emails) again instead of substituting recorded tool outputs.

**Replaylab AI (`replaylab-ai`) position:**
- **Zero-Docker OpenAI Proxy + Built-in `node:sqlite`:** One command runs the HTTP proxy (`127.0.0.1`), persistence, and Web UI with no external database daemon, preserving partial streams and errors even on mid-stream aborts and redacting secrets before writing to disk.
- **Safe Step-K Fork & Diff:** Edit prompts, messages, or target model at any step and inject recorded `tool_stub` responses instead of invoking live tools.
- **Turn a Failed Agent Run into a CI Test:** Convert any failing or fixed run directly into redacted `.replaylab/tests/*.replaylab-test.json` files executable offline or live via `npx replaylab-ai test` and GitHub Actions.
