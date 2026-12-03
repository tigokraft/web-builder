# Design Self-Critique

Self-critique enforces visual hierarchy, spatial discipline, and consistency before opening human review gates.
Run the loop on rendered UI to find defects, submit checkable evidence, and attach decision rationale.

## Self-Critique Loop

1. **Render**: Call `render_check` on the target (`kit` or screen name) to produce desktop, mobile, light, and dark screenshots plus layout metrics.
2. **Look**: Inspect screenshots for optical balance, focal hierarchy, and misalignments across viewports and modes.
3. **Check**: Evaluate each checklist item below; record `pass` or `fail` with concrete evidence (computed metric or screenshot coordinate).
4. **Fix**: Address failing items in tokens, components, or screens.
5. **Re-render**: Call `render_check` again (maximum 2 fix loops; carry any unresolved issues into weaknesses).
6. **Submit**: Call `critique_submit` with target, current render hash, checklist results, strengths (max 3), weaknesses (max 3), fixes applied, and rationale records.

## Enforced by Validate

Do not verify these properties in self-critique; `validate` enforces them deterministically:
- Contrast ratios: text (`contrast-text`) and graphical UI (`contrast-ui`) [WCAG 2.2 SC 1.4.3, 1.4.11].
- Interactive target sizes: 24px, 44pt, or 48dp minimum bounds (`hit-target`) [WCAG 2.2 SC 2.5.8, Apple HIG, Material 3].
- Component state coverage: default, hover, pressed, focus-visible, disabled, loading, empty, error (`states`) [Material 3]. The `render_check` rule `states-identical` (error, blocks the kit gate) flags when a declared state renders the same as default.
- Dark mode values: token definitions in `$extensions.design-agent.modes.dark` (`dark-mode`) [W3C DTCG].

## Checklist

### Hierarchy

- `hierarchy-focal-point`: One clear focal point. Blur screenshot (~8px Gaussian); exactly one region dominates visual saliency. [IDEO] [Syn]
- `hierarchy-single-primary`: At most one primary-styled action visible per view region. [Syn]
- `hierarchy-reading-order`: Reading order matches intent. Top 3 elements rank in sequence by font size, weight, and contrast. [NN/g] [Syn]
- `hierarchy-level-contrast`: Adjacent hierarchy levels differ in at least two visual properties (size, weight, color, position). [Syn]
- `hierarchy-state-emphasis`: Rest-state emphasis is quieter than interaction emphasis: hover, active, and focus exceed rest in contrast. [Vercel]

### Space

- `space-group-proximity`: Gap inside a group is smaller than gap between groups by at least 1.5x; controls sit adjacent to the content they modify. [Apple] [Syn]
- `space-alignment-edges`: Text and controls in one column share left edges; at most 3 distinct left edges per column. *(Backed by render_check metric: alignment edges)* [Vercel]
- `space-symmetric-padding`: Container padding is symmetric unless intentional asymmetry is documented. [Syn]
- `space-no-clipping`: No clipping, overflow, collision, or horizontal page scroll. [Apple]
- `space-icon-lockup`: Icon and label lockups align on vertical centers within 1px; optical size matches adjacent text. [Vercel]
- `space-whitespace-job`: Every empty region either separates groups or isolates focus; no aimless dead space. *(Backed by render_check metric: whitespace ratio)* [Syn]

### Type

- `type-font-size-count`: At most 6 distinct font sizes appear on one screen. *(Backed by render_check metric: distinct font sizes)* [Syn]
- `type-no-widows`: No widows or single-word last lines in headings and callouts; no truncation of decisive information. [Vercel]
- `type-numeric-alignment`: Compared numbers in tables and metrics use tabular figures (`font-variant-numeric: tabular-nums`) and right-align. [Vercel]

### Color

- `color-accent-discipline`: Accent colors cover a small viewport share (<10%) and appear only on interactive or priority elements. [Syn]
- `color-grayscale-test`: Status, selection, and errors remain distinguishable in grayscale; color is never the sole differentiator. [Vercel]
- `color-neutral-harmony`: Neutrals share one hue family, tint toward the background surface, and avoid uncontrolled color proliferation. *(Backed by render_check metric: distinct text colors)* [Vercel]
- `color-dark-hierarchy`: Dark mode maintains identical hierarchy to light mode; elevation expresses through lighter surfaces rather than heavier shadows. [Material 3] [Apple HIG]

### Consistency

- `consistency-states`: Each declared state differs visibly from default; loading, empty, and error carry their own content. *(Backed by render_check rule: `states-identical`)* [Material 3] [Syn]
- `consistency-role-appearance`: Elements with the same role share identical radius, height, padding, and type scale. [Design system practice]
- `consistency-control-heights`: Interactive control heights use at most 3 distinct values per screen. [Syn]
- `consistency-kit-only`: Every visible UI element instantiates an approved kit component; one-offs are prohibited without approved rationale. [Design system practice]
- `consistency-voice`: Copy maintains uniform verb patterns on buttons, consistent sentence casing, and localized number formats. [Vercel] [Apple Style Guide]

### Content

- `content-real-data`: Real domain copy only; no placeholder text ("lorem ipsum", "John Doe"); numbers include units and context labels. [Vercel]
- `content-extremes`: Layout withstands shortest, typical, and maximum expected content lengths without breaking. [Vercel]
- `content-next-step`: Every screen guides the user to a clear next action. [Vercel]
- `content-functional-space`: Every non-text element serves a concrete purpose (separate, label, guide, confirm); decorative filler is removed. [Rams]

### Patterns

Rules in [product-patterns.md](product-patterns.md).

- `pattern-forms`: Visible labels, one column, errors beside their fields with `aria-describedby`, fixed-length fields sized to their content.
- `pattern-overlays`: The lightest overlay that fits; dialogs trap and return focus, close on Escape, never stack; destructive actions styled apart and at least 24px from confirm.
- `pattern-feedback`: No spinner under 300ms; toasts with actions or errors stay; empty states match their cause (first use, no results, read-only, cleared).
- `pattern-translation`: Labels survive +40% length; logical properties; locale-formatted dates, numbers and currency.

### Accessibility

- `a11y-focus-visible`: Visible focus indicators appear on every interactive stop; tab navigation order matches visual reading flow. [Vercel] [WCAG 2.2 SC 2.4.7]
- `a11y-semantic-names`: Icon-only controls carry accessible text names; headings follow strict hierarchical order with one `h1`. [Vercel] [WCAG 2.2 SC 1.3.1]
- `a11y-affordance-fidelity`: All interactive-looking elements respond to input; links use semantic anchor elements. [Vercel]
- `a11y-reduced-motion`: Transitions and animations provide reduced-motion alternatives when requested. [WCAG 2.2 SC 2.3.3] [Vercel]

## Decision Rationale

Submit one rationale record per non-trivial design choice with `critique_submit`:

- **decision**: Noun phrase naming the choice.
- **why**: 1 to 2 sentences stating user goal, constraint, and brief criterion served.
- **rejected alternatives**: Competing options evaluated and specific reason each was discarded.
- **trade-off**: Negative consequence accepted.

### Rationale Record Format

```
Decision: <noun phrase naming choice>               Scope: tokens | component:<name> | screen:<name>
Status: proposed | accepted | superseded by <id>    Gate: tokens | kit | screens
Context: <1-2 sentences: user goal, constraint, and brief success criterion served>
Choice: <chosen values or implementation>
Alternatives rejected: <option> - <why discarded>
Evidence: <source rule, reference trait, metric, or screenshot coordinate>
Trade-off accepted: <what gets worse>
Revisit when: <trigger condition>
```

### Rationale Rules

- One record per decision, 8 lines or fewer. If the Context needs more than two sentences, the decision is two decisions.
- Every record cites a brief criterion or a reference trait. "Looks better" is not a reason; name the property that changed (contrast, grouping, scan order).
- Tokens: one record per scale (color roles, type scale, spacing, radius, elevation, motion), stating the concept consequence it implements.
- Components: one record per non-obvious choice (size, density, state treatment), not per component.
- Screens: one record for the layout structure and one for the focal point and reading order.
- Skip a record for trivially reversible choices; note them in the comment reply.

### Rationale Example (Tokens)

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

## Strengths and Weaknesses

Limit entries to at most 3 strengths and 3 weaknesses per submission. Tie each point directly to a stated goal, reference trait, or concrete layout metric.

### Strength Example

"Single warm amber accent on 'Send invoice' establishes immediate visual hierarchy; 0.58 whitespace ratio keeps invoice line items scannable without visual clutter."

### Weakness Example

"Four distinct left alignment edges in the summary panel exceed the target limit of 3, introducing minor ragging between currency symbols and metadata labels."
