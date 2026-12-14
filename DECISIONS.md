# Architectural & Product Decisions (`DECISIONS.md`)

Log of autonomous technical and UX decisions made during the build of **Rewind**.

---

## DEC-001: Monorepo Layout & Single-Command Dev/Run Ergonomics
- **Decision:** Structure as a clean Node.js npm workspace with three small focused packages: `shared/` (types, diffing, redaction, regression assertion evaluator), `server/` (OpenAI-compatible proxy, SQLite store, REST API, replay engine, CLI), and `web/` (React + Vite + Tailwind UI).
- **Why:** Keeps boundaries crisp without heavyweight framework boilerplate (zero Next.js SSR overhead, single built runtime via `npm start` where Express serves both `/v1/*` proxy, `/api/*`, and `web/dist`). One command (`npm run dev` or `npm start`) runs everything locally on `127.0.0.1`.

## DEC-002: Persistence via Built-In `node:sqlite` (`DatabaseSync`)
- **Decision:** Use Node.js built-in `node:sqlite` (`DatabaseSync`, targeting Node `>=22.5.0` / verified clean on Node `26.3.0`) instead of `better-sqlite3` native C++ bindings.
- **Why:** Zero `node-gyp` / Python / Xcode build failures on fresh clones across macOS, Linux, and GitHub Actions (`ubuntu-latest` Node 24/26), while retaining full ACID SQLite performance, WAL mode, indexed JSON queries, and single-file portability (`rewind.db`).

## DEC-003: Automatic Multi-Step Run Correlation Without SDK Lock-In
- **Decision:** Support explicit agent headers (`x-rewind-run-id`, `x-rewind-run-name`, `x-rewind-step-index`) **and** automatic conversation prefix matching when vanilla OpenAI SDK callers only change `baseURL`.
- **How prefix matching works:** For requests without `x-rewind-run-id`, compute a deterministic fingerprint of the normalized initial `[system?, first user message]` + compare prefix match against recent runs updated within the last 10 minutes. If a new request's `messages` starts with an open run's recorded `messages` + assistant response (+ tool replies), append it as the next step in the same Run; otherwise start a fresh Run.
- **Tradeoff:** Prevents needing SDK wrappers while handling multi-turn OpenAI agent tool loops out of the box. Explicit `x-rewind-run-id` always overrides heuristic matching.

## DEC-004: Stream Teeing Without Buffering Latency or Silent Drops
- **Decision:** For `POST /v1/chat/completions` with `stream: true`, tee the upstream SSE byte stream chunk-by-chunk directly to the agent client while simultaneously parsing delta chunks (`choices[].delta.content`, `delta.tool_calls`, `usage`) in memory and persisting on `close` / `error` / `abort`.
- **Why:** Learned directly from Promptfoo `#13282` and Helicone `#5725` — failing or aborted mid-stream agent runs must still be saved and surfaced in the timeline (`status: 'failed'`, partial streamed tokens preserved, explicit stream error captured).

## DEC-005: Strict Pre-Persistence Secret Redaction & Loopback Binding
- **Decision:** Bind server to `127.0.0.1` by default (`HOST=127.0.0.1`). Run a shared recursive redactor (`redactPayload`) on all headers, request payloads, tool results, and error messages **before** any SQLite write or portable test export:
  - Strip `Authorization`, `x-api-key`, `api-key`, `x-openai-api-key`, and cookie headers (keeping only safe key prefix hint + `[REDACTED]`).
  - Mask known token formats (`sk-...`, `sk-proj-...`, `sk-ant-...`, `AIza...`, `ghp_...`, `github_pat_...`, `AKIA...`, JWTs, `mongodb+srv://user:pass@`, bearer tokens) everywhere in JSON strings.
- **Why:** Ensures raw production credentials never leak into SQLite traces or committed `.rewind/tests/*.json` files.

## DEC-006: Safe Replay Without Tool Side Effects
- **Decision:** Replay strictly reconstructs state up to step `k` and NEVER executes external tools. When the replayed model response emits `tool_calls` (even inside a multi-step continuation), Rewind matches against recorded tool outputs from later steps in the source trace (by tool name + argument similarity or fallback stub) and feeds those recorded outputs back cleanly, recording each injected tool stub clearly as `tool_stub` in the forked timeline.
- **No-Key Ergonomics:**
  - Live replay accepts an upstream API key via environment (`OPENAI_API_KEY`) or temporary per-request `x-rewind-upstream-key` header (kept strictly in memory, never saved to SQLite).
  - For bundled **Demo Mode** runs when no `OPENAI_API_KEY` is supplied, users can toggle explicit **Simulated Demo Replay** (bannered clearly as `DEMO SIMULATION — NOT LIVE MODEL`) which demonstrates prompt-edit recovery + side-by-side diff immediately with zero API key.

## DEC-007: Portable Git-Committable Regression Tests + CLI & CI
- **Decision:** "Save as test" writes both to SQLite `regression_tests` and optionally exports portable redacted `.rewind/tests/<slug>.rewind-test.json` specs (with `offlineResponse` snapshot for CI schema/assertion verification without an API key, plus `--live` mode to hit an OpenAI-compatible upstream when `OPENAI_API_KEY` is configured).
- **Why:** Makes regressions inspectable in PR diffs and runnable immediately inside `.github/workflows/ci.yml` with zero secrets.

## DEC-008: Direct Code UI Design Without Figma While User Asleep
- **Decision:** Implement the UI directly in React + Tailwind CSS using a high-contrast developer telemetry palette (matte graphite dark `#0C0F14` / clean slate light `#F7F8FA`, emerald/teal pass `#10B981`, amber fork `#F59E0B`, crimson fail `#EF4444`, monospace code diffs, crisp 1px borders, zero generic AI purple gradients), since the user explicitly asked for autonomous execution overnight.
