# Replaylab AI Design System (`DESIGN.md`)

**Positioning:** Turn a failed agent run into a CI test.

**Package / Brand Note:** Checked npm and GitHub for `replaylab`. On npm it returned 404, while on GitHub the `ReplayLab` account and multiple `*/replaylab` repositories are already taken. Therefore the project uses **`replaylab-ai`** across packages, CLI (`replaylab-ai`), and repository naming, and **`Replaylab`** in UI copy.

---

## 1. Design Direction & Skill Synthesis

- **Research (`ui-ux-pro-max`):** Dense App Shell (`density 8/10`) optimized for scan speed, tabular numbers, clear keyboard hierarchy, and light/dark accessibility contrast (`>= 4.5:1`).
- **Direction (`frontend-design`):** Disciplined monochrome engineering workbench inspired by the structural hierarchy of Linear, Sentry, Raycast, and Stripe Docs (no copied layouts or branding). Run timeline, diff comparison, and "Turn failed run into CI test" control lead every screen.
- **Overview (`design-taste-frontend`, overview surface):** Direct hero headline ("Turn a failed agent run into a CI test."), immediate action buttons (`Open Debugger`, `Load Sample Failures`), setup commands, and factual competitor matrix (zero 3-card grids, zero pricing tiers, zero fake testimonials, zero gradient bloat).
- **Polish & Audits (`impeccable`, `hallmark`, `unslop`, `web-design-guidelines`, `ponytail`):** Full keyboard navigation (`j`, `k`, `r`, `t`, `/`, `Esc`), `focus-visible` outlines, skeleton loaders during async fetches, `tabular-nums` alignment, minimum `44x44px` interactive hit targets, destructive confirmations, Postel input normalization, and responsive collapse below `1024px`.

---

## 2. Surfaces & Color Tokens

Two neutral themes with **no pure `#FFFFFF`**, **no pitch `#000000`**, **no purple hues**, and **one restrained steel-blue accent**.

### Off-White Theme (Light)
- Canvas: `#F6F5F1`
- Panel / Sidebar: `#EFECE6`
- Elevated Surface / Code Box: `#FAF9F5`
- Hover Row Fill: `#E8E4DC`
- Hairline Border: `#DDD8CE`
- Strong Border: `#C5BFB2`
- Primary Ink: `#18191D`
- Secondary Ink: `#5A5D66`
- Accent (Restrained Steel Blue): `#275799` (hover `#1F477E`, subtle fill `#E6EEF8`)

### Charcoal Theme (Dark)
- Canvas: `#141518`
- Panel / Sidebar: `#1A1C21`
- Elevated Surface / Code Box: `#21242A`
- Hover Row Fill: `#272B33`
- Hairline Border: `#2D3038`
- Strong Border: `#3E424D`
- Primary Ink: `#ECECE8`
- Secondary Ink: `#9699A2`
- Accent (Restrained Steel Blue): `#5C8EE0` (hover `#73A0EB`, subtle fill `#1D2738`)

### Muted Status Indicators (Text & Full `1px` Borders Only, No Left Stripes)
- Completed / Pass: `#237451` (light) / `#5BA886` (dark)
- Failed / Error: `#B2413B` (light) / `#D46D67` (dark)
- Sample / Simulated Notice: `#8F6118` (light) / `#C99A4E` (dark)

---

## 3. Typography & Geometry

- **Sans:** `'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif` (minimum `11px` functional labels, sentence case)
- **Mono:** `'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace` (`font-variant-numeric: tabular-nums` on durations, token counts, step indices, HTTP status codes)
- **Corner Radius Scale:** Strictly sharp `2px` to `4px` (`2px` badges/bars/indicators, `3px` buttons/inputs/rows, `4px` panels/modals). Zero pill buttons or soft rounded cards.
- **Borders & Elevation:** `1px` solid hairline borders only. Zero drop shadows, zero translucent blur (`liquid glass`), zero gradients.
- **Icons:** `@phosphor-icons/react` (`14px` to `16px` crisp stroke icons). Zero Lucide icons and zero emojis.

---

## 4. UX Laws Applied

1. **Fitts's Law & Hit Targets:** Primary actions (`Turn into CI Test`, `Run Replay`, `Open Traces Debugger`, `Save CI Regression Test`) are prominent (`min-height: 44px`), placed next to their relevant trace/diff context. Every interactive control (`button`, `input`, `select`, nav tab, filter pill, close/delete/copy button) enforces a minimum **`44x44px`** clickable/touch target (`min-h-[44px] min-w-[44px]`).
2. **Hick's Law:** Limit primary choices per screen: `Overview` drives directly to `Traces` or `Load Sample Failures`; `Traces` separates inspect (`Trace View` default) from secondary raw JSON/redacted headers behind progressive-disclosure tabs; `Replay` defaults demo fixes sensibly while keeping custom API key overrides collapsed cleanly.
3. **Miller's Law:** Group filters (`Status` separated from `Source` by a hairline), timeline steps (capped summary rows), and modal fields into small labelled sections (`Target Model & Temperature`, `Messages`, `Temporary Key`; `Metadata`, `Assertions`, `CI Export`).
4. **Doherty Threshold:** Show structural skeleton loaders (`role="status" aria-busy="true"`) on initial `RunList`, `RunTimeline`, `StepInspector`, and `TestsView` fetches, plus immediate inline busy states (`Replaying...`, `Saving...`, `Checking...`) on mutations.
5. **Postel's Law:** Inputs trim surrounding whitespace, strip pasted quotes and accidental `Bearer ` prefixes on temporary API keys, handle messy numeric strings safely without `NaN` propagation, and normalize search/filter queries while API schemas (`zod`) validate and emit strict normalized JSON.
6. **Jakob's Law:** Standard top navigation bar (`aria-current="page"`), familiar keyboard shortcuts (`/` search focus, `j`/`k` step navigation, `r` replay, `t` theme toggle, `?` shortcut help, `Esc` dismiss modals), and standard Phosphor icon metaphors.
7. **Frequency of Use & Anticipation:** High-frequency workflows (`Turn into CI Test`, `Replay from Step`, `j`/`k`/`r`, filter toggles) remain one click or keystroke away. Rare or destructive actions (`Delete Run`, `Delete Test`, `Clear Samples`) require an explicit confirmation dialog (`ConfirmModal`) defaulting keyboard focus to safe `Cancel`.

---

## 5. Restrained Motion Rules (`120-200ms` Ease-In-Out)

Motion follows `NEVER USE` constraints strictly (zero hover animations, zero bouncy springs, zero animated arrows, zero `transition: all`):

- **Hover & Focus:** Instant background, border, and ink switches on hover and `:focus-visible` (`2px solid var(--rl-accent)`).
- **Pose-to-Pose Key States:** Every view defines explicit `empty`, `loading` (static skeleton), `error`, and `success` states before transitions.
- **Staging the Focus (`rl-panel-enter`):** Modal dialogs (`ReplayModal`, `SaveTestModal`, `ConfirmModal`) and main views enter via a `160ms` `cubic-bezier(0.4, 0, 0.2, 1)` (`ease-in-out`) opacity + `4px` settle animation (`<= 200ms`), drawing attention cleanly to newly opened panels.
- **Secondary Follow-Through (`rl-toast-enter`):** Transient status toasts enter smoothly over `150ms` `ease-in-out`.
- **Reduced Motion Fallback:** `@media (prefers-reduced-motion: reduce)` disables all keyframe animations (`animation: none !important; transition-duration: 0.01ms !important;`).
