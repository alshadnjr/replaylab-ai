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

All skills are installed strictly project-local inside `.agents/skills/` (gitignored via `.gitignore` so large third-party skill assets do not bloat git history; `skills`-installed entries are tracked in `skills-lock.json`):

1. `ui-ux-pro-max` (`nextlevelbuilder/ui-ux-pro-max-skill`, commit `8b1c526`)
2. `frontend-design` (`anthropics/skills`, commit `c82f95b`)
3. `design-taste-frontend` (`Leonxlnx/taste-skill`, commit `952435f`)
4. `impeccable` (`pbakaus/impeccable`, commit `41a6f56`)
5. `web-design-guidelines` (`vercel-labs/agent-skills`, commit `18e8440`)
6. `ponytail` (`DietrichGebert/ponytail`, commit `c018488`)
7. `hallmark` (`nutlope/hallmark`, commit `04977e1`, installed via `npx --yes skills add nutlope/hallmark --agent antigravity -y`)
8. `unslop` (`https://github.com/heydamir/unslop`, CC-BY-4.0 by Damir Sokolovsky `@heydamir`, copied from `skills/unslop` into `.agents/skills/unslop/` with `LICENSE` preserved)

Safety note: Every `SKILL.md` and script was inspected before use. Install hooks, remote telemetry scripts, and asset installers inside `.agents/skills/` were never executed. Zero installation failures occurred.

### Evaluated Without Installing (`Astryx`, `Hairline`, and 21st.dev Magic MCP)
- **Astryx (`meta/astryx`):** Meta's MIT-licensed React 19 + StyleX design system (150+ components, CSS custom property themes, CLI `@astryxdesign/cli`, `className` interop). Does **not** fit this project because adopting Astryx replaces Replaylab's lightweight `DESIGN.md` Tailwind tokens and dense developer workbench components with a heavy prebuilt StyleX component framework and Opinionated CLI workflow.
- **Hairline (`lucasmarkes/hairline` & `Hairline-UI/hairline-icons`):**
  - `lucasmarkes/hairline` (MIT) renders pointer-reactive isometric SVG line illustrations (`use` / `requestAnimationFrame` motion figures + `/hairline-create` & `/hairline-adopt` skills). Does **not** fit because `DESIGN.md` and the `DO NOT USE` rules forbid pointer-reactive hero graphics, drawn SVG artwork, and hover/spring motion.
  - `Hairline-UI/hairline-icons` (MIT) provides 16px/20px Lucide-matched UI icons via shadcn CLI (`@/components/icons/*`). Does **not** fit directly because `DESIGN.md` standardizes on `@phosphor-icons/react` (no secondary icon library mixed in) without shadcn scaffolding.
- **21st.dev Magic MCP:** Not connected in the active MCP configuration (only `figma_figma` and `gemini-api_gemini-api-docs` are connected), so skipped cleanly.

---

## 3. Hallmark & Unslop Audit Summary & Fixes Applied

Ran both **Hallmark static lint** (`node .agents/skills/hallmark/scripts/sloplint.mjs web/index.html web/src --genre modern-minimal --scope app`) and **Unslop audit** (`.agents/skills/unslop/references/signs.md`), keeping `DESIGN.md` and the `DO NOT USE` list strictly authoritative:

### Initial Hallmark / Unslop Audit Findings
- **Typography & Case:** Uppercase tracked eyebrow (`LOCAL-FIRST AGENT DEBUGGER / REPLAYLAB-AI`) in `OverviewView.tsx`, uppercase tracked labels (`10px`-`11px`) on form fields, section subheads (`RUNS`, `EXECUTION TIMELINE`, `INPUT MESSAGES`, `OUTPUT & TOOL CALLS`), table headers, and `10px` functional tags/chips across components.
- **Template Punctuation & Trailing Ellipses:** Middle-dot concatenation (`step · tok · ms`, `j / k step · r replay`) in `RunList.tsx` and `RunTimeline.tsx`, plus trailing ellipses (`...`) in API key / assertion input placeholders.
- **Accessibility & Document Polish:** Missing `<meta name="description">` in `web/index.html`, missing `overflow-x: clip` on `html, body`, missing `id`/`name` attributes on inputs/selects flagged by DevTools, missing `::selection` / `scrollbar-color` token rules and `:active` / multi-channel `button:disabled` styling, and long interactive tabs/buttons lacking `whitespace-nowrap`.
- **Overrides (Intentionally Not Changed):** Rejected Hallmark stamp headers/themes, kept `.dark` Charcoal `--rl-*` CSS token block intact (`18` Flag-48 token entries + `1` Gate-20 stamp), rejected `rounded-md`/`lg` card radii (`>4px`) and hover lift/tween animations suggested by Unslop in favor of `DESIGN.md`'s sharp `2px`-`4px` corners and instant color transitions, and retained `IBM Plex Mono` (`Gate 64` hits) strictly on telemetry metrics, IDs, token counts, latencies, models, URLs, and code views.

### Fixes Applied (Strictly Fitting `DESIGN.md`)
- `web/index.html`: Added factual `<meta name="description">`.
- `web/src/index.css`: Added `overflow-x: clip` on `html` and `body`, `::selection` and `scrollbar-color` token styles, subtle border-color `:active` feedback (no motion/opacity hack), and distinct `button:disabled` states (`cursor: not-allowed`, muted ink/surface/border).
- `web/src/components/OverviewView.tsx`: Removed the uppercase eyebrow above `<h1>`, added `min-w-0 break-words` on `<h1>`, switched `Debugging Lifecycle` and comparison `<th>` headers to sentence-case `IBM Plex Sans`, and added `whitespace-nowrap` to primary action buttons.
- `web/src/components/StatusBadges.tsx`, `RunList.tsx`, `RunTimeline.tsx`, `StepInspector.tsx`, `ReplayModal.tsx`, `SaveTestModal.tsx`, `TestsView.tsx`, `HeaderBar.tsx`, `App.tsx`: Removed `uppercase tracking-*` labels in favor of sentence-case headings/labels (`>= 11px`), replaced `·` middle-dot chains with clean spaced spans (`gap-2.5`), removed placeholder ellipses (`...`), shortened `"Raw JSON & Headers"` tab label, added `whitespace-nowrap` on clickable controls, and added explicit `id` and `name` attributes across form inputs and selects.

---

## 4. Verification Results

All automated checks and headless Chromium checks ran cleanly after final edits:

- **Hallmark `sloplint`:** **`19 FAIL, 17 REFLEX, 2 WARN`** across `15` files (the `19` remaining FAIL items are exclusively Gate 20 Hallmark stamp absence and Gate 48 `.dark` CSS custom property declarations required by `DESIGN.md`; `17` REFLEX entries are Gate 64 developer telemetry monospace formatting).
- `npm run lint` (`eslint shared/src server/src server/tests web/src`): PASS (0 errors, 0 warnings)
- `npm run typecheck` (builds `@replaylab-ai/shared` first, then checks `shared`, `server`, `web`): PASS
- `npm test` (`tsx --test tests/*.test.ts`): **11 passed, 0 failed** (proxy capture/redaction/streaming, safe tool-stubbed replay, Save as Test + legacy `.rewind-test.json`, demo mode, full E2E flow `record -> view -> replay -> save as test -> CLI test`, legacy `data/rewind.db` auto-migration, plus Postel normalizer helpers and multi-token store search filtering)
- `npm run test:regressions` (`node server/dist/cli.js test --offline`): **1 passed, 0 failed** (`[Sample] Refund Agent Strict JSON Contract`)
- `npm run build`: PASS (`web/dist`: `0.99 kB` HTML, `16.56 kB` CSS, `390.31 kB` JS / `106.59 kB` gzip)
- **Playwright Chromium Audit & Re-Screenshot** (`19` DOM audits across desktop `1440x900` and mobile `390x844` in both Off-White and Charcoal themes for `Traces`, `Overview`, `CI Tests`, `Privacy`, `Terms`, `Replay Diff`, `Save Test`, and `Delete Confirm` modals):
  - Console errors: `0`
  - Uncaught page errors: `0`
  - Failed HTTP requests (`>= 400`): `0`
  - Horizontal overflow (`scrollWidth > innerWidth + 1`): `0` across all `19` views/modals
  - Text contrast below `4.5:1`: `0`
  - Interactive hit areas below `44x44px` (`button`, `a[href]`, `select`, text/number/password `input`, `role="tab"`, and wrapped checkbox `<label>`): `0` across all `19` views/modals
  - `DO NOT USE` DOM checks (`box-shadow`, `backdrop-filter`, gradients, forbidden fonts, `border-radius > 4.5px`, pure `#000`/`#fff` backgrounds): `0` violations
  - Keyboard accessibility verified: `Tab` focus shows `2px solid` outline ring, `/` focuses `#run-search`, `k` / `j` step backward/forward through `RunTimeline`, `t` toggles Off-White/Charcoal theme, `r` opens Replay modal, and `Escape` closes Replay modal
  - Postel + Anticipation verified: messy search `"  refund   JSON  "` normalizes to `"refund JSON"` and matches both sample and forked runs (`2` results); `Delete run` opens `ConfirmModal` where `Cancel` preserves count and `Delete Permanently` removes the trace
  - `prefers-reduced-motion: reduce` verified: computed `.rl-panel-enter` `animationDuration` drops to `0.01ms`
  - End-to-end UI flow (`Refund Support Agent` -> `Replay from Step 3` -> `Run Replay` -> `Turn Fixed Run into CI Test` -> `Save CI Regression Test` -> `Run Offline Baselines`): PASS (`2` tests passing)
  - Updated screenshots saved in `docs/screenshot-overview-light.png`, `docs/screenshot-timeline.png`, and `docs/screenshot-replay-diff.png` and visually inspected in desktop and mobile Off-White/Charcoal captures.
- **Secret & banned-pattern scan:** Verified via `git grep` prior to push (`0` secret keys or `.env` / `*.db` files tracked; `0` matches for `lucide-react`, em dashes, checkmark bullets, or emojis).

---

## 5. UX Laws & Motion Choices Applied

All seven UX laws and restrained functional motion rules are documented in `DESIGN.md` and enforced in `shared/src/normalize.ts`, `server/src/db.ts`, `server/src/api.ts`, `web/src/index.css`, `web/src/components/ConfirmModal.tsx`, and the workbench components:

1. **Fitts's Law & Hit Areas:** All primary actions, nav tabs, search/filter pills, close icons, form fields, checkbox labels, and modal action buttons use at least `44x44px` hit areas (`min-h-[44px] min-w-[44px]`), with primary step actions (`Turn into CI Test`, `Replay from Step k`) kept adjacent in the timeline header.
2. **Hick's Law:** Progressive disclosure splits raw JSON/headers into an explicit second tab (`Trace View` vs `Raw JSON & Headers`) and separates primary workflow views (`Traces`, `CI Tests`, `Overview`, `Privacy`, `Terms`).
3. **Miller's Law:** Trace details chunk into short labelled message cards (`System`, `User`, `Assistant`, `Tool`), and regression tests group into per-spec cards with bounded assertion pills.
4. **Doherty Threshold:** Static structural skeleton placeholders render immediately while runs or step details load, and search filtering / keyboard navigation respond in-memory or against local SQLite well under `400ms`.
5. **Postel's Law:** Shared normalizers (`normalizeSearchQuery`, `normalizeApiKeyInput`, `normalizeModelName`, `normalizeBoundedNumber` in `@replaylab-ai/shared`) accept outer whitespace, repeated spaces, wrapped quotes, and `Authorization: Bearer ...` prefixes while keeping SQLite and upstream API calls strict and clean. Multi-token search splits normalized words with `AND` matching so messy non-adjacent keywords still locate traces.
6. **Jakob's Law:** Familiar IDE debugger shortcuts (`/`, `j`/`k`, `r`, `t`, `Escape`), header tabs, search-left / timeline-right master-detail split, and side-by-side / unified line diffs.
7. **Frequency of Use & Anticipation:** High-frequency inspection/replay shortcuts are one key or click away; destructive actions (`Delete Trace Run`, `Delete CI Regression Test`, `Clear Labelled Sample Data`) require explicit confirmation through `ConfirmModal` (defaulting initial keyboard focus to `Cancel`).
8. **Functional Motion & Reduced Motion:** Restrained `150ms`-`160ms` `cubic-bezier(0.4, 0, 0.2, 1)` ease-in-out entry fades (`rl-panel-enter`, `rl-toast-enter`) stage newly opened panels, dialogs, and status toasts without hover animations, drops, bounces, or arcs. Under `@media (prefers-reduced-motion: reduce)`, animation and transition durations collapse to `0.01ms`.

---

## 6. What Works, What Doesn't & Unverified Items

### Working
- Full local-first capture proxy (`/v1/chat/completions`), SQLite persistence + auto-migration from legacy `data/rewind.db`, secret redaction before write, step-k tool-stubbed replay (never executing real tool functions), side-by-side & line diff, 1-click `.replaylab/tests/*.replaylab-test.json` export, CLI/CI offline & live runner, and labelled sample failures.
- All desktop (`1440x900`) and mobile (`390x844`) views in Off-White and Charcoal themes, `>= 44x44px` hit areas, keyboard shortcuts, confirmation modals, Postel normalization, and reduced-motion support.

### Known Constraints / Doesn't Apply
- **GitHub repository name:** Remote slug remains `alshadnjr/rewind-agent` (repository renames were not performed on GitHub; clone instructions reference branch `redesign`).
- **21st.dev Magic MCP:** Not connected in the active IDE environment, so skipped.

### Unverified in Live External Environment
- **Vercel hosted preview (`https://replaylab-ai.vercel.app`):** Currently serves earlier commit `9a1487a` (with ephemeral `/tmp` storage); running `vercel --prod` from updated `redesign` is needed to publish these latest UX/Motion/Postel changes live.
- **Live upstream LLM API responses:** Automated test suites verify local mock OpenAI HTTP servers and offline baseline snapshots (`--offline`); live upstream provider execution requires a user-supplied `OPENAI_API_KEY`.
