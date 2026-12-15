# Replaylab AI Redesign Report (`redesign` Branch)

Date: 2026-12-15
Branch: `redesign` (not merged to `main`)
Remote Repository: `https://github.com/alshadnjr/rewind-agent/tree/redesign`

---

## 1. Name Check (`replaylab` vs `replaylab-ai`)

- Checked npm (`npm view replaylab` -> 404 Not Found; `npm view replaylab-ai` -> 404 Not Found).
- Checked GitHub: `https://github.com/ReplayLab` (user/org) and repositories named `replaylab` already exist, whereas `replaylab-ai` returned zero conflicting repositories.
- Result: Package names (`@replaylab-ai/shared`, `@replaylab-ai/server`, `@replaylab-ai/web`), CLI binaries (`replaylab`, `replaylab-ai`), docs, `.replaylab/tests/`, and CI use **`replaylab-ai`**, while the UI displays **Replaylab**.

---

## 2. Installed Project-Local Skills

All six requested skills were installed locally inside `.agents/skills/` (project-only; tracked via `skills-lock.json`, with `.agents/` added to `.gitignore` so ~50 MB of third-party skill assets do not bloat git history):

1. `ui-ux-pro-max` (`nextlevelbuilder/ui-ux-pro-max-skill`, commit `8b1c526`)
2. `frontend-design` (`anthropics/skills`, commit `c82f95b`)
3. `design-taste-frontend` (`Leonxlnx/taste-skill`, commit `952435f`)
4. `impeccable` (`pbakaus/impeccable`, commit `41a6f56`)
5. `web-design-guidelines` (`vercel-labs/agent-skills`, commit `18e8440`)
6. `ponytail` (`DietrichGebert/ponytail`, commit `c018488`)

Safety note: Every `SKILL.md` and referenced script was inspected before use. Local search helper scripts were treated as read-only reference; no remote telemetry or binary installer script inside third-party skill folders was executed. Zero installation failures occurred.

---

## 3. Summary of Changes

### Branding, CLI & Legacy Compatibility
- Renamed workspaces to `@replaylab-ai/shared`, `@replaylab-ai/server`, and `@replaylab-ai/web`, plus CLI bin `replaylab-ai` (keeping alias `replaylab`).
- Moved default SQLite path to `./data/replaylab.db`, exported tests to `.replaylab/tests/*.replaylab-test.json`, headers to `x-replaylab-*`, and env vars to `REPLAYLAB_*`.
- Kept backwards compatibility for existing local `Rewind` data:
  - Automatically opens `./data/rewind.db` if `./data/replaylab.db` does not exist.
  - Loads legacy `.rewind/tests/*.rewind-test.json` specs alongside `.replaylab/tests/`.
  - Reads legacy `REWIND_*` environment variables, `x-rewind-*` proxy/replay headers, and `rewind-theme` from browser `localStorage`.

### UI Redesign & Positioning (`DESIGN.md`, `web/`)
- Swapped all icons from `lucide-react` to `@phosphor-icons/react` and removed `lucide-react` from `web/package.json`.
- Implemented Off-White (`#F6F5F1` / `#EFECE6` / `#FAF9F5`) and Charcoal (`#141518` / `#1A1C21` / `#21242A`) themes with single steel-blue accent (`#275799` light / `#5C8EE0` dark), `IBM Plex Sans` and `IBM Plex Mono`, `1px` borders, `2px` to `4px` corners, static structural skeleton loaders, zero drop shadows, zero gradients, and zero forbidden styling or copy patterns.
- Updated copy and UI flows to lead with **"Turn a failed agent run into a CI test."** (`OverviewView.tsx`, `RunTimeline.tsx` primary CTA **"Turn into CI Test"**, `ReplayModal.tsx` **"Turn Fixed Run into CI Test"**, `SaveTestModal.tsx`, and `TestsView.tsx`).
- Added honest comparison table in `OverviewView.tsx` and `RESEARCH.md` / `README.md` covering **ReplayOS**, **agentrr**, **Langfuse**, and **promptfoo** from their public documentation without invented metrics.
- Added draft **Privacy** and **Terms** views (`LegalView.tsx`) truthfully documenting local SQLite storage, automatic header/token redaction before persistence, offline sample/regression behavior, and outbound forwarding to `OPENAI_BASE_URL` when proxying or running live tests.
- Added `server/tests/e2e-flow.test.ts` testing full end-to-end record, inspect, fork/replay without executing live external tools, Save as Test export, CLI execution, and `data/rewind.db` auto-migration.

---

## 4. Verification Results

All automated checks and the headless Chromium visual audit ran cleanly after final edits:

- `npm run lint` (`eslint shared/src server/src server/tests web/src`): PASS (0 errors, 0 warnings)
- `npm run typecheck` (reproduces clean CI checkout by building `shared` first before checking `shared`, `server`, `web`): PASS
- `npm test` (`tsx --test tests/*.test.ts`): **6 passed, 0 failed**
  - Proxy multi-step loop, SSE stream teeing, redaction, and HTTP error capture: PASS
  - Replay forks from step k, injects recorded tool stubs (`realToolHits === 0`), redacts keys, returns LCS diff: PASS
  - Save as test redacted JSON export, legacy `.rewind-test.json` compatibility, CLI exit codes: PASS
  - Demo mode labelled sample failures and offline simulated replay: PASS
  - Full E2E flow (`record -> view -> replay without live tools -> save as test -> CLI test`): PASS
  - Legacy `data/rewind.db` auto-migration test: PASS
- `npm run test:regressions` (`node server/dist/cli.js test --offline`): **1 passed, 0 failed** (`[Sample] Refund Agent Strict JSON Contract`)
- `npm run build`: PASS (`web/dist`: `0.81 kB` HTML, `15.68 kB` CSS, `383.02 kB` JS / `104.98 kB` gzip)
- Playwright Chromium Audit (18 view/theme/viewport checks across `1440x900` desktop and `390x844` mobile in both Off-White and Charcoal themes for `Traces`, `Overview`, `CI Tests`, `Privacy`, `Terms`, `Replay Diff`, and `Save Test`):
  - Console errors: `0`
  - Uncaught page errors: `0`
  - Unexpected failed HTTP requests (`>= 400`): `0`
  - Horizontal overflow (`scrollWidth > innerWidth + 1`): `0` across all 18 views
  - Text elements below WCAG AA contrast (`4.5:1`): `0`
  - Computed DOM checks (`box-shadow`, `backdrop-filter`, gradients, forbidden fonts, `border-radius > 4.5px`, pure `#000`/`#fff` backgrounds): `0` violations
  - End-to-end UI flow (`Refund Support Agent` -> `Replay from Step 3` -> `Run Replay` -> `Turn Fixed Run into CI Test` -> `Save CI Regression Test` -> `Run Offline Baselines`): PASS (`2` tests passing)
- Static code & doc sweep: `0` matches for `lucide-react`, em dashes, checkmark bullets, `backdrop-blur`, `shadow-*`, `bg-gradient`, `bg-white`, `bg-black`, `text-white`, `border-l-`, `animate-pulse`, emojis, or forbidden font names across `shared/`, `server/`, `web/`, and project docs.
- Secret scan: `0` live credentials or `.env` / `*.db` files tracked.

---

## 5. Open Problems & Notes

1. **GitHub repository name:** The remote repository slug remains `alshadnjr/rewind-agent` because repository renames were not performed on GitHub; cloning instructions point explicitly to branch `redesign`.
2. **npm publication:** `replaylab-ai` packages are verified local npm workspaces and have not been published to the public npm registry.
3. **Font offline availability:** `IBM Plex Sans` and `IBM Plex Mono` load from Google Fonts stylesheet (`web/index.html`) with system sans/monospace fallbacks if completely air-gapped.
4. **Live LLM execution coverage:** End-to-end proxy/replay tests exercise realistic local mock OpenAI HTTP servers and offline baseline snapshots rather than billing calls against live OpenAI production endpoints (unless `OPENAI_API_KEY` is provided at runtime).
5. **Legal templates:** The included Privacy Notice and Terms of Use are factual drafts tailored to single-user localhost operation; adapt them before hosting `@replaylab-ai/server` for multi-user environments.
