# Design Process Playbook

How to work a brief like a senior designer: questions, concept, directions, and the anti-patterns to reject. Rationale records and the critique checklist are in `critique.md`; hard rules are in `core-rules.md`.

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

### Creative intake
Ask these four conversational questions during the brief; derive the art direction posture and overrides yourself, and never show raw numeric sliders to the client:

- **Onlyness** -> `brief.onlyness`: "What is the one thing this product or business does or stands for that competitors cannot claim?" (one ownable positioning claim).
- **This, not that** -> `brief.thisNotThat`: "Pick up to five pairs where the product is one thing and specifically not its neighbor — for example, crisp not sterile, warm not folksy." (up to 5 `{ trait, isThis, notThat }` objects).
- **Anti-references** -> `brief.antiReferences`: "Name up to four products, sites, or styles this must never resemble, and say what to avoid in each." (up to 4 `{ label, forbiddenTraits, rationale }` objects). Any `forbiddenTraits` entry matching a slop rule id (`side-tab-stripe`, `glow-shadow`, `gradient-text`, `eyebrow-number`, `monotonous-spacing`, `repeated-3col-cards`, or `slop-<id>`) becomes a hard `error` check in `render_check`.
- **Gut test (optional)** -> `brief.gutTest`: "React quickly from 1 to 5 to a few reference sites or screenshots and name what works or jars in each." (`items` of `{ refId, score, traits }`, plus `contradictions` when reactions clash).

Choose one `meta.posture` from the answers:
- `classical_swiss`: Precision engineering, developer tools, B2B SaaS, or institutions where clarity and grid discipline carry trust.
- `editorial_print`: Publishing, architecture, legal, hospitality, or craft brands that lead with longform voice and typographic poise.
- `expressive_consumer`: Consumer apps, retail, food, or lifestyle brands that win on warmth, color tension, and kinetic moments.
- `utilitarian_dense`: Trading desks, ops consoles, analytics, or back-office tools where information density and speed beat whitespace.
- `controlled_antidesign`: Cultural venues, experimental studios, fashion, or music releases that break symmetry on purpose within a tight rule set.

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
2. Describe each as 2 to 4 concrete traits plus its consequence for the hardest screen, not as a mood.
3. Score each against the success criteria and the brief's non-goals, with a one-line reason per score.
4. Present one recommended direction plus the other two as a short comparison before drafting guardrails; the chosen direction's traits go into guardrails `notes`, and the user can still switch at the `guardrails` gate.
5. Drop a direction when it fails a criterion and say why in the comparison.
6. State candidates using Verbalized Sampling: assign each direction an estimated probability (summing to at most `1.0`) and keep at least one tail direction at `0.25` or below to avoid mode collapse.
7. When forking token branches (`branch_fork`), vary directions across the five trait sets (`typography`, `color`, `spacing_grid`, `surface_shape`, `motion`)—such as accent hue/chroma, type scale or family, spacing scale, corner radius/elevation, or motion—so the Vendi diversity gate (`0.70 * N`) passes instead of producing near-duplicate recolors.

### 1.4 Iterating on approved work

- **When to checkpoint.** Save a `checkpoint` before risky edits (changing shared tokens, swapping a component) and before showing alternatives so you can compare with `diff_iterations` or revert with `rollback`.
- **Reading stale nodes.** Upstream changes (`direction` -> `fonts` -> `tokens:GROUP` -> `component:ID` -> `screen:ID` / `section:SCREEN#SECTION`) mark dependent approved nodes `stale_upstream_changed` transitively. Re-render, check, and re-approve affected gates instead of ignoring stale lists.
- **The two-hypothesis habit.** When client feedback concerns approved work, call `feedback_propose` with 2–3 distinct falsifiable hypotheses, show each with its blast radius and any locked impact, and wait for the user's choice before calling `patch_scoped`.
  - *Worked example — client says "the hero feels cheap":*
    - **Hypothesis A** targets `tokens:color.accent`, predicting lower vivid area on the hero (evidence: `render_check` `color-vivid-area`). Blast radius: `tokens:color.accent` plus every component and screen section referencing `--color-accent-*`.
    - **Hypothesis B** targets `section:home#hero`, predicting a larger type scale step (evidence: `render_check` `typ-hero-ratio`). Blast radius: `section:home#hero` only.
- **Locking anchors.** When the client calls a piece final, lock it with `scope_lock` (locking `screen:ID` covers its sections). Never lock or unlock without the user asking.
- **Reading triage and Protect Anchors.** Reviewers can triage comments in the canvas as `do`, `try`, or `consider`, and `get_feedback` returns them in that order with `triageCounts`. Address `do` items first; test or decline `try` and `consider` items with explicit reasons. Reviewers can also lock frames directly on the canvas with **Protect Anchors** (the same `approved_locked` state as `scope_lock`); respect those locks and ask before passing `unlockApproved`.

## 2. Habits shared across studios [Syn]

- Show working things early; do not describe a design in prose when it can be rendered.
- Keep strategy, design, and build in one loop; the agent writes code, so it owns the gap between mockup and implementation.
- Reduce scope before reducing quality.
- Make a position (opinionated), then defend it with rationale.
- Build tooling that makes quality checkable (Stripe, Vercel, Linear stress tests).

## 3. Anti-patterns senior designers reject in generic AI-made UI

Each is a failure of decision, not of style. Sources support the principle; the list of AI tells is [Syn] from the principles cited.

- **Equal weight everywhere.** Every card, heading, and button has the same prominence, so nothing is first. Fails `hierarchy-focal-point` and `hierarchy-reading-order`.
- **Design for everyone.** No stated user or purpose; generic copy and layout. Opinionated design for a specific user is the standard. ([Figma on Linear](https://www.figma.com/blog/karri-saarinens-10-rules-for-crafting-products-that-stand-out/) [F])
- **Template composition.** Centered hero, three identical icon-title-blurb cards, logo strip, testimonial row, final CTA, regardless of brief. The concept (section 1.2) did not drive structure. Section plans per kind are in [landing.md](landing.md).
- **Decoration without a job.** Gradient blobs, glass blur, glow, and stacked shadows added for "polish". Fails `content-functional-space`. ([Rams](https://www.vitsoe.com/us/about/good-design) [F]: unobtrusive, thorough, as little design as possible.)
- **One radius, one shadow, one padding for everything.** No relationship between container and content; breaks concentric corners and grouping (`space-group-proximity`, `consistency-role-appearance`).
- **Accent on everything.** Multiple hues for emphasis; the accent loses meaning. Fails `color-accent-discipline`.
- **Color as the only signal.** Red/green status with no label or icon. Fails `color-grayscale-test`.
- **Fake content.** Lorem ipsum, round invented statistics, "Acme Inc", identical testimonials. Fails `content-real-data`.
- **Happy path only.** No empty, loading, error, long-text, or dark states. Fails `content-extremes` and `content-next-step`.
- **Dark mode by inversion.** Same hierarchy not preserved; flat black surfaces. Fails `color-dark-hierarchy`.
- **Hype copy.** Filler and promotional phrases; see the banned list in `writing.md`. The honesty principle applies to copy as well: a product should not claim more than it does. ([Rams](https://www.vitsoe.com/us/about/good-design) [F])
- **Dead zones and fake affordances.** Cards that look clickable but are not; icons as the only label. Fails `a11y-semantic-names` and `a11y-affordance-fidelity`. ([Vercel](https://vercel.com/design/guidelines) [F])
- **Decks instead of working screens.** Describing a design rather than rendering it. Prototypes beat presentations. ([Work & Co report](https://www.work.co/the-work-and-co-approach-to-superior-digital-products-report) [F])
- **No rationale.** Choices that cannot be explained by a brief criterion or reference trait. Fails the rationale rules in `critique.md`.
- **Hand-picked values with no system.** Colors or sizes tuned one by one instead of derived. Stripe replaced this with a perceptual system and tooling. ([Stripe](https://stripe.com/blog/accessible-color-systems) [F])
