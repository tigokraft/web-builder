# Layout, Color and Shape Playbook (draft)

Extends `core-rules.md`. Does not repeat its spacing grid, radius scale, concentric formula, contrast, or token rules. Typography is out of scope.

Conventions:
- `[measurable]` = code can check it; a proposed rule id and threshold follow.
- `[judgment]` = the author's recommendation. No source gives the number. Calibrate before enforcing.
- Source keys in square brackets resolve in the Sources section at the end.
- Existing rule ids are reused where they apply (`concentric`, `radius-scale`, `dark-mode`, `contrast-text`, `contrast-ui`, `accent-count`, `hit-target`).

## 1. Negative space

Definitions
- Micro space: gaps between lines, labels, icons, and padding inside controls. It governs legibility and scanning [CyberOptik].
- Macro space: gaps between sections, columns, and page margins. It gives the page its structure [CyberOptik].
- Active space is placed on purpose to direct attention (a gap that isolates a hero or a primary action). Passive space is what the layout leaves over, such as margins and line gaps [CyberOptik].
- The CyberOptik source is a secondary glossary. The often-quoted "whitespace raises comprehension by 20%" is attributed to different authors by different sites and was not traced to a primary paper. Do not cite it.

Rules
- Start generous and remove space, rather than starting tight and adding it [Refactoring UI summaries]. Summaries of the book repeat this advice; the book text was not checked.
- Space is a grouping signal first and decoration second. Add space only where it separates groups that are different [NNg-Proximity].
- Surround the single most important element with more space than any peer. Isolation raises its rank [Pracejus 2006; Von Restorff].
- Do not fill a gap just because it exists. Empty space beside a hero or a form is intended.
- Passive space around an element reads as quality and prestige in ads [Pracejus 2006]. That is an advertising finding, not a rule for dense tools. Apply it to marketing, not to dashboards.
- Complexity has an inverted-U relation to appeal: very low and very high complexity both score worse than moderate [Reinecke 2013]. Do not maximize emptiness.
- Preferences for complexity differ by age, gender, and education [Reinecke 2013]. Expect no single optimum.

Density by product type
- Marketing page: low density. One idea per viewport-height section. Section padding top and bottom at the large end of the spacing scale. [judgment]
- Dashboard or admin tool: high density is correct when users scan and compare daily. Offer 2 to 3 row-height steps rather than one. Carbon ships five table row heights: 24, 32, 40 (default), 48, 64 px, and tells teams to use the smallest for the densest layouts [Carbon-Table].
- Mobile app: medium density. Touch targets set the floor (44 pt, 48 dp; see `core-rules.md`), so rows cannot get denser than the target. Gain density by cutting content per screen, not by shrinking rows.
- Density is a trade-off between scanability and how much is visible. The right level depends on the audience, and daily-operations views can be denser than executive overviews [secondary dashboard blogs, see Sources].
- Defer rarely used controls behind disclosure instead of thinning every row [Hick's Law].

[measurable] `whitespace-min`
- Share of the viewport or page not covered by text line boxes or media. Thresholds by product type are in section 10.

[measurable] `whitespace-max`
- Reject a non-empty-state screen with whitespace above 0.95. In sampling, an unloaded dashboard measured 0.97 (section 10). This catches blank renders.

[measurable] `section-padding` (marketing)
- Vertical padding of full-width sections is at least the 4th step of the spacing scale and is the same across sibling sections. Proposed threshold: at least 64 px at desktop width, 40 px at mobile width, spread across at most 2 distinct values. [judgment]

## 2. Proximity and grouping

Principle
- Elements close together read as related. Space between them reads as separation. Proximity can override similarity of color or shape [NNg-Proximity; Laws of UX-Proximity].
- Wertheimer named proximity the first factor of perceptual grouping: unevenly spaced dots read as clusters split at the widest gaps [Wertheimer 1923].

Rules
- Gap inside a group is smaller than the gap between groups. The reader must see the difference at a glance.
- Label-to-field distance is smaller than the distance from that label to any other field [NNg-Form].
- Split long forms into meaningful clusters with more space between clusters than inside them. NN/g's example turned a 15-field form into three clusters of 4 to 6 fields [NNg-Form].
- A group header sits closer to its own content than to the previous group.
- Do not group unrelated things. Space only helps when groups map to real relationships [NNg-Proximity].
- Do not place a main action far from the content it acts on. Users focused on a task miss distant elements [NNg-Proximity].
- A container (border or background) is an alternative to spacing for grouping. Use it where space alone is not enough, but it adds visual weight [Laws of UX-Common Region; NNg-VH].
- On narrow screens, stacking columns can separate related items. Re-check group order and gaps after reflow [NNg-Proximity].

Ratios [judgment]
- Inter-group gap is at least 1.5x the largest intra-group gap. Use 2x when groups are not boxed.
- Choose gaps from the spacing scale so the ratio is visible. Example: inside a group 8, between groups 16 or 24, between sections 48 or 64.
- Three tiers is usually enough: inside an item (4 to 8), between items in a group (12 to 16), between groups (24 to 32), between sections (48 to 96).
- A tier must not be skipped by the layout. If item gap equals group gap, groups disappear.

[measurable] `gap-hierarchy`
- For each container whose children are groups of children: min(gap between groups) >= 1.5 x max(gap within groups).
- Severity: warn at ratio < 1.5, error at ratio < 1.1 (groups are visually identical to items).

[measurable] `label-proximity`
- Distance from label to its control is strictly less than distance from that label to the previous control.

## 3. Grids and alignment

Principles
- A grid is a set of shared edges and repeated modules. Its value is consistent spacing and proportion across a page [Müller-Brockmann, secondary; see Sources].
- Carbon defines the module as an 8 px unit and makes columns, margins, and padding multiples of it. Breakpoints: 320 px with 4 columns, 672 px with 8, 1056 px and above with 16 [Carbon-Grid].
- Carbon gutters are optional. Gutterless grids suit closely related content. Use gutters where content needs separation [Carbon-Grid].
- Fluid columns suit editorial content, dashboards, and media. Fixed-size boxes suit tiles and icon sets where a wider window should show more items [Carbon-Grid].
- Material 3 uses compact (<600 dp), medium (600 to 839 dp), and expanded (840 dp and up) window classes (see `material3.md`).

Rules
- Pick one column system per product and keep outer margins constant within a breakpoint [Carbon-Grid].
- Align every block to a column edge or to a shared left edge. Free-floating blocks look accidental.
- Left-align body text and form labels in left-to-right languages. Center only short, isolated text (a hero headline, an empty state).
- Do not mix left-aligned and centered text inside one block. Mixed alignment adds edges and breaks scanning.
- Numbers in tables align right (or on the decimal) so digits compare. [judgment]
- Keep text against the padding edge of its container, not on the container border [Carbon-Grid].
- Align icons to the text baseline or to the text cap-height center, and keep the icon-to-text gap constant (see `core-rules.md` for icon weight).
- Cap line length with `ch` units on the text container, not with a pixel width, so it adapts to font size [Every Layout-Axioms]. The 45 to 75 character range is already in `core-rules.md`.
- Prefer layouts that adapt by content and available space over fixed widths and heights [Every Layout-Axioms].
- Readers scan the first lines and the left edge. Put key words at the start of headings and list items, and keep a strong left edge [NNg-F-pattern].

[measurable] `align-edges-max`
- Count distinct left edges of line-start text and media within one viewport-height band, clustered within 2 px. Thresholds by product type are in section 10.
- Report orphan edges (used by one element only) separately. An orphan edge within 8 px of another edge is a misalignment; warn.

[measurable] `column-snap`
- Every top-level block's left and right edges fall on a column edge of the declared grid within 1 px. Warn at 2 to 4 px off, error above 4 px. [judgment]

[measurable] `margin-consistent`
- The page's horizontal margin has one value per breakpoint.

## 4. Visual hierarchy

Principles
- Hierarchy comes from how an element differs from its background and neighbors, through scale, color and contrast, and grouping [NNg-VH].
- When everything stands out, nothing does [NNg-VH; Von Restorff].
- Do not rely on color alone for rank or state; color-blind users may miss it [NNg-VH; Laws of UX-Von Restorff].
- Test with the squint (blur) test. Blur the render and check that groups and emphasis match the intended order. Test with real content, because a strong image can outrank a headline [NNg-VH].

Levers, strongest first [judgment]
- Size and position. Large and top-left (top-right in right-to-left) rank highest.
- Weight and contrast. Dark on light, heavy on light.
- Color. Saturated hue ranks above neutral. Reserve warm saturated hues such as red for warnings and errors [NNg-VH].
- Space. Isolation raises rank (section 1).
- Container. A filled surface ranks above plain text.

Rules
- Use about three type sizes for the main hierarchy: small, medium, large. Keep the biggest elements to two or fewer per view [NNg-VH].
- Limit contrast treatments to about three per view, and simple designs to about two primary and two secondary colors [NNg-VH].
- Combine two levers per step, not five. A heading that is larger, bold, colored, uppercase and underlined has no headroom left.
- De-emphasize secondary items (lighter color, smaller size) rather than emphasizing the primary one more. Refactoring UI describes this as a core tactic; the book was not checked, so treat it as secondary [Refactoring UI summaries].
- Design in grayscale first to settle hierarchy, then add color [Refactoring UI summaries].
- One primary action per view or per dialog. It is the only filled, accent-colored button; secondary actions are outlined or text. A highlighted element works because it differs from its peers, and too many emphasized elements compete [Laws of UX-Von Restorff].
- Apple's system keeps the confirm action such as Done separate and tinted, and groups bar items by function and frequency [WWDC25-356 notes].
- Material 3 reserves the FAB for the single primary, constructive screen action (see `material3.md`).
- Fewer choices decide faster. Mark the recommended option instead of presenting equal peers [Hick's Law].
- Do not use hierarchy to hide required information. Low-emphasis text still needs 4.5:1 (`contrast-text`).
- Reading order must match visual order. Put the key content in the first two paragraphs or first screen, and use distinct headings that start with the informative words [NNg-F-pattern].
- Position beats size for scanners: F-pattern scanning occurs on desktop and mobile and mirrors in right-to-left languages. It appears mainly on dense unformatted text, with low interest or hurried reading. Strong cues (headings, bullets, grouping) break the pattern [NNg-F-pattern].

[measurable] `primary-action`
- At most 1 element per view with the primary button variant (`color.accent` fill with `on-accent` text). Error above 1; warn at 0 on a screen that has a form or a flow.

[measurable] `hierarchy-levels`
- Distinct text sizes on a screen: see `font-sizes-max` in section 10.
- Heading size steps: ratio between adjacent heading levels is at least 1.2 (visible step). Below 1.1, error. [judgment]
- Ratio between the largest and the body text size on a content screen: at least 2 for a marketing hero, at least 1.5 for product screens. [judgment]

[measurable] `weight-contrast`
- Two text roles sharing a size must differ in weight or color, otherwise they have no hierarchy. Warn when two adjacent roles differ in none of size, weight, or color.

## 5. Rhythm and repetition

- Repeat the same spacing, size, and shape for the same role. Repetition teaches the reader what is a peer [Laws of UX; Ngo 2003 lists rhythm and regularity as measures].
- Derive every gap from one spacing scale. Carbon builds all dimensions from the 8 px mini unit [Carbon-Grid]; Refactoring UI summaries use a near-linear scale such as 4, 8, 16, 24, 32, 48, 64 [Refactoring UI summaries].
- Cards in a row share height, padding, radius, and type sizes. Different content never changes the template.
- Section rhythm alternates density: a loud section (large type, media) is followed by a quiet one. Do not stack three loud sections.
- Break the rhythm once, on purpose, for the one thing that matters (a featured card, a pricing plan to recommend). A pattern broken everywhere is no pattern.
- Vertical spacing between same-level siblings is identical within a list or stack.
- Use one layout primitive per concern (stack for vertical flow, cluster for wrapped inline groups, sidebar and switcher for two-pane collapse) rather than ad hoc margins [Every Layout-Layouts].

[measurable] `rhythm-consistent`
- Within one container, sibling gaps take at most 2 distinct values (item gap and group gap). Warn at 3, error at 4 or more.

[measurable] `sibling-uniform`
- Siblings with the same component type have equal padding, radius, and font sizes. Any difference is an error unless the sibling is marked as featured.

## 6. Responsive layout

- Reflow without horizontal scroll down to 320 px (see `web.md`).
- Design from content outward. Let content and available space set the layout, with minimum and maximum bounds, not fixed pixel sizes [Every Layout-Axioms].
- Use fluid columns for editorial, dashboard, and media content; use fixed boxes where more items should appear on wider windows [Carbon-Grid].
- Test each breakpoint, at least Carbon's 320, 672, 1056, 1312 [Carbon-Grid] or Material's window classes (see `material3.md`).
- Change the number of columns, not the type scale, as the first response to width. Collapse multi-column groups to one column in source order.
- When columns stack, keep each label with its control and each heading with its content [NNg-Proximity].
- Keep outer margins at 16 px or more on phones. Carbon uses 16 px padding at every breakpoint [Carbon-Grid]; the phone margin is a judgment.
- Navigation changes with width: Material 3 uses a bar on compact, a rail on medium, a drawer on expanded (see `material3.md`).
- Do not hide primary actions behind hover or wide-screen-only controls (see `web.md`).
- On mobile, F-pattern scanning still happens, and wrapping changes which words land at line starts [NNg-F-pattern]. Keep headings short and informative.

[measurable] `reflow-groups`
- At the smallest viewport (320 to 390 px), the `gap-hierarchy` and `label-proximity` rules still pass.

[measurable] `overflow-x`
- No horizontal overflow of the document at 320 px. Already required by WCAG 1.4.10 (see `web.md`); register as an automated check.

## 7. Color

### 7.1 Building palettes in OKLCH
- OKLCH has lightness L (0 to 1), chroma C, and hue H (0 to 360). Equal L looks equally light across hues, so ramps built at fixed L steps behave predictably. HSL does not: yellow and blue at the same HSL lightness differ strongly in brightness [Evil Martians; Verou 2020].
- Chroma stays below about 0.37 for sRGB and P3. The usable maximum depends on hue and lightness; at lightness 50% in LCH, purple and magenta hold far more chroma than cyan [Evil Martians; Verou 2020].
- Hue anchors: red about 20, yellow about 90, green about 140, blue about 220, purple about 320 [Evil Martians].
- Oklab was designed for predictable lightness and chroma and strong hue prediction [Ottosson 2020].
- Out-of-gamut colors must be reduced in chroma, not clipped in RGB, because clipping shifts hue. Ship an sRGB value and a P3 value inside `@media (color-gamut: p3)` [Evil Martians].
- OKLCH lightness does not guarantee WCAG contrast. Verify pairs with the contrast checker [Evil Martians]. The existing `contrast-text` and `contrast-ui` rules are the gate.
- Scale shape: Tailwind ships 11 steps (50 to 950) per family in OKLCH [Tailwind-Colors]. Radix uses 12 steps with fixed jobs [Radix-Scale]. Refactoring UI suggests 9 steps (100 to 900) and 5 to 10 shades per color [Refactoring UI-Palette].
- Radix step jobs: 1 to 2 backgrounds; 3 to 5 component fills (default, hover, pressed); 6 to 8 borders; 9 to 10 solid fills; 11 to 12 text [Radix-Scale]. Radix guarantees APCA Lc 60 (step 11) and Lc 90 (step 12) against step 2 of the same scale [Radix-Scale]. APCA is not WCAG; keep `contrast-text` as the gate.
- Predefine every shade. Do not generate hover colors by calling lighten/darken at use time, because that produces many near-duplicates [Refactoring UI-Palette]. Relative color syntax in CSS (derive from a token) is acceptable when the result is a named token [Evil Martians].
- Keep hue constant along a ramp and tune chroma and lightness by eye [Refactoring UI-Palette]. Optional hue drift of up to about 10 degrees toward warm in light tints and toward cool in dark shades adds life. [judgment]
- Plan: 1 neutral ramp, 1 brand ramp, 4 status ramps (danger, warning, success, info). Complex products may add more accents with a stated role [Refactoring UI-Palette]. This stays inside `accent-count`.
- Primary ramp: define a base that works as a button fill, then the darkest shade (for text) and lightest (for tinted backgrounds), then fill the gaps [Refactoring UI-Palette].

[measurable] `palette-ramp`
- Each ramp has 9 to 12 steps; OKLCH L is strictly monotonic across steps; adjacent steps differ by at least 0.03 L. Hue varies by at most 15 degrees across a ramp. [judgment]

[measurable] `gamut`
- Every token resolves inside sRGB after chroma reduction, or has an sRGB fallback.

### 7.2 Neutrals tinted toward the brand hue
- Tailwind ships nine neutral families with different tints (slate, gray, zinc cool; stone, taupe warm; neutral untinted; mauve, mist, olive distinctive) [Tailwind-Colors]. Pick the family nearest the brand hue.
- A tinted neutral makes surfaces, text, and borders feel part of one system; `core-rules.md` already requires neutral text tinted toward the background hue.
- Set neutral chroma between 0.005 and 0.02, with the brand hue (or the hue of the dominant surface). Above about 0.03 the neutral reads as a color. [judgment]
- Use the same neutral hue in light and dark mode so surfaces change lightness only.
- Pure black text on pure white is higher contrast than needed and looks harsh. Use a dark tinted neutral (L about 0.2 to 0.25) for primary text. [judgment]
- Albers' work shows that a color's look changes with its surround [Albers via Printed Editions]. Judge each neutral next to the accent and surfaces it will touch, not alone.

[measurable] `neutral-tint`
- Text and surface neutrals have OKLCH chroma in [0.003, 0.03]. Warn at exactly 0 when a brand hue exists and the kit states a tinted neutral. [judgment]

### 7.3 60-30-10 and its limits
- The 60-30-10 ratio comes from interior and fashion design: dominant, secondary, accent. Sources present it as a guideline, not a law [UX blogs, see Sources]. No study was found that tests it on interfaces.
- It maps badly to product UI. Product screens are mostly neutral layers (several surface levels), with semantic colors for state, not three equal-status colors [UX blog critique summaries]. A mostly black interface breaks the ratio and still works.
- Use it as a ceiling on accent area, not a target. Accent (brand chroma) fills about 10% or less of a product screen, excluding photos and charts. Marketing heroes may exceed it. [judgment]
- Neutral surfaces take the 60 to 90%. Status colors sit outside the ratio and appear only on state.
- Never add a second brand accent to "balance" the ratio. Use `accent-count`: one accent hue; a second needs a stated role.
- NN/g allows about two primary and two secondary colors in simple designs [NNg-VH].

[measurable] `accent-area`
- Share of screen area (excluding media and chart marks) whose OKLCH chroma exceeds 0.06: at most 0.15 on product screens, at most 0.35 on marketing screens. Warn above. [judgment]

### 7.4 Dark mode and saturation
- Use dark gray surfaces, not pure black, for large surfaces (see `core-rules.md`).
- Material's dark theme lowers saturation of accent colors so they do not vibrate against dark surfaces [Material 2 Dark]. The same page expresses higher elevation with lighter surface overlays [Material 2 Dark].
- Material's dark guidance targets 15.8:1 between the dark surface and white body text [Material 2 Dark, via search summary]; it keeps primary colors desaturated so they pass 4.5:1 with body text at all elevations [same]. Treat these as Material-specific; the gate here is `contrast-text`.
- In OKLCH terms [judgment]:
  - Raise accent L (to about 0.65 to 0.80) so it clears 4.5:1 against surfaces at L about 0.18 to 0.25.
  - Lower accent chroma to about 70 to 90% of the light-mode value, then check it is still visibly the brand.
  - Keep hue the same as in light mode, except when a hue shifts under chroma reduction.
  - Surface ramp: 3 to 5 steps of L from 0.15 to 0.30, each lighter than the previous elevation.
- Text hierarchy in dark mode needs less contrast spread: primary near L 0.95, secondary near 0.75, tertiary near 0.6. Never pure white for all text.
- Do not invert light ramps by index. Define dark values per semantic token (`dark-mode`).
- Radix ships separate dark scales that keep the same step jobs [Radix-Scale].

[measurable] `dark-chroma`
- For each accent token, dark-mode chroma <= light-mode chroma, and dark-mode L > light-mode L. Warn on violation. [judgment]

[measurable] `dark-surfaces`
- Dark surface L in [0.12, 0.30]; each elevation step is lighter than the one below by at least 0.02 L. Error at L < 0.08 for a large surface (unless OLED is declared).

### 7.5 State colors
- Give each state one hue and one meaning. Starting points on the OKLCH wheel: danger about 20, warning about 90, success about 140, info about 220 [Evil Martians hue anchors]. Adjust by eye.
- Reserve red-family hues for error and destructive actions only. Warm saturated hues draw attention [NNg-VH].
- Each state ramp supplies a tinted background (lightest step), a border (mid step), a solid fill (step 9 in Radix terms), and text (darkest steps) [Radix-Scale; Refactoring UI-Palette].
- Warning and yellow-family solids need dark text; white text fails. Radix pairs its yellow, amber, lime, mint, and sky step 9 with dark text [Radix-Scale].
- Never signal state by color alone. Add an icon, label, or position change (see `web.md`, WCAG 1.4.1).
- Interactive states: use state layers (hover 8%, focus 10%, pressed 10%; see `core-rules.md`) or the matching ramp step (3, 4, 5 on Radix [Radix-Scale]). Do not invent a new hue for hover.
- Disabled looks dimmer than secondary text (see `core-rules.md`).
- Success green and brand green collide if the brand is green. Shift the success hue by at least 30 degrees or move the brand accent away from state colors.

[measurable] `state-hue-distinct`
- Danger, warning, success, and info hues differ pairwise by at least 40 OKLCH degrees, and none is within 25 degrees of the brand accent unless the brand accent is that state. [judgment]

[measurable] `state-not-color-only`
- Each state component includes text or an icon in addition to color.

## 8. Shape and rounding

Already in `core-rules.md`: the Material 3 scale (0, 4, 8, 12, 16, 28, full) and the concentric formula. Not repeated.

Apple's three shape types [WWDC25-356]
- Fixed: constant radius at any size.
- Capsule: radius is half the container height.
- Concentric: radius is the parent's radius minus the padding, so nested shapes share a center.
- Use a concentric shape with a fallback radius for a component that appears both nested and standalone [WWDC25-356].
- If nested corners look pinched or flared, the shapes are not concentric [WWDC25-356].
- Use continuous (squircle) corners on Apple platforms (see `apple-hig.md`).

Radius scale by brand personality [judgment, anchored on the M3 scale]
- Precise, technical, editorial: 0 to 4 px controls, 4 to 8 px cards.
- Neutral product (default): 6 to 8 px controls, 8 to 12 px cards, 12 to 16 px dialogs.
- Friendly, consumer: 12 px controls, 16 to 24 px cards, 28 px sheets.
- Playful, soft: 16 px and up controls, 24 px and up cards, capsules for buttons and chips.
- Pick one personality per product. The tokens come from one scale (`radius-scale`).
- Larger containers take larger radii. A 4 px radius on a full-width card looks sharp next to a 12 px button.
- Radius reflects hierarchy: radius grows with the container's size and elevation (chip < button < card < dialog < sheet). A reverse order looks wrong.

Radius vs component size [judgment]
- Radius is at most half of the component's shorter side. At exactly half it becomes a capsule; above half the extra is clipped and the token is wrong.
- Rounded-rectangle radius is about 20 to 35% of the component's height for controls (40 px tall: 8 to 14 px).
- Radius larger than 40% of height reads as nearly a pill; either commit to a capsule or reduce.
- For cards, radius should not exceed the padding. Padding less than radius makes content sit on the curve.
- Small elements (badges, tags, checkboxes) use the small tokens even if the product is "round". A 12 px radius on a 20 px badge makes a pill by accident.
- Images inside a card: apply the concentric inner radius, or clip to the card, not both.

Concentric radii (extends the formula in `core-rules.md`)
- Inner radius = max(0, outer radius - padding) [WWDC25-356; `concentric`].
- When padding is at least the outer radius, the inner radius is 0 (a sharp inner corner) or the smallest token. Do not exceed it.
- Apply the rule at every nesting level: window, card, inner panel, control. Two levels are often right and the third is wrong.
- Near a phone screen edge, Apple uses a capsule with extra margin; on iPad and Mac, a concentric shape aligned with the window edge [WWDC25-356].

When to use full pills (capsules)
- Capsules fit touch-first layouts and give emphasis. On dense desktop layouts, reserve them for standout actions [WWDC25-356].
- Good uses: primary CTA on a marketing page, chips and tags, segmented controls, switches, sliders, avatars, search fields in consumer apps, bottom bars.
- Avoid: table cells, form inputs in dense admin tools, multi-line containers, and cards. A capsule with 2 lines of text has height-driven radius that looks bulbous.
- A capsule's height defines its radius, so changing height changes the shape. Use a `radius.full` token, never `9999px` literals (`raw-radius`).
- Do not mix pill buttons with rectangular inputs in the same row. Match the family within a row or form.

Mixing sharp and round [judgment]
- Set one dominant shape language. Allow exceptions only by role: pills for chips, tags, switches, avatars; sharp (0) for dividers, table cells, full-bleed media, and code blocks.
- A sharp element inside a rounded container must reach the container edge (full-bleed) or be inset by padding. Never leave a sharp corner touching a curved one with a gap.
- Contrast between sharp and round can mark importance: one rounded or pill primary action in an otherwise squared interface draws the eye (see Von Restorff [Laws of UX-Von Restorff]).
- Keep a shape ratio across breakpoints. On mobile, radii may increase one step; do not change families.

[measurable] `radius-ratio`
- For each element: radius <= 0.5 x min(width, height). Error otherwise.
- For controls (buttons, inputs, selects): radius / height in [0.15, 0.5], or exactly 0, or equal to the pill value. Warn outside.

[measurable] `radius-order`
- Radius tokens increase with container size: for nested components, outer radius >= inner radius (`concentric`); the radius of a card >= the radius of a button inside it unless the button is a capsule.

[measurable] `shape-family`
- Within a container, sibling controls use the same radius token, except role exceptions (avatar, chip). At most 3 distinct radius values per screen; warn at 4, error at 6. [judgment]

## 9. Elevation and depth

Already in `core-rules.md`: 3 to 5 levels; lighter surfaces in dark mode. Extensions:
- Elevation expresses stacking order (what is above what), not importance. Use hierarchy tools for importance (section 4).
- Material 3 favors tonal surface colors over heavy drop shadows (see `material3.md`).
- Layers: base surface, raised content (cards), floating (menus, popovers), overlay (dialogs, sheets). Four is enough for most products; five is the cap.
- Depth cues in light mode: soft shadow plus 1 px low-contrast border (a `color.divider.*`), so the edge survives on screens that wash out shadows.
- Depth cues in dark mode: surface lightness steps; shadows are nearly invisible [Material 2 Dark].
- Scrims dim content behind a modal; the dialog sits above the scrim at the highest level.
- Apple's Liquid Glass puts translucent surfaces in a functional layer above content, mainly controls and navigation, and discourages customizing bars [WWDC25-356 notes]. Reserve translucency and blur for that top layer; keep content layers opaque.
- Do not stack shadow, border, and tint on the same element. Pick two.
- A shadow's offset and blur grow with level; shadow color is a tinted dark, not pure black. [judgment]
- A flat, border-based design is valid for dense tools: it adds no shadow levels, and separators are `color.divider.*`.

[measurable] `elevation-levels`
- Distinct shadow definitions on a screen: at most 5 (`core-rules.md` allows 3 to 5). Warn at 6.

[measurable] `shadow-monotonic`
- Higher level has equal or greater y-offset and blur than lower levels. Error on inversion. [judgment]

[measurable] `blur-layer`
- `backdrop-filter` appears only on the floating/overlay level. [judgment]

## 10. Metric defaults

Scope: the four screen metrics (`whitespace-min`, `font-sizes-max`, `align-edges-max`, `text-colors-max`). Today's single global defaults are: whitespace at least 0.3, at most 6 font sizes, at most 8 edges, at most 6 text colors.

### 10.1 What was measured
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

### 10.2 Findings
1. Whitespace measured with line boxes is high for everything. Even the densest text list measured 0.77. A floor of 0.3 would never fire on text-only screens. It binds only on media-heavy screens (Vercel's first viewport measured 0.36).
2. Marketing pages measure lower than dense tools because large media counts as covered area. The metric as defined mixes "how much media" with "how crowded". A dashboard with charts drawn as SVG or canvas will drop sharply for the same reason; no chart-heavy dashboard was measured.
3. Page-level counts grow with page length and with embedded product mock-ups built from DOM text (Linear: 13 sizes and 13 colors on the page, 4 and 4 per band). Evaluate per viewport band, and skip text inside a frame marked as a product screenshot.
4. The edge count is sensitive to implementation. Counting every text node's left coordinate gave 87 edges for Hacker News, which has two. Count only the first text box on each line, inside the viewport.
5. Near-duplicate sizes (11, 12, 13, 14, 15, 16 px in one UI) pass a plain count but break the type scale. Check `type-scale` as well (see `core-rules.md`).
6. Inverted-U complexity findings [Reinecke 2013] justify a minimum as well as a maximum for visual load, but they provide no numeric thresholds for these four metrics. No published benchmark for the four metrics was found. The values below are calibrated on the small sample above plus design-system practice. Treat them as starting points.

### 10.3 Recommended defaults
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

### 10.4 Implementation notes for the metric slice
- Decide the product type in the brief and select the profile from it. Default to the marketing profile only when the brief says marketing.
- Measure line-start text boxes for edges, not all text nodes.
- Measure inside the viewport width; ignore content off-screen in carousels.
- Exclude text inside elements flagged as product screenshots or illustrations.
- Report which cells count as media (SVG icons under 24 px are ignored).
- Make severity graded: warn at the threshold, error at 1.5x.

### 10.5 Open questions
- Does the slice's "whitespace" use line boxes, block boxes, or ink? The values here assume line boxes at 4 px cells. Block boxes would lower every number.
- Are SVG charts counted as media?
- Is the unit a viewport band or a whole page?
- Mobile native screens were not measured; the mobile row rests on one mobile-web page.
- No chart-heavy dashboard was measured.

## Sources

Keys used above. A claim marked [judgment] has no source behind its number.

| Key | Source | URL |
|---|---|---|
| NNg-VH | Nielsen Norman Group, Visual Hierarchy in UX | https://www.nngroup.com/articles/visual-hierarchy-ux-definition/ |
| NNg-F-pattern | Nielsen Norman Group, F-Shaped Pattern of Reading on the Web | https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/ |
| NNg-Proximity | Nielsen Norman Group, Gestalt Principle of Proximity | https://www.nngroup.com/articles/gestalt-proximity/ |
| NNg-Form | Nielsen Norman Group, Form Design Quick Fix: Group Form Elements Effectively Using White Space | https://www.nngroup.com/articles/form-design-white-space/ |
| Laws of UX-Proximity | Laws of UX, Law of Proximity | https://lawsofux.com/law-of-proximity/ |
| Laws of UX-Common Region | Laws of UX, Law of Common Region | https://lawsofux.com/law-of-common-region/ |
| Laws of UX-Von Restorff | Laws of UX, Von Restorff Effect | https://lawsofux.com/von-restorff-effect/ |
| Hick's Law | Laws of UX, Hick's Law | https://lawsofux.com/hicks-law/ |
| Wertheimer 1923 | Max Wertheimer, Laws of Organization in Perceptual Forms (Ellis translation, 1938), York University Classics in the History of Psychology | https://psychclassics.yorku.ca/Wertheimer/Forms/forms.htm |
| Reinecke 2013 | Reinecke et al., Predicting Users' First Impressions of Website Aesthetics, CHI 2013 | https://kgajos.seas.harvard.edu/papers/reinecke13aesthetics.pdf |
| Ngo 2003 | Ngo, Teo, Byrne, Modelling Interface Aesthetics, Information Sciences 152 | https://www.mi.sanu.ac.rs/vismath/ngo/index.html (related paper) |
| Pracejus 2006 | Pracejus, Olsen, O'Guinn, How Nothing Became Something, Journal of Consumer Research 33(1) (abstract only) | https://ideas.repec.org/a/oup/jconrs/v33y2006i1p82-90.html |
| CyberOptik | CyberOptik, Whitespace glossary (secondary) | https://www.cyberoptik.net/glossary/whitespace/ |
| Refactoring UI-Palette | Refactoring UI, Building Your Color Palette (preview) | https://www.refactoringui.com/previews/building-your-color-palette |
| Refactoring UI summaries | Third-party summaries of Refactoring UI (secondary; book not checked) | https://bootcamp.uxdesign.cc/refactoring-ui-an-essential-guide-72014f1d77a4 and https://dev.to/updivision/book-review-refactoring-ui-by-adam-wathan-steve-schoger-2f7m |
| Evil Martians | Evil Martians, OKLCH in CSS: why we moved from RGB and HSL | https://evilmartians.com/chronicles/oklch-in-css-why-quit-rgb-hsl |
| Verou 2020 | Lea Verou, LCH colors in CSS: what, why, and how? | https://lea.verou.me/blog/2020/04/lch-colors-in-css-what-why-and-how/ |
| Ottosson 2020 | Bjorn Ottosson, A perceptual color space for image processing | https://bottosson.github.io/posts/oklab/ |
| Radix-Scale | Radix Colors, Understanding the scale | https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale |
| Tailwind-Colors | Tailwind CSS, Colors | https://tailwindcss.com/docs/colors |
| Albers via Printed Editions | Printed Editions, Josef Albers colour theory (secondary; Interaction of Color, Yale, 1963) | https://www.printed-editions.com/blog/josefs-albers-colour-theory/ |
| Müller-Brockmann, secondary | Thames and Hudson, Grid Systems in Graphic Design (publisher listing) | https://thamesandhudson.com.au/?p=93182 |
| Carbon-Grid | IBM Carbon Design System, 2x Grid | https://carbondesignsystem.com/elements/2x-grid/overview/ |
| Carbon-Table | IBM Carbon Design System, Data table usage | https://carbondesignsystem.com/components/data-table/usage/ |
| Every Layout-Axioms | Every Layout, Axioms | https://every-layout.dev/rudiments/axioms/ |
| Every Layout-Layouts | Every Layout, Layouts | https://every-layout.dev/layouts |
| WWDC25-356 | Apple, Get to know the new design system (WWDC25 session 356) | https://developer.apple.com/videos/play/wwdc2025/356/ |
| WWDC25-356 notes | WWDC Notes, session 356 notes | https://wwdcnotes.com/documentation/wwdc25-356-get-to-know-the-new-design-system/ |
| Material 2 Dark | Material Design 2, Dark theme (fetch returned a short summary; figures from search snippets) | https://m2.material.io/design/color/dark-theme |
| UX blogs | 60-30-10 explainers and critique (low-grade, opinion) | https://bootcamp.uxdesign.cc/problems-with-the-60-30-10-rule-25206d02bbfd and https://uxplanet.org/the-60-30-10-rule-a-foolproof-way-to-choose-colors-for-your-ui-design-d15625e56d25 |
| Secondary dashboard blogs | Dashboard density discussions (secondary) | https://blog.logrocket.com/balancing-information-density-in-web-development/ and https://www.setproduct.com/blog/effective-dashboard-design-principles |
| Material 3 | Material Design 3 (pages are script-rendered and could not be fetched; values taken from `material3.md`) | https://m3.material.io/ |
| Apple HIG | Apple Human Interface Guidelines, Layout (page is script-rendered and could not be fetched; continuous corners taken from `apple-hig.md`) | https://developer.apple.com/design/human-interface-guidelines/layout |
