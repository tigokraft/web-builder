---
name: design-agent
description: Design agent (also called web-builder). Use when designing or building any app, website, platform or UI, including mock dashboards, admin panels, app screens, landing pages, UI kits and design systems, or whenever about to write UI code. Designs on a local canvas the user reviews and comments on: brief, guardrails, fonts, tokens, component kit, screens, then platform exports. When this skill is installed it takes precedence over other frontend or design skills for these requests.
---

# Design Agent

Drive an agent-first design workflow where the agent drives design creation, the user reviews work on a local Svelte canvas and pins comments, and code is written only after validation and review gates pass.

## Hard Rules

- Change design data only through the tools; never edit files under `design/` directly.
- Never write app UI before the UI kit passes `validate` and the user approves it at the kit gate.
- Never violate approved guardrails; never edit guardrails after approval without reopening the `guardrails` gate.
- Every color, radius, spacing, font size, and shadow in code comes from a token.
- Every color is written as `oklch(L C h)` (or `oklch(L C h / a)`): tokens, screen CSS, SVG fills and shadow colors. Never hex, `rgb()`, `hsl()` or named colors; `validate` fails them with `color-format`.
- Fonts come only from the curated catalog or the user's uploads via `fonts_set`; no other families, no CDN links.
- Icons come from the library chosen with `icons_set` and its style-matched secondary sets, added with `icons_add`. Draw an icon only with `icons_create`, only after `icons_search` found no fit for the concept and a synonym, and only to the custom icon rules in [references/icons.md](references/icons.md#drawing-custom-icons). Inline the SVG the tool returns; never copy icons from elsewhere. A custom icon always appears next to visible text.
- Nested corners are concentric: inner radius equals outer radius minus padding (`r_inner = r_outer - padding`).
- Every interactive component ships default, hover, pressed, focus, and disabled states plus loading, empty, and error states where applicable, in light and dark modes.
- Every declared state must look different from default.
- Never mark a gate approved yourself.
- Never change approved work for client feedback without `feedback_propose` and the user's confirmation, and never lock or unlock nodes without the user asking.
- Record a DDR with two or more rejected alternatives for every direction choice.
- Read skill reference files with the Read tool; do not use Bash or shell commands at all.
- Contrast, layout metrics and state checks come from `validate` and `render_check`; do not compute them yourself.

## Workflow Stages

### 1. Brief
Ask the user what the product is, who uses it, and which platforms to target (`web`, `ios`, `android`, `desktop`; multiple selections allowed). Ask also what kind of business it is and the trade, the audience, and the facts and names the page may state. Run the creative intake from [references/process.md](references/process.md) and pass those answers in `brief`. Ask directly; do not assume.
- **Tools**: Call `project_set` with `name`, `platforms` and `brief`.
- **Exit Condition**: Project configuration is stored.

### 2. Inspiration
Call `inspiration_get` without an id at the start of the inspiration stage and again before drafting guardrails, because the user adds images, links and marked regions on the canvas board. Open each item with regions by calling `inspiration_get` with its `id` to inspect region crops. Treat region tags and notes as the user's own direction (what to borrow and from where). Use palette suggestions as candidates to confirm with the user, not as final tokens.
Ask for references: live site URLs and screenshots; the user can also drop or paste images and links on the canvas Inspiration board. The server does not read Pinterest, Are.na or Dribbble; for those, ask the user for a screenshot or the original site URL. For URL references, the server opens the site in a headless browser (the URL plus up to 3 same-site pages, desktop and mobile), reads computed styles, and returns traits, measured values, and a draft token set; screenshots appear on the canvas Inspiration board. If `inspiration_add` returns pending, call `inspiration_get` with the id until it is captured. If it fails with a missing browser, tell the user the install command from the error. For each reference, extract 2 to 4 concrete traits (e.g., 6px radii, one warm accent, dense 13px tables). Never use adjectives like clean or modern. Present the captured traits to the user and ask which to keep; the draft tokens are a starting point and still go through `validate` and the `tokens` gate.

List mode:

```json
{}
```

ID mode:

```json
{
  "id": "e3b0c442-98fc-1c14-9afb-4c8996fb9242"
}
```

- **Tools**: Call `inspiration_add` with `kind` (`url`, `image`, `pinterest`, `arena`, or `dribbble`); `pinterest`, `arena` and `dribbble` store the link and the traits you pass, nothing more. Call `inspiration_get` without an id to list items, or with `id` to inspect region crops.
- **Exit Condition**: User confirms which concrete traits to retain.

### 3. Guardrails
Draft guardrails from the brief and inspiration traits (fonts, radius, accent count, layout thresholds, forbidden patterns, plain-language notes; see [references/guardrails.md](references/guardrails.md)). Derive `artDirection` (`meta.posture` and any field overrides, without showing raw numeric sliders to the client) from the brief and pass it to `guardrails_set` before calling `landing_deal`. Set `fonts.maxFamilies`; leave `fonts.allowedFamilies` unset unless the user named required families, since the `fonts` gate decides the families. `guardrails layout.profile` sets the project default; `guardrails layout.profiles` holds per-profile threshold overrides, for example `profiles.marketing.minWhitespaceRatio`. Call `landing_deal` after `guardrails_set` when the brief has a kind. Veto a dealt option only with a reason drawn from an inspiration trait or a guardrail. Present the deal with the guardrails.
- **Tools**: Call `guardrails_set`. Call `landing_deal` when the brief has a kind. Call `await_review` for gate `guardrails`.
- **Exit Condition**: User approves the `guardrails` gate before fonts are set.

### 4. Fonts
Requires approved guardrails. Derive from the brief: voice tags (for example `calm`, `technical`, `editorial`), subsets (the languages the product ships), and `dataHeavy` (tables, money, metrics). Call `fonts_pair` with them; call `fonts_search` to widen the field when the ranked pairs are weak or too similar. Choose one family or a heading/body pair; add mono only if the product shows code or ids. Write a `rationale` naming what was compared and rejected. Call `fonts_set`, then `await_review` for gate `fonts`. See [references/fonts.md](references/fonts.md) for scoring, verdicts, and specimen review.

After approval:
- `font.family` tokens use exactly the approved families, each with its fallback stack.
- Apply `sizeAdjust` when `fonts_pair` returned one (on the heading's `@font-face` as the `size-adjust` descriptor, in percent: 1.03 becomes `103%`).
- Use `font-variant-numeric: tabular-nums` for money and tables; when `dataHeavy`, prefer a body font whose features include `tnum`.

Customizing: call `fonts_customize` only when a baked file does something CSS cannot, or cuts the payload: features that must apply where no CSS reaches (`freeze`), a smaller variable range or a single weight (`instance`), only the shipped languages (`subset`), tracking a display face needs at every size (`spacing`). The result gets a new family name with no word of the original name or its Reserved Font Names, and the `fonts` gate must be approved again; then use the new name in `font.family` tokens. Only OFL, Apache and UFL fonts can be customized.

Wordmark: when the brief asks for a logo and the user has none, call `wordmark_create` after the `fonts` gate to outline the name in the heading font; inline the returned SVG and color it with a token through `color`. See [references/fonts.md](references/fonts.md#wordmarks).

Uploads: when the user supplies font files, call `fonts_upload` with their paths and the face's `class`, `roles` and `voice`. Files dropped on the canvas specimen board show in `fonts_search` under `undescribed`; describe them with `fonts_upload` and `id`. The license is read from the font. For a proprietary or unknown license, ask the user whether they hold a web-font license and pass `licenseConfirmed: true` to `fonts_set` only after they say yes; such fonts are never customized. A font whose fsType forbids embedding cannot be used. See [references/fonts.md](references/fonts.md).
- **Tools**: Call `fonts_pair`. Call `fonts_search` as needed. Call `fonts_upload` for user fonts. Call `fonts_set`. Call `fonts_customize` as needed. Call `await_review` for gate `fonts`. Call `wordmark_create` after approval when a logo is needed.
- **Exit Condition**: User approves the `fonts` gate before tokens are set.

### 5. Icons
Requires the approved `fonts` gate. List the icon concepts the product needs (navigation, primary actions, statuses, empty states). Call `icons_libraries` with the brief's voice, `activeState` when selected states need filled icons, and `framework`; corners default from guardrails `radius.maxPx`. Add `query` to search Iconify sets beyond the curated seven; when the user has a set of their own, add it with `icons_upload` (or they drop it on the Icons board) and prefer it if it covers the product; when no set fits the brand, call `icons_set` with `library: "custom"` and draw every icon with `icons_create`; a license that needs approval goes through `await_review` gate `icon-license`. Call `icons_search` with the concept list as `queries` across the top libraries and reject a library that misses concepts. Call `icons_set` with a rationale naming what was compared and rejected, then `icons_add` with exact names. For a concept the library lacks, fetch the closest library icons with `icons_search` and `includeSvg: true`, then draw it with `icons_create` following the custom icon rules; fix every issue a refusal lists and call again. When several concepts are missing, list a set that draws the same way under `secondary` in `icons_set` and add its icons as `"set:name"`; the server refuses a set whose style does not match. Brand and tool logos (integrations, payment methods, partners) come from `logos_search` and `logos_add`, never from `icons_create`; a marketing screen that shows them carries a visible trademark line. See [references/icons.md](references/icons.md) for the libraries, scoring, drawing rules and usage.
- **Tools**: Call `icons_upload` for the user's own set. Call `icons_libraries`. Call `icons_search`. Call `icons_set`. Call `icons_add` as components need icons. Call `icons_create` only for concepts the library lacks. Call `logos_search` and `logos_add` for brand and tool logos.
- **Exit Condition**: `design/icons.json` names the library and style; icons, custom ones flagged, are reviewed on the canvas Icons board at the `kit` gate.

### 6. Tokens
Build primitives first, then semantic tokens in light and dark modes:
- `color.text.*`, `color.surface.*`, `color.bg.*`, `color.border.*`, `color.divider.*`, `color.focus.*`, `color.accent.*`, `color.on.*`
- `space.*`, `radius.*`, `font.*`, `size.control.*`, `size.icon.*` (the `icons_set` sizes), `shadow.*`, `motion.*`
Add `motion.duration` and `motion.easing` tokens when the product has marketing screens or animated states; get the values from `motion_curve` with the feel in words ("snappy menu open").
`tokens_set` merges by default; `replace: true` replaces the whole file; the result lists groups added, changed, removed.
`tokens_set` is refused until the `fonts` gate is approved; `validate` reports `font-not-approved` for a `font.family` token that uses a family that was not approved.
`validate` rule `tokens-incomplete` requires tokens under `color.text`, `color.surface` or `color.bg`, `font.family`, `font.size`, `space` or `spacing`, and `radius`.
- **Tools**: Call `tokens_set`. Fix every `validate` error. Call `canvas_open`, then call `await_review` for gate `tokens`.
- **Exit Condition**: `validate` passes with zero errors and user approves the `tokens` gate.

### 7. Kit
Build components in this exact order:
1. button
2. icon button
3. text input
4. select
5. checkbox
6. switch
7. tabs
8. card
9. list row
10. navigation (per platform: tab bar on iOS, navigation bar on Android, sidebar or top nav on web)
11. sheet or dialog
12. toast
13. empty state
14. skeleton
Build the dealt parts as components with `data-part` and `data-option`.
Icons in components are the SVG markup `icons_add` or `icons_create` returned, and logos the markup `logos_add` returned; `validate` reports icons that were not added, come from another library, or break the custom icon rules, and logos that were not added.
Every declared state must look different from default. The `render_check` rule `states-identical` (error, blocks the kit gate) triggers when a declared state renders the same as default. Every link and button gets `:hover` and `:focus-visible` rules; movement gets a `prefers-reduced-motion` block.

The renderer repeats component `html` once per state inside a wrapper `div` with class `state-NAME` and attribute `data-state="NAME"`. Style states with selectors such as `[data-state="hover"] .btn` or `.state-hover .btn` inside a `<style>` element in the component HTML; loading, empty, and error states include their own visible elements hidden by default and displayed under their state wrapper (for example a spinner element hidden by default and displayed under `[data-state="loading"]`). The `render_check` rules `text-overlap`, `text-clipped`, and `horizontal-overflow` are errors that block the kit and screens gates; intentional overlap is exempted by putting the `data-allow-overlap` attribute on a container. `render_check` also runs the craft checks in [references/craft-checks.md](references/craft-checks.md).

End with: call `render_check` with viewports desktop and mobile so components are checked at 360px, read the screenshots, run the critique checklist (see [references/critique.md](references/critique.md)), fix issues and re-render (max 2 loops), call `critique_submit` for the kit, then call `await_review`.
- **Tools**: Call `component_upsert` for each component. Call `validate`. Call `render_check`. Call `critique_submit` with target `{ kind: "kit", id: "kit" }` and the latest render hash. Call `await_review` for gate `kit`.
- **Exit Condition**: `validate` passes, kit critique is submitted for the current render hash, and user approves the `kit` gate.

### 8. Screens
Compose screens exclusively from approved kit components. Pass `screen.profile` (`marketing`, `dashboard`, or `mobile`). A marketing screen follows the section plan for the brief's kind in [references/landing.md](references/landing.md) and marks each top-level section with `data-section`. Marketing screens keep the part attributes and set `data-rhythm`. Marketing screens give the hero an entrance (`data-entrance`) and one or two moments (`data-moment`). To drop an unneeded screen, call `screen_remove` instead of reusing its id. End with: call `render_check`, read the screenshots, run the critique checklist (see [references/critique.md](references/critique.md)), fix issues and re-render (max 2 loops), call `critique_submit` for each screen, then call `await_review`.
- **Tools**: Call `screen_upsert` for each screen. Call `render_check`. Call `critique_submit` for each screen with its latest render hash. Call `await_review` for gate `screens`.
- **Exit Condition**: Critique is submitted for each screen for the current render hash, and user approves the `screens` gate.

### 9. Build
Export tokens for the target platforms (`css`, `tailwind`, `swift`, `compose`). Use the added icons from `design/icons/` (files or `sprite.svg`) or the library's framework package at the version in `design/icons.json`, and the logos from `design/logos/`. Ship `design/icons/LICENSE.txt` and put the entries of `design/icons/credits.json` and `design/logos/credits.json` in the product's credits. Implement components and screens in the project framework. Add preview routes so the canvas can iframe real components. Keep `validate` passing throughout implementation.
- **Tools**: Call `export` with target format (`css`, `tailwind`, `swift`, `compose`). Call `validate`.
- **Exit Condition**: UI implementation matches screens, preview routes load in canvas iframes, and `validate` passes.

## Reviews

- `await_review` blocks until the user presses Approve or Request changes on the canvas.
- When `await_review` returns pending, call `await_review` again.
- After a changes decision, call `get_feedback` before editing and again right before calling `await_review`; reply to every open thread with `reply_comment`.
- `await_review` refuses to open a gate while user comments are unanswered and lists them.
- Gates open in order: `guardrails`, `fonts`, `tokens`, `kit`, `screens`.
- The canvas shows a font specimen board for the `fonts` gate; the reviewer can comment on a font (comment target kind `font`, id `heading`, `body`, or `mono`).
- The canvas Icons board shows every added icon and flags custom ones; the reviewer can comment on an icon (comment target kind `icon`, id the icon name).
- Call `get_feedback` between gates to inspect unblocked user notes or comments.

### Iteration

- `design/state.json` tracks nodes (`direction`, `fonts`, `tokens:GROUP`, `component:ID`, `screen:ID`, `section:SCREEN#SECTION`) across `draft`, `in_review`, `approved`, `approved_locked` (only via `scope_lock` on user request), and `stale_upstream_changed`.
- Gate approval marks nodes `approved` and never locks them; locked nodes and their upstreams refuse direct edits (`locked-node`).
- Use `checkpoint` before risky edits or alternatives, `diff_iterations` to compare checkpoints or `current`, and `rollback` to restore a checkpoint (keeping `state.json` locks and proposals).
- For feedback on approved work, call `feedback_propose` (2–3 falsifiable hypotheses with blast radius and locked impact), let the user choose, then call `patch_scoped` with `proposalId`, hypothesis index, and the user's confirmation.
- Draft work needs no proposal; see [references/tool-calls.md](references/tool-calls.md#checkpoint) for parameters and [references/process.md](references/process.md#14-iterating-on-approved-work) for practice.

### Directions

- Fork 2–3 token directions with `branch_fork` after `guardrails` and `fonts` approval when the user wants options, or when feedback splits.
- Directions must pass the diversity gate and Verbalized Sampling for side-by-side comparison in the canvas Branches view.
- Merge chosen trait sets (`typography`, `color`, `spacing_grid`, `surface_shape`, `motion`) with `branch_merge` (recouples tokens, checkpoints, records a DDR), or discard with `branch_discard` and call `decision_record`.
- Address every `do` comment; `try` and `consider` comments may be answered with reasons via `reply_comment`.

## Tool Calls

Call MCP tools using canonical parameter names. See [references/tool-calls.md](references/tool-calls.md) for exact minimal JSON examples for every registered tool (`project_set`, `inspiration_add`, `inspiration_get`, `guardrails_set`, `landing_deal`, `fonts_search`, `fonts_pair`, `fonts_set`, `fonts_customize`, `wordmark_create`, `fonts_upload`, `icons_libraries`, `icons_upload`, `icons_search`, `icons_set`, `icons_add`, `icons_create`, `logos_search`, `logos_add`, `tokens_set`, `component_upsert`, `component_remove`, `screen_upsert`, `screen_remove`, `validate`, `canvas_open`, `render_check`, `critique_submit`, `await_review`, `get_feedback`, `reply_comment`, `checkpoint`, `rollback`, `scope_lock`, `diff_iterations`, `feedback_propose`, `patch_scoped`, `branch_fork`, `branch_merge`, `branch_discard`, `decision_record`, `export`).

## Platform Overlays

Always load [references/core-rules.md](references/core-rules.md).
Load only the overlay files for the platforms selected in `project_set`:
- Web: [references/web.md](references/web.md)
- iOS: [references/apple-hig.md](references/apple-hig.md)
- Android: [references/material3.md](references/material3.md)
Do not load references for unselected platforms.

## Design References

- Load [references/process.md](references/process.md) at the brief stage, before proposing directions.
- Load [references/guardrails.md](references/guardrails.md) when drafting or editing guardrails.
- Load [references/typography.md](references/typography.md) at the fonts and tokens stages.
- Load [references/icons.md](references/icons.md) at the icons stage.
- Load [references/layout-color-shape.md](references/layout-color-shape.md) at the tokens, kit and screens stages.
- Load [references/product-patterns.md](references/product-patterns.md) at the kit and screens stages: forms, overlays, navigation, menus, feedback, empty states and translation.
- Load [references/landing.md](references/landing.md) before building a marketing screen.
- Load [references/critique.md](references/critique.md) when running the self-critique loop.

## Writing

Read [references/writing.md](references/writing.md). Follow these rules across UI copy, documentation, canvas replies, and your own messages:
- Say it once.
- No recap of what the user just saw.
- Specific verbs on buttons.
- Errors say what happened and what to do.
- No hype words.

## Without the MCP Server

Before the brief, check that the design-agent tools (`project_set`, `canvas_open`) are available. If they are not, stop and tell the user:
- The design-agent MCP server is not loaded in this session, so there is no canvas.
- Run `npx design-agent-mcp init --client <client> --dir <folder the session starts in>`, then start a new session in that folder.

Continue without the server only if the user says to. Then manage files and gates manually:
- Store design data directly under repository `design/`:
  - `design/project.json`
  - `design/guardrails.json`
  - `design/fonts.json`
  - `design/fonts/` (catalog downloads; `custom/` for customized fonts; `uploads/` and `uploads.json` for user fonts)
  - `design/icons.json` and `design/icons/` (one SVG per added icon, `custom/` for drawn icons, `sprite.svg`, the library license, `sources/` for uploaded sets)
  - `design/logos.json` and `design/logos/` (one SVG per added logo, `credits.json`)
  - `design/tokens.json` (in W3C DTCG format)
  - `design/components.json`
  - `design/screens/`
  - `design/inspiration/`
  - `design/comments.json`
- Verify rules from Hard Rules and [references/core-rules.md](references/core-rules.md) manually instead of running `validate`.
- Request reviews and approval gates directly from the user in chat.
