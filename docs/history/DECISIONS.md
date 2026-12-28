# Architectural & Product Decisions (`DECISIONS.md`)

Log of technical, product, and design decisions across **Replaylab AI** (`replaylab-ai`).

---

## DEC-001: Monorepo Layout & Single-Command Dev/Run Ergonomics
- **Decision:** Structure as a clean Node.js npm workspace with three focused packages: `shared/` (types, LCS line diffing, secret redaction, regression assertion evaluator), `server/` (OpenAI-compatible HTTP proxy, SQLite store, REST API, safe replay engine, CLI), and `web/` (React + Vite + Tailwind UI).
- **Why:** Keeps clear package boundaries without multi-service boilerplate. One command (`npm run dev` in dev or `npm run build && npm start` in production) serves `/v1/*` proxy endpoints, `/api/*`, and static web assets locally on `127.0.0.1`.

## DEC-002: Persistence via Built-In `node:sqlite` (`DatabaseSync`)
- **Decision:** Use Node.js built-in `node:sqlite` (`DatabaseSync`, targeting Node `>=22.5.0`) instead of native C++ SQLite bindings.
- **Why:** Eliminates `node-gyp`, Python, and Xcode toolchain issues across macOS, Linux, and GitHub Actions while providing ACID WAL-mode SQLite persistence.

## DEC-003: Automatic Multi-Step Run Correlation Without SDK Lock-In
- **Decision:** Support explicit agent headers (`x-replaylab-run-id`, `x-replaylab-run-name`, `x-replaylab-step-index`, plus legacy `x-rewind-*`) alongside automatic message-prefix matching when callers only change `baseURL`.
- **How prefix matching works:** For requests without an explicit run ID header, compute a deterministic hash of normalized initial messages and compare prefix continuity against active runs from the past 10 minutes. Matching prefixes append as subsequent steps on the same Run; divergent starts open a new Run.

## DEC-004: SSE Stream Teeing Without Buffering Latency or Silent Drops
- **Decision:** For `POST /v1/chat/completions` with `stream: true`, pipe upstream SSE chunks directly to the agent client while parsing deltas (`choices[].delta.content`, `delta.tool_calls`, `usage`) in memory and persisting on stream end, error, or client abort.
- **Why:** Prevents losing mid-stream failures and aborted trajectories right when debugging context matters most.

## DEC-005: Strict Pre-Persistence Secret Redaction & Loopback Binding
- **Decision:** Bind server to `127.0.0.1` by default (`HOST=127.0.0.1`). Run `redactObject` / `redactString` (`@replaylab-ai/shared`) across all headers, prompt payloads, tool results, and error strings before SQLite writes or disk exports:
  - Mask `Authorization`, `x-api-key`, `proxy-authorization`, `api-key`, `x-openai-api-key`, `x-replaylab-upstream-key`, `x-rewind-upstream-key`, and cookie headers.
  - Scrub known token patterns (`sk-...`, `Bearer ...`, `AIza...`, `ghp_...`, `github_pat_...`, `AKIA...`, JWTs, credentialed database URIs).

## DEC-006: Safe Time-Travel Replay Without Live Tool Execution
- **Decision:** Replay reconstructs conversation context up to Step `k` and NEVER executes local handlers or external tools. When the replayed model emits `tool_calls`, Replaylab matches recorded tool stub outputs captured later in the source trajectory and injects them back cleanly (`step.kind = 'tool_stub'`).
- **Offline Demo Ergonomics:** Bundled Sample Failure traces include optional offline simulated replay (explicitly marked as simulated sample output) when no API key is configured, while live keys passed in memory via `x-replaylab-upstream-key` are never saved to SQLite.

## DEC-007: Portable Git-Committable Regression Tests + CLI & CI
- **Decision:** "Turn into CI Test" saves specs to SQLite and exports redacted `.replaylab/tests/<slug>.replaylab-test.json` files (carrying `offlineResponse` baseline snapshots for zero-secret CI verification plus `--live` execution when `OPENAI_API_KEY` is provided).

## DEC-008: Rename to Replaylab AI (`replaylab-ai`) & Preserve Legacy Data
- **Decision:** Package scopes, CLI (`replaylab`, `replaylab-ai`), and tests use `replaylab-ai` after confirming `github.com/ReplayLab` is already taken on GitHub while `replaylab-ai` is available on both npm and GitHub. Server configuration retains automatic read support for legacy `./data/rewind.db`, `.rewind/tests/*.rewind-test.json`, `REWIND_*` env vars, `x-rewind-*` headers, and browser `rewind-theme`.

## DEC-009: Editorial Developer Tool Redesign (`redesign` Branch)
- **Decision:** Adopt an Off-White (`#F6F5F1`) and Charcoal (`#141518`) palette paired with a single steel-blue accent (`#275799` light / `#5C8EE0` dark), `IBM Plex Sans` + `IBM Plex Mono`, thin `1px` borders, `2px` to `4px` corners, `@phosphor-icons/react` icons, non-animated structural skeletons, draft Privacy and Terms disclosures, and lead messaging `"Turn a failed agent run into a CI test."` Documented in detail in [DESIGN.md](../../DESIGN.md).
