# Deep research prompt: craft and product UI rules

Paste everything below the line into Gemini Deep Research. Save the report as `docs/research/craft-and-ui-rules.md`.

---

# Research brief: UI craft heuristics and product UI patterns, turned into rules an agent can follow and a checker can measure

## Output format

Text only. No charts, graphs, diagrams, images, infographics or generated visuals of any kind. Use headings, prose, bullet lists and plain markdown tables. Write formulas as plain text or inline code.

## Context

I build `design-agent`, an MCP server that has an LLM agent produce design systems: DTCG tokens, a component kit, product screens and landing pages. The checks run on tokens and on the rendered DOM in headless Chromium:
- `getComputedStyle`, bounding boxes and text line boxes
- font metrics (cap-height and x-height read from the font files)
- OKLCH and APCA color math, and parsed CSS

A rule has to be either computable from that data or written as guidance in the agent's reference docs.

Part 1 lists heuristics I collected from practitioner content. Some are probably sound, some are half-true, and some may be folklore. Part 2 lists product UI areas with little or no coverage. Before I build anything, I need to know what holds up, what evidence supports it, where it breaks, and how to state it as a rule with thresholds.

## Already enforced (do not re-derive; flag only if the evidence contradicts a value)

- Display text (>= 36px) line-height 0.98–1.18; headings 1.05–1.35; body 1.4–1.6; line length 45–75 characters.
- `font-variant-numeric: tabular-nums` on numeric data; guidance says right-align numeric table columns.
- Button labels: warning on vague labels ("Submit", "OK"); guidance says verb plus object.
- Dark mode: accent chroma <= 0.85x the light value and <= 0.200 OKLCH C.
- Control padding: horizontal/vertical optical ratio 1.15–1.65 computed from cap-height; pill padding-inline >= 0.45x height.
- Spacing: the gap between groups is at least 1.5x the largest gap inside a group, and each label sits closer to its own control than to any other.
- Guidance only (no check yet):
  - left-align body text and center only short isolated text
  - sentence case for labels
  - tint neutral text toward the background hue
  - every input has a `<label>`
  - empty states take an action (planned)
- One depth cue per resting surface (fill step, border or shadow, not stacked). The anti-slop list also names "stacked shadows" as decoration.

## Part 1: heuristics to evaluate

### Typography
1. **Long paragraphs should be left-aligned, not centered.** Find the length (characters, lines or measure) at which centered text loses reading speed or comprehension. Are there legitimate exceptions, such as hero subheads, quotes, short marketing blocks or RTL text?
2. **Body text should be regular weight, so bold can mark key words.** What weight range suits body copy across typefaces, given that "regular" differs between fonts (for example Inter 400 versus a light-cut 400)? Does bold emphasis inside body text help scanning, and when does too much bold cancel itself out (a density limit)?
3. **Mixed text sizes on one line or row should share a baseline unless told otherwise.** Cover a price next to a unit, a heading next to a meta link, and a label next to a large value. Compare baseline alignment with cap-height-center and box-center alignment. When is each one correct, including for icons?
4. **Headings need more space above than below, so they group with their content.** Is there a documented ratio, such as 2:1 or 1.5:1? How do top design systems and editorial typographers express it (margin-block, rhythm units)?
5. **Labels use sentence case.** What is the evidence on readability and scanning for sentence case versus title case versus all caps in UI labels, buttons and headings? Which major systems require sentence case, and where do they allow exceptions?
6. **Headline line breaks and optical alignment.** Cover:
   - widows and single-word last lines
   - `text-wrap: balance` and `pretty`: browser support, and when balance looks worse
   - hanging punctuation and optical margin alignment for quotes and bullets
   - optical centering of asymmetric glyphs (a play triangle in a circle, an arrow in a button)

   Which of these can be detected from line boxes and glyph bounds?

### Controls and states
7. **"Button text should fill about half the button; make the button smaller, not the text bigger."** This claim is ambiguous, so evaluate both readings:
   - (a) label width compared with button width;
   - (b) text size compared with button height (font-size / height, or cap-height / height).

   Pull the actual button specs from Material 3, Apple HIG, Carbon, Atlassian, Polaris, Spectrum, Radix Themes, Linear, Stripe and Vercel, and compute the ratios. Is there a consistent band?
8. **Destructive actions should sit far from confirming actions such as Save.**
   - Cover the evidence on slips (Norman, Reason) and the effect of target distance on error rates (Fitts).
   - Cover platform placement: macOS and HIG dialog order, Material dialogs, GOV.UK, Polaris and Carbon danger patterns.
   - Should separation be expressed in pixels, as a different visual group, as a different button style or as a confirmation step? What minimum separation is defensible?
   - When is undo better than a confirmation dialog, and what does the evidence say about confirmation dialogs that people click through by habit?
9. **Placeholders are no substitute for labels, because people forget what the field was once they start typing.** Gather the evidence (NN/g, Baymard, WCAG, working-memory research). Also cover floating labels: do they solve the problem or bring new ones?
10. **Buttons should say what they do. "Pay $42.00" beats "Submit" on a payment form.** What evidence covers specific labels that include the outcome, amount or object (conversion, error rates, trust at checkout)? How specific is too specific, and what about long labels, localization and dynamic amounts?
11. **Every empty state should offer a CTA.** When is a CTA wrong, as in no-results, filtered views, permission-limited views and read-only archives? What should replace it?

### Surfaces and color
12. **Large shadows look unnatural, so build them from several smaller shadows layered together.** Explain the optics: real shadows combine a tight contact shadow and a soft ambient shadow. Cover:
    - the layered `box-shadow` technique: layer count, how offset and blur progress, opacity per layer
    - how it differs from stacking separate depth cues (shadow plus border plus fill)
    - how to tell the two apart in a measurable way, so the rules do not conflict
13. **Text on a colored background should be tinted toward that color, not neutral gray or black.** What is the perceptual basis (simultaneous contrast, chromatic adaptation, harmony)? How much chroma should the text carry while keeping APCA contrast? Give a formula if one exists.
14. **"All colors should follow the same hue."** This claim is ambiguous, so evaluate both readings:
    - (a) neutrals tinted toward the brand hue;
    - (b) a near-monochrome palette.

    How do top systems handle neutral tinting (how much chroma, which hue), and how does that fit with status colors (danger, warning, success), which need distinct hues?
15. **Dark mode colors should be slightly muted.** Check the existing rule (chroma <= 0.85x of light) against the evidence: the Helmholtz–Kohlrausch effect, halation, and Material and Apple dark palettes. Should lightness change as well as chroma?
16. **Toasts, snackbars, banners and inline alerts need more horizontal than vertical padding.**
    - Pull real values from major systems and compute the ratio.
    - Does it follow the same optical rule as buttons, or does a multi-line surface need a different one?
    - How long should a toast stay on screen? Is there a formula based on reading speed (words per minute plus a base time)?
    - When should a toast never dismiss itself (errors, actions, WCAG 2.2.1)?
17. **Status and categorical colors must stay distinguishable for people with color vision deficiency.** How should a checker simulate protanopia, deuteranopia and tritanopia (Machado 2009, Brettel, Viénot)? What minimum difference (ΔE OKLab or CIEDE2000) should danger, warning, success and info, or chart series, keep under simulation? How do Carbon, Atlassian and Tableau design their palettes for this?

### Data and interaction
18. **Numbers should be right-aligned.** Where does this apply (table columns, stat cards, forms, single values in prose)? Cover decimal alignment, currency symbols, mixed units, and RTL locales.
19. **Nested menus should predict where the pointer is heading, so a diagonal move toward a submenu does not close it.** The heuristic I collected says "use 5 points to triangulate the mouse position and a 50ms check."
    - Find what real implementations do: Amazon's mega-dropdown and Ben Kamens' jQuery-menu-aim (how many pointer samples, what delay), Radix and Base UI "safe triangle" or grace areas, and the macOS and Windows submenu behavior.
    - Report the actual parameters and their rationale, then give a recommended spec: pointer samples, timeout and polygon.
    - Cover keyboard and touch equivalents too.

## Part 2: product UI areas

### A. Forms
- Field width matched to the expected input length (postcode compared with street address). What does the evidence say (Baymard, NN/g)?
- Single-column compared with multi-column forms; when to group fields on one row.
- Required compared with optional marking: which one to mark, and the evidence.
- Inline validation timing: on input, on blur, or on submit. Cover Wroblewski's studies and later work, and premature error messages.
- Error message placement, wording and focus handling; error summaries (GOV.UK).
- Input types, `autocomplete` tokens and `inputmode` for mobile keyboards.
- Help text compared with tooltips, and character counters.

### B. Data-dense interfaces
- Tables: row height per density level; dividers compared with zebra stripes compared with no separators; alignment per data type; truncation and wrapping; sticky headers and first columns; sortable header signifiers; row actions (hover-only compared with always visible).
- Dashboards: KPI card anatomy (value, delta, period, sparkline), how many KPIs per view, and how to show a delta (color plus sign plus arrow).
- Charts inside product UI: when a chart beats a table, categorical palette size limits, and axis and label rules. Cover Cleveland & McGill's ranking of perceptual tasks and what it implies for chart choice. (Describe these in text; do not draw charts.)

### C. Feedback and perceived performance
- Response-time thresholds (100 ms, 1 s, 10 s; the Doherty threshold) and what each one requires the UI to show.
- Skeleton screens, spinners and progress bars: when each fits, and the evidence on perceived wait.
- Optimistic UI: when it is safe, and how to roll back.
- Success confirmation: inline compared with toast compared with page, and how to tell the patterns apart.

### D. Overlays
- Modal compared with sheet compared with popover compared with an inline expansion: decision criteria.
- Dialog width bands, scrim opacity, focus trapping and how a dialog closes.
- Stacked overlays: why to avoid them and what to use instead.

### E. Navigation and information architecture
- Number of top-level navigation items and the evidence behind it (beyond the misapplied 7±2).
- Mobile navigation: bottom tab bars compared with hamburger menus. What do the NN/g and Baymard data show about discoverability?
- Active, current and visited states; breadcrumbs; back behavior.
- Command palettes and keyboard shortcuts in products like Linear, Raycast and Superhuman: when they pay off, and how to surface them.

### F. Affordance and signifiers
- The flat-design evidence (NN/g's study of weak signifiers): which visual cues make something read as clickable.
- Link styling inside body text compared with navigation, and whether underlines are needed.
- Hover-only affordances on touch devices.

### G. Internationalization stress
- Text expansion by language (German, Finnish, Russian against English) and how to test layouts with pseudo-localization.
- RTL mirroring: what mirrors (layout, directional icons) and what does not (media controls, numbers, logos).
- CJK typography: line height, no letter-spacing, line breaking.
- Locale-aware number, date and currency formatting.

### H. Responsive behavior
- Fluid type and spacing scales (`clamp()`, Utopia-style scales): the ratio at the smallest and largest viewports.
- Container queries compared with viewport breakpoints for components.
- Pointer compared with touch density (`pointer: coarse`), and target spacing.

### I. Landing pages: persuasion and its limits
- Pricing pages: anchoring, decoy plans, a highlighted default plan, monthly compared with annual toggles. Which effects have evidence in software pricing, and how large are they?
- Social proof and trust signals: placement, specificity (named customers, numbers), and when they backfire.
- Dark patterns the agent must never produce: use the deceptive.design taxonomy, Mathur et al. 2019, FTC and EU DSA/DMA guidance, and the 2022–2026 enforcement cases. Turn the list into checks where possible: pre-checked opt-ins, confirmshaming copy, fake urgency timers, hidden costs.

## Psychology and high-end practice

For each item, name the perceptual or cognitive mechanism behind it if one exists, for example:
- Gestalt proximity and common region
- processing fluency and working-memory load
- recognition over recall
- Fitts's and Hick's laws
- the Von Restorff effect
- slips compared with mistakes
- loss aversion, anchoring and social proof
- the goal-gradient effect and the peak-end rule
- perceived quality and trust

Where you can, show how premium products (Stripe, Linear, Apple, Vercel, Arc, Things, Notion, Figma, Airbnb, Shopify Polaris) apply or break each item, with measured values from their shipped CSS or docs, not impressions.

## Required output, per item

1. **Verdict** (Part 1 only): holds / holds with conditions / does not hold / folklore.
2. **Evidence class**, kept separate: empirical study (cite the study, n and effect), optical or mathematical fact, design-system convention (name the systems), practitioner heuristic, or no evidence found.
3. **Mechanism**: the psychology behind it, in one or two sentences.
4. **Rule statement**: one sentence the agent can follow.
5. **Measurable form**: what to read from the rendered DOM, tokens or copy; the formula; and warning and error thresholds with their source. If it cannot be measured reliably, mark it as guidance only.
6. **Exceptions and false positives**: the cases where an automated check would be wrong.
7. **Sources**: URLs, preferring primary sources (papers, official design-system docs, NN/g or Baymard studies, regulator guidance) over blog posts.

End with:
- a plain markdown table ranking every rule by (a) strength of evidence and (b) how cheaply it can be checked automatically;
- the 15 rules worth building first, ordered by user impact multiplied by how cheaply each can be checked;
- any conflict with the "already enforced" rules above.
