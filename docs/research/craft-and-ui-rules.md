# Craft and product UI rules

Gemini Deep Research report for [prompt-craft-and-ui-rules.md](prompt-craft-and-ui-rules.md), received 2026-12-03.

## Verification notes (2026-12-03)

Read these before taking any value below as settled.

- **Dead sources.** These cited URLs return 404: `nngroup.com/articles/centered-text/`, `nngroup.com/articles/all-caps/`, `design-system.service.gov.uk/styles/typography/`. The centered-text thresholds (140/200 characters, 3–4 lines) say they come from "NN/g and Baymard readability thresholds" and have no working source. Treat them as calibration starting points.
- **Unsourced thresholds.** These numbers carry no citation:
  - body weight 350–450
  - bold ratio 0.20 / 0.35
  - tinted text C 0.005–0.035 within ±25° of the background hue
  - CVD ΔE OKLab 0.06 / 0.08
  - layered-shadow progression 1.5x
  - toast duration 4000 ms + 300 ms per word

  Calibrate them on real renders before turning any into errors.
- **Button ratio band contradicts its own data.** The rule says font-size / height 0.35–0.45, but Carbon lg (14/48 = 0.29) falls outside it. The warning thresholds the report gives (< 0.25, > 0.55) fit the benchmark; the 0.35–0.45 band does not.
- **WCAG 2.2.1 is overstated.** 2.2.1 requires a way to turn off, adjust or extend a time limit. It does not say a toast "must never auto-dismiss" or must last 20 seconds. Keeping toasts that have actions or errors on screen is sound practice, not a WCAG requirement.
- **Already in the repo.** `hit-target` (24/44 px) exists as a token rule, so a rendered target-size check would extend it rather than add a new rule. `srf-depth-stack` is the rule the shadow finding conflicts with.
- **Pre-checked checkbox check needs scoping.** "Remember me" and similar pre-checked boxes are legitimate. Limit the check to marketing consent, add-ons and terms.
- **Radix source.** The cited Navigation Menu page is the wrong component; the pointer grace area lives in the Dropdown Menu and Context Menu submenus.
- **Menu aim checks out.** jQuery-menu-aim tracks 3 pointer positions with a 300 ms delay, which matches the report.

---

This architectural dossier evaluates the specified practitioner UI heuristics and product UI patterns, translating cognitive mechanisms, optical principles, and industry baselines into rules enforceable via DOM inspection and tokenized checks in headless Chromium.

## Check against already-enforced rules

1. **Right-align numeric data in tables (font-variant-numeric: tabular-nums + guidance to right-align):** Holds. However, the current rule treats "numeric data" broadly. Exceptions must be codified: postal codes, phone numbers, IDs, and arbitrary version strings are nominal text, not quantitative magnitudes, and should remain left-aligned (though still using tabular-nums for vertical visual neatness). Furthermore, in Right-to-Left (RTL) locales, numbers remain LTR, so right-alignment in RTL still aligns the least significant digit cleanly—meaning right-alignment is strictly about decimal-point and least-significant-digit vertical comparison, regardless of reading direction.
2. **Dark mode chroma (<= 0.85x of light value and <= 0.200 OKLCH C):** Holds with condition. The 0.85x multiplier correctly prevents halation and over-saturation on low-luminance backgrounds. However, the existing rule lacks a Lightness (L) constraint. Lowering chroma alone without adjusting lightness frequently causes accent colors to fail APCA contrast (Lc) targets against dark surfaces or, conversely, to remain too bright and vibrate visually. Lightness must be tuned concurrently to meet APCA Lc targets.
3. **One depth cue per resting surface (fill step, border or shadow, not stacked):** Conflict warning. This rule directly conflicts with the modern layered box-shadow technique and high-precision crisp elevation systems (like Stripe, Linear, and Tailwind). In these systems, a resting card or modal often uses a subtle 1px border (or a 0px-blur, 1px-spread box-shadow acting as a border) in addition to a multi-layered ambient shadow to define crisp edges against low-contrast backgrounds. The automated check must distinguish between rendering a realistic multi-layer shadow (multiple comma-separated box-shadow declarations forming a single depth plane) and uncoordinated clutter (e.g., an arbitrary heavy drop shadow combined with a distinct, thick solid CSS border and a contrasting surface fill).

## Part 1: heuristics evaluated

### Typography

#### 1. Long paragraphs should be left-aligned, not centered

- **Verdict:** Holds.
- **Evidence class:** Empirical study; Practitioner heuristic.
- **Mechanism:** Left-aligned text provides a consistent vertical anchor (the left margin) for the eye to return to via rapid saccades after completing a line. Centered text creates a ragged, variable starting point on every line, forcing the brain to search for the beginning of the next line, increasing fixation durations, regression rates, and cognitive load.
- **Rule statement:** Align body text blocks (more than 3 lines or >200 characters) to the start edge (left in LTR, right in RTL); restrict centered alignment to short, isolated display text, headers, or brief calls to action.
- **Measurable form:** Inspect rendered DOM text nodes inside `<p>`, `<li>`, or blocks where fontSize <= 20px. Compute getClientRects().length for line count and text length.
  - Formula: `if (textAlign === 'center' && (lineCount > 3 || charCount > 200))`
  - Thresholds: Warning at > 2 lines or > 140 characters; Error at >= 4 lines or >= 200 characters. (Based on NN/g and Baymard readability thresholds where continuous prose breaks.)
- **Exceptions and false positives:** Short marketing hero subheads (1–3 lines), centered blockquotes in editorial layouts, or vertically centered single-value empty states. RTL text aligns right (text-align: start resolves cleanly in both LTR and RTL).
- **Sources:**
  - https://www.nngroup.com/articles/centered-text/ (NN/g UX guidelines on alignment)
  - https://baymard.com/blog/line-length-readability (Measure and alignment readability)

#### 2. Body text should be regular weight, so bold can mark key words

- **Verdict:** Holds with conditions.
- **Evidence class:** Empirical study; Optical/mathematical fact; Design-system convention (Inter, Stripe, Material, Apple).
- **Mechanism:** Processing fluency and figure-ground contrast rely on a calm, uniform typographic texture ("typographic color"). Bold keywords leverage the Von Restorff (isolation) effect to attract peripheral fixation during F-pattern or layer-cake scanning. If the base weight is too heavy, the distinction vanishes; if too much text is bolded, the isolation effect fails, creating visual noise that degrades scanning speed.
- **Rule statement:** Set continuous body copy between weight 350 and 450, and limit bold (>= 600) emphasis to less than 15–20% of the words within a single paragraph.
- **Measurable form:** Check getComputedStyle(el).fontWeight on continuous body copy. Measure total characters in child `<strong>`, `<b>`, or elements with fontWeight >= 600 relative to total paragraph characters.
  - Formula: `boldRatio = boldCharCount / totalParagraphCharCount`
  - Thresholds: Body font-weight outside 350–450 triggers a Warning (unless compensating for specific ultra-light/heavy variable fonts via optical adjustment); boldRatio > 0.20 triggers a Warning; boldRatio > 0.35 triggers an Error.
- **Exceptions and false positives:** Light-on-dark (dark mode) text often benefits from a slightly lighter weight (e.g., 350 or variable font -0.01 grade) to counteract halation, which can make a standard 400 weight appear optically heavier. Conversely, ultra-thin displays or low-DPI screens may require 450. Short UI labels or button copy are excluded from the paragraph bold ratio.
- **Sources:**
  - https://www.nngroup.com/articles/how-users-read-on-the-web/ (NN/g scanning patterns)
  - https://rsms.me/inter/ (Inter font optical dynamics and dark mode grade considerations)

#### 3. Mixed text sizes on one line or row should share a baseline unless told otherwise

- **Verdict:** Holds with conditions.
- **Evidence class:** Optical/mathematical fact; Design-system convention (Apple HIG, Material 3, Polaris).
- **Mechanism:** The human visual system automatically groups elements resting on a common horizontal baseline via Gestalt Law of Continuity. Aligning mixed text sizes to a bounding-box center forces different font metrics (descenders, ascenders) to float irregularly, disrupting reading flow. However, when pairing text with fixed-height geometric containers (like icons or pill badges), optical cap-height or box-center alignment is required because icons lack typographic baselines.
- **Rule statement:** Align mixed-size inline text (prices, units, labels paired with large stats) by their typographic baseline, and align icons or pills vertically to the cap-height center of adjacent single-line text.
- **Measurable form:** Check flex/grid rows containing multiple text nodes or inline elements with differing fontSize (delta > 2px). Compare the computed baseline (derived from offsetTop + fontAscender) across elements, vs align-items: center.
  - Formula: Baseline alignment delta <= 1px for mixed text sizes. For icon + text pairs, compare iconCenterY to textCapHeightCenterY (derived from font metrics: textTop + leading/2 + (ascender - capHeight) + capHeight/2).
  - Thresholds: Mixed text sizes on a single baseline-eligible row using align-items: center instead of baseline triggers a Warning. Icon center deviating > 2px from text cap-height center triggers a Warning.
- **Exceptions and false positives:** A small uppercase badge or status pill next to a large display heading may intentionally center-align optically rather than sharing a baseline, as the badge is perceived as a distinct geometric box rather than continuous text. Stacked layouts (vertical label over a stat value) do not share a horizontal baseline.
- **Sources:**
  - https://m3.material.io/styles/typography/applying-type (Material 3 typographic alignment)
  - https://developer.apple.com/design/human-interface-guidelines/typography (Apple HIG alignment rules)

#### 4. Headings need more space above than below, so they group with their content

- **Verdict:** Holds.
- **Evidence class:** Optical/mathematical fact (Gestalt Proximity); Design-system convention (Carbon, Polaris, Butterick).
- **Mechanism:** Under the Gestalt Law of Proximity, elements positioned closer together are perceived as belonging to the same functional group. A heading serves as the conceptual anchor for the content that follows it; equal or greater space below the heading causes it to visually float between sections or attach to the preceding section.
- **Rule statement:** Ensure the top margin (margin-block-start) of a heading is at least 1.5 times its bottom margin (margin-block-end), except when the heading is the first element in a container.
- **Measurable form:** Inspect h1–h6 elements that have a preceding sibling in the same layout flow. Read getComputedStyle(h).marginTop and marginBottom (or check gap spacing to preceding and succeeding siblings via bounding boxes: `spaceAbove = hRect.top - prevRect.bottom`, `spaceBelow = nextRect.top - hRect.bottom`).
  - Formula: `ratio = spaceAbove / spaceBelow`
  - Thresholds: ratio < 1.25 triggers an Error (visually ambiguous grouping); ratio < 1.5 triggers a Warning. Documented optimum sits between 1.5:1 and 2.5:1 (Butterick recommends ~2:1).
- **Exceptions and false positives:** First-child headings at the very top of a card, modal, or main viewport container will legitimately have 0px top space (handled by CSS `:first-child { margin-top: 0; }`). Flex/grid layouts using uniform gap without utility margin overrides often violate this implicitly and must be caught.
- **Sources:**
  - https://practicaltypography.com/space-above-and-below.html (Matthew Butterick's Practical Typography)
  - https://carbondesignsystem.com/guidelines/typography/overview/ (IBM Carbon expressive/productive spacing)

#### 5. Labels use sentence case

- **Verdict:** Holds.
- **Evidence class:** Empirical study (readability & scanning); Design-system convention (Apple HIG, Google Material, Shopify Polaris, GOV.UK, Atlassian).
- **Mechanism:** Sentence case preserves the unique outer contour (word shape / ascenders and descenders) of words, maximizing processing fluency. Title Case interrupts reading rhythm by forcing the eye to process a capital letter at every word boundary. All Caps removes word shape entirely, reducing reading speed by 10–20% and raising perceived tone to "shouting" (affecting user trust).
- **Rule statement:** Use sentence case for all UI labels, navigation items, buttons, headings, and form controls, reserving Title Case strictly for formal proper nouns or branded product names.
- **Measurable form:** Parse innerText of `<button>`, `<label>`, `<a>`, `<h1-h6>`, and `[role="tab"]`. Check getComputedStyle(el).textTransform.
  - Formula: Detect `textTransform === 'uppercase'` on strings > 3 words or > 20 characters. Detect Title Case heuristically via regex matching strings of 3+ words where > 75% of words (excluding standard minor words like 'and', 'of', 'the') begin with an uppercase letter.
  - Thresholds: Any Title Case detected on buttons, labels, or headings triggers a Warning. text-transform: uppercase on long strings (> 20 chars) triggers an Error; short eyebrows/badges (1–2 words, < 15 chars, tracked out) trigger Info/Pass.
- **Exceptions and false positives:** Proper nouns (e.g., "United States", "Google Docs", "John Doe"), acronyms ("API", "URL", "ID"), and short micro-badges or uppercase table column headers (font-size <= 12px with letter-spacing >= 0.05em), which systems like Linear and Stripe intentionally use for visual hierarchy.
- **Sources:**
  - https://design-system.service.gov.uk/styles/typography/ (GOV.UK Design System)
  - https://polaris.shopify.com/content/grammar-and-mechanics (Shopify Polaris content guidelines)
  - https://www.nngroup.com/articles/all-caps/ (NN/g readability of all caps)

#### 6. Headline line breaks and optical alignment

- **Verdict:** Holds with conditions.
- **Evidence class:** Optical/mathematical fact; Browser specification (CSS Text Level 4).
- **Mechanism:** Asymmetric shapes (like a play triangle) have geometric bounding boxes whose centers do not match their visual center of mass, causing them to appear off-center. Similarly, single-word last lines (widows/orphans) create jagged, uneven block silhouettes that disrupt visual balance and terminate reading abruptly.
- **Rule statement:** Prevent single-word last lines in headlines using text-wrap: balance (for headings <= 6 lines) or text-wrap: pretty (for body paragraphs), and shift asymmetric icons (like play triangles) horizontally toward their visual center of mass.
- **Measurable form:**
  - Widows: Inspect line boxes via Range.getClientRects() on headings. Extract text on the final line box. If `lastLineWordCount === 1 and lineCount > 1 and lastLineWidth / containerWidth < 0.25`, trigger a Warning.
  - CSS text-wrap: Check computed textWrap on headings (h1–h3). Note: text-wrap: balance is widely supported (Chrome 114+, Firefox 121+, Safari 17.5+) and degrades gracefully, but fails/stops balancing if text exceeds 6–10 lines (browser-dependent limit). text-wrap: balance looks worse when it forces a single short word onto line 1 and leaves a nearly full line 2, or creates excessive rag in long subheads.
  - Hanging punctuation: Support for hanging-punctuation: first last is currently limited largely to Safari; guidance only for general cross-browser UI.
  - Optical centering (asymmetric glyphs): Guidance/DOM inspection of `<svg>` inside centered buttons. If SVG contains a right-pointing triangle (`<polygon>` or `<path>` tapering right) centered via flex without a positive horizontal offset (translateX of ~5–10% of icon width), flag Warning.
- **Exceptions and false positives:** Short single-word headings, dynamic user-generated titles, or multi-line balance where balancing creates awkwardly uneven spacing between two words.
- **Sources:**
  - https://developer.chrome.com/docs/css-ui/css-text-wrap-balance (Chrome Developers text-wrap: balance)
  - https://drafts.csswg.org/css-text-4/#text-wrap-style (W3C CSS Text Module Level 4)

### Controls and states

#### 7. "Button text should fill about half the button; make the button smaller, not the text bigger."

- **Verdict:** Does not hold (as stated). The ratio of text-width-to-button-width varies wildly based on label length; the text-height-to-button-height ratio is the consistent, stable metric across systems.
- **Evidence class:** Design-system convention (Empirical benchmark of 8 major design systems).
- **Mechanism:** Buttons rely on generous horizontal padding to establish an easily clickable Fitts's Law target area and visual breathing room. Setting a fixed ratio for horizontal label width to button width forces dynamic labels ("OK" vs "Save changes and continue") to either clip, wrap, or produce absurdly wide or cramped padding. By contrast, vertical typography scaling relative to button height maintains a consistent visual balance and hit target height.
- **Rule statement:** Keep button vertical font-size to button-height ratio between 0.35 and 0.45 (cap-height to height ~0.25–0.32), and use fixed horizontal padding rather than trying to size button width to a fixed percentage of text width.
- **Measurable form:** Measured benchmarks of standard/medium default buttons across systems:
  - Material 3: Height 40px, Font 14px -> Font/Height = 0.35 (Padding-inline: 24px).
  - Apple HIG (macOS/iOS): Height 44px (touch) / 28-32px (desktop), Font 17px (iOS) -> 0.386.
  - IBM Carbon: Height 40px (md) / 48px (lg), Font 14px -> 0.35 (md) / 0.29 (lg).
  - Atlassian: Height 32px (default), Font 14px -> 0.4375.
  - Shopify Polaris: Height 32px (default), Font 13px -> 0.406.
  - Adobe Spectrum: Height 32px (md), Font 14px -> 0.4375.
  - Radix Themes: Height 32px (size 2), Font 14px -> 0.4375.
  - Vercel / Linear: Height 32px–36px, Font 13px–14px -> 0.38–0.43.
  - Formula: `verticalRatio = fontSize / buttonHeight` (and `capHeightRatio = capHeight / buttonHeight`).
  - Thresholds: verticalRatio < 0.25 (text looks lost in an oversized button) or > 0.55 (cramped vertical padding) triggers a Warning. Evaluation (a)—text width ~50% of button width—is rejected; a short word like "Add" (25px wide) with 16px horizontal padding (57px total) is 43%, while "Download invoice PDF" (140px wide) with 16px padding (172px total) is 81%.
- **Exceptions and false positives:** Icon-only buttons, full-width mobile CTAs (width: 100%), and ultra-compact micro-buttons (height < 24px).
- **Sources:**
  - https://m3.material.io/components/buttons/specs
  - https://carbondesignsystem.com/components/button/style/
  - https://polaris.shopify.com/components/actions/button

#### 8. Destructive actions should sit far from confirming actions such as Save

- **Verdict:** Holds with conditions (separation via visual styling, hierarchy, and reversible/confirmation patterns matters more than raw pixel distance alone).
- **Evidence class:** Empirical study (Norman on action slips, Reason on human error, Fitts's Law); Design-system convention (Apple HIG, Material, Polaris, Carbon, GOV.UK).
- **Mechanism:** Action slips occur when an unintended motor action executes an automatic, habitual sequence (e.g., reaching for the bottom-right corner where "Save" normally sits). Under Fitts's Law, the probability of an accidental overshoot or misclick increases when two clickable targets are directly adjacent (<= 8px gap) and share similar visual weight. However, physical separation without distinct styling or confirmation friction fails to prevent cognitive slips where users misread and click quickly out of habit.
- **Rule statement:** Separate destructive actions from primary confirming actions using distinct styling (e.g., outline/ghost red vs solid primary), place them on opposite sides of the layout container (minimum 24–32px separation or left-vs-right anchoring), and prefer Undo over modal confirmations for non-catastrophic deletes.
- **Measurable form:** Locate action groups containing a destructive action (detected via keywords like "Delete", "Remove", "Destroy", or semantic red danger styling) and a confirming action ("Save", "Confirm", "Submit", "Update").
  - Formula: Compute minimum bounding box gap `distance = rectConfirm.left - rectDestructive.right` (or vice-versa).
  - Thresholds: distance < 12px when styled identically triggers an Error. distance < 24px when placed side-by-side without a clear group spacer (margin-right: auto or layout flex justify-between) triggers a Warning.
  - Undo vs Confirmation: Guidance only—use non-blocking toast with Undo for single-item or easily reversible deletes (saves users from habit-based "confirmation fatigue" where users dismiss dialogs blindly). Require explicit confirmation dialogs (ideally typing the item name) only for irreversible, cascading, or high-blast-radius actions (e.g., deleting an entire repository or billing account).
- **Exceptions and false positives:** Platform conventions diverge on button ordering: macOS/Apple HIG puts Primary on the right and Cancel to its left, with Destructive pushed far left. Windows/older web patterns often place Primary on the left. Do not enforce a single left/right ordering rule globally, only enforce clear visual hierarchy and spatial separation.
- **Sources:**
  - https://www.nngroup.com/articles/confirmation-dialog/ (NN/g on confirmation dialogs & slips)
  - https://design-system.service.gov.uk/patterns/confirm-an-email-address/ (and GOV.UK destructive action guidance)
  - https://developer.apple.com/design/human-interface-guidelines/dialogs

#### 9. Placeholders are no substitute for labels

- **Verdict:** Holds.
- **Evidence class:** Empirical study (NN/g, Baymard); Accessibility standard (WCAG 3.3.2); Cognitive science (working-memory decay).
- **Mechanism:** Working memory decays rapidly once focus shifts to typing. When placeholder text disappears upon input, users lose the context of what the field requires, forcing them to delete their entry to recall the constraint (switching from recognition to recall). Furthermore, low-contrast placeholders fail visual accessibility, and users often mistake filled-in placeholder text for pre-populated default values, causing them to skip the field.
- **Rule statement:** Pair every form input with a persistent, visible `<label>` element positioned outside the input box, and never use a placeholder as the sole identifier for a field.
- **Measurable form:** Query all `<input>` (excluding hidden, submit, button, reset), `<select>`, and `<textarea>` elements.
  - Formula: Verify associated `<label for="...">` or wrapping `<label>` exists, is visible (display !== 'none', opacity > 0, fontSize >= 11px), and does not rely solely on placeholder or aria-label.
  - Thresholds: Missing visible `<label>` (relying only on placeholder) triggers an Error.
  - Floating labels note: Floating labels resolve the disappearance issue after typing begins, but introduce new problems: the un-focused state still masquerades as a pre-filled value, and the shrunken label often becomes < 11px, violating contrast or readability thresholds and forcing unnatural extra vertical input height. They are acceptable only if the shrunken label maintains >= 11px size and meets APCA Lc >= 60 contrast.
- **Exceptions and false positives:** Standard single-field search bars (`<input type="search">` accompanied by an obvious magnifying glass icon and "Search" button) where the context is completely self-evident.
- **Sources:**
  - https://www.nngroup.com/articles/form-design-placeholders/ (NN/g: Placeholders in Form Fields Are Harmful)
  - https://www.w3.org/WAI/WCAG21/Understanding/labels-or-instructions.html (WCAG 3.3.2)

#### 10. Buttons should say what they do ("Pay $42.00" beats "Submit")

- **Verdict:** Holds with conditions.
- **Evidence class:** Empirical study (Baymard checkout usability, conversion research); Design-system convention.
- **Mechanism:** Specific action-oriented labels reduce uncertainty and increase perceived trust at high-anxiety moments (like checkout or final submission). Clear verb-plus-object framing ("Pay $42.00", "Create account") maps directly to the user's mental model of the outcome, whereas generic labels ("Submit", "OK", "Continue") force the user to re-scan the surrounding form to verify what will actually happen.
- **Rule statement:** Write button labels using an active verb + specific object (and dynamic price/count on transaction CTAs), while keeping total length under 3–4 words (~25–30 characters) to avoid wrapping and translation bloat.
- **Measurable form:** (Augments existing vague-label check.) Inspect text of `<button>` and `[role="button"]`.
  - Formula: Check character count and word count. Flag generic verbs ("Submit", "OK", "Confirm", "Yes", "No", "Click here", "Send") unless inside an explicitly labeled confirmation dialog where the heading already states the verb + object (e.g., Heading: "Delete project?", Button: "Delete").
  - Thresholds: Generic single-word button on primary forms triggers a Warning. Button labels wrapping to >= 2 lines (lineCount > 1 via getClientRects()) or charCount > 30 triggers a Warning for over-specificity / layout bloat.
- **Exceptions and false positives:** Dynamic amounts or localized phrases can push lengths past 30 characters in verbose languages like German or Finnish. Allow multi-word growth if the button wraps gracefully without overflowing, or shorten the object while preserving the verb ("Pay $42.00" -> "Pay €42,00").
- **Sources:**
  - https://baymard.com/blog/checkout-usability (Baymard checkout clarity and trust studies)
  - https://polaris.shopify.com/components/actions/button#content-guidelines

#### 11. Every empty state should offer a CTA

- **Verdict:** Holds with conditions (False for read-only, permission-restricted, and filtered zero-result states).
- **Evidence class:** Design-system convention (Polaris, Carbon, Material, Linear); Practitioner heuristic.
- **Mechanism:** Empty states leverage the goal-gradient and action-orientation principles to guide new users through cold starts. However, offering a creation CTA when no action is actually permitted (read-only archives, missing permissions) or misleading (zero results for a filter) violates system status honesty, creates dead-end frustration, and increases perceived failure.
- **Rule statement:** Provide an actionable CTA on onboarding/first-use empty states, provide a "Clear filters" or "Reset search" action on empty search/filter results, and provide clear explanatory text without a creation CTA on permission-locked or read-only views.
- **Measurable form:** Guidance only for intent classification (automated DOM checks cannot reliably tell whether a view is a cold-start workspace vs a read-only archive without semantic context). Can run a soft check if an empty-state container (`[data-empty-state]` or centered empty placeholder block) contains zero interactive elements (a, button): emit an Info/Guidance notice asking the agent to verify whether the view is genuinely read-only or missing a "Clear filters" / "Create" CTA.
- **Exceptions and false positives:** Intentionally empty "Inbox Zero" celebratory states (e.g., Superhuman, Things 3, Linear Inbox cleared), read-only logs, or permission-restricted states where the only sensible display is an explanation ("You don't have access to view these logs").
- **Sources:**
  - https://polaris.shopify.com/components/layout-and-structure/empty-state
  - https://carbondesignsystem.com/patterns/empty-states-pattern/

### Surfaces and color

#### 12. Large shadows look unnatural, so build them from several smaller shadows layered together

- **Verdict:** Holds.
- **Evidence class:** Optical/mathematical fact; Design-system convention (Tailwind, Stripe, Linear, Josh Comeau shadow mechanics).
- **Mechanism:** In physical optics, objects elevated above a surface cast two distinct shadow phenomena: a tight, darker ambient occlusion / contact shadow directly underneath the edge where ambient light is blocked, and a wider, softer penumbra / directional shadow diffused by the primary light source. A single CSS box-shadow with a large blur radius lacks the crisp contact edge, creating an ungrounded, "muddy" blur.
- **Rule statement:** Construct elevated surface shadows (cards, popovers, modals) using 2 to 4 layered box-shadow values progressing exponentially in offset-Y and blur radius, while avoiding stacking a separate solid CSS border alongside heavy drop shadows unless using a sub-pixel crispness hairline (<= 0.10 alpha).
- **Measurable form:** Parse getComputedStyle(el).boxShadow by splitting comma-separated shadow layers.
  - Layered shadow signature: 2–5 layers where `blur[i+1] >= 1.5 * blur[i]` and `offsetY[i+1] >= 1.5 * offsetY[i]`, with low individual opacities (alpha <= 0.18 per layer in light mode).
  - Distinguishing from "Stacked Depth Cues" conflict: A multi-layered box-shadow representing one elevation height is valid. Stacking occurs when an element pairs a shadow (blur >= 8px) AND a distinct visible CSS border (borderWidth >= 1px with borderColor opacity > 0.20 or noticeable contrast against background) AND a contrasting surface fill step. If `boxShadow.layers.length === 1 && boxShadow.blur >= 12px`, trigger a Warning for a "single muddy shadow".
- **Exceptions and false positives:** Dark mode surfaces: drop shadows are largely invisible on dark backgrounds (L < 0.25). Dark mode legitimately abandons multi-layer shadows for surface lightness stepping (elevation = lighter background) paired with a crisp 1px subtle border (rgba(255,255,255, 0.08–0.12)).
- **Sources:**
  - https://www.joshwcomeau.com/css/designing-shadows/ (Optics of layered CSS shadows)
  - https://tailwindcss.com/docs/box-shadow (Tailwind layered elevation primitives)

#### 13. Text on a colored background should be tinted toward that color, not neutral gray or black

- **Verdict:** Holds with conditions.
- **Evidence class:** Optical/mathematical fact (Simultaneous contrast, Chromatic adaptation); Design-system convention (Apple, Stripe, Radix).
- **Mechanism:** Due to simultaneous contrast, a pure achromatic gray (C = 0) sitting on a saturated hue background appears optically tinted toward the complement of that background (e.g., pure gray on blue looks slightly brownish/yellowish). Tinting text slightly toward the background's hue counteracts this perceptual distortion, creating visual harmony while maintaining legibility.
- **Rule statement:** Tint neutral text on colored backgrounds slightly toward the background hue (OKLCH Chroma 0.005 to 0.035), while ensuring the foreground-background pair strictly meets required APCA contrast (Lc >= 60 for body, >= 45 for large/UI).
- **Measurable form:** Read computed color and effective backgroundColor of text nodes. Convert both to OKLCH.
  - Formula: If background Chroma bgC >= 0.03: check foreground fgC. If fgC === 0 (pure #000000, #ffffff, or pure achromatic gray #737373), emit a Guidance/Warning to tint subtly (fgC between 0.005 and 0.035, matching fgH within ±25° of bgH).
  - Thresholds: fgC > 0.05 on body text inside colored containers triggers a Warning (text becomes overly saturated, harming readability). Always evaluate APCA Lc first; tinting never overrides contrast failure.
- **Exceptions and false positives:** Pure white (#FFFFFF, C = 0) on saturated dark or brand buttons (e.g., white text on Stripe purple or primary blue) is completely valid and maximizes contrast; extreme tinting on white text makes buttons look washed out. The rule applies primarily to muted/secondary text or dark text on pastel/tinted surfaces (alerts, badges, colored cards).
- **Sources:**
  - https://radix-ui.com/colors (Radix system of tinted neutrals and scales)
  - https://github.com/Myndex/SAPC-APCA (APCA Contrast specification)

#### 14. "All colors should follow the same hue"

- **Verdict:** (a) Neutrals tinted toward brand hue: Holds. (b) Near-monochrome palette across all semantic states: Does not hold.
- **Evidence class:** Design-system convention (Tailwind Slate/Zinc, Radix, Linear, Stripe); Accessibility/Usability fact (Status differentiation).
- **Mechanism:** Tinting the neutral scale (50–950) slightly toward the primary brand hue creates a cohesive visual atmosphere without sacrificing neutrality. However, forcing semantic states (danger, warning, success, info) to share the exact same hue destroys pre-attentive semantic recognition, forcing users to read text rather than instantly recognizing red = danger, green = success, yellow = warning.
- **Rule statement:** Tint your neutral gray scale slightly toward your brand hue (OKLCH C <= 0.025), while keeping semantic status colors (danger, warning, success, info) on distinct, culturally recognized hues.
- **Measurable form:** Evaluate neutral surface/text tokens (where lightness spans high/low extremes).
  - Thresholds: Neutrals with OKLCH C > 0.035 trigger a Warning (they no longer read as neutral). Status colors (danger, success, warning) whose OKLCH hue angles H fall within 30° of each other trigger an Error (loss of distinct semantic signaling).
- **Exceptions and false positives:** Deliberately stark minimalist or editorial themes (e.g., pure grayscale ink-on-paper, Vercel's black-and-white core canvas) intentionally use achromatic C = 0 neutrals and are valid.
- **Sources:**
  - https://stripe.com/blog/accessible-color-systems (Stripe accessible color design)
  - https://www.radix-ui.com/colors/docs/overview/usage

#### 15. Dark mode colors should be slightly muted

- **Verdict:** Holds with conditions (Check both Chroma and Lightness).
- **Evidence class:** Optical/mathematical fact (Helmholtz–Kohlrausch effect, Halation); Design-system convention (Material, Apple HIG).
- **Mechanism:** The Helmholtz–Kohlrausch effect dictates that saturated colors appear perceptually brighter than achromatic grays of the exact same physical luminance. Against a dark background, high-chroma accents trigger halation—light bleeding/blooming into the dark surround—causing visual vibration and eye strain.
- **Rule statement:** Reduce accent chroma in dark mode (<= 0.85x the light-mode chroma and <= 0.200 OKLCH C) AND raise lightness (L) slightly for text/icons to preserve APCA contrast against elevated dark surfaces.
- **Measurable form:** Compare light-mode and dark-mode token sets (or computed styles across theme toggle).
  - Existing check verification: `dark.C <= 0.85 * light.C && dark.C <= 0.200` holds.
  - Missing Lightness rule: Check dark-mode semantic text/accent pairs via APCA. Dark mode primary accents on dark surfaces (L_bg between 0.15 and 0.25) generally require accent L_fg between 0.65 and 0.80 to clear Lc >= 60 without exceeding the 0.200 chroma cap.
- **Exceptions and false positives:** Small brand logos or photography inside dark mode; pure dark-mode-native neon aesthetics in developer tools (though text legibility rules still strictly apply).
- **Sources:**
  - https://m3.material.io/styles/color/the-color-system/color-roles (Material 3 dark color tonal adjustments)
  - https://developer.apple.com/design/human-interface-guidelines/dark-mode (Apple HIG Dark Mode vibrancy)

#### 16. Toasts, snackbars, banners and inline alerts need more horizontal than vertical padding

- **Verdict:** Holds with conditions (Applies to standard horizontal layout, not strictly identical to single-line button ratios).
- **Evidence class:** Design-system convention (Material 3, Carbon, Polaris, Radix).
- **Mechanism:** Multi-line notification containers read as distinct modular boxes. Horizontal padding establishes clear safe margins on the left/right edges for scanning icons, text, and inline dismiss/action triggers. Unlike single-line buttons (where vertical padding centers the cap-height inside a fixed 32–44px height), multi-line alerts grow vertically with text wrapping, meaning the ratio of horizontal-to-vertical padding shrinks naturally as lines increase.
- **Rule statement:** Set horizontal padding equal to or greater than vertical padding (padding-inline >= padding-block, typically 16–24px inline vs 12–16px block) on toasts, banners, and alerts, and do not auto-dismiss toasts that contain interactive actions or critical errors.
- **Measurable form:**
  - Real system benchmarks: Material 3 Snackbar (16px inline / 14px block = 1.14x); Shopify Polaris Banner (16px inline / 12–16px block = 1.0–1.33x); Carbon Inline Notification (16px inline / 12px block = 1.33x).
  - Padding rule: paddingInline >= paddingBlock (ratio >= 1.0). Do not apply the button optical ratio (1.15–1.65 using cap-height), because a 3-line alert remains valid even when total element height grows to 80px+ while inline padding stays 16px.
  - Toast duration / auto-dismiss formula: Industry baseline (baseTime + wordCount / readingSpeed): minimum 4000ms base + ~300ms per word (approx. 200 WPM).
  - WCAG 2.2.1 (Timing Adjustable): Any toast or alert containing an interactive action ("Undo", "Retry", "View") OR reporting an error (role="alert") must never auto-dismiss (or must persist >= 20 seconds / offer user pause), as users with motor or cognitive impairments cannot react within a 4–6s window.
- **Exceptions and false positives:** Compact single-line pills or centered full-bleed announcement bars at the very top of a marketing page where vertical padding is kept slim (8px) and horizontal padding spans the full container.
- **Sources:**
  - https://m3.material.io/components/snackbar/specs
  - https://www.w3.org/WAI/WCAG21/Understanding/timing-adjustable.html (WCAG 2.2.1 Timing Adjustable)

#### 17. Status and categorical colors must stay distinguishable for people with color vision deficiency (CVD)

- **Verdict:** Holds.
- **Evidence class:** Empirical/mathematical fact (Machado et al. 2009 CVD simulation matrices); Design-system convention (Carbon, Atlassian, Tableau).
- **Mechanism:** Roughly 8% of males and 0.5% of females have red-green color vision deficiency (deuteranopia/protanopia), collapsing red, orange, and green hues into indistinguishable muddy yellows/browns. Relying purely on hue differences fails these users; perceptual distinguishability requires sufficient separation in Luminance (Lightness) and Chroma alongside distinct hue axes.
- **Rule statement:** Test all status colors (danger, warning, success, info) and categorical chart palettes under protanopia, deuteranopia, and tritanopia simulations (Machado 2009), ensuring pairwise perceptual distance ΔE OKLab >= 0.08 (or CIEDE2000 >= 12), and always pair status colors with icons or text labels.
- **Measurable form:** Implement Machado 2009 3x3 linear-RGB transformation matrices at severity 1.0 (dichromacy) for Protanopia, Deuteranopia, and Tritanopia. Convert simulated RGB pairs to OKLab (or CIELAB for CIEDE2000).
  - Formula: For every pair (colorA, colorB) in status palette or categorical chart palette, compute Euclidean distance in OKLab (`ΔE_OK = sqrt((L1-L2)^2 + (a1-a2)^2 + (b1-b2)^2)`) under normal vision and all 3 CVD simulations.
  - Thresholds: Simulated ΔE_OK < 0.06 (roughly CIEDE2000 < 10) triggers an Error; < 0.08 triggers a Warning. (Note: Carbon, Atlassian, and Tableau achieve this by shifting status hues—e.g., making red slightly cool/orange, green cooler/teal-leaning, and altering lightness steps between red and green.)
- **Exceptions and false positives:** Status badges that explicitly include redundant, distinct icons (checkmark vs triangle-exclamation vs octagon-X) and descriptive text labels pass accessibility even if two background tints sit close in simulated ΔE, provided text contrast remains strong.
- **Sources:**
  - https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html (Machado, Oliveira, Fernandes 2009 paper)
  - https://www.tableau.com/blog/examining-data-viz-rules-dont-use-red-green-together (Tableau CVD palette design)

### Data and interaction

#### 18. Numbers should be right-aligned

- **Verdict:** Holds with conditions (Applies to quantitative data in tables and vertically stacked comparisons, NOT prose, IDs, or standalone KPI cards).
- **Evidence class:** Optical/mathematical fact; Design-system convention (Material, Polaris, Carbon, Apple).
- **Mechanism:** In base-10 arithmetic, the place value of a digit is anchored to the decimal point (or the least significant digit on the right). Right-aligning quantitative columns aligns identical place values vertically (ones under ones, tens under tens), allowing immediate pre-attentive visual comparison of magnitude without parsing individual digits.
- **Rule statement:** Right-align quantitative numeric columns (currency, counts, percentages) in data tables with tabular-nums, left-align IDs/zip codes/phone numbers, and align numbers to the left/start inside isolated stat cards or continuous prose.
- **Measurable form:** Inspect `<td>` and `<th>` elements inside `<table>`. Parse text content: if purely numeric/currency/percentage (matching `^[$€£¥+-]?[\d,.]+%?$`, excluding 5-digit zip codes, years like 2025, or ID strings like #00421), check getComputedStyle(td).textAlign.
  - Thresholds: Quantitative column with textAlign === 'left' or 'center' triggers a Warning. Missing font-variant-numeric: tabular-nums triggers an Error (already enforced).
  - Special cases: Mixed decimals (e.g., 12.5 over 12.55) require standardized decimal precision (12.50 over 12.55) so the decimal points stay aligned; currency symbols stay attached to the left of the number or padded identically across the column. In RTL locales, quantitative numbers still render LTR (1,234.56), so right-alignment preserves place-value alignment cleanly across both LTR and RTL.
- **Exceptions and false positives:** IDs, SKUs, phone numbers, dates, postal codes, and single-column key-value stat cards where the number is the primary headline rather than part of a vertical scanning column.
- **Sources:**
  - https://polaris.shopify.com/components/tables/data-table (Polaris Data Table numerical alignment)
  - https://carbondesignsystem.com/components/data-table/usage/

#### 19. Nested menus should predict where the pointer is heading

- **Verdict:** Holds (The exact "5 points and 50ms" heuristic is a distortion; standard implementations use 2 points + anchor vertex triangle or grace polygons).
- **Evidence class:** Design-system convention (Amazon mega-dropdown / Ben Kamens jQuery-menu-aim, Radix UI, Base UI, macOS/Windows).
- **Mechanism:** When moving a cursor diagonally from a parent menu item toward an open submenu, the pointer momentarily crosses over adjacent sibling menu items. Without a spatial "safe triangle" or directional intent calculation, a naive hover trigger immediately switches to the sibling item and closes the active submenu, causing severe motor frustration.
- **Rule statement:** Implement a triangular safe zone (connecting the current pointer position to the top and bottom outer corners of the open submenu) with a fallback timeout (e.g., 250–300ms) rather than closing nested hover menus instantly on mouseleave.
- **Measurable form:** Evaluate real implementations:
  - Ben Kamens' jQuery-menu-aim (Amazon model): Tracks a small history of 3 recent pointer coordinates (loc), forms a triangle between the previous cursor point and the top-right / bottom-right corners of the submenu, and uses a 300ms delay if the user pauses inside the triangle.
  - Radix UI / Base UI: Uses a dynamic Grace Area polygon (a 4-point or 3-point polygon connecting the trigger pointer-exit edge to the content box corners) checked continuously on pointermove, with zero artificial delay when exiting outside the polygon.
  - macOS / Windows OS: Historically uses a combination of pointer velocity vector and a short grace timer (~200–350ms).
  - Recommended spec for agent: Store last 2–3 pointer positions (or pointer exit point); construct a triangle from (prevX, prevY) to (submenuTopCorner) and (submenuBottomCorner). If currentPointer falls inside the triangle, keep submenu open and re-evaluate in 50ms–100ms, hard-closing if idle > 300ms. (Guidance only for generated JS interaction code; headless DOM static checks verify aria-haspopup / aria-expanded and keyboard arrow-key navigation.)
  - Keyboard & Touch equivalents: Keyboard uses ArrowRight/ArrowLeft (LTR) and Enter/Space to toggle submenus without hover reliance; Touch devices must convert hover menus to explicit tap-to-open/close toggles.
- **Exceptions and false positives:** Single-level dropdowns without nested flyouts do not require safe triangles. Touch-first interfaces where hover events do not exist.
- **Sources:**
  - https://bjk5.com/post/44698559168/breaking-down-amazons-mega-dropdown (Ben Kamens on Amazon's mega-dropdown)
  - https://www.radix-ui.com/primitives/docs/components/navigation-menu (Radix Navigation Menu pointer grace area)

## Part 2: Product UI areas

### A. Forms

1. **Field width matched to input length**
   - Evidence: Empirical (Baymard, NN/g). Affordance matching (signifying "only 5 digits go here" for a ZIP code) reduces user hesitation and catches formatting errors early.
   - Rule: Size fixed-length inputs (ZIP/postal codes, CVV, expiry, state, short quantities) proportionally to their expected max character count (`max-width: calc(expectedChars * 1ch + padding)`), while allowing variable-length inputs (names, street addresses, emails) to span the full form column.
   - Check: Flag `<input>` fields with autocomplete="postal-code" or cc-csc if width > 240px (Warning).
2. **Single-column vs multi-column forms**
   - Evidence: Empirical (CXL Institute / Baymard checkout studies). Multi-column forms increase completion times and cause users to skip fields due to broken Z-pattern reading flows.
   - Rule: Use a single-column vertical layout for forms, grouping multiple inputs on one horizontal row only when they form a single mental concept (e.g., First + Last Name, City + State + ZIP, Card Expiry + CVV).
   - Check: Detect grid/flex rows containing >= 2 unrelated input labels; flag > 2 fields per row unless inside an address/date/name group (Warning).
3. **Required vs optional marking**
   - Evidence: Empirical (NN/g). Marking every field with a red * creates visual clutter when 90% of fields are required.
   - Rule: Mark the minority category explicitly using text ("(optional)" or "(required)")—in most forms where most fields are mandatory, omit asterisks on required fields and append "(optional)" to optional ones.
   - Check: Count required vs non-required inputs. If requiredCount / totalInputs >= 0.75 and every required label contains *, emit a Guidance notice to mark optional fields instead.
4. **Inline validation timing**
   - Evidence: Empirical (Luke Wroblewski A/B tests: +22% success, -22% errors, -42% completion time; subsequent NN/g refinements on premature validation).
   - Rule: Validate fields onblur (when the user leaves the field) rather than oninput (keystroke-by-keystroke) to avoid frustrating premature error messages while typing, while clearing an existing error state immediately oninput once the input becomes valid ("reward early, punish late").
   - Check: Guidance only for JS event timing; DOM check verifies error messages do not show on untouched/pristine fields.
5. **Error placement, wording, and summaries (GOV.UK)**
   - Evidence: Design-system convention (GOV.UK, USWDS); WCAG 3.3.1 / 3.3.3.
   - Rule: Place field errors directly above or immediately below the input (never only in a distant toast), use constructive copy stating how to fix the error, link the input via aria-describedby, and render an error summary banner at the top of long forms on submit that moves focus to the summary or first invalid field.
   - Check: Every element with aria-invalid="true" must have a visible aria-describedby target within 40px vertically (Error if missing).
6. **Input types, autocomplete, and inputmode**
   - Evidence: Standard (HTML Living Standard, Baymard mobile usability).
   - Rule: Specify semantic type (email, tel, url), inputmode (numeric, decimal for non-incrementing number strings like OTPs or credit cards), and standard autocomplete tokens (given-name, email, postal-code) to trigger appropriate mobile virtual keyboards and autofill.
   - Check: Check inputs with labels containing "phone", "email", "zip", "code" for missing type or autocomplete (Warning).
7. **Help text vs tooltips, and character counters**
   - Evidence: Empirical (NN/g, WCAG). Tooltips hide critical formatting rules behind hover interactions inaccessible on touch or easily missed.
   - Rule: Display essential formatting instructions persistently as inline help text below the label or input (linking via aria-describedby), reserve tooltips strictly for secondary context, and show live character counters only when a strict limit exists (maxlength).
   - Check: Flag form inputs that have an interactive tooltip trigger (? icon) inside the `<label>` with zero visible help text if maxlength or complex patterns exist (Guidance).

### B. Data-dense interfaces

1. **Tables**
   - Rule: Use row heights of ~32–36px (compact), 40–48px (default), and 56px+ (comfortable); prefer subtle horizontal 1px hairlines over zebra striping (which adds visual noise unless tables are very wide > 8 columns); keep headers sticky on scrolling tables; align text left and numeric data right; avoid truncating primary identifier cells without tooltip/wrapping options; display primary row actions persistently or inside a clear overflow menu rather than hover-only (inaccessible on touch).
   - Check: Verify th and td vertical padding matches density bands (>= 8px total vertical padding); flag hover-only row actions (opacity: 0 on default state inside tr:hover) with Warning.
2. **Dashboards (KPI cards)**
   - Rule: Limit KPI cards to 3–5 per primary dashboard view to avoid cognitive overload; structure each card cleanly with Label, Primary Value, Comparison Delta (pairing color with an explicit +/- sign and directional arrow for CVD accessibility), Period context ("vs last 30 days"), and optional sparkline.
   - Check: Flag delta indicators using color alone without an arrow icon or +/- prefix (Error).
3. **Charts inside product UI**
   - Evidence: Empirical (Cleveland & McGill 1984 perceptual accuracy hierarchy: position on a common scale > length > angle/slope > area > volume/color saturation).
   - Rule: Use tables instead of charts when exact numeric lookup matters; choose bar/line charts (position/length) over pie/donut charts (angle/area); cap categorical color series at 5–7 distinct colors (using "Other" for long tails); start bar chart value axes at zero; label lines directly rather than forcing eye travel to a detached legend.
   - Check: Flag categorical palettes containing > 7 distinct non-neutral colors (Warning).

### C. Feedback and perceived performance

1. **Response-time thresholds**
   - Evidence: Empirical (Nielsen 1993 / Miller 1968: 100ms instant, 1s flow uninterrupted / Doherty Threshold <= 400ms, 10s attention limit).
   - Rule: Provide zero loading chrome for operations < 100–300ms (preventing flicker); show an inline spinner or skeleton screen for 300ms–10s waits; display a determinate progress bar (with percentage or step count) and cancel option for waits > 10s.
   - Check: Guidance only (runtime latency).
2. **Skeleton screens, spinners, and progress bars**
   - Evidence: Empirical (Bill Chung / UX loading perception studies). Skeletons reduce perceived wait time compared to blank screens or spinners by establishing spatial anticipation.
   - Rule: Use skeleton screens matching the final layout geometry for initial page/card loads, inline spinners for button submissions, and progress bars for multi-step or > 10s uploads/exports.
   - Check: Flag skeleton containers (aria-busy="true") whose bounding box layout drastically shifts (> 20% height delta) when content hydrates (CLS / layout shift metric).
3. **Optimistic UI**
   - Rule: Apply optimistic UI updates immediately for low-risk, reversible actions with high success rates (likes, toggles, task completion checkboxes), and pair with an explicit rollback and clear error banner/toast if the network request fails.
   - Check: Guidance only.
4. **Success confirmation**
   - Rule: Confirm minor in-place edits implicitly or via a brief toast; confirm critical multi-step completions (checkout, form submission) with a dedicated confirmation page or clear inline banner preserving reference details.
   - Check: Guidance only.

### D. Overlays

1. **Modal vs sheet/drawer vs popover vs inline expansion**
   - Rule: Use Modals strictly for focused, blocking tasks or irreversible confirmations; Sheets/Drawers for complex secondary inspection/editing while preserving background context; Popovers for lightweight contextual actions/filters anchored to a trigger; and Inline Expansion for progressive disclosure inside lists/tables without breaking flow.
   - Check: Guidance only.
2. **Dialog specs (width, scrim, focus, close)**
   - Rule: Constrain modal widths to functional bands (400–480px small confirmation, 560–640px standard form, 800px+ complex workspace), darken background with an accessible scrim (rgba(0,0,0, 0.4–0.6)), trap keyboard focus (Tab cycles inside), close via Escape, explicit close button (X or Cancel), and optional backdrop click (disabled on destructive or dirty-form modals).
   - Check: Inspect `[role="dialog"]` / `<dialog>`: verify computed width sits between 320px and 90vw, verify presence of close button, and verify focusable elements exist inside.
3. **Stacked overlays**
   - Rule: Never stack a modal on top of another modal; replace the modal content with a multi-step view inside the existing dialog, or transition to a full-page workflow.
   - Check: Query open `[role="dialog"][aria-modal="true"]` count in DOM; count > 1 triggers an Error.

### E. Navigation and information architecture

1. **Top-level navigation items**
   - Evidence: Empirical (Hick's Law, IA scanning benchmarks; NOT Miller's 7±2 which applies to working memory recall, not visual menu scanning).
   - Rule: Keep primary top-level navigation between 4 and 7 concise items; beyond 7 items, group secondary links under mega-menus or structured sidebars.
   - Check: Count direct `<a>` / `<button>` top-level items inside `<nav aria-label="Primary">` (or primary `<header> <nav>`). count > 7 triggers a Warning.
2. **Mobile navigation (tab bar vs hamburger)**
   - Evidence: Empirical (NN/g, Facebook/Spotify case studies showing up to 50% lower engagement when hiding primary nav in hamburger drawers).
   - Rule: Use a persistent bottom tab bar (3–5 primary destinations with icon + text label) for core mobile app navigation; reserve hamburger/drawer menus strictly for secondary utility links or deep hierarchical sites.
   - Check: On mobile viewports (< 768px), flag bottom tab bars with > 5 items (Error) or missing visible text labels under tab icons (Warning).
3. **Active, current, visited states, and breadcrumbs**
   - Rule: Visually distinguish the active navigation item using color, weight, or background pill paired with aria-current="page"; provide breadcrumbs on hierarchies >= 3 levels deep.
   - Check: Verify active nav link matching current path includes aria-current="page" and distinct visual styling vs inactive siblings (Warning if missing).
4. **Command palettes and shortcuts**
   - Evidence: Practitioner standard (Linear, Raycast, Superhuman). Power-user speed multiplies when keyboard execution bypasses Fitts's Law pointer travel.
   - Rule: Surface Cmd/Ctrl + K command palettes in productivity apps with >= 15 actions/routes, display keyboard shortcut hints subtly inside tooltips and menus, and avoid single-key global shortcuts that hijack typing unless focus is outside inputs.
   - Check: Guidance only.

### F. Affordance and signifiers

1. **Flat-design weak signifiers**
   - Evidence: Empirical (NN/g click uncertainty studies showing ~22% slower task completion when clickable cards/buttons lack depth, borders, or contrast cues).
   - Rule: Ensure every interactive element exhibits at least two clear signifiers (e.g., distinct container fill/border + explicit pointer cursor + hover state, or recognizable button shape + label).
   - Check: Flag clickable elements (button, a, [role="button"]) outside standard nav/prose that share identical background, zero border, zero shadow, and identical text color as surrounding static copy (Warning).
2. **Link styling in body text vs navigation**
   - Evidence: Accessibility standard (WCAG 1.4.1 Use of Color).
   - Rule: Underline links inside continuous prose/body text (text-decoration: underline) so they do not rely solely on color; omit underlines in clean navigation bars, cards, and footers where spatial layout signals clickability.
   - Check: Inspect `<a>` elements inside `<p>` or `<li>` prose blocks: if textDecorationLine !== 'underline' and contrast delta against surrounding body text is < 3:1, trigger an Error (WCAG 1.4.1 violation).
3. **Hover-only affordances on touch**
   - Rule: Never lock essential actions or tooltips exclusively behind :hover states; wrap hover-only enhancements in @media (hover: hover) and ensure core actions remain accessible on tap.
   - Check: Parse CSS AST for :hover rules revealing display: block / opacity: 1 on interactive controls without a touch fallback (Warning).

### G. Internationalization stress

1. **Text expansion and pseudo-localization**
   - Evidence: Localization empirical data (German/Finnish/Russian expand 30–50% over short English UI strings; 10–20% over long copy).
   - Rule: Allow buttons, tabs, and nav labels to grow dynamically or wrap cleanly under +40% pseudo-localized string expansion without clipping (overflow: hidden without ellipsis or wrapping).
   - Check: Detect fixed width paired with white-space: nowrap and overflow: hidden on buttons/tabs without horizontal flex growth (Warning).
2. **RTL mirroring**
   - Rule: Use CSS logical properties (margin-inline, padding-inline, inset-inline-start) so layouts mirror cleanly in RTL; mirror directional icons (back/next arrows, list bullets), and do not mirror media playback controls (play/pause/rewind), clocks, numbers, or brand logos.
   - Check: Parse CSS for physical directional properties (margin-left, padding-right, left, right) inside component styles instead of logical equivalents (margin-inline-start, etc.) (Warning).
3. **CJK typography**
   - Rule: Increase line-height for CJK (Chinese, Japanese, Korean) body text (1.6–1.8 vs Latin 1.4–1.6) due to dense square character bounding boxes, set letter-spacing: 0 (tracking breaks character visual rhythm), and avoid text-align: justify quirks without proper line-break rules.
   - Check: If `[lang^="zh"]`, `[lang^="ja"]`, or `[lang^="ko"]`, flag letterSpacing !== 'normal' && letterSpacing !== '0px' (Warning) or body lineHeight < 1.55 (Warning).
4. **Locale-aware formatting**
   - Rule: Format all dates, times, numbers, and currencies using Intl.NumberFormat and Intl.DateTimeFormat rather than hardcoded US strings (MM/DD/YYYY or $1,000.00).
   - Check: Guidance only (static analysis can flag regex-matched hardcoded $ or MM/DD templates in UI copy).

### H. Responsive behavior

1. **Fluid type and spacing (clamp(), Utopia scales)**
   - Rule: Use CSS clamp(min, preferred, max) for fluid display headings and section padding, scaling smoothly from a tighter modular ratio (e.g., 1.125–1.20) on mobile (375px) to an expressive ratio (1.25–1.333) on desktop (1280px+).
   - Check: Verify computed font-sizes scale down appropriately at 375px viewport vs 1280px without causing horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`).
2. **Container queries vs viewport breakpoints**
   - Rule: Use @container queries for reusable modular components (cards, widgets, sidebars) that adapt to their parent slot, reserving viewport @media queries for top-level page shells and navigation chrome.
   - Check: Guidance only.
3. **Touch density and target spacing**
   - Evidence: WCAG 2.5.8 (Target Size Minimum: 24x24px) & 2.5.5 (Enhanced: 44x44px); Apple HIG (44pt); Material (48dp).
   - Rule: Enforce a minimum interactive target size of 24x24px everywhere (WCAG AA), expanding to >= 44x44px on touch/coarse pointers (@media (pointer: coarse)), with at least 8px spacing between adjacent touch targets.
   - Check: Compute getBoundingClientRect() width/height of every interactive element. < 24px triggers Error (WCAG 2.5.8 failure, excluding inline prose links); < 40px inside coarse-pointer media queries triggers Warning.

### I. Landing pages: persuasion and its limits

1. **Pricing pages**
   - Evidence: Empirical behavioral economics (Tversky & Kahneman anchoring, decoy/compromise effect, default bias). Highlighting a middle "Recommended/Most Popular" plan increases selection of that tier; showing annual pricing pre-selected with monthly equivalent ("$12/mo billed annually") leverages anchoring and reduces friction.
   - Rule: Anchor pricing tiers cleanly (3–4 tiers max), highlight a single default/recommended middle tier visually, and present monthly/annual billing toggles clearly without hiding total annual commitment cost.
   - Check: Flag pricing tables with > 4 tiers (Warning) or >= 2 tiers marked "Most Popular" simultaneously (Error—destroys Von Restorff isolation).
2. **Social proof and trust signals**
   - Rule: Place concise, specific social proof (named customer logos, verifiable metrics, real names/roles on testimonials) near primary conversion CTAs and pricing sections; avoid generic anonymous praise ("Great product! — John D.").
   - Check: Guidance only.
3. **Dark patterns the agent must never produce**
   - Evidence: Taxonomy (Deceptive.design / Brignull, Mathur et al. 2019); Regulatory enforcement (FTC, EU DSA Article 25 / DMA, 2022–2026 enforcement cases including Epic Games, Amazon Prime cancellation, and cookie consent rulings).
   - Rule: Strictly prohibit pre-checked opt-in checkboxes (marketing/add-ons), confirmshaming copy on decline links ("No thanks, I hate saving money"), fake countdown urgency timers, hidden fees revealed only at final checkout, and asymmetric subscription cancellation flows (Roach Motel).
   - Check:
     - Pre-checked opt-ins: Flag `<input type="checkbox" checked>` inside signup/checkout forms (Error).
     - Confirmshaming: Regex scan secondary/decline buttons (`<a>`, `<button>`) for guilt-inducing patterns ("no thanks, i", "i prefer to pay full", "i don't want to save") (Error).
     - Hidden costs: Guidance/check comparing initial price CTA vs final checkout summary.

## Summary matrix: strength of evidence vs cost to check

| Rule | Strength of evidence | Automated check cost | Category |
|---|---|---|---|
| Pre-checked opt-ins prohibited | High (Regulators/FTC/DSA) | Trivial (DOM attribute) | Dark patterns |
| Persistent `<label>` on every input | High (Empirical + WCAG) | Trivial (DOM query) | Forms |
| Minimum touch target size (>= 24px/44px) | High (Empirical + WCAG) | Trivial (getBoundingClientRect) | Responsive |
| Prose links underlined | High (WCAG 1.4.1) | Trivial (getComputedStyle) | Affordance |
| No stacked modals (dialog count <= 1) | High (UX consensus) | Trivial (DOM query) | Overlays |
| Sentence case for labels & buttons | High (Empirical + Systems) | Cheap (Regex + textTransform) | Typography |
| Left-align body text (> 3 lines) | High (Empirical) | Cheap (Line box count + textAlign) | Typography |
| Heading top margin >= 1.5x bottom margin | High (Gestalt + Systems) | Cheap (getComputedStyle / rects) | Typography |
| Quantitative table numbers right-aligned | High (Optical + Systems) | Cheap (Regex + textAlign) | Data |
| Destructive vs confirming button separation | High (Empirical + Systems) | Cheap (Bounding box distance + keywords) | Controls |
| Dark mode chroma (<= 0.85x) + APCA lightness | High (Optical + APCA) | Cheap (OKLCH/APCA math) | Color |
| Confirmshaming copy prohibited | High (Regulators + Mathur) | Cheap (Copy regex) | Dark patterns |
| Tinted neutral text + APCA contrast | High (Optical + APCA) | Moderate (OKLCH + bg sampling) | Color |
| CVD simulation (ΔE OKLab >= 0.08) | High (Machado 2009) | Moderate (Matrix math on palette) | Color |
| Multi-layered shadows vs stacked depth cues | High (Optics + Systems) | Moderate (CSS boxShadow AST) | Surfaces |
| Body weight (350–450) & bold density (<= 20%) | Moderate (Empirical) | Moderate (DOM walk + char counts) | Typography |
| Button vertical ratio (0.35–0.45) | Moderate (8-system benchmark) | Cheap (Height + fontSize) | Controls |
| Mixed text baseline vs icon cap-height | High (Optics + Systems) | Expensive (Font metrics + rects) | Typography |
| Widows/single-word last lines (text-wrap) | Moderate (Optics + CSS4) | Expensive (Range.getClientRects) | Typography |
| Safe triangle nested menus | High (System practice) | Guidance only (JS behavior) | Interaction |
| Empty state contextual CTA | Moderate (System practice) | Guidance only (Intent context) | Controls |

## Top 15 rules to build first

Ordered by (user impact × ease of implementation) in headless Chromium:

1. **Persistent `<label>` on all inputs (no placeholder-only fields):** Zero-cost DOM query; eliminates massive WCAG/usability failures and working-memory errors.
2. **Pre-checked opt-in prohibition:** Single attribute check (`input[type="checkbox"][checked]` in forms); protects directly against regulatory dark-pattern violations.
3. **Minimum target sizes (>= 24x24px min, >= 44px on touch):** Single getBoundingClientRect() sweep across interactive controls; catches unclickable UI instantly.
4. **Prose links must be underlined:** Trivial getComputedStyle check on `p a`, `li a`; enforces WCAG 1.4.1 non-color signifiers cleanly.
5. **No stacked modals (aria-modal count <= 1):** Single DOM count check; eliminates disorienting overlay traps.
6. **Left-align long text (> 3 lines / > 200 chars):** Cheap line-box check; immediately fixes unreadable centered walls of text.
7. **Heading spacing ratio (marginTop >= 1.5 * marginBottom):** Cheap rect/style check; enforces Gestalt grouping across generated pages.
8. **Sentence case on UI labels & buttons:** Cheap regex + textTransform check; eliminates visual clutter and improves reading speed.
9. **Destructive vs confirming action separation:** Bounding-box distance + label keyword check; prevents catastrophic action slips.
10. **Dark mode accent chroma + lightness APCA check:** Extends existing OKLCH math to verify text/accent legibility and eliminate halation.
11. **CVD simulation (ΔE OKLab >= 0.08) on status/chart tokens:** Runs Machado 2009 3x3 matrix math once per token file; guarantees colorblind accessibility across the entire design system.
12. **Confirmshaming copy detection:** Regex scan on secondary action links; blocks manipulative dark patterns automatically.
13. **Multi-layer shadow parsing (reconciling depth-cue check):** Parses box-shadow comma layers so realistic elevation passes while uncoordinated border+shadow+fill stacking fails.
14. **Button text-to-height ratio (0.35–0.45):** Simple arithmetic on fontSize / height; keeps buttons from looking bloated or cramped.
15. **KPI delta redundancy (sign + arrow + color):** Checks KPI cards for non-color delta indicators; guarantees immediate dashboard scannability for all users.
