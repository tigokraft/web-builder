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
- `typ-tabular-nums` (TYP-02): Numeric data in a non-monospace font without `tabular-nums` (`error`) — add `font-variant-numeric: tabular-nums`.
- `typ-families` (TYP-03): More than `2` non-monospace `font-family` values (`error`) — consolidate to `<= 2` non-monospace families.
- `typ-xheight-pair` (TYP-03): Top two non-monospace families differ in x-height ratio by `> 0.08` (`warning`) — add `font-size-adjust` or pair closer x-heights.
- `typ-optical-sizing` (TYP-03): Variable font with `opsz` axis set to `font-optical-sizing: none` (`warning`) — set `font-optical-sizing: auto`.
- `typ-high-contrast-body` (TYP-03): High-contrast typeface on `> 40` chars at `< 18px` (`error`) — use a low- or medium-contrast face below `18px`.
- `spa-divider-inset` (SPA-08): Inset divider in a homogeneous list misses `textStartX` by `3–12px` (`error`) — align `margin-inline-start` with text start or use `margin-inline: 0`.

## Surface and shape

- `srf-depth-stack` (SRF-01): Resting surface stacks fill step (`|ΔL| >= 0.03`) + border (`>= 1px`) + shadow (`blur >= 4px`) (`error`), or border + shadow on a light background (`L > 0.5`) (`warning`) — keep one depth cue per surface.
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
