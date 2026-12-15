# Replaylab AI Pre-Launch QA & Security Report (`qa/final`)

Date: 2026-12-15
Branch Tested: `qa/final` (created from `origin/redesign` `138a2c2` with `origin/fix/issue-1-responses-api` and `origin/fix/issue-3-export-import` merged cleanly)
Fresh Clone Directory: `/tmp/replaylab-qa-fresh`

---

## Launch Verdict: **Ready with known issues**

Core capture (`/v1/chat/completions`, `/v1/responses`), secret redaction, non-executing step-`k` replay with tool-stub overrides, regression export/CLI execution, `.replaylab-bundle.json` export/import hardening, `DESIGN.md` layout/contrast/hit-areas, XSS escaping, and localhost/CORS protections all passed verification on a clean clone. Before tagging a public release, note three non-blocking items: `zod` carries 1 High severity `npm audit` advisory (`GHSA-mrhx-c7xc-m3w5`, fix requires breaking `zod@4.x` upgrade), PRs `#4` and `#5` remain unmerged on `redesign`, and `.github/workflows/ci.yml` only triggers on `main`/`redesign` branches rather than `qa/*`.

---

## Verification Matrix

| Area | Test Executed | Result | Evidence (Command, Check, or Asset) |
| --- | --- | --- | --- |
| Fresh Clone & Install | Cloned `-b qa/final` into empty `/tmp/replaylab-qa-fresh`, ran `npm install` | PASS | `338` packages audited; exited `0` |
| README Quickstart (`dev`) | Ran `npm run dev` verbatim from fresh clone; verified API & Vite UI | PASS | `http://127.0.0.1:4100/api/health` (`200`), `http://127.0.0.1:4101/` (`200`) |
| Lint & Typecheck | Ran `npm run lint` and `npm run typecheck` | PASS | `0` ESLint errors/warnings; `tsc` passed across `shared`, `server`, `web` |
| Unit & Integration Tests | Ran `npm test` across all server test files | PASS | **15 passed, 0 failed** (`proxy`, `responses`, `replay`, `replay-stubs`, `bundle`, `regression`, `demo`, `e2e-flow`, `normalize`) |
| Offline Regression CLI | Ran `npm run test:regressions` (`cli.js test --offline`) | PASS | **1 passed, 0 failed** (`[Sample] Refund Agent Strict JSON Contract`) |
| Production Build | Ran `npm run build` | PASS | `web/dist`: `0.99 kB` HTML, `16.59 kB` CSS, `406.04 kB` JS (`109.98 kB` gzip) |
| Dependency Security Audit | Ran `npm audit --audit-level=high` | WARN (1 High) | `zod <4.6.6` (`GHSA-mrhx-c7xc-m3w5`); `0` Critical; fix is breaking `zod@4.6.7` |
| GitHub Actions CI | Checked `gh run list` across active branches | PASS / NOTE | `redesign` (`49546...`), PR #4 (`49519...`), PR #5 (`49520...`), PR #6 (`49521...`) all passed; `qa/final` has no workflow trigger in `.github/workflows/ci.yml` |
| Core Proxy & Replay Flows | Recorded mock `/v1/chat/completions` & `/v1/responses` (normal, tool call, SSE stream, `429` error, `504` timeout), replayed with `timeout` tool stub override, exported/imported bundle, saved CI test | PASS | `qa-full-suite.cjs` + `qa-refresh-interactive.cjs`; `dangerousToolServerCalls === 0` (external webhook never called) |
| SQLite & Export Secret Scan | Queried raw SQLite `runs` & `steps` tables + server logs + `.replaylab-bundle.json` export after sending `Authorization`, `x-api-key`, and `Cookie` headers | PASS | `sqliteSecretsLeaked === false`; zero tokens in raw SQLite, exports, or server logs |
| Full Git History Secret Scan | Searched `git log --all -p` for real key patterns (`sk-live-`, `ghp_`, `AIza`, `AKIA`, connection URIs) | PASS | `0` real secret matches across full git history |
| Import Endpoint Fuzzing | Sent malformed JSON, `version: 99`, unknown key, `> 2 MB` payload, prototype-pollution keys (`__proto__`, `constructor`), and checked export `Content-Disposition` | PASS | `400` malformed/wrong-version/unknown-field, `413` oversized, `201` with `Object.prototype.pollutedQa === undefined`, safe sanitized filename |
| XSS Rendering Guard | Recorded `<script>window.__xss=1</script><img src=x onerror="window.__xss=2">` and inspected Step 1 in browser | PASS | `xssExecuted === false`, `escapedHtmlVisible === true` |
| Loopback & CORS Isolation | Inspected `lsof -nP -iTCP:4100 -iTCP:4101` + sent `Origin: https://evil.example.com` vs `http://127.0.0.1:4101` | PASS | Sockets bound strictly to `127.0.0.1`; evil origin got `Access-Control-Allow-Origin: null` |
| Multi-Viewport & Theme UI | Playwright DOM audit across `Traces`, `Overview`, `CI Tests`, `Privacy`, `Terms` on `1440x900` & `390x844` in Off-White & Charcoal (`16` views) | PASS | `0` overflow, `0` contrast `< 4.5:1`, `0` hit areas `< 44x44px`, `0` uncaught `pageerror`, `0` unexpected console/HTTP errors |
| Interactive Flow & Shortcuts | Clicked header nav tabs, `?` shortcuts, filter pills, `Import`/`Export`, `ReplayModal` stub presets, `SaveTestModal` add/remove assertion, `Run Offline Baselines`; tested keyboard shortcuts | PASS | `2` passing tests after saving fix; refreshed [overview](docs/screenshot-overview-light.png), [timeline](docs/screenshot-timeline.png), [replay diff](docs/screenshot-replay-diff.png) |
| Scale, States, Zoom, Motion | Tested `18`-step long run, `60+` runs search timing, `500ms` slow load skeleton, dropped network `Retry`, empty filter state, `200%` zoom (`720x450` @ 2x DPR), and `prefers-reduced-motion` | PASS | `searchLatencyMs === 38ms` (`< 400ms`), `skeletonVisibleOnSlowLoad === true`, `errorStateVisible === true`, `zoomTracesOverflow === false`, `zoomOverviewOverflow === false`, `reducedMotionMs === 0.01` |
| `NEVER USE` Policy Audit | Scanned source + live DOM (`16` views) for gradients, `box-shadow`, `backdrop-filter`, forbidden fonts, Lucide icons, `radius > 4.5px`, pure `#FFF`/`#000`, emojis, em dashes | PASS | `0` source violations (`git grep`), `0` live DOM violations |
| Repo Hygiene & Files Check | Checked `LICENSE`, `CONTRIBUTING.md`, `.env.example`, `.gitignore`, `.github/workflows/ci.yml`, GitHub issues, `.env`/`*.db` tracking | PASS | MIT `LICENSE`, `CONTRIBUTING.md`, `.env.example`, `.gitignore` present; zero `.env` or `*.db` tracked; issues `#1`-`#3` carry `good first issue` label |

---

## Bugs Fixed During This QA Pass

1. **Vite Dev Env Var Mismatch (`web/vite.config.ts`) - Fixed in `a19ff95`:**
   - **Root cause:** `.env.example` defines `REPLAYLAB_WEB_PORT=4101`, but `web/vite.config.ts` only checked `REWIND_WEB_PORT` and `REWIND_API_URL`, and only aliased `@rewind/shared`.
   - **Fix:** Updated `web/vite.config.ts` to read `REPLAYLAB_API_URL || REWIND_API_URL`, `REPLAYLAB_WEB_PORT || REWIND_WEB_PORT`, and alias `@replaylab-ai/shared` alongside legacy `@rewind/shared`.
2. **Stale Pre-Redesign Screenshot (`docs/screenshot-light.png`) & Outdated Diff Screenshots - Fixed in `a19ff95` & QA screenshot refresh:**
   - **Root cause:** `docs/screenshot-light.png` showed the pre-redesign "Rewind" UI, and `screenshot-timeline.png` / `screenshot-replay-diff.png` predated PR #5 (`Export` / `Import`) and PR #6 (`Edit Tool Stub Outputs`).
   - **Fix:** Removed `docs/screenshot-light.png` and regenerated `docs/screenshot-overview-light.png`, `docs/screenshot-timeline.png`, and `docs/screenshot-replay-diff.png` from `qa/final`.

---

## Open Issues & Intentional Legacy Compatibility

### Open Issues (Severity Ranked)
1. **Medium - `npm audit` High Advisory in `zod <4.6.6` (`GHSA-mrhx-c7xc-m3w5`):** Memory exhaustion risk on malicious oversized constrained collections. Fix requires a major version bump to `zod@4.6.7`. Mitigated partially by strict `2 MB` bundle limits (`MAX_REPLAYLAB_BUNDLE_BYTES`), explicit `stepCount` / array caps (`max(200)` / `max(32)`), and Express `10mb` JSON limit.
2. **Low - `redesign` Branch Missing PR #4 & PR #5 Until Merged:** README quickstart instructs `git clone -b redesign ...`, which currently excludes Issue `#1` (PR #4) and Issue `#3` (PR #5) until those open PRs are merged into `redesign` (they are combined on `qa/final`).
3. **Low - CI Workflow Trigger Scope (`.github/workflows/ci.yml`):** Workflow `on.push.branches` covers `main` and `redesign` only, so pushes to `qa/*` do not trigger GitHub Actions automatically unless opened as a PR targeting `redesign`/`main` or `qa/**` is added.
4. **Low - Leftover Name in Open GitHub Issue #3 Title:** Issue `#3` on GitHub is still titled `"Export and import sanitized .rewind-bundle.json trace files"` (the code and docs implement `.replaylab-bundle.json`).
5. **Info - Imported Sample Traces Require API Key for Replay:** Importing a `demo` trace converts its source to `imported` (`source: 'imported'`), so replaying that imported copy disables offline demo simulation and requires an upstream key or `OPENAI_BASE_URL` endpoint.

### Intentional Leftover "Rewind" References (Backwards Compatibility & Repo Slug)
- **GitHub slug & URLs:** `alshadnjr/rewind-agent` in `README.md`, `CONTRIBUTING.md`, `REPORT.md`, `ISSUES_REPORT.md` (repository was not renamed).
- **Local data & spec migration (`server/src/config.ts`, `server/src/regression.ts`, `server/src/bundle.ts`):** `REWIND_HOST`, `REWIND_PORT`, `REWIND_DB_PATH`, `REWIND_TESTS_DIR`, `REWIND_DEMO_SEED`, `./data/rewind.db`, `.rewind/tests/*.rewind-test.json`, and `sourceApp: 'rewind'`.
- **HTTP headers & UI fallbacks (`server/src/proxy.ts`, `server/src/replay.ts`, `shared/src/redact.ts`, `web/src/App.tsx`, `web/vite.config.ts`):** `x-rewind-run-id`, `x-rewind-run-name`, `x-rewind-step-index`, `x-rewind-upstream-key`, `x-rewind-upstream-url`, `x-rewind-timeout-ms`, `x-rewind-replay-mode`, `REWIND_API_URL`, `REWIND_WEB_PORT`, `@rewind/shared`, and `localStorage['rewind-theme']`.

---

## What Could Not Be Verified

- **Live OpenAI upstream endpoints (`api.openai.com`):** All proxy passthrough (`/v1/chat/completions`, `/v1/responses`), replay loops, and `--live` regression runs were exercised against local Node mock HTTP servers (`OPENAI_BASE_URL` override) rather than billable production OpenAI API calls.
- **Real production agent workloads:** Evaluated against seeded sample failure runs, synthetic 18-step traces, and 60+ local SQLite records rather than real multi-team customer traffic.
- **Browser UI upload of malformed/oversized `.replaylab-bundle.json` files:** Client-side error toast paths on bad `<input type="file">` uploads were checked by code inspection; malformed, wrong-version, unknown-field, prototype-pollution, and oversized bundle handling were verified via HTTP/CLI integration tests.
