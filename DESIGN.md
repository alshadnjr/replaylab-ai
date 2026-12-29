# Replaylab AI Design System (`DESIGN.md`)

**Positioning:** Turn a failed agent run into a CI test.

**Package / Brand Note:** Checked npm and GitHub for `replaylab`. On npm it returned 404, while on GitHub the `ReplayLab` account and multiple `*/replaylab` repositories are already taken. Therefore the project uses **`replaylab-ai`** across packages, CLI (`replaylab-ai`), and repository naming, and **`Replaylab`** in UI copy.

---

## 1. Direction

**Idea:** a failed run is a crumpled page. Replaylab smooths it out until it is a clean test. The landing page shows exactly that: a crumpled sheet in the hero, then three sheets that get smoother from Record to Replay to Test.

The hero sheet is also the first thing to try: one button fixes a broken answer, and the page smooths out. It must make sense to somebody who has never heard of agents or CI.

The landing page carries the drama. The working screens are quiet: the same paper lies underneath, and flat panels hold the work.

---

## 2. Surfaces & Color Tokens

**Palette, Midnight Neon:** `#0F172A`, `#7C3AED`, `#22D3EE`, `#A78BFA`, `#EDE9FE`. All tokens are in `web/src/index.css`.

- **Violet `#7C3AED`:** the one main action on a screen. Nothing else is filled with it.
- **Cyan `#22D3EE`:** live signals only, such as keyboard focus and time bars.
- **Lavender `#A78BFA`:** links and the chosen item in the dark theme. The light theme uses `#6D28D9` for contrast.
- **Themes:** dark first (midnight paper), and light (lavender paper). A sheet on the landing page always has the opposite colour of the desk.
- **Paper:** `web/src/assets/paper-dark.webp` and `paper-light.webp`, one repeating tile each. Text on paper must reach 4.5:1 against the real pixels, creases included.
- **Status:** green for completed, red for failed, amber for samples. Always with a word, never colour alone.
- **Logo:** an R folded from one strip of paper. Its hole is a rewind arrow. Files: `docs/logo-light.svg`, `docs/logo-dark.svg`, `web/public/favicon.svg`.

---

## 3. Typography & Geometry

- **Sans:** IBM Plex Sans. Steps: 13, 14, 16, 20, 28, 44, and the hero title. 13px is the smallest.
- **Mono:** IBM Plex Mono for ids, counts, times, and code, with `tabular-nums`.
- **Corners:** 6px badges, 9px controls, 14px panels, round filter chips, and nearly square paper sheets.
- **Shadows:** only under paper sheets, because they lie on a desk. Panels use 1px borders.
- **Icons:** `@phosphor-icons/react`. No emojis.

---

## 4. UX Laws Applied

1. **Fitts's Law & Hit Targets:** Primary actions (`Turn into CI Test`, `Run Replay`, `Fix it`, `Save CI Regression Test`) are prominent (`min-height: 44px`), placed next to their relevant trace/diff context. Every interactive control (`button`, `input`, `select`, nav tab, filter pill, close/delete/copy button) enforces a minimum **`44x44px`** clickable/touch target (`min-h-[44px] min-w-[44px]`).
2. **Hick's Law:** Limit primary choices per screen: `Overview` drives directly to `Runs` or the setup guide; `Runs` separates inspect (`Messages` default) from secondary raw JSON/redacted headers behind progressive-disclosure tabs; `Replay` defaults demo fixes sensibly while keeping custom API key overrides collapsed cleanly.
3. **Miller's Law:** Group filters (`Status` separated from `Source` by a hairline), timeline steps (capped summary rows), and modal fields into small labelled sections (`Target Model & Temperature`, `Messages`, `Temporary Key`; `Metadata`, `Assertions`, `CI Export`).
4. **Doherty Threshold:** Show structural skeleton loaders (`role="status" aria-busy="true"`) on initial `RunList`, `RunTimeline`, `StepInspector`, and `TestsView` fetches, plus immediate inline busy states (`Replaying...`, `Saving...`, `Checking...`) on mutations.
5. **Postel's Law:** Inputs trim surrounding whitespace, strip pasted quotes and accidental `Bearer ` prefixes on temporary API keys, handle messy numeric strings safely without `NaN` propagation, and normalize search/filter queries while API schemas (`zod`) validate and emit strict normalized JSON.
6. **Jakob's Law:** Standard top navigation bar (`aria-current="page"`), familiar keyboard shortcuts (`/` search focus, `j`/`k` step navigation, `r` replay, `t` theme toggle, `?` shortcut help, `Esc` dismiss modals), and standard Phosphor icon metaphors.
7. **Frequency of Use & Anticipation:** High-frequency workflows (`Turn into CI Test`, `Replay from Step`, `j`/`k`/`r`, filter toggles) remain one click or keystroke away. Rare or destructive actions (`Delete Run`, `Delete Test`, `Clear Samples`) require an explicit confirmation dialog (`ConfirmModal`) defaulting keyboard focus to safe `Cancel`.

---

## 5. Motion Rules

- Only `transform` and `opacity` move. 120 to 250ms for actions, up to 600ms for the landing page and the logo.
- The hero sheet lands once. The three step sheets stack while you scroll.
- The tab marker slides, buttons press in slightly, and dialogs and messages settle into place.
- Scroll motion uses CSS scroll timelines. Browsers without them show the final state.
- `prefers-reduced-motion: reduce` turns all motion off.
