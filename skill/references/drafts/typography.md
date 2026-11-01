# Typography playbook (draft)

Extends the Typography section of `core-rules.md`. Does not repeat its rules: one modular scale (`type-scale`), at most 3 weights (`font-weights`), body size (`body-size`), body line height 1.4 to 1.6 (`line-height`), WCAG 1.4.12 override survival, measure 45 to 75.

Conventions
- `[measurable]` = code can check it. Each has a proposed rule id and threshold. Thresholds marked (heuristic) have no external source; calibrate before enforcing.
- `(practice)` = unsourced working convention. Treat as default, not law.
- Source tags in brackets resolve in the Sources list at the end.
- Several sources render client-side and could not be fetched (Google Fonts Knowledge, Apple HIG, Material 3 pages). Claims from them come from search-result summaries or from `apple-hig.md` and `material3.md` in this repo. Re-verify before promoting to `core-rules.md`.

## 1. Font classification and what each class signals

Use Vox-ATypI names as the vocabulary for serifs and sans [Wiki-Vox]. Signals are interpretation (practice).

| Class | Defining traits [Wiki-Vox] | Signals |
|---|---|---|
| Humanist serif (Venetian) | Round, bracketed serifs, balanced contrast, handwriting origin | Warm, literary, human |
| Garalde (Aldine/Garamond) | Finer proportions, slanted stress, more contrast than Venetian | Classic, editorial, trusted |
| Transitional | High contrast, near-vertical stress, flat unbracketed serifs | Formal, institutional, news |
| Didone | Extreme thick-thin contrast, hairline serifs | Fashion, luxury, drama; weak at small sizes |
| Slab (Mechanistic) | Very low contrast, heavy serifs | Sturdy, industrial, friendly-loud |
| Grotesque / neo-grotesque | Sans with slight (grotesque) or little (neo) contrast | Neutral, corporate, product UI |
| Geometric sans | Built from circles and rectangles | Modern, clean, startup, brand-forward |
| Humanist sans | Echoes classical capitals and calligraphic lowercase | Friendly, readable, approachable |
| Glyphic | Chiseled-inscription feel, small triangular serifs | Premium, heritage, short headings only |
| Script / Graphic / Blackletter | Pen-like, hand-drawn, or medieval angular | Personality; display only, never body |
| Monospace | Fixed advance | Code, data, technical voice |

Rules
- Classify every candidate font on two axes: class (above) and role (display, text, UI, mono). Catalog both.
- Pick the role first. Display-only classes (Didone at high contrast, script, graphic, blackletter) never carry body or UI text.
- Humanist letterforms trace to calligraphy; transitional and later classes read as more abstract [Lupton, via search summary].
- Google's `category` field is coarse (SERIF, SANS_SERIF and others). Do not treat it as class [GF-API]. Add class by curation.
- Body text suits low-to-moderate stroke contrast, large counters, open apertures, and a large x-height [Typewolf-GF].

## 2. Pairing heuristics

### Decision order
1. Start with one family. Add a second only for a job the first cannot do (display voice, code, a distinct editorial voice).
2. If two: pair across classes, align proportions, share a skeleton or origin.
3. Cap at 2 text/display families plus 1 monospace.

### When one family is enough
- The family has a wide weight range, italics, and ideally an optical-size axis; hierarchy comes from size, weight, and color (practice).
- Product UI, dashboards, and docs almost always qualify. Marketing sites need a second voice only when the brief asks for one.
- Prefer one variable family over two static ones when many weights are used; the web.dev guidance is to use variable fonts when enough variations are in use to justify file size [webdev-fonts].

### Contrast of classification
- Differ in kind, match in quality: serif plus sans, or text plus display, with similar weight and tone (practice; consistent with the "different enough but not too different" framing of Google's pairing lesson, seen only via search summary [GF-Pairing]).
- Two faces from the same sub-class that differ slightly (two neo-grotesques, two geometric sans) read as a mistake. Either use one family or change class.
- Two serifs can work only if they share a skeleton and differ in character, e.g. a simple text cut and a dramatic display cut [Typewolf-combos].
- "Contrast" has two meanings. Stroke contrast (thick/thin) is a property of one font. Pairing contrast is difference between fonts. Keep them apart.

### Matching x-height and proportions
- At the same font-size, different x-heights look different in size. Google's x-height lesson says so and adds that ascender/descender length and baseline position inside the em square also change apparent size [GF-xheight, via search summary].
- Compare x-height as `OS/2.sxHeight / head.unitsPerEm` per font file (see `fonts-feature-notes.md`).
- Correct the mismatch instead of eyeballing: `font-size-adjust` matches x-heights [MDN-size-adjust]; `@font-face size-adjust` scales a face and is meant for fallback matching [MDN-size-adjust].
- Match width class and stroke weight at the body weight: a condensed display next to a wide text face is a mismatch (practice).
- Trust eyes over metrics for the last step [GF-xheight, via search summary]. The font review gate should render the real pair at real sizes.

### Shared skeleton and superfamilies
- Skeleton = construction of key letters (a, g, e, R, G, 1) and overall proportions. Shared skeleton with different class gives cohesion without sameness (practice).
- Superfamilies ship serif and sans (or text and display) cuts designed together; Typewolf calls them an easy pairing route [Typewolf-combos].
- Same designer or foundry is a second-best signal; Google's lesson names it as a pairing route (title seen in search results [GF-Pairing]).
- Reject pairs where both faces are display-weight or both are decorative.

### Proposed measurable checks
- [measurable] `font-families`: at most 3 distinct `font-family` primary names rendered on a screen (2 text/display plus 1 mono). Threshold: 3.
- [measurable] `x-height-match`: for each pair of families used in the same text block or adjacent hierarchy levels, `|xr_a - xr_b| / max(xr_a, xr_b)` at most 0.08 unless `size-adjust` or `font-size-adjust` is applied. (heuristic)
- [measurable] `pair-class`: pair is accepted only if classes differ in group (serif vs sans vs mono vs display) or the pair shares a family. Data comes from the catalog.

## 3. Type scale by product type

All numbers are starting points (practice) unless tagged.

| Product type | Body | Ratio | Steps | Notes |
|---|---|---|---|---|
| Marketing / landing | 16 to 20 px | 1.2 at 320 px viewport rising to 1.333 at 1500 px, interpolated [Utopia] | 6 to 8 | Fluid via `clamp()`. Display may go far above the scale top |
| Editorial / long-form | 18 to 21 px | 1.2 to 1.25 | 5 to 6 | Measure and leading drive comfort |
| SaaS app UI | 16 px prose; 13 to 14 px dense secondary | 1.125 to 1.2 | 5 to 6 | Hierarchy mostly by weight and color |
| Dashboard / data-dense | 14 to 16 px | 1.125 | 5 | Tabular numerals; mono for ids and code |
| Docs | 16 to 18 px | 1.2 | 6 | Code at about 0.875 to 0.9 of body (practice) |
| Native iOS | 17 pt body | Apple text styles | 11 styles | Use the platform scale (below) |
| Native Android | 16 sp body | Material roles | 15 roles | Use the platform scale (below) |

Evidence
- Butterick suggests 15 to 25 px for web body text and says same-size fonts look different, so choose size by comparing to a reference at equal line length [PT-pointsize].
- Fluid scales define a small-screen scale and a large-screen scale and let the browser interpolate; the worked example uses ratios 1.2 and 1.333 over 320 to 1500 px [Utopia].
- Apple Dynamic Type defaults: Large Title 34, Title 1 28, Title 2 22, Title 3 20, Headline 17 semibold, Body 17, Callout 16, Subheadline 15, Footnote 13, Caption 1 12, Caption 2 11 [Apple-types: repo `apple-hig.md`].
- Material 3 key sizes: Body Large 16sp, Body Medium 14sp, Label Large 14sp [repo `material3.md`]. Token mirrors list Display Large at 57sp over 64sp line height and Body Large at 16sp over 24sp [M3-mirror, third party].

Rules
- Native targets use platform styles; do not invent a ratio scale.
- Define sizes as tokens; components reference steps, never raw px.
- Use `rem`. Body at 1rem or above for prose (`body-size`). Dense secondary text under 16 px is allowed for non-prose UI (labels, table cells) down to 12 px.
- [measurable] `type-scale-adherence`: every computed `font-size` on a screen is within 2% of a scale step. Threshold: 0 off-scale sizes. (heuristic tolerance)
- [measurable] `type-size-count`: distinct computed font sizes per screen at most 9 for apps, at most 12 for marketing. (heuristic)
- [measurable] `min-text-size`: no rendered text under 12 px; under 16 px only in label/caption/table roles. Aligns with Apple Caption 2 at 11 pt as the platform floor, so 12 px is the web floor (practice).
- [measurable] `heading-scale`: h1 computed size at least 1.6 times body for marketing/editorial, at least 1.35 times body for app screens. (heuristic)

## 4. Measure

- Butterick: average 45 to 90 characters per line including spaces; roughly two to three lowercase alphabets [PT-linelength].
- Bringhurst, as quoted secondhand: 45 to 75 satisfactory for single column serif text, 66 ideal, 40 to 50 for multi-column [Wiki-LineLength]. WCAG 1.4.8 AAA caps at 80 [core-rules].
- `ch` is the width of "0", not an average character. A `66ch` box rarely holds 66 characters in a proportional font [Wiki-LineLength, quoting a critic]. Set `max-width` in `ch`, then verify the real count.
- Narrow columns (cards, sidebars) can fall under 45; that is acceptable for short UI text and wrong for paragraphs.
- Measure does not depend on font-size; set the container, not the font [PT-linelength].
- [measurable] `measure`: for every paragraph of 2 or more lines in a prose role, characters per rendered line (median) between 45 and 80. Existing rule says 45 to 75; keep 75 as the target, 80 as the hard fail. Data: measure rendered line boxes via `Range.getClientRects()`.
- [measurable] `measure-cap`: prose containers declare `max-width` at most 75ch (or 34em for editorial). (heuristic for em value)

## 5. Leading

- Butterick: 120% to 145% of font size; unitless in CSS; fonts that look small can take less [PT-linespacing]. `core-rules.md` states 1.4 to 1.6 for body. The ranges overlap at 1.4 to 1.45. Open question: pick one (see end).
- Leading shrinks as size grows (practice): body 1.4 to 1.6, UI labels 1.25 to 1.4, headings 1.1 to 1.3, display 1.0 to 1.15.
- Leading grows with measure and with x-height (practice). Long lines and large-x-height faces need the upper end.
- Wide letter-spaced all-caps labels can sit at 1.2 to 1.4 (practice).
- Set `line-height` unitless so it scales when users override size.
- Leave room for user overrides: line height 1.5, paragraph spacing 2x, letter spacing 0.12em, word spacing 0.16em must not clip or overlap [WCAG-1.4.12]. Never fix heights on text containers.
- [measurable] `line-height-heading`: headings (h1 to h3 or size over 1.5 times body) line-height between 1.05 and 1.35 (1.0 to 1.15 allowed above 48 px). (heuristic)
- [measurable] `line-height-unitless`: `line-height` declared without units on text roles. Threshold: 0 violations.
- [measurable] `fixed-text-height`: no `height` or `max-height` in px on elements whose children are text-only. Threshold: 0. Supports WCAG 1.4.12.

## 6. Tracking by size

- Caps and small caps: add about 5 to 12% (0.05em to 0.12em). Lowercase at normal sizes: leave alone. Very small lowercase (under about 9 pt in print) can take a little extra. Large lowercase such as headlines often needs tightening [PT-letterspacing].
- Always letterspace all-caps text [PT-allcaps]. Keep kerning on [PT-allcaps].
- Display tightening: Material 3 sets Display Large at -0.25sp (about -0.4%) and Body Large at +0.5sp (about +3%) per token mirrors [M3-mirror]. Apple's system font varies tracking smoothly between roughly 17 and 28 pt rather than switching at one size [WWDC20-10175, third-party notes].
- Working defaults in em (practice): body 0 to +0.01em; small text 12 to 14 px +0.01 to +0.03em; headings 24 to 48 px -0.005 to -0.02em; display 64 px and up -0.02 to -0.04em; uppercase labels +0.05 to +0.12em.
- Use `em`, not `px`, so tracking scales with size.
- Variable fonts with an `opsz` axis already adjust spacing and contrast with size; do not stack large manual tracking on top (practice).
- Never track ligature-heavy or script text; tracking breaks connections (practice).
- Tight display tracking can fail the WCAG 1.4.12 override test only if layout clips; test with the overrides applied.
- [measurable] `tracking-caps`: text with `text-transform: uppercase`, `font-variant-caps: all-small-caps`, or all-capital content of 2 or more letters: `letter-spacing` between 0.05em and 0.15em. Threshold from [PT-letterspacing] with a wider upper bound for display labels.
- [measurable] `tracking-display`: computed size at least 48 px: `letter-spacing` between -0.05em and 0. (heuristic)
- [measurable] `tracking-body`: body role: `letter-spacing` between -0.01em and +0.03em. (heuristic)
- [measurable] `all-caps-length`: all-caps runs at most one line and at most about 40 characters; never in paragraphs. Butterick limits caps to less than one line [PT-summary].

## 7. Optical sizes

- Optical size = shapes tuned for the size they are used at: sturdier, looser, larger x-height at small sizes; finer, higher contrast, tighter at large sizes [MDN-optical].
- The `opsz` axis is registered; its scale is designed so that value 20 means "best at 20 points" across fonts [OT-opsz].
- Browsers apply `opsz` automatically from font size unless `font-optical-sizing: none` [MDN-optical]. Do not override with fixed `font-variation-settings: "opsz"` except for a deliberate, documented reason.
- Google Fonts examples: Inter ships `opsz` 14 to 32; Fraunces ships `opsz` 9 to 144 [GF-METADATA, Inter and Fraunces files]. To receive `opsz` from the Google CSS API, request the axis explicitly in the family URL [GF-CSS2].
- Families without `opsz` sometimes ship Text and Display cuts as separate fonts (Klim's Heldane Text and Heldane Display are an example, reported by a trade blog [Tools&Toys]). Use the Display cut at headline sizes and the Text cut for body.
- Without an `opsz` axis, avoid using one thin high-contrast face for both 14 px body and 96 px display.
- [measurable] `optical-size-auto`: if the chosen family has an `opsz` axis (catalog flag), `font-optical-sizing` is not `none` and `font-variation-settings` does not pin `opsz`. Threshold: 0 violations.
- [measurable] `display-cut-small`: a font flagged `display-only` in the catalog must not render under 28 px. (heuristic)

## 8. Weights and hierarchy

- Hierarchy comes from size, weight, color, and spacing combined. Use at most two of those per step so levels stay distinct without shouting (practice).
- Keep to 3 weights (`font-weights`). Typical set: 400 body, 500 or 600 emphasis and UI, 700 headings; or 400 and 600 only (practice).
- Bold and italic: use rarely; do not combine; in sans, use bold because sans italics barely differ from roman; semibold is a good middle option [PT-boldital].
- Keep surrounding punctuation in roman when emphasizing [PT-boldital].
- Avoid black and ultra weights for body text [PT-boldital]. Avoid thin and light weights at small sizes; Apple warns against ultralight to light for legibility (from the HIG, not re-verified).
- Adjacent hierarchy levels must differ visibly: size ratio at least 1.125 or weight difference at least 200 or a clear color step (practice).
- Dark backgrounds make text look bolder; drop weight a step or increase tracking slightly (practice).
- Underline only links on the web [PT-summary].
- [measurable] `weight-body`: body role weight between 400 and 500. Threshold: no weight under 400 for text under 18 px. (heuristic)
- [measurable] `hierarchy-step`: for each pair of adjacent heading levels on a page, `size_ratio >= 1.125` or `|weight_a - weight_b| >= 200`. (heuristic)
- [measurable] `emphasis-combo`: no element is both `font-weight >= 600` and `font-style: italic` in running text. Threshold: 0 [PT-boldital].
- [measurable] `font-weights` (existing): at most 3 distinct weights actually rendered.

## 9. Numerals

- Two independent choices: lining vs oldstyle figures, and tabular vs proportional figures. Some fonts offer all four combinations [PT-figures].
- Tabular: fixed width, for columns, grids, anything vertically aligned or live-updating. Proportional: for running text [PT-figures].
- Lining figures work everywhere and are required with all caps. Oldstyle only in lowercase body text [PT-figures].
- CSS: `font-variant-numeric: tabular-nums` (OpenType `tnum`), `proportional-nums` (`pnum`), `lining-nums` (`lnum`), `oldstyle-nums` (`onum`), `slashed-zero` (`zero`) [MDN-numeric].
- Browsers cannot synthesize missing forms. The font must contain the feature [MDN-numeric search summary]. Catalog flag `tnum`.
- Apply tabular numerals to scoped contexts (tables, prices, timers, KPI tiles), not globally; headings often look better proportional (practice).
- Prefer a font with tabular figures over a monospace font when the only goal is stable digit width (practice).
- Right-align numeric columns; align on the decimal separator.
- Distinguish 0/O and 1/l/I in identifiers with a font that has distinct forms or `slashed-zero`.
- [measurable] `tabular-nums`: numeric table cells (cell text matches `^[\s$€£+\-−]?[\d.,]+%?$` or has `data-numeric`), live counters, and elements with role `timer`: computed `font-variant-numeric` contains `tabular-nums`, or the font renders tabular by default (catalog flag). Threshold: 0 violations.
- [measurable] `numeral-feature-support`: if a rule requests `tabular-nums`, `oldstyle-nums`, or `slashed-zero`, the chosen font's GSUB lists `tnum`, `onum`, or `zero`. Threshold: 0 violations.
- [measurable] `oldstyle-caps`: `oldstyle-nums` never applies inside uppercase text. Threshold: 0 [PT-figures].

## 10. Web font loading and performance

- Use WOFF2; serving only WOFF2 simplifies setup [webdev-fonts].
- Subset to needed glyphs and split with `unicode-range`; check the license permits subsetting (OFL treats subsetting as modification; see feature notes) [webdev-fonts].
- Google CSS API: `text=` returns a font containing only the listed characters, reported to cut size by up to 90%; `display=` sets loading behavior; request axis ranges with `wght@100..900` syntax and alphabetical axis order [GF-CSS2].
- Preload only the few critical files; preload competes with other resources and ignores `unicode-range` [webdev-fonts].
- `font-display`: `optional` for best performance and no swap shift, `swap` to always show web font text, `block` when appearance matters most; mixing per face is fine (for example `swap` for brand display and `optional` for body) [webdev-fonts].
- Reduce layout shift with `size-adjust` on the fallback `@font-face` (default 100%); related `ascent-override`, `descent-override`, and `line-gap-override` descriptors exist for vertical metrics (named from CSS Fonts 5; MDN page for them not read) [MDN-size-adjust].
- Capsize computes sizes and trims leading from `capHeight`, `xHeight`, `unitsPerEm`, ascent and descent; it advises fallbacks with similar cap heights [Capsize].
- Use a variable font to replace several static files only when many styles are used [webdev-fonts].
- Limit file count; use system fonts where appropriate, especially for body [webdev-fonts].
- Self-hosting avoids a third-party connection but helps only with a CDN and HTTP/2 [webdev-fonts].
- Define a full fallback stack ending in a generic family (`system-ui`, `serif`, `monospace`).
- [measurable] `font-display`: every `@font-face` declares `font-display` other than `auto` or `block`; exception `block` for icon fonts. Threshold: 0 violations. Google CSS URLs include `display=`.
- [measurable] `font-woff2`: all self-hosted font `src` entries are WOFF2. Threshold: 0 others.
- [measurable] `font-payload`: total font bytes requested on first load at most 150 KB WOFF2 (heuristic, practice). Counts only fonts used above the fold.
- [measurable] `font-files`: at most 4 font files on first load (heuristic).
- [measurable] `fallback-metrics`: each web family has a fallback `@font-face` with `size-adjust` or the family has a documented metric-compatible fallback. Threshold: present. (heuristic)
- [measurable] `font-fallback-stack`: `font-family` ends with a generic keyword. Threshold: 0 violations.

## 11. Common mistakes

- Using a display or decorative face for body or UI text. [measurable] `display-cut-small`.
- Pairing two near-identical faces (two neo-grotesques). [measurable] `pair-class`.
- Ignoring x-height mismatch so the secondary font looks small or large at the same size [GF-xheight, via search summary]. [measurable] `x-height-match`.
- Faux bold or faux italic when the family lacks the style (practice). [measurable] `faux-style`: every requested weight/style exists in the loaded files or variable ranges. Threshold: 0 synthesized.
- Setting all-caps paragraphs or untracked caps [PT-allcaps]. [measurable] `tracking-caps`, `all-caps-length`.
- Combining bold and italic, or over-emphasizing [PT-boldital]. [measurable] `emphasis-combo`.
- Long lines on wide screens with no `max-width`. [measurable] `measure`.
- Fixed line heights or heights on text boxes that clip under user spacing overrides [WCAG-1.4.12]. [measurable] `fixed-text-height`.
- Body copy in thin or light weights. [measurable] `weight-body`.
- Proportional digits in tables and counters, causing jitter. [measurable] `tabular-nums`.
- Too many sizes and weights with no scale. [measurable] `type-scale-adherence`, `type-size-count`, `font-weights`.
- Pure black on pure white at heavy weight for long reading, or low-contrast gray at small sizes (contrast belongs to the color researcher's scope).
- Loading 6+ font files with no `font-display` or fallback metrics. [measurable] `font-display`, `font-files`, `fallback-metrics`.
- Using Times New Roman, Arial, or system defaults by accident rather than choice; Butterick calls for professional typefaces and warns against whimsical, monospaced body text, most free fonts, and system defaults [PT-summary]. Treat as judgment, not a check: free OFL families from Google Fonts are acceptable here.
- Choosing a font because it is trendy rather than because the brief's voice calls for it. Use real-world references (Fonts In Use, Typewolf) to see a face in context before committing [FontsInUse].

## Open questions in this file
- `line-height` range: align `core-rules.md` (1.4 to 1.6) with Butterick (1.2 to 1.45)?
- `body-size` 16 px vs dense app UI at 13 to 14 px: keep the exemption for non-prose roles?
- Hard-fail value for `measure`: 75 or 80?

## Sources
- [PT-linelength] https://practicaltypography.com/line-length.html
- [PT-linespacing] https://practicaltypography.com/line-spacing.html
- [PT-letterspacing] https://practicaltypography.com/letterspacing.html
- [PT-pointsize] https://practicaltypography.com/point-size.html
- [PT-figures] https://practicaltypography.com/alternate-figures.html
- [PT-boldital] https://practicaltypography.com/bold-or-italic.html
- [PT-allcaps] https://practicaltypography.com/all-caps.html
- [PT-summary] https://practicaltypography.com/summary-of-key-rules.html
- [Wiki-Vox] https://en.wikipedia.org/wiki/Vox-ATypI_classification
- [Lupton] https://issuu.com/papress/docs/thinkingwithtype/16 (excerpt of Thinking with Type, seen via search summary)
- [Wiki-LineLength] https://en.wikipedia.org/wiki/Line_length
- [GF-xheight] https://fonts.google.com/knowledge/choosing_type/exploring_x_height_the_em_square (page not fetchable; search summary only)
- [GF-Pairing] https://fonts.google.com/knowledge/choosing_type/pairing_typefaces (same limitation)
- [Typewolf-GF] https://www.typewolf.com/google-fonts
- [Typewolf-combos] https://www.typewolf.com/blog/google-fonts-combinations (search summary)
- [FontsInUse] https://fontsinuse.com/about
- [WCAG-1.4.12] https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html
- [MDN-size-adjust] https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/size-adjust
- [MDN-optical] https://developer.mozilla.org/en-US/docs/Web/CSS/font-optical-sizing
- [MDN-numeric] https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric
- [OT-opsz] https://learn.microsoft.com/en-us/typography/opentype/spec/dvaraxisreg
- [GF-CSS2] https://developers.google.com/fonts/docs/css2
- [GF-API] https://developers.google.com/fonts/docs/developer_api
- [GF-METADATA] https://raw.githubusercontent.com/google/fonts/main/ofl/inter/METADATA.pb and https://raw.githubusercontent.com/google/fonts/main/ofl/fraunces/METADATA.pb
- [webdev-fonts] https://web.dev/articles/font-best-practices
- [Utopia] https://utopia.fyi/blog/designing-with-fluid-type-scales/
- [Capsize] https://seek-oss.github.io/capsize/
- [M3-mirror] https://docs.rs/crate/frust-material/0.6.1/source/src/tokens/type_scale.rs (third-party copy of Material 3 tokens; official page m3.material.io/styles/typography/type-scale-tokens not fetchable)
- [WWDC20-10175] https://wwdcnotes.com/notes/wwdc20/10175 (community notes of Apple WWDC20 session)
- [Tools&Toys] https://toolsandtoys.net/klim-type-foundry-heldane-display-and-heldane-text-font-families/ (search summary)
- Repo: `skill/references/apple-hig.md`, `skill/references/material3.md`, `skill/references/core-rules.md`
