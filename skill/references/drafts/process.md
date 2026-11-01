# Senior designer process playbook (draft)

Scope: process, rationale, critique. Typography and color depth are covered elsewhere. Existing hard rules (tokens, contrast, hit targets, states, concentric radii) live in `core-rules.md`; this file does not repeat them.

Source tags: `[F]` page was fetched and read in this research pass. `[S]` claim comes from a search-result summary only; verify before relying on it. `[Syn]` synthesis of the cited sources; the specific number or wording is this playbook's own heuristic, not a studio's claim.

## 1. How a senior designer works on a brief

### 1.1 Questions to settle before designing
Ask the user the unknowns; propose an answer for each and let them correct it. Do not start tokens until each has an answer or an explicit "unknown, assume X".

- **Job.** What one job does this product do for the user? Anchor the team on a single core customer job. ([Work & Co report](https://www.work.co/the-work-and-co-approach-to-superior-digital-products-report) [F])
- **Three lenses.** What do people want, what must the organization get, what is technically feasible? ([IDEO design thinking](https://designthinking.ideo.com/) [F])
- **Audience and context.** Who uses it, on which device, in which place, with what familiarity? ([GOV.UK design principles](https://www.gov.uk/guidance/government-design-principles) [F])
- **Success criteria.** What observable outcome means the design worked? Write it as something checkable on a screen or in a flow. ([NN/g critique](https://www.nngroup.com/articles/design-critiques/) [F]: agree on objectives and user needs first, otherwise feedback turns subjective.)
- **Appetite.** How much time or scope is the user willing to spend? Treat it as a design input, not an estimate. ([Shape Up](https://basecamp.com/shapeup) [F])
- **Constraints.** Platforms, existing brand assets, tech stack, legal copy, content that already exists, deadline. ([Work & Co report](https://www.work.co/the-work-and-co-approach-to-superior-digital-products-report) [F]: fixed timelines force decisions.)
- **Brand.** Existing marks, voice, and what the brand must never look or sound like. Ask for 2 to 4 concrete traits per reference (already required by `SKILL.md`).
- **Non-goals.** What will this product refuse to do? ([Figma on Linear](https://www.figma.com/blog/karri-saarinens-10-rules-for-crafting-products-that-stand-out/) [F]: opinionated design for a specific user and purpose; products for everyone rarely excel.)

### 1.2 Framing the concept
- Restate the brief as a problem statement in one sentence, then a concept in one sentence. The Double Diamond separates understanding the problem (Discover, Define) from generating answers (Develop, Deliver); do not mix them. ([Design Council](https://www.designcouncil.org.uk/our-resources/the-double-diamond/) [F])
- A concept is a rule that decides later choices, not a mood. Test: can it answer "should this card have a shadow?" If not, it is a mood. [Syn]
- Write 3 concrete visual consequences of the concept (for example "borders instead of shadows", "one saturated accent used only for the primary action"). These become the traits the critique checks.
- A strong identity is a platform for what follows, not a finished object. Frame a system, not a single screen. ([Pentagram, brand identity](https://www.pentagram.com/work/discipline/brand-identity) [F])

### 1.3 How many directions, and how to choose
Studios publish no fixed number. Evidence points to broad internal exploration and a narrow, opinionated presentation.
- Linear's redesign lead produced hundreds of screens in Figma, tested linked prototypes, and settled on one direction before building. ([Linear redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) [F])
- Work & Co shows working prototypes instead of decks and reviews them live. ([Behance interview](https://www.behance.net/blog/the-brute-force-school-of-design-prototyping-over-presentations) [F])
- A design sprint has each person sketch alone, critiques the sketches, then merges the strongest scenes into one storyboard. ([GV Sprint](https://www.gv.com/sprint/) [F])
- Huge said it would drop an idea once the process showed it was not working. ([Technical.ly](https://technical.ly/uncategorized/better-process-better-product-huge-unique-client-work/) [S])

Rules for the agent [Syn]:
1. Explore 3 directions that differ on one named axis each (density, tone, structure), not 3 recolors.
2. Render each as the same real screen (the hardest one), not a swatch.
3. Score each against the success criteria and the brief's non-goals, with a one-line reason per score.
4. Present one recommended direction plus the other two as a short comparison; the user can switch at the `tokens` gate.
5. Delete a direction when it fails a criterion; record why in the decision log (section 3).

## 2. Studio and team patterns

Evidence quality varies. Where a studio publishes little about process, the paragraph says so.

- **Pentagram.** Independently owned, 23 partners who all design; the owners make the work and are each client's main contact, so senior judgment sits in the work, not above it. ([Pentagram about](https://pentagram.com/about) [F]) Its identity page frames identity as organic but not accidental, and describes strong brands as consistent without being uniform. ([Pentagram, brand identity](https://www.pentagram.com/work/discipline/brand-identity) [F])
- **IDEO.** Design thinking balances what people want, what the organization needs, and what technology can do; it is a repeating process, not a straight line, and learns by making and testing. ([IDEO design thinking](https://designthinking.ideo.com/) [F]) Its Design Kit teaches the same through mindsets and methods ([Design Kit](https://www.designkit.org/) [F]).
- **Collins.** Combines business strategy with creative work to find a brand's distinct position, then designs the initiatives to earn it. ([Collins about](https://wearecollins.com/about) [F]) Its designers say they consider how work plays out for real people and craft a separate tone of voice per client. ([It's Nice That](https://itsnicethat.com/articles/nicer-tuesdays-august-2021-collins-graphic-design-071021) [F]) No step-by-step process is published.
- **Work & Co.** Prototypes over presentations; small senior multidisciplinary teams; strategy, design, and technology together from day one; a 6-week prototype deadline is recommended; first prototype possible in about a week. ([Work & Co report](https://www.work.co/the-work-and-co-approach-to-superior-digital-products-report) [F]) Clients review in live working sessions where wireframes change during the meeting; on Virgin America the first real-user test ran in week 5. ([Behance interview](https://www.behance.net/blog/the-brute-force-school-of-design-prototyping-over-presentations) [F])
- **Instrument.** Describes itself as part creative agency, part engineering firm, part consultancy, so design and build are not separate hand-offs. ([Clutch profile](https://clutch.co/profile/instrument) [S]) A co-founder interview on design/engineering collaboration exists but could not be fetched. ([Medium](https://medium.com/in-progress/488b7747d0ce) [unread])
- **Metalab.** Remote-first; each team is dedicated to one client at a time; everyone is hands-on regardless of seniority. ([Codrops feature](https://tympanus.net/codrops/?p=108254) [F]) An older interview reports at least two designers per project, chosen to complement each other. ([InVision](https://www.invisionapp.com/blog/inside-design-metalab/) [S], link now redirects). The Codrops page does not describe design reviews.
- **frog.** Teams shape ideas in tangible forms (sketches, code, physical models) and prototype early and often; cross-functional teams use user insight throughout decisions. ([frogThink](https://www.frog.co/work/frogthink/) [F])
- **Huge.** Circa 2013 to 2015 coverage: "we design by prototyping", dropped the staged "big reveal" for client involvement throughout, and discards ideas that stop working. Dated. ([Technical.ly](https://technical.ly/uncategorized/better-process-better-product-huge-unique-client-work/) [S])
- **Basic/Dept.** Public material is thin: positions itself at the intersection of design, data, and technology, with strategists, designers, and copywriters in one team. ([Built In profile](https://builtin.com/company/basicdeptar) [S]) No process page found; do not infer a method.
- **Locomotive.** Small Montreal agency (fewer than 30 people), three founders spanning operations, design, and development, with an in-house CMS/framework used on most projects. ([GoodFirms](https://www.goodfirms.co/company/locomotive) [S]) No published discovery or prototyping method found.
- **Linear.** No single process; values and principles instead. No hand-off: designers and engineers share responsibility through implementation. Reduce scope to raise quality; perfect one part before moving on; details must be right before public release, but early versions may be rough. ([Figma on Linear](https://www.figma.com/blog/karri-saarinens-10-rules-for-crafting-products-that-stand-out/) [F]) The Linear Method adds: purpose-built tools, short cycles, brief specs, small scoped issues, and "decide and move on" when no option is clearly best. ([Linear Method](https://linear.app/method/introduction) [F]) In the UI refresh, the team tested hierarchy, appearance, and environment in stress tests before building, dogfooded behind a flag, and spent real effort on label/icon alignment. ([Linear redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) [F])
- **Stripe.** In its color-system work the team found hand-picking and tint generation failed, built an internal visualization tool to see contrast and reachable colors in real time, and documented the trade-offs. Craft here meant building tooling to make good results predictable. ([Stripe accessible color systems](https://stripe.com/blog/accessible-color-systems) [F])
- **Vercel.** Publishes interface craft as checkable rules: aligned to a grid or optical center, design empty, sparse, dense, and error states, handle short and very long text, make hover/active/focus more contrasted than rest. ([Web Interface Guidelines](https://vercel.com/design/guidelines) [F])
- **Apple.** Published dos and don'ts: place controls near the content they affect, align to show relationships, 44 pt targets, ample text contrast, no overlapping text. ([Apple UI design tips](https://developer.apple.com/design/tips/) [F])
- **Airbnb DLS.** Built a shared design language with typography, color, spacing, and a cross-platform component library so a growing team stops drifting into inconsistent solutions. Principles cited as unified, universal, iconic, conversational. ([Airbnb Design post](https://airbnb.design/building-a-visual-language/) [not fetched; claims from search summaries])
- **Shopify Polaris.** Not verified: the official principles pages did not load in this pass. Do not cite Polaris principles until read.
- **Design Council (framework, not a studio).** Principles: start with people, make ideas visible, work jointly, refine repeatedly; methods grouped as explore, shape, build. ([Framework for Innovation](https://www.designcouncil.org.uk/our-resources/framework-for-innovation/) [F])

Cross-studio constants the agent can apply [Syn]:
- Show working things early; do not describe a design in prose when it can be rendered.
- Keep strategy, design, and build in one loop; the agent writes code, so it owns the gap between mockup and implementation.
- Reduce scope before reducing quality.
- Make a position (opinionated), then defend it with rationale.
- Build tooling that makes quality checkable (Stripe, Vercel, Linear stress tests).

## 3. Design rationale

State the why for every decision. Short records stay read and stay current. ([Nygard on decision records](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions) [F]: title, context, decision, status, consequences, kept short.) Adapt it for design:

```
Decision: <noun phrase naming the choice>            Scope: tokens | component:<name> | screen:<name>
Status: proposed | accepted | superseded by <id>     Gate: tokens | kit | screens
Context: <1-2 sentences: user goal, constraint, and the brief's success criterion this serves>
Choice: <what was chosen, concrete values>
Alternatives rejected: <option> - <why it lost>  (at least one)
Evidence: <source rule, reference trait, measurement, or screenshot region>
Trade-off accepted: <what gets worse>
Revisit when: <trigger, e.g. "a second accent role appears">
```

Rules:
- One record per decision, 8 lines or fewer. If the Context needs more than two sentences, the decision is two decisions.
- Every record cites a brief criterion or a reference trait. "Looks better" is not a reason; name the property that changed (contrast, grouping, scan order).
- Tokens: one record per scale (color roles, type scale, spacing, radius, elevation, motion), stating the concept consequence it implements.
- Components: one record per non-obvious choice (size, density, state treatment), not per component.
- Screens: one record for the layout structure and one for the focal point and reading order.
- Skip a record for trivially reversible choices; note them in the commit or the comment reply. ([Decision-log guidance](https://plane.so/blog/decision-log-what-it-is-why-teams-use-it-and-template) [S])

Example (tokens):
```
Decision: Single warm accent, used for primary action only      Scope: tokens
Status: accepted        Gate: tokens
Context: Brief says "calm tool for accountants"; success = users find "Send invoice" first.
Choice: color.accent.primary used on 1 control per view; all other emphasis via weight and surface.
Alternatives rejected: second teal accent for status - status already carried by icon + label.
Evidence: Reference B uses one accent on <5% of pixels.
Trade-off accepted: charts lose a second hue; use lightness steps.
Revisit when: a feature needs two simultaneous call-outs.
```

## 4. Critique protocol

Run before every `await_review`. Screenshot the actual rendered screen (light and dark, default state plus the hardest state). Critique the work against the brief, not against taste: tie every judgement to a goal. ([NN/g critique](https://www.nngroup.com/articles/design-critiques/) [F])

### 4.1 Procedure
1. Restate goal, audience, success criterion in two lines.
2. Run the checklist (4.2). For each item record `pass`, `fail`, or `n/a` plus evidence (a measured value or a screen region). Do not mark pass without evidence.
3. Fix every fail, re-screenshot, rerun the failed items. Maximum 2 fix loops; carry the remainder to step 4.
4. Submit with the review request:
   - What works: up to 3 points, each tied to a goal. (Start from what is meaningful before opinions, as in [Lerman's Critical Response Process](https://lizlerman.com/critical-response-process) [S].)
   - Weakest points: up to 3, honest, including unfixed fails.
   - Decisions: links to the rationale records.
   - Questions for the reviewer: neutral questions about intent, not leading ones. (CRP [S]; "I like, I wish, what if" is a lighter alternative: [Government of Canada job aid](https://ecolecanada.gc.ca/tools/jobaids/like-wish-what-eng.aspx) [S].)
5. Do not argue each decision in the submission; the rationale records carry that. ([NN/g critique](https://www.nngroup.com/articles/design-critiques/) [F]: presenters should avoid over-explaining.)

`[measurable]` = a script can check it using a headless browser (computed styles, `getBoundingClientRect`, accessibility tree) or pixel analysis of the screenshot. Thresholds marked [Syn] are starting heuristics; tune them against approved screens.

### 4.2 Checklist

**Hierarchy**
1. One focal point. Blur the screenshot (about 8 px Gaussian); exactly one region should still dominate. [measurable: blur + luminance/contrast saliency, or compare largest-area high-contrast element to the next; flag if the top two are within 20% of each other] [Syn]
2. At most one primary-styled action per view region. [measurable: count elements using the primary button tokens inside each section; fail if more than 1] [Syn]
3. Reading order matches intent. Write the 3 things the user must notice first, in order, then check that size, weight, and contrast rank them in that order. [measurable: compare computed font-size/weight and contrast of those elements]
4. Adjacent hierarchy levels differ in at least two properties (size, weight, color, position). Title vs body vs metadata should not differ only in color. [measurable: diff computed styles of consecutive levels] [Syn]
5. Rest-state emphasis is quieter than interaction emphasis: hover, active, focus have more contrast than rest. ([Vercel](https://vercel.com/design/guidelines) [F]) [measurable: sample computed colors per state]

**Space**
6. Proximity groups. The gap inside a group is smaller than the gap between groups, by at least 1.5x. Controls sit next to the content they change. ([Apple tips](https://developer.apple.com/design/tips/) [F]) [measurable: sibling bounding-box gaps] [Syn on 1.5x]
7. Alignment edges. Text and controls in one column share left edges; count distinct left edges (clustered within 1 px) per column and justify any beyond 3. ([Vercel](https://vercel.com/design/guidelines) [F]: align to a grid, baseline, edge, or optical center) [measurable: cluster `left` of all blocks]
8. Container padding is symmetric unless asymmetric on purpose. [measurable: content bbox vs container bbox; fail if left/right or top/bottom differ by more than 2 px without a rationale record]
9. No clipping, overflow, or collision. Nothing cut off, no text over unrelated elements, no horizontal page scroll. ([Apple tips](https://developer.apple.com/design/tips/) [F]: text must not overlap) [measurable: `scrollWidth > clientWidth`, intersecting non-nested rects]
10. Icon and label lockups: vertical centers within 1 px, optical size matched to text. ([Vercel](https://vercel.com/design/guidelines) [F]: balance weight, size, color) [measurable: center delta]
11. Whitespace has a job. No large empty region that neither separates groups nor gives focus. [Syn]

**Type** (depth is covered elsewhere)
12. Distinct font sizes on one screen: 6 or fewer. [measurable: unique computed `font-size` among visible text] [Syn]
13. No widows or one-word last lines in headings and short paragraphs; no truncation that hides decisive information. ([Vercel](https://vercel.com/design/guidelines) [F]) [measurable: Range rects per line; flag last line with one word]
14. Numbers that are compared (tables, prices) use tabular figures and right-align. ([Vercel](https://vercel.com/design/guidelines) [F]) [measurable: `font-variant-numeric`, text-align on numeric cells]

**Color**
15. Accent discipline. Accent-colored pixels stay a small share of the viewport and appear only on interactive or key elements. [measurable: classify screenshot pixels by accent hue; flag above about 10%, and list accent-colored non-interactive elements] [Syn]
16. Grayscale test. Convert the screenshot to grayscale; status, selection, and errors must still be distinguishable. ([Vercel](https://vercel.com/design/guidelines) [F]: do not rely on color alone) [measurable: grayscale and compare state pairs' luminance delta]
17. Neutrals share one hue family and tint toward the surface. ([Vercel](https://vercel.com/design/guidelines) [F]: tint borders, shadows, text toward the background hue) [measurable: hue variance among neutral surface/border/text tokens in use]
18. Dark mode is designed, not inverted: the same hierarchy (item 1) holds, and elevation reads as lighter surfaces. (see `core-rules.md`) [measurable: rerun items 1 and 5 on the dark screenshot]

**Consistency**
19. Same role, same look. Group elements by role (button, card, list row, input); computed radius, height, padding, and font-size must match within a role. [measurable: group by component id, diff computed styles]
20. Control heights come from at most 3 values per screen. [measurable: unique heights of interactive elements] [Syn]
21. No one-off elements. Every visible component is a kit component; anything custom is flagged and justified. [measurable: DOM nodes lacking a component marker]
22. Voice consistent: same verb pattern on buttons, same casing, same date and number formats. ([Vercel](https://vercel.com/design/guidelines) [F]: format per locale) [measurable: regex across labels]

**Content**
23. Real content. No lorem ipsum, "Item 1", "John Doe", or repeated identical card text; numbers have units and labels. [measurable: regex plus duplicate-text count among siblings]
24. Content extremes. Render with the shortest, typical, and a very long string and a long name; layout holds. ([Vercel](https://vercel.com/design/guidelines) [F]: handle short, average, very long text) [measurable: inject variants, rerun item 9]
25. Every screen offers a next step, and empty, loading, and error states exist and are designed. ([Vercel](https://vercel.com/design/guidelines) [F]) [measurable: presence of state variants in the screen definition]
26. Nothing earns space by being decoration. For each non-text element, name the job (separate, label, guide, confirm); remove the ones with none. ([Rams: as little design as possible](https://www.vitsoe.com/us/about/good-design) [F])

**Accessibility**
27. Tab through the screen: every interactive element shows a visible focus ring that nothing covers, and tab order follows visual order. ([Vercel](https://vercel.com/design/guidelines) [F]) [measurable: sequential Tab with screenshot per stop; outline/box-shadow present; order by bounding box]
28. Icon-only controls have accessible names; headings nest without skipped levels; one `h1`. ([Vercel](https://vercel.com/design/guidelines) [F]) [measurable: accessibility tree]
29. Anything that looks clickable is clickable, and links are real links. ([Vercel](https://vercel.com/design/guidelines) [F]) [measurable: cursor/role vs handler; `a[href]` for navigation]
30. Reduced motion: every animation has a reduced-motion variant. ([Vercel](https://vercel.com/design/guidelines) [F]) [measurable: emulate `prefers-reduced-motion`, diff animations]

Contrast ratios, hit-target sizes, and state coverage are enforced by `validate`; do not re-derive them here.

## 5. Anti-patterns senior designers reject in generic AI-made UI

Each is a failure of decision, not of style. Sources support the principle; the list of AI tells is [Syn] from the principles cited.

- **Equal weight everywhere.** Every card, heading, and button has the same prominence, so nothing is first. Fails items 1 and 3.
- **Design for everyone.** No stated user or purpose; generic copy and layout. Opinionated design for a specific user is the standard. ([Figma on Linear](https://www.figma.com/blog/karri-saarinens-10-rules-for-crafting-products-that-stand-out/) [F])
- **Template composition.** Centered hero, three identical icon-title-blurb cards, logo strip, testimonial row, final CTA, regardless of brief. The concept (section 1.2) did not drive structure.
- **Decoration without a job.** Gradient blobs, glass blur, glow, and stacked shadows added for "polish". Fails item 26. ([Rams](https://www.vitsoe.com/us/about/good-design) [F]: unobtrusive, thorough, as little design as possible.)
- **One radius, one shadow, one padding for everything.** No relationship between container and content; breaks concentric corners and grouping (items 6 and 19).
- **Accent on everything.** Multiple hues for emphasis; the accent loses meaning. Fails item 15.
- **Color as the only signal.** Red/green status with no label or icon. Fails item 16.
- **Fake content.** Lorem ipsum, round invented statistics, "Acme Inc", identical testimonials. Fails item 23.
- **Happy path only.** No empty, loading, error, long-text, or dark states. Fails items 24 and 25.
- **Dark mode by inversion.** Same hierarchy not preserved; flat black surfaces. Fails item 18.
- **Hype copy.** Filler and promotional phrases; see the banned list in `writing.md`. The honesty principle applies to copy as well: a product should not claim more than it does. ([Rams](https://www.vitsoe.com/us/about/good-design) [F])
- **Dead zones and fake affordances.** Cards that look clickable but are not; icons as the only label. Fails items 28 and 29. ([Vercel](https://vercel.com/design/guidelines) [F])
- **Decks instead of working screens.** Describing a design rather than rendering it. Prototypes beat presentations. ([Work & Co report](https://www.work.co/the-work-and-co-approach-to-superior-digital-products-report) [F])
- **No rationale.** Choices that cannot be explained by a brief criterion or reference trait. Fails section 3.
- **Hand-picked values with no system.** Colors or sizes tuned one by one instead of derived. Stripe replaced this with a perceptual system and tooling. ([Stripe](https://stripe.com/blog/accessible-color-systems) [F])

## 6. Open items
- Polaris, Airbnb DLS, Instrument, Basic/Dept, and Locomotive need primary sources; several studio sites blocked fetches or publish no process.
- Numeric thresholds marked [Syn] (items 1, 2, 4, 6, 12, 15, 20) are heuristics to calibrate against approved screens.
