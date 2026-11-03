# Layout metric calibration

Research behind the layout profile defaults in `skill/references/guardrails.md` (marketing, dashboard, mobile). Source keys resolve in the Sources table of `skill/references/layout-color-shape.md`.

Scope: the four screen metrics (`whitespace-min`, `font-sizes-max`, `align-edges-max`, `text-colors-max`). Before layout profiles, the single global defaults were: whitespace at least 0.3, at most 6 font sizes, at most 8 edges, at most 6 text colors.

## What was measured
- Method: live pages in a desktop browser pane. Rendered, scrolled once to trigger lazy content, then measured. n = 5 pages, one pass each, 1 November 2026. This is a small, uncontrolled sample. It checks plausibility; it does not prove a distribution.
- Whitespace: share of 4 px cells not covered by the line boxes of visible text or by images, video, canvas, SVG, iframes, and CSS background images of at least 24 px.
- Font sizes: distinct computed sizes of visible text, rounded to 0.5 px.
- Edges: distinct left edges (clustered within 2 px) of the first text box on each line of left-aligned text, plus media left edges, inside the viewport width.
- Text colors: distinct computed text colors after merging colors within RGB distance 12.
- Band: one viewport-height slice of the page. Desktop 1440 x 900. Mobile 390 x 844.

| Page | Type | Whitespace page / first viewport | Font sizes page / band median / band max | Edges page / band median / band max | Text colors page / band median / band max |
|---|---|---|---|---|---|
| vercel.com | marketing | 0.63 / 0.36 | 8 / 3 / 5 | 34 / 7 / 14 | 6 / 3 / 3 |
| linear.app | marketing | 0.62 / 0.58 | 13 / 4 / 8 | not valid (first pass counted mid-line text; 168) | 13 / 4 / 11 |
| github.com pull request list | dense tool | 0.82 / 0.82 | 8 / 5 / 8 | 46 / 18 / 27 | 10 / 6 / 7 |
| news.ycombinator.com | dense list | 0.77 / 0.74 | 3 / 3 / 3 | 2 / 2 / 2 | 3 / 3 / 3 |
| airbnb.com at 390 px | mobile web | 0.64 / 0.45 | 9 / 6 / 7 | 17 / 8 / 16 | 4 / 4 / 4 |

Not used: an example gallery page on ui.shadcn.com (not a dashboard), and a public Grafana demo that had not finished loading (whitespace 0.97). The latter is the basis for `whitespace-max`.

## Findings
1. Whitespace measured with line boxes is high for everything. Even the densest text list measured 0.77. A floor of 0.3 would never fire on text-only screens. It binds only on media-heavy screens (Vercel's first viewport measured 0.36).
2. Marketing pages measure lower than dense tools because large media counts as covered area. The metric as defined mixes "how much media" with "how crowded". A dashboard with charts drawn as SVG or canvas will drop sharply for the same reason; no chart-heavy dashboard was measured.
3. Page-level counts grow with page length and with embedded product mock-ups built from DOM text (Linear: 13 sizes and 13 colors on the page, 4 and 4 per band). Evaluate per viewport band, and skip text inside a frame marked as a product screenshot.
4. The edge count is sensitive to implementation. Counting every text node's left coordinate gave 87 edges for Hacker News, which has two. Count only the first text box on each line, inside the viewport.
5. Near-duplicate sizes (11, 12, 13, 14, 15, 16 px in one UI) pass a plain count but break the type scale. Check `type-scale` as well (see `core-rules.md`).
6. Inverted-U complexity findings [Reinecke 2013] justify a minimum as well as a maximum for visual load, but they provide no numeric thresholds for these four metrics. No published benchmark for the four metrics was found. The values below are calibrated on the small sample above plus design-system practice. Treat them as starting points.

## Recommended defaults
Evaluate per viewport band. Counts apply to the band; "page" values are looser caps for full-page checks.

| Metric | Marketing page | Dense dashboard / admin tool | Mobile app screen |
|---|---|---|---|
| `whitespace-min` (band) | 0.45; first viewport 0.30 | 0.35 (charts count as media) | 0.40 |
| `whitespace-max` (non-empty state) | 0.95 | 0.95 | 0.95 |
| `font-sizes-max` (band) | 6 | 8 | 7 |
| `font-sizes-max` (page) | 9 | not applicable | not applicable |
| `align-edges-max` (band) | 10 | 20 | 8 |
| `text-colors-max` (band) | 5 | 7 | 6 |
| `text-colors-max` (page) | 8 | not applicable | not applicable |

Reasoning by metric

`whitespace-min`
- Marketing 0.45 band, 0.30 first viewport: measured pages sat at 0.62 to 0.63 on the page and 0.36 to 0.58 in the first viewport. The floor leaves room below the lowest sample. A media hero may legitimately reach 0.30. Passive space signals prestige in advertising [Pracejus 2006], which supports a higher floor for marketing than for tools.
- Dashboard 0.35: text-only dense UIs measured 0.77 to 0.82, but chart marks count as media. Keep the floor near today's 0.3. No chart dashboard was measured; calibrate on the kit's own renders before lowering or raising it.
- Mobile 0.40: first viewport measured 0.45 on a mobile feed with image cards. Each line spans a larger share of a 390 px width, so the ratio is naturally lower.
- Better definition: report two numbers, `text-ink` (line boxes only) and `media-share`, and require `media-share` <= 0.5 on marketing and <= 0.6 on mobile. This separates crowding from imagery. [judgment]

`font-sizes-max`
- NN/g advises about three sizes for the main hierarchy [NNg-VH]. Real screens add small supporting sizes (captions, labels, badges).
- Marketing 6: sampled bands had medians of 3 to 4 and maxima of 5 to 8, the 8 coming from an embedded product UI. 6 covers display, h2, h3, body, small, label.
- Dashboard 8: GitHub's list measured a band median of 5 and a maximum of 8 with a UI-chrome scale of 12 to 24 px. Tools need more steps for chrome, table text, and metadata. Do not go above 8.
- Mobile 7: the mobile feed measured a median of 6, max 7. Apple's Dynamic Type has 11 styles with 10 distinct point sizes (see `apple-hig.md`); a screen using 7 is already wide.
- Raising from 6 helps tools and mobile; keep marketing at 6.

`align-edges-max`
- Marketing 10: Vercel's bands had a median of 7 and a maximum of 14 (the maximum comes from navigation items). A three-column feature row alone adds 3 to 4 edges.
- Dashboard 20: GitHub's list measured a median of 18 and a maximum of 27 with filters, sidebar, list text, and metadata. The default stays tight enough to flag a dozen unaligned blocks. Count table columns once per column.
- Mobile 8: single-column layouts need a margin edge, an indented edge for icon + text rows, and a card edge. The mobile sample had a median of 8; its maximum of 16 came from horizontally scrolling rails.
- Today's flat 8 fits mobile and is too tight for tools. Ignore horizontally scrolling content.
- Add orphan-edge reporting (section 3). A count of 20 with no orphans is better aligned than a count of 8 with five orphans.

`text-colors-max`
- NN/g suggests about two primary and two secondary colors in simple designs [NNg-VH].
- Text roles: primary, secondary, tertiary or muted, link or accent, inverse (on-accent). That is 5 for marketing. Tools add status text (success, warning, danger): 7. Mobile 6.
- Sampled bands: marketing median 3 to 4, max 3 (Vercel); GitHub median 6, max 7; mobile feed 4.
- Count after merging colors that differ by tint or alpha only (RGB distance 12 or OKLab delta below about 0.02). Count raw hex otherwise and every alpha variant becomes a color.

## Implementation notes for the metric slice
- Decide the product type in the brief and select the profile from it. Default to the marketing profile only when the brief says marketing.
- Measure line-start text boxes for edges, not all text nodes.
- Measure inside the viewport width; ignore content off-screen in carousels.
- Exclude text inside elements flagged as product screenshots or illustrations.
- Report which cells count as media (SVG icons under 24 px are ignored).
- Make severity graded: warn at the threshold, error at 1.5x.

## Open questions
- Does the slice's "whitespace" use line boxes, block boxes, or ink? The values here assume line boxes at 4 px cells. Block boxes would lower every number.
- Are SVG charts counted as media?
- Is the unit a viewport band or a whole page?
- Mobile native screens were not measured; the mobile row rests on one mobile-web page.
- No chart-heavy dashboard was measured.
