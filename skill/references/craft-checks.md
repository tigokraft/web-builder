# Craft Checks

`render_check` runs these checks on every component and screen render (using cap-height and x-height ratios from approved font files, plus a per-screen `screens.<ID>` pass across desktop and mobile for `spa-inset-scaling`); errors block gates and warnings do not.

## Spacing

- `spa-nested-padding` (SPA-01): Nested surface min padding `> 1.0x` parent min padding (`error`) or `> 0.75x` (`warning`) — step child padding down to `<= 0.75x` parent or drop the inner surface.
- `spa-nested-gap` (SPA-01): Nested surface gap `> 1.0x` parent gap (`error`) — reduce child gap below parent gap or raise parent gap.
- `spa-card-depth` (SPA-01): Card nested inside `>= 2` card ancestors (`error`) or `1` card ancestor except `pre`/`code`/`iframe`/`figure` (`warning`) — flatten intermediate containers or use whitespace/1px dividers.
- `spa-containment` (SPA-02): Surface `minPadding / childSpacing < 0.85` (`error`) or `< 1.0` (`warning`) — raise padding to `>= gap` or tighten gap.
- `spa-grouping` (SPA-02): Non-surface container `interGap / medianIntraGap < 1.5` (`error`) or `< 2.0` (`warning`) — raise outer gap to `>= 2x` intra-group gap.
- `spa-off-grid` (SPA-02): Padding or gap `> 0.25px` off a `2px` multiple (`warning`) — snap padding and gap values to `2px` multiples.
- `spa-inset-scaling` (SPA-07): Across viewports on `screens.<ID>`, narrowest text inset `< 12px`, shrinking inset, or shrinking median card padding (`error`); equal card padding between narrowest and widest (`warning`) — keep inset `>= 12px`, never shrink inset, and scale card padding up (`1.25x–2x`) at wider viewports.

## Controls and corners

- `spa-control-padding` (SPA-03): Single-line non-pill control optical padding ratio (`px / (py + dv)` from cap-height leading) `< 1.0` or CSS `px / py < 1.35` without `text-box-trim` (`error`), or optical ratio `> 1.85` (`warning`) — target optical ratio `1.15–1.65` (or add `text-box: trim-both cap alphabetic`).
- `spa-pill-padding` (SPA-04): Single-line pill control text-side horizontal padding `< 0.38 * height` (`error`) or `< 0.45 * height` (`warning`) — set text-side `padding-inline` to `>= 0.45 * height`.
- `spa-pill-multiline` (SPA-04): Pill radius (`minRadius >= height / 2 - 1`) on `> 1` line or `height > 56px` (`error`) — keep pill text to 1 line at `<= 56px` height or use `8px–16px` radius.
- `spa-icon-padding` (SPA-05): Control with icon has `pIcon > pText + 0.5px` or `iconGap > pIcon + 0.5px` (`error`), or equal `pIcon`/`pText` (`>= 16px`) with `>= 12%` icon inset (`warning`) — keep `iconGap <= pIcon <= pText` and trim icon-side padding by `2–4px` when `pText >= 16px`.
- `spa-concentric-radius` (SPA-06): Nested non-pill corner (`0–24px` inset, `rOuter > gap`) differs from `rOuter - gap` by `> 2px` (`error`) — set inner `border-radius` to `max(0, rOuter - gap)`.
- `spa-corner-clip` (SPA-06): Sharp surface or media (`rInner < 0.5px`) inside a non-clipping rounded ancestor (`rOuter > 0`) with inset `< 0.293 * rOuter` (`error`) or `< 0.45 * rOuter` (`warning`) — raise ancestor padding to `>= 0.45 * rOuter` or set `overflow: hidden`.

## Typography

- `typ-scale-step` (TYP-01): Adjacent font sizes with the same `font-weight` and `text-transform` have ratio `< 1.125` (`error`) or `< 1.25` (`warning`) — use `>= 1.25x` steps or separate with weight or `text-transform`.
- `typ-body-min` (TYP-01): Dominant body `font-size < 12px` (`error`) — raise body `font-size` to `>= 12px` (`14px–16px` recommended).
- `typ-hero-ratio` (TYP-01): Screen `largestSize / bodySize < 1.5` (`warning`) — raise hero display size to `>= 1.5x` body size.
- `typ-tracking` (TYP-02): Display (`>= 36px`) `letter-spacing > 0.001em` or body (`14–18px`, `> 40` chars, `none`) `> 0.05em` (`error`); `uppercase` `< 0.04em` (`warning`) — keep display `<= 0em`, body `-0.02em` to `0.03em`, uppercase `0.05em–0.10em`.
- `typ-leading` (TYP-02): Multi-line body (`14–18px`) `line-height` ratio `< 1.3` or `> 1.85` (`error`); display (`>= 36px`) `> 1.25` (`warning`) — set body `1.4–1.6` and display `0.98–1.18`.
- `typ-caps-body` (TYP-02): `text-transform: uppercase` on `> 120` chars (`error`) — set `text-transform: none`.
- `typ-justify` (TYP-02): `text-align: justify` on `> 120` chars (`error`) — use `text-align: start` or `left`.
- `typ-centered-long`: `text-align: center` on text `<= 20px` running `> 3` lines or `> 200` chars (`warning`) — set `text-align: start`; keep centering for headings, short subheads and single-line CTAs.
- `typ-tabular-nums` (TYP-02): Numeric data in a non-monospace font without `tabular-nums` (`error`) — add `font-variant-numeric: tabular-nums`.
- `typ-families` (TYP-03): More than `2` non-monospace `font-family` values (`error`) — consolidate to `<= 2` non-monospace families.
- `typ-xheight-pair` (TYP-03): Top two non-monospace families differ in x-height ratio by `> 0.08` (`warning`) — add `font-size-adjust` or pair closer x-heights.
- `typ-optical-sizing` (TYP-03): Variable font with `opsz` axis set to `font-optical-sizing: none` (`warning`) — set `font-optical-sizing: auto`.
- `typ-high-contrast-body` (TYP-03): High-contrast typeface on `> 40` chars at `< 18px` (`error`) — use a low- or medium-contrast face below `18px`.
- `spa-divider-inset` (SPA-08): Inset divider in a homogeneous list misses `textStartX` by `3–12px` (`error`) — align `margin-inline-start` with text start or use `margin-inline: 0`.

## Surface and shape

- `srf-depth-stack` (SRF-01): Resting surface stacks fill step (`|ΔL| >= 0.03`) + border (`>= 1px`) + shadow (`blur >= 4px`) (`error`), or border + shadow on a light background (`L > 0.5`) (`warning`) — keep one depth cue per surface. Every comma-separated `box-shadow` layer is read and the largest-blur layer counts as the shadow, so layered shadows form one cue. A 1px hairline border (alpha `<= 0.2`, or within `0.08 L` of the fill) only defines the edge and is not a cue; a ring layer (`0 0 0 1px`, alpha `> 0.2`) counts as a border.
- `srf-shadow-single` (SRF-01): Resting surface on a light background (`L > 0.25`) casts exactly one shadow layer with `blur >= 12px` (`warning`). Build elevation from 2–4 layers growing in offset and blur, each alpha `<= 0.18`, e.g. `0 1px 2px oklch(0.2 0.02 260 / 0.06), 0 4px 8px oklch(0.2 0.02 260 / 0.06), 0 12px 24px oklch(0.2 0.02 260 / 0.08)`. Dark surfaces skip it: elevation there is a lighter fill.
- `srf-z-index` (SRF-01): `|z-index| > 100` or `z-index > 10` not divisible by `10` (`warning`) — use a semantic layer token or `10`-step scale `<= 100`.
- `srf-clipped-overlay` (SRF-01): Overlay clipped by an `overflow: hidden`/`clip` ancestor (`error`) — move outside the clipping ancestor or use a portal.
- `srf-checkbox-radius` (SRF-02): Checkbox `minRadius >= 0.45 * minSide` (`error`) or `> 0.30 * minSide` (`warning`) — keep checkbox `border-radius <= 0.30 * minSide`.
- `srf-card-pill` (SRF-02): Non-square surface (`height > 80px`, `|w - h| > 4px`) with `minRadius >= height / 2` (`error`) — use a card radius (`<= 32px` and `<= 0.25 * minSide`).
- `srf-card-radius` (SRF-02): Surface (`minSide >= 80px`) with `maxRadius > 32px` or `> 0.25 * minSide` (`warning`) — cap radius at `min(32px, 0.25 * minSide)`.
- `srf-radius-mix` (SRF-02): Sibling controls mix pill and rectangular radii or differ by `> 0.5px` (`warning`) — standardize `border-radius` across siblings.
- `srf-floating-rows` (SRF-02): `>= 4` consecutive same-width (`<= 4px` diff) sibling surfaces with borders or shadows (`warning`) — group into one panel with `border-bottom` dividers.

## Color area

Checked on screens in `render_check` by sampling the first viewport (vivid pixels: OKLCH `C >= 0.12`; neutral pixels: `C < 0.03`):

- `color-vivid-area` (COL-03): Vivid pixels `> 15%` (`error`) or `> 10%` (`warning`), or neutral pixels `< 60%` (`warning`) — when `guardrails.color.maxVividAreaPct` is set, it replaces those defaults and flags vivid pixels `> maxVividAreaPct%` (`error`).
- `color-colorfulness` (COL-03): Hasler-Susstrunk colorfulness `M > 82` (or `> guardrails.color.maxColorfulness` when set) (`error`) — reduce saturated backgrounds, accent fills, or vivid imagery.

## Composition

`render_check` measures visible non-chrome elements (up to `2000`, with APCA `|Lc|`, OKLCH chroma, `fontScale`, and sparsity), filled primary CTAs (`a`, `button`, `[role="button"]` with background `alpha >= 0.9`, `chroma >= 0.06`, distinct from parent), visible CSS borders (`>= 0.5px`), and blocks/sections (direct children of top-level `[data-section]` elements, or `main`/root children taller than `40px` as fallback). Deterministic defects are `error`s; heuristic ratios are `warning`s unless art direction sets the bound or posture enforces them. Any block with a non-empty `data-art-exception` attribute (on itself or an ancestor) is exempt from `cmp-orphan-edge` and excluded from `cmp-grid-snap`.

- `cmp-balance`: Screens only (`>= 3` fold-0 elements). VME 3x3 optical balance score outside `spatial.vmeBalanceRange` (`< lo` `error` when `vmeBalanceRange` is set explicitly in `art-direction.json`, `warning` for preset bounds and `> hi`), or `< 0.45` for asymmetric `balanceStrategy` / `< 0.72` otherwise (`warning`) — rebalance weight toward the optical center or onto an asymmetric axis when `> hi`.
- `cmp-orphan-edge`: Non-exempt block left edge `3–12px` off a major vertical rail (`>= 3` blocks within `2px`) (`error`) — align `x` to the neighboring rail or add `data-art-exception`.
- `cmp-rails`: `>= 6` blocks with vertical rail ratio `> 0.65`, or `CM = (vertical + horizontal) / (2 * blocks) > 0.5` in `classical_swiss` (`warning`) — consolidate block edges onto shared modular grid rails.
- `cmp-grid-snap`: `>= 6` non-exempt blocks with `< 0.85` share on shared vertical rails (`>= 2` blocks within `2px`) (`warning`) — snap off-rail blocks to column rails or mark intentional breaks with `data-art-exception`.
- `cmp-primary-cta`: Viewport fold primary CTA count `> pacing.maxPrimaryCtasPerViewport` (default `1`) (`error`) — keep at most the limit per fold and demote secondary actions.
- `cmp-chunks`: Viewport fold block count `> 5` (`warning`) — group related blocks into fewer top-level chunks or distribute across folds.
- `cmp-focal`: Screens only (`>= 4` fold-0 elements). Fold-0 focal dominance `max / median < 2.2` (marketing/hero) or `< 1.6` (other) (`warning`) — amplify size, APCA contrast, or chroma on the primary focal element.
- `cmp-double-border`: Parallel borders on distinct containers with `>= 50%` shorter-edge overlap and `1–3px` gap (`error`) or `4px` gap (`warning`) — collapse touching borders into one hairline or separate by `>= 8px`.
- `cmp-coverage`: Fold-0 element coverage outside `spatial.figureGround` band (`ground_dominant_open` `0.2–0.45`, `balanced_50_50` `0.3–0.65`, `figure_dominant_dense` `0.45–0.75`) (`warning`) — adjust focal footprint or negative space to fit the band.
- `cmp-density-cv`: Screens only (`>= 3` sections). Section `inkCoverage` CV `> 0.35` for `compact_utility`/`dashboard` (`warning`), or `< minCv` (`error` when `pacing.densityAlternationMinCv` is set explicitly in `art-direction.json`, `warning` for preset bounds, `0.2` for `spacious_editorial`, or `0.15` default) — keep dashboard density uniform, or alternate dense and open sections elsewhere.

## Motion physics

Checked on parsed CSS transitions, animations, and `@keyframes` (excluding `prefers-reduced-motion` blocks; capped at `5` issues per rule):

- `mot-effects-overshoot`: Effect property (`opacity`, `color`, `background-color`, `border-*-color`, `fill`, `stroke`, `box-shadow`, `filter`) using an overshooting curve (`cubic-bezier` `y1`/`y2` outside `[0, 1]` or `linear()` stop outside `[0, 1]`) (`error`) — use a non-overshooting curve (`y1, y2` in `[0, 1]` or `zeta >= 1`).
- `mot-layout-property`: Transition, animation, or `@keyframes` animating layout properties (`width`, `height`, `min-*`, `max-*`, `margin*`, `padding*`, `top`, `right`, `bottom`, `left`, `inset*`) (`error`) — animate compositor-only properties (`transform`, `opacity`).
- `mot-transition-all`: Transition declaring `all` (`warning`) — list explicit compositor properties such as `opacity` or `transform`.
- `mot-duration`: Duration `> 1000ms` (`error`), or interactive selector (`:hover`, `:focus-visible`, `:focus`, `:active`, `button`, `input`, `select`, `textarea`, `[role="button"]`, `[href]`, `a`) `> 500ms` (`error`) or `> 400ms` (`warning`) — keep general motion `<= 1000ms` and interactive motion `<= 400ms`.
- `mot-exit-ratio`: Paired enter/exit selectors (`data-state="open"`/`"closed"`, `enter`/`exit`, `entering`/`leaving`) with `exit / enter` ratio outside `motion.exitToEnterRatio` (default `0.5–0.75`) (`warning`) — set exit duration to `0.5–0.75x` enter duration.
- `mot-stagger`: `:nth-child(N)` group with step delay outside `20–50ms` or `lastDelay + duration > 500ms` (`warning`) — keep per-item stagger at `20–50ms` and cumulative duration `<= 500ms`.
- `mot-expressive-leak`: Overshooting spatial easing (`transform`, `translate`, `scale`, `rotate`) in `dashboard` profile or `utilitarian_dense`/`classical_swiss` posture (`warning`), or overshooting spatial animations `> motion.expressiveMomentsMax` (`warning`) — use a non-overshooting curve or stay within `expressiveMomentsMax`.

Spring easings compile from unit-mass (`m = 1`) harmonic parameters: `k = (2 * pi / T)^2` and `zeta = 1 - bounce` (where `T` is `duration` in seconds `> 0` and `-1 <= bounce < 1`; or pass `stiffness > 0` and `zeta > 0`). Author them under `motion.easing.*` in `tokens.json`; `tokensToCss` compiles each token via `springToLinear` (Ramer-Douglas-Peucker simplification up to `40` points at `0.002` tolerance) into a CSS `linear()` custom property:

```json
{
  "motion": {
    "easing": {
      "snappy": {
        "$type": "spring",
        "$value": { "type": "spring", "duration": 0.35, "bounce": 0.15 }
      }
    }
  }
}
```

Compiled CSS output shape: `--motion-easing-snappy: linear(0, 0.0412 4.52%, ..., 1);`.

### Rendered motion

`render_check` reads `document.getAnimations()` on the first viewport and theme of each target, before animations are settled. When any running animation moves content, it reloads the page with `prefers-reduced-motion: reduce` and reads them again (capped at `3` issues per rule):

- `mot-loop`: Movement (`transform`, `translate`, `rotate`, `scale`, position, `background-position`, `opacity`) on an element larger than `64x64px` that repeats forever or runs `> 5s` (`warning`) — stop it within 5s, run it once, or add a pause control [WCAG 2.2 SC 2.2.2]. Spinners and live dots (`<= 64px`) are exempt.
- `mot-layout-property` and `mot-duration` also cover script (Web Animations API) animations: layout properties (`error`) and durations `> 1000ms` (`warning`). CSS ones stay with the parsed-CSS checks above.
- `icon-anim-loop` and `icon-anim-origin`: endless animations on icons outside a loading context, and SVG shapes pivoting on the viewBox corner; see [icons.md](icons.md#animating-icons).
- `mot-reduced-motion-ignored`: Movement still running with `prefers-reduced-motion: reduce` (`warning`), except status indicators — replace it with a `150–200ms` opacity crossfade or `animation: none`; script animations check `matchMedia('(prefers-reduced-motion: reduce)')` first. The static `reduced-motion` rule only checks that the block exists; this one checks it works.

## Usability

Measured in the rendered page; every rule is a `warning` until calibrated on real renders. Sources and open questions: [docs/research/craft-and-ui-rules.md](../../docs/research/craft-and-ui-rules.md) and [docs/research/measuring-design-quality.md](../../docs/research/measuring-design-quality.md).

- `frm-label`: Visible `input`, `select` or `textarea` without a visible label tied by `<label for>`, a wrapping `<label>` or `aria-labelledby`; the message says whether the placeholder is the only label or nearby text is untied. Search fields with a placeholder or accessible name pass [WCAG 2.2 SC 3.3.2] [NN/g].
- `frm-prechecked-consent`: A checked checkbox or switch whose label asks for consent, marketing, terms, data sharing or a paid add-on. "Remember me", "Keep me signed in" and "same as billing" pass [GDPR Recital 32].
- `typ-heading-space`: Heading with stacked content above and below where space above / space below `< 1.5`. Media, icons, eyebrows and chips directly above the heading count as part of its group, so card titles under an image are not checked [Butterick].
- `typ-label-case`: Buttons, links, labels, tabs and header cells in Title Case (`> 75%` of `>= 3` non-minor, non-acronym words capitalized), and any of these or headings in capitals over `20` chars or `3` words. Tracked micro labels (`<= 12px`, `>= 0.05em`) pass. Headline case on headings is left to the art direction.
- `typ-numeric-align`: Table column where `>= 60%` of body cells are quantities (amounts, counts, percentages; not IDs, postal codes, years, versions or phone numbers) and most of them sit left or centered — right-align with `tabular-nums`.
- `ctl-destructive-gap`: Destructive action (delete, remove, discard, revoke, cancel subscription, …) within `24px` of a confirming action (save, submit, pay, …) under the same parent; the message notes identical styling.
- `hit-target`: Interactive target under `24 × 24px` whose `24px` circle touches another target. Inline links in text, disabled controls and checkboxes or radios with a visible label pass [WCAG 2.2 SC 2.5.8]. The token-level `hit-target` covers `44px`/`48px` platform minimums.
- `lnk-prose-cue`: Link inside running text with no underline, border, shadow, weight, style or background cue and `< 3:1` contrast with the text around it [WCAG 2.2 SC 1.4.1, G183].
- `ovl-stacked-modal`: Two or more open `dialog`, `role="dialog"`, `role="alertdialog"` or `aria-modal="true"` boxes overlap.
- `rt-broken-image`: An `img` finished loading with no pixels.
- `rt-error`: Uncaught exception, console error, failed request or HTTP `>= 400` response while the page loads (fonts and images are reported by `font-not-loaded` and `rt-broken-image`).
- `css-inline-style` (screens, `>= 50` elements): `> 20%` of elements carry a `style` attribute.
- `css-absolute-position` (screens, `>= 50` elements): `> 40%` of elements are `position: absolute` or `fixed`.

## Writing CSS that passes

- Step nested card padding down by at least one spacing step (`<= 0.75x` parent padding), and keep container padding `>=` its internal `gap`.
- Set `border-radius` on nested surfaces to `outerRadius - gap` (`0` if `gap >= outerRadius`), and add `overflow: hidden` when sharp media sits inside a rounded card.
- Give pill buttons `padding-inline >= 0.45 * height` on 1 line (`<= 56px` tall), and keep standard button `padding-inline >= 1.35 * padding-block` (or use `text-box: trim-both cap alphabetic`).
- Trim icon-side button padding `2–4px` below text-side padding when `padding-inline >= 16px`, and keep icon-to-label `gap <=` icon-side padding.
- Keep `font-variant-numeric: tabular-nums` on numeric table cells, timestamps, and KPIs.
- Set display (`>= 36px`) `letter-spacing` to `0` or `-0.01em` to `-0.03em` with `line-height` `0.98–1.18`.
- Set body (`14–18px`) `line-height` to `1.4–1.6` and `letter-spacing` between `-0.02em` and `0.03em`.
- Track `uppercase` labels at `0.05em–0.10em` and never apply `uppercase` or `justify` to copy over `120` characters.
- Use one depth cue per resting surface (fill step, hairline border, or shadow — not stacked) and `z-index` on a `10`-step scale `<= 100`.
- Keep checkboxes near-square (`border-radius <= 0.30 * minSide`), never round.
- Tie every field to a visible `<label>`, render opt-in checkboxes unchecked, underline links in paragraphs, and right-align quantity columns.
- Give headings about twice the space above as below, keep body copy start-aligned past 3 lines, and use sentence case on buttons and labels.
- Put destructive actions at the far end of the action row, away from Save, and keep every target `>= 24 × 24px`.
