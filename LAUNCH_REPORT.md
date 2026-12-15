# Replaylab AI Launch Report (`v0.1.0`)

Date: 2026-12-15
Repository: `https://github.com/alshadnjr/replaylab-ai` (renamed from `alshadnjr/rewind-agent`; old URL redirects via `HTTP/2 301`)
Default Branch: `main`
Backup Tag on Prior `main`: `pre-launch-backup` (`https://github.com/alshadnjr/replaylab-ai/releases/tag/pre-launch-backup`)
Release: `https://github.com/alshadnjr/replaylab-ai/releases/tag/v0.1.0`

---

## 1. What Was Done

### Part 1: Security, Parity & CI Fixes (`qa/final`)
- Upgraded `zod` from `3.24.2` to `4.6.7` in `server/package.json` and updated `z.record(...)` two-argument schemas in `server/src/bundle.ts`; verified `npm audit` returns `0` vulnerabilities.
- Verified Issue `#2` (tool stub output overrides in `ReplayPayload`, Zod validation + `executeReplay`, `ReplayModal.tsx` editor/presets/diff UI, and `server/tests/replay-stubs.test.ts`) was present cleanly on `qa/final`.
- Verified disallowed CORS origins omit `Access-Control-Allow-Origin` on both `GET` and `OPTIONS` preflight requests and added `server/tests/cors.test.ts`.
- Renamed user-facing workflow/doc references to Replaylab and updated `.github/workflows/ci.yml` (`Replaylab AI CI`) to run on all branches and pull requests (`push` and `pull_request` without branch filters).
- Updated quickstart clone commands in `README.md` and `CONTRIBUTING.md` to clone the default branch rather than `-b redesign`.
- Commit on `qa/final`: `https://github.com/alshadnjr/replaylab-ai/commit/914e05c`

### Part 2: Backup Tag & Branch Merges
- Created and pushed backup tag `pre-launch-backup` on pre-launch `main` (`168bbc7`).
- Merged `origin/redesign` into `fix/issue-1-responses-api` (`https://github.com/alshadnjr/replaylab-ai/commit/142db2e`) and merged PR `#4` (`https://github.com/alshadnjr/replaylab-ai/pull/4`) into `redesign`.
- Merged `origin/redesign` into `fix/issue-3-export-import` (`https://github.com/alshadnjr/replaylab-ai/commit/3f8e6d2`) and merged PR `#5` (`https://github.com/alshadnjr/replaylab-ai/pull/5`) into `redesign`.
- Merged `origin/qa/final` into `redesign` cleanly (`https://github.com/alshadnjr/replaylab-ai/commit/914e05c` -> `redesign`), ran full checks, then merged `redesign` into `main` via normal merge commit (`https://github.com/alshadnjr/replaylab-ai/commit/0171034`).
- Verified `Replaylab AI CI` passed on `main` (`https://github.com/alshadnjr/replaylab-ai/actions/runs/49581505965`).

### Part 3: Repository Rename, Metadata, Demo GIF & Release
- Renamed repository via `gh repo rename replaylab-ai`; updated `git remote origin`, `package.json`, `shared/package.json`, `server/package.json`, `web/package.json` (`repository`, `homepage`, `bugs`), `CONTRIBUTING.md`, `README.md` links, and added the GitHub Actions CI badge (`HTTP/2 200`).
- Updated Issue `#3` title to `"Export and import sanitized .replaylab-bundle.json trace files"` (`https://github.com/alshadnjr/replaylab-ai/issues/3`) and confirmed `good first issue` labels remain across issues `#1`, `#2`, and `#3`.
- Set repository description and topics (`ai-agents`, `debugging`, `llm`, `observability`, `testing`, `openai`, `typescript`).
- Recorded a `19.12`-second Playwright walkthrough (`record-demo-gif.cjs`) showing failed trace inspection, replay side-by-side diff, `Turn Fixed Run into CI Test`, offline regression PASS, and ran `node server/dist/cli.js test --offline` (`2 passed, 0 failed`). Optimized via `ffmpeg` to `docs/demo.gif` (`3,347,871` bytes / `3.19 MB`, `https://github.com/alshadnjr/replaylab-ai/blob/main/docs/demo.gif`), confirmed zero secrets in frames, and embedded at the top of `README.md`.
- Pushed `https://github.com/alshadnjr/replaylab-ai/commit/5dd61f4` to `main` and verified CI passed (`https://github.com/alshadnjr/replaylab-ai/actions/runs/49582350691`).
- Published GitHub Release `v0.1.0` (`https://github.com/alshadnjr/replaylab-ai/releases/tag/v0.1.0`) with honest capabilities and limitations.

### Part 4: Fresh Clone & Post-Rename Verification
- Cloned `https://github.com/alshadnjr/replaylab-ai.git` into a clean directory (`/tmp/replaylab-launch-verify`): confirmed default branch is `main`, ran `npm install` (`0` audit vulnerabilities), `npm run lint`, `npm run typecheck`, `npm test` (`16 passed, 0 failed`), `npm run test:regressions` (`1 passed, 0 failed`), and `npm run build`.
- Confirmed `https://github.com/alshadnjr/rewind-agent` returns `HTTP/2 301` redirecting to `https://github.com/alshadnjr/replaylab-ai`, CI badge SVG returns `HTTP/2 200`, `docs/demo.gif` renders at `raw.githubusercontent.com` (`HTTP/2 200`, `image/gif`), and repository HTML renders the CI badge and demo GIF.

---

## 2. Key Links & Artifacts

- **Repository:** `https://github.com/alshadnjr/replaylab-ai`
- **Backup Tag:** `https://github.com/alshadnjr/replaylab-ai/releases/tag/pre-launch-backup`
- **Release `v0.1.0`:** `https://github.com/alshadnjr/replaylab-ai/releases/tag/v0.1.0`
- **Demo GIF (`3.19 MB`):** `https://github.com/alshadnjr/replaylab-ai/blob/main/docs/demo.gif`
- **Key Commits:**
  - `914e05c` (`https://github.com/alshadnjr/replaylab-ai/commit/914e05c`): Zod 4.6.7 upgrade, CORS test, CI trigger update, README/CONTRIBUTING default branch updates
  - `0171034` (`https://github.com/alshadnjr/replaylab-ai/commit/0171034`): Merge `redesign` into `main`
  - `5dd61f4` (`https://github.com/alshadnjr/replaylab-ai/commit/5dd61f4`): Demo GIF, CI badge, `replaylab-ai` repo URLs
- **Green CI Runs on `main`:**
  - `https://github.com/alshadnjr/replaylab-ai/actions/runs/49581505965` (`40s`, `success`)
  - `https://github.com/alshadnjr/replaylab-ai/actions/runs/49582350691` (`42s`, `success`)

---

## 3. Issues Encountered During Launch & How They Were Resolved

1. **PR #4 & PR #5 merge conflicts with `redesign`:** Resolved non-destructively by merging `origin/redesign` into `fix/issue-1-responses-api` and `fix/issue-3-export-import` (`README.md` roadmap bullets), running `npm ci` so each branch tested against its lockfile cleanly, waiting for PR checks, and merging via normal GitHub merge commits (zero force pushes).
2. **Initial demo GIF exceeded 5 MB (`6.84 MB`):** Re-encoded with `ffmpeg` (`fps=7,scale=920:-1`, `64`-color diff palette) down to `3.19 MB` (`19.12s`) while keeping text legible.
3. **Old `main` pre-launch CI run (`49404001700`):** Before `redesign` merged into `main`, commit `168bbc7` had a prior failing CI run from Milestone 5; superseded cleanly by passing merge CI runs `49581505965` and `49582350691`.

---

## 4. What Remains Unverified

- **Live OpenAI API endpoints (`api.openai.com`):** All proxy passthrough (`/v1/chat/completions`, `/v1/responses`), streaming, replay loops, and `--live` CLI checks ran against local mock HTTP servers (`OPENAI_BASE_URL`), not billable production OpenAI API calls.
- **External user workloads & non-macOS hosts:** End-to-end QA, Playwright captures, and fresh-clone checks ran on macOS (`Node.js >= 22.5.0`) and GitHub Actions `ubuntu-latest` (`setup-node` Node 24).
- **Open issues `#1`, `#2`, `#3` status:** GitHub did not auto-close issues `#1`-`#3` on merge because PRs `#4`-`#6` originally targeted `redesign` rather than `main`; all three remain open with `good first issue` labels intact as verified in Step 11.
