# Replaylab AI Issues Report (`#1`, `#2`, `#3`)

Date: 2026-12-15
Base branch: `redesign` (nothing merged, nothing pushed to `main`)
Repository: `https://github.com/alshadnjr/rewind-agent`

---

## Summary Table

| Issue | Branch | Pull Request | Closing Keyword | CI Status (`Rewind CI/verify`) |
| --- | --- | --- | --- | --- |
| `#1` OpenAI Responses API | `fix/issue-1-responses-api` | `https://github.com/alshadnjr/rewind-agent/pull/4` | `Closes #1` | Passed (`40s`) |
| `#2` Edit Tool Stubs in Replay Modal | `fix/issue-2-edit-tool-stubs` | `https://github.com/alshadnjr/rewind-agent/pull/6` | `Closes #2` | Passed (`42s`) |
| `#3` Export & Import `.replaylab-bundle.json` | `fix/issue-3-export-import` | `https://github.com/alshadnjr/rewind-agent/pull/5` | `Closes #3` | Passed (`29s`) |

---

## Issue #1: OpenAI Responses API (`POST /v1/responses`)

- **PR:** `https://github.com/alshadnjr/rewind-agent/pull/4` (`fix/issue-1-responses-api` -> `redesign`)
- **Commit:** `e2a04f6`
- **Files changed:** `server/src/proxy.ts`, `server/src/responses.ts`, `server/tests/responses.test.ts`, `README.md`

### What Works
- Added `POST /v1/responses` in `server/src/proxy.ts` alongside `/v1/chat/completions`, sharing upstream forwarding, header redaction, `AbortController` timeouts (`504` on timeout, `502` on network failure), and SQLite persistence.
- `server/src/responses.ts` normalizes OpenAI Responses `input` (`string` or structured array including `function_call` / `function_call_output` items) and optional `instructions` into compatible messages for run naming, multi-turn trace correlation, and replay.
- Extracts assistant output text (`output` messages and `output_text`), `function_call` tool calls, latency, and token usage (`input_tokens`, `output_tokens`, `total_tokens`) across both non-streaming JSON responses and SSE streams (`response.output_text.delta`, `response.output_text.done`, `response.output_item.added`, `response.function_call_arguments.delta`, `response.function_call_arguments.done`, `response.output_item.done`, `response.completed`, `response.failed`).
- Auth headers (`Authorization`, `x-api-key`, `x-replaylab-upstream-key`) and embedded API keys (`sk-*`, `Bearer ...`) across inputs and error messages are redacted before writing to SQLite.

### What Was Tested
- `npm run lint` (`0` errors), `npm run typecheck`, `npm test` (**12 passed, 0 failed**), `npm run test:regressions` (**1 passed, 0 failed**), and `npm run build` (`web/dist`: `0.99 kB` HTML, `16.56 kB` CSS, `390.31 kB` JS).
- `server/tests/responses.test.ts` verified against a local mock HTTP server: request validation (`400`), non-streaming response recording, `function_call` + `function_call_output` continuation stitching (`llm -> tool_stub -> llm`), SSE streaming capture, upstream `429` error logging, `504` upstream timeout via `x-replaylab-timeout-ms: 50`, and verification that zero secret strings reached SQLite rows.
- GitHub Actions `Rewind CI/verify` on PR #4: passed (`40s`; `CodeRabbit` external integration skipped).

### Unverified
- Tested against a local Node HTTP mock OpenAI server (`OPENAI_BASE_URL` mock) rather than live `api.openai.com/v1/responses` (no live API key spent).
- UI inspection was not re-run via Playwright specifically on `fix/issue-1-responses-api` (PR #4 contains backend/docs changes only).

---

## Issue #2: Edit Tool Stub Outputs in the Replay Modal

- **PR:** `https://github.com/alshadnjr/rewind-agent/pull/6` (`fix/issue-2-edit-tool-stubs` -> `redesign`)
- **Commit:** `9259518`
- **Files changed:** `shared/src/types.ts`, `server/src/api.ts`, `server/src/replay.ts`, `server/tests/replay-stubs.test.ts`, `web/src/components/ReplayModal.tsx`, `README.md`

### What Works
- Extended `ReplayPayload` and `ReplayComparison` in `shared/src/types.ts` with `ToolStubOverride`, `ToolStubPreset`, `ModifiedToolStubSummary`, and shared preset constants (`TOOL_STUB_PRESETS`: `timeout`, `rate_limit`, `malformed_payload`).
- Added strict server validation (`ToolStubOverrideSchema` in `server/src/api.ts` plus bounds/type validation in `server/src/replay.ts`) rejecting invalid names, non-string or oversized outputs (`> 200,000` chars), and unsupported presets with HTTP `400`.
- `executeReplay` injects overridden stub outputs strictly as plain data during both live LLM tool-call replay loops and post-tool historical step forks (plus simulated demo replays) without invoking external webhooks or mutating the original recorded run in SQLite.
- `ReplayComparison` returns deduplicated `modifiedToolStubs` and prepends `[tool_stub]` / `[tool_stub modified (...)]` hunks in `diffLines`.
- `web/src/components/ReplayModal.tsx` adds a progressive-disclosure `Edit Tool Stub Outputs` section following `DESIGN.md`, `44x44px` hit areas, `Reset` / `Timeout` / `Rate Limit` / `Malformed Payload` preset buttons, `Modified` badges, visible focus indicators, and a dedicated `Tool Stub Overrides Applied` diff panel.

### What Was Tested
- `npm run lint` (`0` errors), `npm run typecheck`, `npm test` (**12 passed, 0 failed**), `npm run test:regressions` (**1 passed, 0 failed**), and `npm run build` (`web/dist`: `0.99 kB` HTML, `16.59 kB` CSS, `399.33 kB` JS).
- `server/tests/replay-stubs.test.ts` verified validation `400` errors, live loop stub injection (`dangerousExternalCalls === 0`), post-tool historical `role: "tool"` replacement, diff marking, key redaction, and byte-identical preservation of the original run in SQLite.
- Headless Playwright verification against the built UI (`issue2`): verified opening modal with `r`, expanding tool stub editor, applying `Rate Limit`, `Malformed Payload`, `Reset`, and `Timeout` presets, seeing `Modified` badges, running Replay, seeing `Tool Stub Overrides Applied` / `1 Modified` and `[tool_stub modified (timeout)]` in Line Diff, closing with `Escape`, original run preserved, desktop (`1440x900`) and mobile (`390x844`) zero overflow, zero `< 44x44px` hit areas, `0` console errors, `0` page errors, and `0` failed requests.
- GitHub Actions `Rewind CI/verify` on PR #6: passed (`42s`; `CodeRabbit` external integration skipped).

### Unverified
- Replay flows with live `api.openai.com` upstream completions were not executed (mock HTTP upstream and simulated sample mode were used).
- Playwright modal automation verified desktop and mobile Chromium layout, hit areas, and interactions in the default theme; dark-theme pixel comparison inside the new stub editor was not separately re-screenshotted.

---

## Issue #3: Export & Import `.replaylab-bundle.json`

- **PR:** `https://github.com/alshadnjr/rewind-agent/pull/5` (`fix/issue-3-export-import` -> `redesign`)
- **Commit:** `ec40995`
- **Files changed:** `shared/src/types.ts`, `server/src/app.ts`, `server/src/api.ts`, `server/src/bundle.ts`, `server/src/cli.ts`, `server/tests/bundle.test.ts`, `web/src/api.ts`, `web/src/App.tsx`, `web/src/components/RunList.tsx`, `web/src/components/RunTimeline.tsx`, `web/src/components/StatusBadges.tsx`, `README.md`

### What Works
- Added versioned `.replaylab-bundle.json` format (`REPLAYLAB_BUNDLE_FORMAT = 'replaylab-bundle'`, `REPLAYLAB_BUNDLE_VERSION = 1`, `MAX_REPLAYLAB_BUNDLE_BYTES = 2 * 1024 * 1024`) and `'imported'` `RunSource`.
- Added `GET /api/runs/:id/export` and `POST /api/runs/import` in `server/src/api.ts`, plus CLI commands/flags `replaylab-ai export <runId> [--out <filename>]`, `--export`, `import <bundlePath>`, and `--import`.
- Fixed Express global error middleware in `server/src/app.ts` so `400` malformed JSON and `413` oversized request errors preserve their HTTP status instead of returning `500`.
- `server/src/bundle.ts` re-redacts every field on export and again on import, strips `__proto__` / `constructor` / `prototype` keys, validates every envelope/run/step/message/toolCall/requestBody object with strict `.strict()` Zod schemas, rejects unknown fields, bad types, wrong versions (`version !== 1`), malformed JSON, and oversized payloads (`> 2 MB`), executes zero code from bundles, marks imported runs with `source = 'imported'` (`Imported` badge), and enforces `resolveSafeBundleOutputPath` so CLI writes never escape the `data` directory.
- Added `Export` (`RunTimeline`), `Import` (`RunList`), `imported` filter pill, and `Imported` badge in `web/src/` matching `DESIGN.md` and `44x44px` touch hit areas.

### What Was Tested
- `npm run lint` (`0` errors), `npm run typecheck`, `npm test` (**13 passed, 0 failed**), `npm run test:regressions` (**1 passed, 0 failed**), and `npm run build` (`web/dist`: `0.99 kB` HTML, `16.56 kB` CSS, `397.03 kB` JS).
- `server/tests/bundle.test.ts` verified full API round-trip marking `source = 'imported'`, double re-redaction even when simulated unredacted secrets exist in stored rows or incoming bundles, rejection of unknown fields (`400`), bad types (`400`), malformed JSON (`400`), wrong version (`400`), oversized bundles (`413`), and CLI `--export` / `--import` including path-traversal rejection (`../` and absolute paths outside `data`).
- Headless Playwright verification against the built UI (`issue3`): verified clicking `Export` downloads `demo_refund_json_fail.replaylab-bundle.json` (`format: "replaylab-bundle"`, `version: 1`), importing that bundle via `#run-bundle-import` shows the imported run with `Imported` badges, desktop (`1440x900`) and mobile (`390x844`) zero overflow, zero `< 44x44px` hit areas, `0` console errors, `0` page errors, and `0` failed requests.
- GitHub Actions `Rewind CI/verify` on PR #5: passed (`29s`; `CodeRabbit` external integration skipped).

### Unverified
- Browser-UI error toast behavior when uploading malformed/oversized `.replaylab-bundle.json` files via `<input type="file">` was covered by server/CLI unit tests and inspection rather than a separate browser negative-file Playwright case.
- Hosted Vercel preview (`https://replaylab-ai.vercel.app`) reflects `redesign` prior to merging PRs `#4`, `#5`, and `#6`.
