# Replaylab AI Design System (`DESIGN.md`)

**Positioning:** Turn a failed agent run into a CI test.

**Package / Brand Note:** Checked npm and GitHub for `replaylab`. On npm it returned 404, while on GitHub the `ReplayLab` account and multiple `*/replaylab` repositories are already taken. Therefore the project uses **`replaylab-ai`** across packages, CLI (`replaylab-ai`), and repository naming, and **`Replaylab`** in UI copy.

---

## 1. Design Direction & Skill Synthesis

- **Research (`ui-ux-pro-max`):** Dense App Shell (`density 8/10`) optimized for scan speed, tabular numbers, clear keyboard hierarchy, and light/dark accessibility contrast (`>= 4.5:1`).
- **Direction (`frontend-design`):** Disciplined monochrome engineering workbench inspired by the structural hierarchy of Linear, Sentry, Raycast, and Stripe Docs (no copied layouts or branding). Run timeline, diff comparison, and "Turn failed run into CI test" control lead every screen.
- **Overview (`design-taste-frontend`, overview surface):** Direct hero headline ("Turn a failed agent run into a CI test."), immediate action buttons (`Open Debugger`, `Load Sample Failures`), setup commands, and factual competitor matrix (zero 3-card grids, zero pricing tiers, zero fake testimonials, zero gradient bloat).
- **Polish & Review (`impeccable` & `web-design-guidelines`):** Full keyboard navigation (`j`, `k`, `r`, `t`, `/`), `focus-visible` outlines, skeleton loaders during async fetches, `tabular-nums` alignment, and responsive single-column collapse below `1024px`.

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

- **Sans:** `'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif`
- **Mono:** `'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace` (`font-variant-numeric: tabular-nums` on durations, token counts, step indices, HTTP status codes)
- **Corner Radius Scale:** Strictly sharp `2px` to `4px` (`2px` badges/bars/indicators, `3px` buttons/inputs/rows, `4px` panels/modals). Zero pill buttons or soft rounded cards.
- **Borders & Elevation:** `1px` solid hairline borders only. Zero drop shadows, zero translucent blur (`liquid glass`), zero gradients.
- **Icons:** `@phosphor-icons/react` (`14px`–`16px` crisp stroke icons). Zero Lucide icons and zero emojis.
- **Motion:** Instant color changes on hover; crisp `:focus-visible` `2px` accent outline. Zero bounce, lift, scale, or hover animations.

---

## 4. Application Navigation & Information Architecture

1. **Top Bar:** Brand (`Replaylab`), view tabs (`Overview`, `Traces`, `CI Tests`, `Terms & Privacy`), copyable `baseURL` (`http://127.0.0.1:4100/v1`), sample data toggle (`Load Sample Failures` / `Clear Samples`), keyboard shortcut reference (`?`), and `Off-White / Charcoal` theme toggle (`t`).
2. **Overview Page:** Immediate positioning headline `"Turn a failed agent run into a CI test."`, primary actions, copy-ready SDK integration, documented architecture flow, and an honest feature table comparing `Replaylab AI`, `ReplayOS`, `agentrr`, `Langfuse`, and `promptfoo`.
3. **Traces Workspace:** Two-pane split (`Runs` sidebar + `Timeline & Step Inspector`). Highlights failed runs with an obvious primary **`Turn into CI Test`** button alongside **`Replay from Step N`**.
4. **Replay & Side-by-Side Diff Dialog:** Edit target model, temperature, and messages up to step `k`. Displays explicit recorded tool injection confirmation (`real tools are never called during replay`). Side-by-side and line diff compare original vs replayed output with direct **`Save Fixed Run as CI Test`**.
5. **CI Tests View:** Lists tests saved in SQLite and `.replaylab/tests/*.replaylab-test.json` (plus legacy `.rewind/tests/` specs), displays assertions, runs offline baseline checks or live LLM checks, and shows CLI / GitHub Actions commands.
6. **Terms & Privacy Views:** Draft open-source Terms of Use and truthful local-first Privacy notice detailing exact SQLite storage, pre-write secret redaction, and when outbound LLM traffic happens.
