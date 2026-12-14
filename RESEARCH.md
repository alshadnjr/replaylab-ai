# Research: AI Agent Tracing, Replay & Evaluation Tools

Conducted prior to architecture and implementation of **Rewind** (`alshadnjr/rewind-agent`). Five actively maintained, open-source repositories were studied from their GitHub source, documentation, deployment configs, and open issues.

---

## 1. Repositories Studied

| Repository | License | Core Stack | Primary Focus |
| :--- | :--- | :--- | :--- |
| [langfuse/langfuse](https://github.com/langfuse/langfuse) | MIT (core) + EE directory | Next.js, Worker, ClickHouse, Postgres, Redis, S3/MinIO | Production LLM observability, traces/spans, prompt management & evals |
| [promptfoo/promptfoo](https://github.com/promptfoo/promptfoo) | MIT | Node.js, TypeScript, Express, Drizzle ORM, SQLite, React + Vite | Declarative CLI evals, prompt comparison, red-teaming & CI gating |
| [Helicone/helicone](https://github.com/Helicone/helicone) | Apache-2.0 | AI Gateway / Proxy, Postgres/Supabase, ClickHouse, MinIO, Workers | One-line `baseURL` proxy logging, routing, fallback & cost telemetry |
| [comet-ml/opik](https://github.com/comet-ml/opik) | Apache-2.0 | Java backend, Python SDK, React UI, ClickHouse, MySQL/Redis | Agent trace trees, LLM-as-a-judge experiments & prompt optimization |
| [traceloop/openllmetry](https://github.com/traceloop/openllmetry) | Apache-2.0 | OpenTelemetry Python & JS instrumentations | Standardized `gen_ai.*` OpenTelemetry trace emission |

---

## 2. Detailed Findings

### 1. Langfuse (`langfuse/langfuse`)
- **What it does well:** Clean nested hierarchy (`Trace -> Span / Generation / Tool`), strong UI density for token counts and prompt versioning, native OTel ingestion, and dataset-based evals.
- **Architecture & Setup:** Self-hosting requires a multi-container orchestration setup (`docker-compose.yml` spanning web, async worker, ClickHouse, PostgreSQL, Redis, and object storage).
- **Observed open issues / user complaints:**
  - `#22099`: Python SDK dropping `cost_details` / `usage_details` on non-generation observations (`span`, `tool`, `agent`).
  - `#16077`: Unified tracing table displaying `$0.00` total cost on root `SPAN` rows.
  - `#21996`: Trace graph search reports matches while dimming nodes incorrectly.
  - `#7995`: Web pod startup crash (`TypeError: Cannot set property message of ZodError`).

### 2. Promptfoo (`promptfoo/promptfoo`)
- **What it does well:** Proves that **Node.js + TypeScript + SQLite (Drizzle) + React/Vite** delivers an instant zero-Docker developer tool (`npx promptfoo`). First-class CLI assertions and CI exit codes make regression gating straightforward.
- **Architecture & Setup:** Local CLI storing eval runs in local SQLite (`drizzle.config.ts`) paired with an Express + React web viewer.
- **Observed open issues / user complaints:**
  - `#13282`: Agent SDK instrumentation silently drops in-flight tool spans when a stream aborts or throws—precisely when debugging is needed most.
  - `#13129`: Requests for `critical: true` assertions that cannot be diluted by aggregate pass thresholds.
  - `#13270`: Risk of rubric leakage / holdout examples in judge guides.

### 3. Helicone (`Helicone/helicone`)
- **What it does well:** Best-in-class onboarding ergonomics via **`baseURL` swap** in the OpenAI SDK, plus automatic multi-turn session grouping, latency/cost dashboards, and request playground iteration.
- **Architecture & Setup:** Production gateway + heavy analytics backend (Supabase/Postgres, ClickHouse, MinIO S3 storage, worker queues).
- **Observed open issues / user complaints:**
  - `#5725`: `LoggingHandler.uploadToS3` silently swallows individual logging upload failures.
  - `#5805` & `#5788`: Subtle token accounting mismatches (`accepted_prediction_tokens` and off-by-one pricing tier thresholds).

### 4. Opik (`comet-ml/opik`)
- **What it does well:** Deep agent trace trees, thread timelines, LLM-as-a-judge evaluation suites, and automated agent optimization workflows.
- **Architecture & Setup:** Enterprise Java/Python server stack with ClickHouse and OTel collectors via `deployment/docker-compose`.
- **Observed open issues / user complaints:**
  - `#7090`: Non-idempotent ClickHouse migration causing permanent `CrashLoopBackOff` on self-hosted pod restarts.
  - `#10240`: Python `@track` decorator fails when wrapping sync functions invoking async coroutines, silently logging nothing.
  - `#8418`: Thread stream cursor ID mismatch between client and backend endpoint.

### 5. OpenLLMetry (`traceloop/openllmetry`)
- **What it does well:** Vendor-neutral OpenTelemetry semantic conventions (`gen_ai.*`), fitting teams already standardized on Datadog or Honeycomb.
- **Architecture & Setup:** Pure client instrumentation packages; relies entirely on external OTel collectors and APM UIs.
- **Observed open issues / user complaints:**
  - `#2803`: Users frustrated by bloated transitive package dependencies (`Install less packages`).
  - `#4854`: Error-handling bug where a throwing telemetry callback masks the caller's real exception.
  - `#4538`: Missing OpenAI parameters (`seed`, `stop_sequences`, `output.type`) on captured spans.
  - `#3460` & `#4069`: Agent observability conventions still evolving and steep initial onboarding.

---

## 3. The One Gap Rewind Solves Better

Across all five tools, engineers debugging multi-step AI agents hit a sharp workflow disconnect:

1. **Self-hosted observability platforms** (Langfuse, Helicone, Opik) require ClickHouse/Postgres/Redis Docker stacks or cloud accounts just to trace local agent runs, and several fail silently or lose tool spans right when a stream throws.
2. **Eval suites** (Promptfoo) excel at offline matrix testing and CI gates, but require engineers to hand-author YAML test cases rather than capturing real failing agent trajectories.
3. **Interactive replay safety is missing:** Re-running a failed multi-step agent inside a prompt playground either replays only one isolated LLM call or risks **re-executing destructive external tools** (charges, DB writes, emails).

**Rewind's wedge:**
- **Zero-Docker local-first proxy (`baseURL` swap) + SQLite (`node:sqlite`):** One command starts the OpenAI-compatible proxy, persistence layer, and Web UI on `127.0.0.1` — never silently swallowing aborted streams or errors, and redacting secrets before touching disk.
- **Safe Time-Travel Replay from Step `k`:** Fork any run at any step, edit the prompt, messages, or model, and replay safely by **injecting recorded tool responses** instead of executing live tools, with a side-by-side diff (text, tool calls, latency, tokens, pass/fail).
- **One-Click "Save as Test" -> CLI & CI:** Freeze any failed trajectory + its assertions into portable git-friendly `.rewind/tests/*.json` regression specs runnable offline or live via `rewind test` and GitHub Actions.
